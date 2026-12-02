/**
 * FILE: models/contact.model.js
 *
 * TABLES: contacts, contact_people (additional contacts), contact_notes, contact_activity
 * PURPOSE: CRM records for partners, donors, universities, businesses, and inquiry submitters.
 *          type / status come from config/constants.js (CONTACT_TYPES, CONTACT_STATUSES), pillar_key → pillars,
 *          owner_id → users. Email is the unique match key for repeat submitters, and this model
 *          always stores and looks it up lowercased (same as user.model.js).
 * USED BY: Page 4 (created by inquiry form), Page 5 (CRM), services/contactMatcher, services/csvExport
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */

const db = require('../config/db');

const TABLE = 'contacts';

const normalizeEmail = (email) => (email ? String(email).trim().toLowerCase() : null);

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

module.exports = { normalizeEmail, findByEmail, create, fillMissing };
