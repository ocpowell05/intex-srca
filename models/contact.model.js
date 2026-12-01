/**
 * FILE: models/contact.model.js
 *
 * TABLES: contacts, contact_people (additional contacts), contact_notes, contact_activity
 * PURPOSE: CRM records for partners, donors, universities, businesses, and inquiry submitters. Type, status (New, Contacted, In conversation, Partner/Donor, Closed), pillar, owner. Email is the unique match key for repeat submitters.
 * USED BY: Page 4 (created by inquiry form), Page 5 (CRM), services/contactMatcher, services/csvExport
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */

const db = require('../config/db');

const TABLE = 'contacts';

// Pass a transaction (trx) to run inside one; defaults to the shared connection.
function findByEmail(email, trx = db) {
  return trx(TABLE).where({ email }).first();
}

async function create(data, trx = db) {
  const [row] = await trx(TABLE).insert(data).returning('*');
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

module.exports = { findByEmail, create, fillMissing };
