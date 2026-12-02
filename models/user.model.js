/**
 * FILE: models/user.model.js
 *
 * TABLES: users (id, name, email, password_hash, role: admin|editor|viewer, active, mfa_enabled,
 *         mfa_secret, mfa_enrolled_at, must_change_password, last_login_at, created_at, updated_at),
 *         mfa_recovery_codes, user_audit_log, user_sessions (only to end someone's sessions)
 * PURPOSE: Staff login accounts (the public never logs in). Active admins and editors are also
 *          the 'owners' that can be assigned to CRM records.
 * USED BY: Page 1 (login + MFA), Page 5 (owner assignment, email notices), Team access
 *          (controllers/team.controller.js, controllers/account.controller.js), middleware/auth.js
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

// --- Team access (controllers/team.controller.js) ---

// Every account for the Team access page: active first, then by name. Never returns secrets.
function getAll(trx = db) {
  return trx(TABLE)
    .select('id', 'name', 'email', 'role', 'active', 'mfa_enabled', 'must_change_password', 'last_login_at', 'created_at')
    .orderBy([{ column: 'active', order: 'desc' }, 'name']);
}

// Active admins other than `exceptId`, so nobody can remove the last way into the site.
async function countOtherActiveAdmins(exceptId, trx = db) {
  const [{ count }] = await trx(TABLE).where({ role: 'admin', active: true }).whereNot({ id: exceptId }).count({ count: '*' });
  return Number(count);
}

/**
 * Sign the person out everywhere, so a role change, deactivation or reset takes effect at once
 * instead of when their session expires. Pass keepSid to leave one session (the current one) alone.
 */
function endSessions(userId, keepSid = null, trx = db) {
  const query = trx('user_sessions').whereRaw("(sess::jsonb -> 'user' ->> 'id') = ?", [String(userId)]);
  if (keepSid) query.whereNot({ sid: keepSid });
  return query.del();
}

// Lost phone: the next sign-in walks them through authenticator setup again.
async function resetMfa(userId, trx = db) {
  await trx(CODES).where({ user_id: userId }).del();
  return update(userId, { mfa_enabled: false, mfa_secret: null, mfa_enrolled_at: null }, trx);
}

/**
 * @param {object} entry { user_id, actor_id, action, from_value?, to_value? }
 *   action: created | role_changed | deactivated | reactivated | password_reset | mfa_reset | password_changed
 */
function logChange(entry, trx = db) {
  return trx('user_audit_log').insert(entry);
}

function getRecentChanges(limit = 25, trx = db) {
  return trx('user_audit_log as l')
    .leftJoin('users as u', 'u.id', 'l.user_id')
    .leftJoin('users as a', 'a.id', 'l.actor_id')
    .select('l.*', 'u.name as user_name', 'a.name as actor_name')
    .orderBy('l.created_at', 'desc')
    .limit(limit);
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
  getAll,
  countOtherActiveAdmins,
  endSessions,
  resetMfa,
  logChange,
  getRecentChanges,
};
