/**
 * FILE: controllers/account.controller.js — A staff member's own password
 *
 * FUNCTIONS:
 *   showPasswordForm, changePassword
 *
 * TWO MODES:
 *   forced     the account has a temporary password from an admin (users.must_change_password).
 *              middleware/auth.js sends every staff page here until it's done. They already proved
 *              the temporary password and their MFA code to sign in, so the current password isn't asked.
 *   voluntary  "Change password" in the sidebar: the current password is required.
 *
 * After a change, the person's other sessions are ended (this one is kept) and it's logged
 * in user_audit_log.
 *
 * MODELS: user        SERVICES: passwords
 * VIEWS: views/public/account-password.ejs
 */

const bcrypt = require('bcrypt');
const User = require('../models/user.model');
const { checkNewPassword, hash, MIN_LENGTH } = require('../services/passwords.service');

const SITE = 'Solomon Rise & Care Association';
const AFTER = '/admin/crm';

function render(res, req, errors = {}) {
  const forced = Boolean(req.session.user.mustChangePassword);
  res.render('public/account-password', {
    // Same words as the page's h1 (views/public/account-password.ejs).
    title: `${forced ? 'Choose your own password' : 'Change your password'} | ${SITE}`,
    forced,
    errors,
    minLength: MIN_LENGTH,
  });
}

function showPasswordForm(req, res) {
  render(res, req);
}

async function changePassword(req, res) {
  const forced = Boolean(req.session.user.mustChangePassword);
  const read = (name) => (typeof req.body[name] === 'string' ? req.body[name] : '').slice(0, 200);
  const current = read('current_password');
  const password = read('new_password');
  const confirm = read('confirm_password');

  const user = await User.getById(req.session.user.id);
  if (!user || !user.active) return res.redirect(303, '/login');

  const errors = {};
  if (!forced && !(current && await bcrypt.compare(current, user.password_hash))) {
    errors.current_password = 'That isn’t your current password.';
  }
  const problem = checkNewPassword(password, { email: user.email });
  if (problem) errors.new_password = problem;
  else if (await bcrypt.compare(password, user.password_hash)) errors.new_password = 'Choose a password different from your current one.';
  else if (password !== confirm) errors.confirm_password = 'The two passwords don’t match.';
  if (Object.keys(errors).length) return render(res.status(422), req, errors);

  await User.update(user.id, { password_hash: await hash(password), must_change_password: false });
  await User.endSessions(user.id, req.sessionID);
  await User.logChange({ user_id: user.id, actor_id: user.id, action: 'password_changed' });

  req.session.user.mustChangePassword = false;
  req.flash('success', forced ? 'Your password is set. Welcome to the staff workspace.' : 'Your password was changed. Any other devices you were signed in on have been signed out.');
  req.session.save(() => res.redirect(303, AFTER));
}

module.exports = { showPasswordForm, changePassword };
