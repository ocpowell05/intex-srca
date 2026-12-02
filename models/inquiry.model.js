/**
 * FILE: models/inquiry.model.js
 *
 * TABLES: inquiries (contact_id, type, interest, pillar_key, message, submitted_at, first_response_at,
 *         responded_by, stale_flag, stale_flagged_at, stale_notified_at)
 * PURPOSE: Every inquiry form submission. first_response_at drives the 5-business-day stale flag.
 * USED BY: Page 4 (submit), Page 5 (CRM), services/staleInquiry.job
 *
 * All queries use the shared Knex instance from config/db.js.
 */

const db = require('../config/db');

const TABLE = 'inquiries';

async function create(data, trx = db) {
  const [row] = await trx(TABLE).insert(data).returning('*');
  return row;
}

function getByContact(contactId, trx = db) {
  return trx('inquiries as i')
    .leftJoin('users as u', 'u.id', 'i.responded_by')
    .select('i.*', 'u.name as responded_by_name')
    .where('i.contact_id', contactId)
    .orderBy('i.submitted_at', 'desc');
}

/**
 * Record a staff response on one inquiry (inquiryId) or on every unanswered inquiry for the contact.
 * Inquiries that already have a response keep their first one. Returns the rows that changed.
 */
function markResponded(contactId, userId, inquiryId = null, trx = db) {
  const query = trx(TABLE).where({ contact_id: contactId }).whereNull('first_response_at');
  if (inquiryId) query.andWhere({ id: inquiryId });
  return query.update({ first_response_at: trx.fn.now(), responded_by: userId }).returning('*');
}

async function remove(contactId, inquiryId, trx = db) {
  const [row] = await trx(TABLE).where({ id: inquiryId, contact_id: contactId }).del().returning('*');
  return row;
}

// Unanswered inquiries that aren't flagged yet and were sent before `before` (the stale job narrows further).
function getUnansweredUnflagged(before, trx = db) {
  return trx(TABLE)
    .select('id', 'contact_id', 'submitted_at')
    .whereNull('first_response_at')
    .where('stale_flag', false)
    .where('submitted_at', '<', before);
}

function flagStale(ids, trx = db) {
  if (ids.length === 0) return Promise.resolve([]);
  return trx(TABLE)
    .whereIn('id', ids)
    .whereNull('first_response_at')
    .update({ stale_flag: true, stale_flagged_at: trx.fn.now() })
    .returning(['id', 'contact_id']);
}

/**
 * Claim flagged, still-unanswered inquiries that nobody has been emailed about yet. The update
 * marks them as notified in the same statement, so two app servers running the job never both
 * send the reminder.
 */
function claimForReminder(trx = db) {
  return trx(TABLE)
    .whereNull('first_response_at')
    .where('stale_flag', true)
    .whereNull('stale_notified_at')
    .update({ stale_notified_at: trx.fn.now() })
    .returning(['id', 'contact_id', 'interest', 'submitted_at']);
}

module.exports = { create, getByContact, markResponded, remove, getUnansweredUnflagged, flagStale, claimForReminder };
