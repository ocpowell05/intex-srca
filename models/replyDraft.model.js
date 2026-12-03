/**
 * FILE: models/replyDraft.model.js
 *
 * TABLES: reply_drafts (contact_id, inquiry_id, source 'ai'|'template', model, draft_subject, draft_body,
 *         created_by, sent_to, sent_subject, sent_body, sent_by, sent_at, discarded_at)
 * PURPOSE: First replies to inquiries. The draft text is kept as written (by the AI or the template) and the
 *          text staff actually sent is stored beside it, so the two can be compared later.
 * USED BY: controllers/crm.controller.js (contact page: draft, send, discard)
 *
 * All queries use the shared Knex instance from config/db.js. Pass a transaction (trx) to run inside one.
 */

const db = require('../config/db');

async function create(data, trx = db) {
  const [row] = await trx('reply_drafts').insert(data).returning('*');
  return row;
}

function getById(contactId, draftId, trx = db) {
  return trx('reply_drafts').where({ id: draftId, contact_id: contactId }).first();
}

/** Open (not sent, not discarded) drafts and sent replies for a contact's inquiries, keyed by inquiry id. */
async function getForContact(contactId, trx = db) {
  const rows = await trx('reply_drafts as r')
    .leftJoin('users as cu', 'cu.id', 'r.created_by')
    .leftJoin('users as su', 'su.id', 'r.sent_by')
    .select('r.*', 'cu.name as created_by_name', 'su.name as sent_by_name')
    .where('r.contact_id', contactId).whereNull('r.discarded_at')
    .orderBy('r.created_at', 'desc');
  const open = new Map();
  const sent = new Map();
  for (const r of rows) {
    const target = r.sent_at ? sent : open;
    if (!target.has(r.inquiry_id)) target.set(r.inquiry_id, r); // newest first
  }
  return { open, sent };
}

/** Mark sent. Returns null if it was already sent or discarded (e.g. a double click). */
async function markSent(draftId, data, trx = db) {
  const [row] = await trx('reply_drafts').where({ id: draftId }).whereNull('sent_at').whereNull('discarded_at')
    .update({ ...data, sent_at: trx.fn.now() }).returning('*');
  return row || null;
}

function discard(contactId, draftId, trx = db) {
  return trx('reply_drafts').where({ id: draftId, contact_id: contactId }).whereNull('sent_at')
    .update({ discarded_at: trx.fn.now() });
}

module.exports = { create, getById, getForContact, markSent, discard };
