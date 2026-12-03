/**
 * FILE: controllers/team.controller.js — Team access (admins manage staff accounts)
 *
 * FUNCTIONS:
 *   showTeam                 every account (role, MFA, last sign-in) + recent account changes
 *   showNewPerson, addPerson add an account; its temporary password is shown ONCE on the next page
 *   changeRole               admin | editor | viewer
 *   deactivate, reactivate   accounts are never deleted (CRM history points at them)
 *   resetPassword            new temporary password, shown once; they choose their own at next sign-in
 *   resetMfa                 lost phone: authenticator setup runs again at next sign-in
 *
 * RULES:
 *   - Admins can't change, deactivate or reset their own account here (no locking yourself out);
 *     their own password is changed at /account/password.
 *   - The last active admin can never be demoted or deactivated.
 *   - Every change signs the person out everywhere (User.endSessions), so it takes effect at once,
 *     and is written to user_audit_log.
 *   - Temporary passwords are rendered straight into the response, never put in the session,
 *     flash, logs or email. Only the bcrypt hash is stored.
 *   - Because that page is the response to a POST, refreshing it would send the form again. So the
 *     add and reset-password forms carry a one-time token (issueFormToken): a repeat finds its token
 *     already used, changes nothing, and goes back to Team access with a message, instead of quietly
 *     replacing a password the admin may already have sent, or failing as a duplicate email.
 *
 * MODELS: user        SERVICES: passwords, formatters, formHelpers
 * VIEWS: views/admin/team/list.ejs, form.ejs, credentials.ejs
 */

const crypto = require('crypto');
const db = require('../config/db');
const User = require('../models/user.model');
const { tempPassword, hash } = require('../services/passwords.service');
const fmt = require('../services/formatters');
const { readValues, isOption, isEmail, hasErrors } = require('../services/formHelpers');
const { ROLES } = require('../config/constants');

const TITLE = (page) => `${page} | Solomon Rise & Care Association`;
const BASE = '/admin/team';
const FIELDS = ['name', 'email', 'role'];

const toId = (value) => (/^\d{1,9}$/.test(String(value)) ? Number(value) : null);

// ---------- one-time form tokens (see RULES) ----------

const MAX_FORM_TOKENS = 20; // enough for several open tabs; the oldest drop off

// A fresh token for one page render. Stored in the session; it's not a secret worth protecting.
function issueFormToken(req) {
  const token = crypto.randomBytes(16).toString('hex');
  req.session.teamFormTokens = [...(req.session.teamFormTokens || []), token].slice(-MAX_FORM_TOKENS);
  return token;
}

// True the first time a token comes back; false if it was already used, has expired, or is missing.
function useFormToken(req) {
  const token = typeof req.body.form_token === 'string' ? req.body.form_token : '';
  const tokens = req.session.teamFormTokens || [];
  if (!token || !tokens.includes(token)) return false;
  req.session.teamFormTokens = tokens.filter((t) => t !== token);
  return true;
}

const ACTION_TEXT = {
  created: 'added',
  role_changed: 'changed the role of',
  deactivated: 'deactivated',
  reactivated: 'reactivated',
  password_reset: 'reset the password of',
  mfa_reset: 'reset two-step verification for',
  password_changed: 'changed their password:',
};

// ---------- list ----------

async function showTeam(req, res) {
  const [people, changes] = await Promise.all([User.getAll(), User.getRecentChanges(20)]);
  res.render('admin/team/list', {
    title: TITLE('Team access'),
    activeNav: 'team',
    people,
    changes,
    roles: ROLES,
    actionText: ACTION_TEXT,
    activeAdmins: people.filter((p) => p.active && p.role === 'admin').length,
    formToken: issueFormToken(res.req),
    fmt,
  });
}

// ---------- add a person ----------

function renderForm(res, { values, errors = {} }) {
  res.render('admin/team/form', {
    title: TITLE('Add a person'), activeNav: 'team', values, errors, roles: ROLES, formToken: issueFormToken(res.req),
  });
}

function showNewPerson(req, res) {
  renderForm(res, { values: { name: '', email: '', role: 'editor' } });
}

async function addPerson(req, res) {
  if (!useFormToken(req)) {
    return refuse(req, res, 'That form was already sent, or has expired, so nothing was changed. If the account was created but you didn’t copy its temporary password, find the person below and choose Reset password.');
  }
  const values = readValues(req.body, FIELDS);
  const errors = {};
  if (!values.name) errors.name = 'Enter their name.';
  else if (values.name.length > 100) errors.name = 'Use 100 characters or fewer.';
  if (!values.email) errors.email = 'Enter the email they’ll sign in with.';
  else if (!isEmail(values.email) || values.email.length > 255) errors.email = 'Enter a valid email address, like name@example.com.';
  else if (await User.findByEmail(values.email)) errors.email = 'There’s already an account with this email. Find it in the list to reactivate it or reset its password.';
  if (!isOption(ROLES, values.role)) errors.role = 'Choose a role.';
  if (hasErrors(errors)) return renderForm(res.status(422), { values, errors });

  const password = tempPassword();
  const person = await db.transaction(async (trx) => {
    const row = await User.create({
      name: values.name,
      email: values.email,
      role: values.role,
      password_hash: await hash(password),
      active: true,
      must_change_password: true,
    }, trx);
    await User.logChange({ user_id: row.id, actor_id: req.session.user.id, action: 'created', to_value: row.role }, trx);
    return row;
  });
  showCredentials(res.status(201), person, password, 'created');
}

