/**
 * FILE: models/triage.model.js
 *
 * TABLES: inquiry_triage (AI suggestions per inquiry + what staff decided), triage_decisions (the override log)
 * PURPOSE: Storage for AI inquiry triage. services/triage.service.js decides; this file reads and writes.
 * USED BY: services/triage.service.js (run, the board's "Triage new contacts" batch), controllers/crm.controller.js (contact page, board)
 *
 * All queries use the shared Knex instance from config/db.js. Pass a transaction (trx) to run inside one.
 */

const db = require('../config/db');

/** The inquiry with the contact fields triage looks at. */
function getInquiryWithContact(inquiryId, trx = db) {
  return trx('inquiries as i')
    .join('contacts as c', 'c.id', 'i.contact_id')
    .select('i.id', 'i.contact_id', 'i.type', 'i.interest', 'i.pillar_key', 'i.message', 'i.submitted_at',
      'c.first_name', 'c.last_name', 'c.email', 'c.organization_name', 'c.owner_id', 'c.status',
      db.raw('(SELECT count(*)::int FROM inquiries o WHERE o.contact_id = c.id AND o.id <> i.id) AS earlier_inquiries'),
      db.raw('(SELECT count(*)::int FROM contact_donations d WHERE d.contact_id = c.id) AS donation_count'))
    .where('i.id', inquiryId).first();
}

/** People who can own a record (active admins and editors), with their open contacts overall and by pillar. */
async function getOwnerWorkload(trx = db) {
  const owners = await trx('users').select('id', 'name', 'role').where({ active: true }).whereIn('role', ['admin', 'editor']).orderBy('name');
  const counts = await trx('contacts').select('owner_id', 'pillar_key').count({ n: '*' })
    .whereNotNull('owner_id').whereNot('status', 'closed').groupBy('owner_id', 'pillar_key');
  return owners.map((o) => {
    const mine = counts.filter((c) => c.owner_id === o.id);
    return {
      ...o,
      open: mine.reduce((t, c) => t + Number(c.n), 0),
      byPillar: Object.fromEntries(mine.filter((c) => c.pillar_key).map((c) => [c.pillar_key, Number(c.n)])),
    };
  });
}

/** Store a triage attempt (a re-run replaces the earlier suggestions and clears the earlier review). */
function saveResult(inquiryId, row, trx = db) {
  const cleared = { decided_type: null, decided_pillar: null, decided_value: null, decided_owner_id: null, decided_spam: null, decided_by: null, decided_at: null };
  const data = {
    suggested_type: null, suggested_pillar: null, likely_value: null, is_spam: null, spam_reason: null,
    suggested_owner_id: null, rationale: null, model: null, error: null, ...row, ...cleared, inquiry_id: inquiryId, created_at: trx.fn.now(),
  };
  return trx('inquiry_triage').insert(data).onConflict('inquiry_id').merge();
}

/** Triage rows for these inquiries, keyed by inquiry id, with owner names. */
async function getForInquiries(inquiryIds, trx = db) {
  if (!inquiryIds.length) return new Map();
  const rows = await trx('inquiry_triage as t')
    .leftJoin('users as so', 'so.id', 't.suggested_owner_id')
    .leftJoin('users as du', 'du.id', 't.decided_by')
    .select('t.*', 'so.name as suggested_owner_name', 'du.name as decided_by_name')
    .whereIn('t.inquiry_id', inquiryIds);
  return new Map(rows.map((r) => [r.inquiry_id, r]));
}

function getByInquiry(inquiryId, trx = db) {
  return trx('inquiry_triage').where({ inquiry_id: inquiryId }).first();
}

/**
 * Record a review: what staff chose for each field, and one log row per field saying whether it overrode the AI.
 * @param {object} triage  the inquiry_triage row
 * @param {object} chosen  { type, pillar, value, owner_id, spam }
 */
async function recordDecision(triage, contactId, chosen, userId, trx = db) {
  await trx('inquiry_triage').where({ id: triage.id }).update({
    decided_type: chosen.type, decided_pillar: chosen.pillar, decided_value: chosen.value,
    decided_owner_id: chosen.owner_id, decided_spam: chosen.spam, decided_by: userId, decided_at: trx.fn.now(),
  });
  const str = (v) => (v == null ? null : String(v));
  const pairs = [
    ['type', triage.suggested_type, chosen.type],
    ['pillar', triage.suggested_pillar, chosen.pillar],
    ['value', triage.likely_value, chosen.value],
    ['owner', triage.suggested_owner_id, chosen.owner_id],
    ['spam', triage.is_spam, chosen.spam],
  ];
  await trx('triage_decisions').insert(pairs.map(([field, ai, final]) => ({
    inquiry_id: triage.inquiry_id, contact_id: contactId, field, ai_value: str(ai), final_value: str(final),
    overridden: str(ai) !== str(final), decided_by: userId,
  })));
  return pairs.filter(([, ai, final]) => str(ai) !== str(final)).map(([field]) => field);
}

/**
 * Inquiries waiting for triage: every inquiry from a contact in the New column with no finished triage
 * (never run, or the last attempt failed). Oldest first. [{ inquiry_id, contact_id }]
 */
function getUntriagedNew(trx = db) {
  return trx('inquiries as i')
    .join('contacts as c', 'c.id', 'i.contact_id')
    .leftJoin('inquiry_triage as t', 't.inquiry_id', 'i.id')
    .select('i.id as inquiry_id', 'i.contact_id')
    .where('c.status', 'new')
    .where((q) => q.whereNull('t.id').orWhereNot('t.status', 'done'))
    .orderBy('i.submitted_at', 'asc');
}

/** For the board: contacts whose latest triage (not yet reviewed) flags spam or high value. */
async function getBoardFlags(contactIds, trx = db) {
  if (!contactIds.length) return new Map();
  const rows = await trx('inquiry_triage as t').join('inquiries as i', 'i.id', 't.inquiry_id')
    .select('i.contact_id', 't.is_spam', 't.likely_value')
    .whereIn('i.contact_id', contactIds).where('t.status', 'done').whereNull('t.decided_at');
  const flags = new Map();
  for (const r of rows) {
    const f = flags.get(r.contact_id) || { spam: false, high: false };
    if (r.is_spam) f.spam = true;
    if (r.likely_value === 'high') f.high = true;
    flags.set(r.contact_id, f);
  }
  return flags;
}

module.exports = {
  getInquiryWithContact, getOwnerWorkload, saveResult, getForInquiries, getByInquiry, recordDecision, getUntriagedNew, getBoardFlags,
};
