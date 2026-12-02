/**
 * FILE: models/contact.model.js
 *
 * TABLES: contacts, contact_people (additional contacts), contact_notes, contact_activity, contact_donations
 * PURPOSE: CRM records for partners, donors, universities, businesses, and inquiry submitters.
 *          type / status come from config/constants.js (CONTACT_TYPES, CONTACT_STATUSES), pillar_key → pillars,
 *          owner_id → users. Email is the unique match key for repeat submitters, and this model
 *          always stores and looks it up lowercased (same as user.model.js).
 * USED BY: Page 4 (created by inquiry form), Page 5 (CRM), services/contactMatcher, services/csvExport
 *
 * All queries use the shared Knex instance from config/db.js.
 * Computed columns in list queries (owner_name, latest_message, awaiting_count, stale_count, …) are
 * read-only extras for the views; they are never written back.
 */

const db = require('../config/db');

const TABLE = 'contacts';

const normalizeEmail = (email) => (email ? String(email).trim().toLowerCase() : null);

// Escape LIKE wildcards so a search for "50%" means the text "50%".
const likePattern = (text) => `%${String(text).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// ---------- contacts ----------

/**
 * Contacts for the CRM board, table and CSV export.
 * @param {object} filters { type, status, pillar, owner: user id | 'none', q, stale: boolean }
 *                         Callers validate the values against config/constants.js first.
 */
function getAll(filters = {}, trx = db) {
  const unanswered = 'FROM inquiries i WHERE i.contact_id = c.id AND i.first_response_at IS NULL';
  const query = trx('contacts as c')
    .leftJoin('users as u', 'u.id', 'c.owner_id')
    .joinRaw(`LEFT JOIN LATERAL (
        SELECT i.message, i.interest, i.pillar_key, i.submitted_at
        FROM inquiries i WHERE i.contact_id = c.id
        ORDER BY i.submitted_at DESC LIMIT 1
      ) li ON true`)
    .select(
      'c.*',
      'u.name as owner_name',
      'li.message as latest_message',
      'li.interest as latest_interest',
      'li.pillar_key as latest_pillar_key',
      'li.submitted_at as latest_inquiry_at',
      trx.raw(`(SELECT count(*)::int ${unanswered}) AS awaiting_count`),
      trx.raw(`(SELECT count(*)::int ${unanswered} AND i.stale_flag) AS stale_count`),
      trx.raw(`(SELECT min(i.submitted_at) ${unanswered}) AS oldest_unanswered_at`),
      // When the contact entered its current status: the last status move, or when it was created.
      trx.raw(`coalesce((SELECT max(a.created_at) FROM contact_activity a
        WHERE a.contact_id = c.id AND a.activity_type IN ('status_changed', 'reopened')), c.created_at) AS status_since`),
    );

  if (filters.type) query.where('c.type', filters.type);
  if (filters.status) query.where('c.status', filters.status);
  if (filters.owner === 'none') query.whereNull('c.owner_id');
  else if (filters.owner) query.where('c.owner_id', filters.owner);
  if (filters.pillar) {
    query.where((w) => w
      .where('c.pillar_key', filters.pillar)
      .orWhereExists(trx('inquiries as pi').whereRaw('pi.contact_id = c.id').where('pi.pillar_key', filters.pillar)));
  }
  if (filters.stale) {
    query.whereExists(trx('inquiries as si').whereRaw('si.contact_id = c.id').whereNull('si.first_response_at').where('si.stale_flag', true));
  }
  if (filters.q) {
    const pattern = likePattern(filters.q);
    query.where((w) => w
      .whereRaw("concat_ws(' ', c.first_name, c.last_name) ILIKE ?", [pattern])
      .orWhereILike('c.email', pattern)
      .orWhereILike('c.phone', pattern)
      .orWhereILike('c.organization_name', pattern)
      .orWhereExists(trx('inquiries as qi').whereRaw('qi.contact_id = c.id').whereILike('qi.message', pattern))
      .orWhereExists(trx('contact_people as qp').whereRaw('qp.contact_id = c.id').where((p) => p
        .whereILike('qp.name', pattern).orWhereILike('qp.email', pattern))));
  }

  // Overdue first, then most recent activity.
  return query
    .orderByRaw('stale_count DESC, coalesce(li.submitted_at, c.updated_at) DESC')
    .limit(2000);
}

// Headline numbers for the CRM page, across all contacts (not just the current filter).
async function getSummary(trx = db) {
  const [row] = await trx('contacts as c').select(
    trx.raw("count(*) FILTER (WHERE c.status NOT IN ('partner', 'closed'))::int AS open_count"),
    trx.raw("count(*) FILTER (WHERE c.status = 'new')::int AS new_count"),
    trx.raw("count(*) FILTER (WHERE c.status = 'partner')::int AS partner_count"),
    trx.raw(`count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM inquiries i WHERE i.contact_id = c.id AND i.first_response_at IS NULL AND i.stale_flag
      ))::int AS stale_count`),
  );
  return row;
}

// Number of contacts with an overdue inquiry, for the sidebar badge.
async function countNeedingResponse(trx = db) {
  const [{ count }] = await trx('contacts as c')
    .whereExists(trx('inquiries as i').whereRaw('i.contact_id = c.id').whereNull('i.first_response_at').where('i.stale_flag', true))
    .count({ count: '*' });
  return Number(count);
}

function getById(id, trx = db) {
  return trx('contacts as c')
    .leftJoin('users as u', 'u.id', 'c.owner_id')
    .select('c.*', 'u.name as owner_name', 'u.email as owner_email')
    .where('c.id', id)
    .first();
}

// Pass a transaction (trx) to run inside one; defaults to the shared connection.
function findByEmail(email, trx = db) {
  const normalized = normalizeEmail(email);
  if (!normalized) return Promise.resolve(undefined);
  return trx(TABLE).where({ email: normalized }).first();
}

async function create(data, trx = db) {
  const [row] = await trx(TABLE).insert({ ...data, email: normalizeEmail(data.email) }).returning('*');
  return row;
}

async function update(id, data, trx = db) {
  const changes = { ...data, updated_at: trx.fn.now() };
  if ('email' in data) changes.email = normalizeEmail(data.email);
  const [row] = await trx(TABLE).where({ id }).update(changes).returning('*');
  return row;
}

// Deletes the contact; inquiries, people, notes, activity and donations go with it (ON DELETE CASCADE).
function remove(id, trx = db) {
  return trx(TABLE).where({ id }).del();
}

// Fill blanks on an existing contact without overwriting anything staff have already recorded.
async function fillMissing(contact, data, trx = db) {
  const updates = {};
  for (const [key, value] of Object.entries(data)) {
    if (value && !contact[key]) updates[key] = value;
  }
  if (Object.keys(updates).length === 0) return contact;
  const [row] = await trx(TABLE).where({ id: contact.id }).update({ ...updates, updated_at: trx.fn.now() }).returning('*');
  return row;
}

// ---------- contact_people (additional contacts at an organization) ----------

function getPeople(contactId, trx = db) {
  return trx('contact_people').where({ contact_id: contactId }).orderBy([{ column: 'is_primary', order: 'desc' }, 'name']);
}

async function addPerson(data, trx = db) {
  const [row] = await trx('contact_people').insert({ ...data, email: normalizeEmail(data.email) }).returning('*');
  return row;
}

// Scoped to the contact so an id from another record can't be removed through this one.
async function removePerson(contactId, personId, trx = db) {
  const [row] = await trx('contact_people').where({ id: personId, contact_id: contactId }).del().returning('*');
  return row;
}

// ---------- contact_notes ----------

function getNotes(contactId, trx = db) {
  return trx('contact_notes as n')
    .leftJoin('users as u', 'u.id', 'n.author_id')
    .select('n.*', 'u.name as author_name')
    .where('n.contact_id', contactId)
    .orderBy('n.created_at', 'desc');
}

function getNote(contactId, noteId, trx = db) {
  return trx('contact_notes').where({ id: noteId, contact_id: contactId }).first();
}

async function addNote(data, trx = db) {
  const [row] = await trx('contact_notes').insert(data).returning('*');
  return row;
}

function removeNote(contactId, noteId, trx = db) {
  return trx('contact_notes').where({ id: noteId, contact_id: contactId }).del();
}

// ---------- contact_activity (append-only timeline) ----------

/**
 * @param {object} entry { contact_id, actor_id (null = system), activity_type, from_value?, to_value?, details? }
 */
function logActivity(entry, trx = db) {
  return trx('contact_activity').insert({
    ...entry,
    details: entry.details ? JSON.stringify(entry.details) : null,
  });
}

function getActivity(contactId, trx = db) {
  return trx('contact_activity as a')
    .leftJoin('users as u', 'u.id', 'a.actor_id')
    .select('a.*', 'u.name as actor_name')
    .where('a.contact_id', contactId)
    .orderBy('a.created_at', 'desc')
    .limit(100);
}

// ---------- contact_donations ----------

function getDonations(contactId, trx = db) {
  return trx('contact_donations as d')
    .leftJoin('users as u', 'u.id', 'd.recorded_by')
    .select('d.*', 'u.name as recorded_by_name')
    .where('d.contact_id', contactId)
    .orderBy('d.occurred_on', 'desc');
}

async function addDonation(data, trx = db) {
  const [row] = await trx('contact_donations').insert(data).returning('*');
  return row;
}

async function removeDonation(contactId, donationId, trx = db) {
  const [row] = await trx('contact_donations').where({ id: donationId, contact_id: contactId }).del().returning('*');
  return row;
}

module.exports = {
  normalizeEmail,
  getAll,
  getSummary,
  countNeedingResponse,
  getById,
  findByEmail,
  create,
  update,
  remove,
  fillMissing,
  getPeople,
  addPerson,
  removePerson,
  getNotes,
  getNote,
  addNote,
  removeNote,
  logActivity,
  getActivity,
  getDonations,
  addDonation,
  removeDonation,
};