// The one and only time the temporary password is visible. Rendered directly (not a redirect),
// so it never sits in the session; the /admin no-store header keeps it out of the browser cache.
function showCredentials(res, person, password, reason) {
  res.render('admin/team/credentials', {
    title: TITLE(reason === 'created' ? 'Account created' : 'Password reset'),
    activeNav: 'team',
    person,
    password,
    reason,
    roleLabel: fmt.label(ROLES, person.role),
    signInUrl: `${(process.env.APP_URL || `${res.req.protocol}://${res.req.get('host')}`).replace(/\/$/, '')}/login`,
  });
}

// ---------- changes to an existing account ----------

/**
 * Loads the account named in the URL and applies the rules every change shares.
 * Returns the account, or null after it has already responded.
 */
async function loadTarget(req, res) {
  const id = toId(req.params.id);
  const person = id && await User.getById(id);
  if (!person) {
    res.status(404).render('errors/404', { title: TITLE('Account not found') });
    return null;
  }
  if (person.id === req.session.user.id) {
    req.flash('error', 'You can’t change your own account here. Ask another admin, or use “Change password” in the sidebar.');
    res.redirect(303, BASE);
    return null;
  }
  return person;
}

// Would this change leave the site without an active admin?
async function removesLastAdmin(person) {
  return person.role === 'admin' && person.active && (await User.countOtherActiveAdmins(person.id)) === 0;
}

const done = (req, res, message) => {
  req.flash('success', message);
  res.redirect(303, BASE);
};

const refuse = (req, res, message) => {
  req.flash('error', message);
  res.redirect(303, BASE);
};

async function changeRole(req, res) {
  const person = await loadTarget(req, res);
  if (!person) return;
  const role = typeof req.body.role === 'string' ? req.body.role : '';
  if (!isOption(ROLES, role)) return refuse(req, res, 'Choose a role.');
  if (role === person.role) return done(req, res, `${person.name} is already ${fmt.label(ROLES, role).toLowerCase()}.`);
  if (role !== 'admin' && await removesLastAdmin(person)) return refuse(req, res, `${person.name} is the only active admin. Make someone else an admin first.`);

  await db.transaction(async (trx) => {
    await User.update(person.id, { role }, trx);
    await User.endSessions(person.id, null, trx);
    await User.logChange({ user_id: person.id, actor_id: req.session.user.id, action: 'role_changed', from_value: person.role, to_value: role }, trx);
  });
  done(req, res, `${person.name} is now ${fmt.label(ROLES, role).toLowerCase()}. The change applies the next time they sign in.`);
}

async function deactivate(req, res) {
  const person = await loadTarget(req, res);
  if (!person) return;
  if (!person.active) return done(req, res, `${person.name} is already deactivated.`);
  if (await removesLastAdmin(person)) return refuse(req, res, `${person.name} is the only active admin. Make someone else an admin first.`);

  await db.transaction(async (trx) => {
    await User.update(person.id, { active: false }, trx);
    await User.endSessions(person.id, null, trx);
    await User.logChange({ user_id: person.id, actor_id: req.session.user.id, action: 'deactivated' }, trx);
  });
  done(req, res, `${person.name} was deactivated and signed out. Their history in the CRM is kept.`);
}

async function reactivate(req, res) {
  const person = await loadTarget(req, res);
  if (!person) return;
  if (person.active) return done(req, res, `${person.name} is already active.`);

  await db.transaction(async (trx) => {
    await User.update(person.id, { active: true }, trx);
    await User.logChange({ user_id: person.id, actor_id: req.session.user.id, action: 'reactivated' }, trx);
  });
  done(req, res, `${person.name} can sign in again. Reset their password if they no longer know it.`);
}

async function resetPassword(req, res) {
  const person = await loadTarget(req, res);
  if (!person) return;
  if (!useFormToken(req)) {
    return refuse(req, res, `That reset was already sent, or the page had expired, so ${person.name}’s password wasn’t changed again. If you didn’t copy the temporary password, reset it once more.`);
  }

  const password = tempPassword();
  const updated = await db.transaction(async (trx) => {
    const row = await User.update(person.id, { password_hash: await hash(password), must_change_password: true }, trx);
    await User.endSessions(person.id, null, trx);
    await User.logChange({ user_id: person.id, actor_id: req.session.user.id, action: 'password_reset' }, trx);
    return row;
  });
  showCredentials(res, updated, password, 'reset');
}

async function resetMfa(req, res) {
  const person = await loadTarget(req, res);
  if (!person) return;

  await db.transaction(async (trx) => {
    await User.resetMfa(person.id, trx);
    await User.endSessions(person.id, null, trx);
    await User.logChange({ user_id: person.id, actor_id: req.session.user.id, action: 'mfa_reset' }, trx);
  });
  done(req, res, `Two-step verification was reset for ${person.name}. They’ll scan a new QR code the next time they sign in.`);
}

module.exports = {
  showTeam, showNewPerson, addPerson, changeRole, deactivate, reactivate, resetPassword, resetMfa,
};
