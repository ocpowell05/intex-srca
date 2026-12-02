/**
 * FILE: models/user.model.js
 *
 * TABLES: users (id, name, email, password_hash, role: admin|editor|viewer, active, mfa_enabled,
 *         mfa_secret, mfa_enrolled_at, last_login_at, created_at, updated_at), mfa_recovery_codes
 * PURPOSE: Staff login accounts (the public never logs in). Active admins and editors are also
 *          the 'owners' that can be assigned to CRM records.
 * USED BY: Page 1 (login + MFA), Page 5 (owner assignment, email notices), middleware/auth.js
 *
 * All queries use the shared Knex instance from config/db.js.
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

// People who can own a CRM record: active admins and editors (viewers can't act on a record).
function getAssignable(trx = db) {
  return trx(TABLE)
    .select('id', 'name', 'email', 'role')
    .where({ active: true })
    .whereIn('role', ['admin', 'editor'])
    .orderBy('name');
}

// Who hears about a new inquiry that has no owner yet.
function getAdmins(trx = db) {
  return trx(TABLE).select('id', 'name', 'email').where({ active: true, role: 'admin' });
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

// --- MFA recovery codes (stored as bcrypt hashes; each one works once) ---

const CODES = 'mfa_recovery_codes';

// Replaces any old codes, so a user only ever has one valid set.
async function replaceRecoveryCodes(userId, codeHashes, trx = db) {
  await trx(CODES).where({ user_id: userId }).del();
  await trx(CODES).insert(codeHashes.map((code_hash) => ({ user_id: userId, code_hash })));
}

function getUnusedRecoveryCodes(userId, trx = db) {
  return trx(CODES).where({ user_id: userId }).whereNull('used_at').select('id', 'code_hash');
}

// Returns true only if this call is the one that used the code (guards against two requests racing).
async function markRecoveryCodeUsed(codeId, trx = db) {
  const count = await trx(CODES).where({ id: codeId }).whereNull('used_at').update({ used_at: trx.fn.now() });
  return count === 1;
}

module.exports = {
  findByEmail,
  getById,
  getAssignable,
  getAdmins,
  create,
  update,
  recordLogin,
  replaceRecoveryCodes,
  getUnusedRecoveryCodes,
  markRecoveryCodeUsed,
};
