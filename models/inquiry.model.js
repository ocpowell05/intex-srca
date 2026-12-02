/**
 * FILE: models/inquiry.model.js
 *
 * TABLES: inquiries (contact_id, type, interest, pillar_key, message, submitted_at, first_response_at,
 *         responded_by, stale_flag, stale_flagged_at, stale_notified_at)
 * PURPOSE: Every inquiry form submission. first_response_at drives the 5-business-day stale flag.
 * USED BY: Page 4 (submit), Page 5 (CRM), services/staleInquiry.job
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */

const db = require('../config/db');

const TABLE = 'inquiries';

async function create(data, trx = db) {
  const [row] = await trx(TABLE).insert(data).returning('*');
  return row;
}

module.exports = { create };
