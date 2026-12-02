/**
 * FILE: models/user.model.js
 *
 * TABLES: users (id, name, email, password_hash, role: user|staff|admin, active, mfa_enabled,
 *         mfa_secret, mfa_enrolled_at, last_login_at, created_at, updated_at), mfa_recovery_codes
 * PURPOSE: Accounts and roles. Staff/admin accounts are also the 'owners' assigned to CRM records.
 * USED BY: Page 1 (login + MFA), Page 4 (/my-applications), Page 5 (owner assignment), middleware/auth.js
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */

const db = require('../config/db');

const TABLE = 'users';

// Emails are stored lowercased; always look them up the same way.
function findByEmail(email, trx = db) {
  return trx(TABLE).where({ email: String(email).trim().toLowerCase() }).first();
}

function getById(id, trx = db) {
  return trx(TABLE).where({ id }).first();
}

async function create(data, trx = db) {
  const [row] = await trx(TABLE)
    .insert({ ...data, email: String(data.email).trim().toLowerCase() })
    .returning('*');
  return row;
}

async function update(id, data, trx = db) {
  const [row] = await trx(TABLE).where({ id }).update({ ...data, updated_at: trx.fn.now() }).returning('*');
  return row;
}

function recordLogin(id, trx = db) {
  return trx(TABLE).where({ id }).update({ last_login_at: trx.fn.now() });
}

module.exports = { findByEmail, getById, create, update, recordLogin };
