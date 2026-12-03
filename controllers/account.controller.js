/**
 * FILE: controllers/account.controller.js — Change your own password
 *
 * FUNCTIONS: showPassword, changePassword
 *
 * Every signed-in staff or admin user can change their password here. Accounts an admin created
 * on the Team accounts page (/admin/users) are sent here right after their first sign-in, and
 * middleware/auth.js keeps them here until they replace the temporary password.
 *
 * SECURITY NOTES:
 *   - The current password is required, so a session left open on a shared computer can't be
 *     used to lock the owner out.
 *   - The session ID is regenerated afterwards (signIn), and every OTHER session of this user is
 *     ended, so anyone who saw the old password is signed out.
 *   - Wrong current password answers 401, so the login rate limiter counts it.
 *
 * MODELS: user.model.js   SERVICES: password.service.js
 * VIEWS: views/public/account-password.ejs
 */

const bcrypt = require('bcrypt');
const db = require('../config/db');
const User = require('../models/user.model');
const passwords = require('../services/password.service');
const { signIn } = require('../middleware/auth');

const TITLE = 'Change your password | Solomon Rise & Care Association';

function render(res, locals = {}) {
  const forced = Boolean(res.locals.user?.mustChangePassword);
  res.render('public/account-password', {
    title: TITLE, error: null, forced, minLength: passwords.MIN_LENGTH, ...locals,
  });
}

// GET /account/password
function showPassword(req, res) {
  render(res);
}

// POST /account/password (after loginLimiter)
async function changePassword(req, res) {
  if (req.rateLimited) return render(res.status(429), { error: 'Too many attempts. Please wait 15 minutes and try again.' });

  const current = String(req.body.current_password || '').slice(0, passwords.MAX_LENGTH + 1);
  const next = String(req.body.new_password || '').slice(0, passwords.MAX_LENGTH + 1);
  const confirm = String(req.body.confirm_password || '').slice(0, passwords.MAX_LENGTH + 1);

  const user = await User.getById(req.session.user.id);
  if (!user || !user.active) {
    req.session.destroy(() => res.redirect(303, '/login'));
    return;
  }
  if (!(await bcrypt.compare(current, user.password_hash))) {
    return render(res.status(401), { error: 'Your current password is not correct.' });
  }
  const problem = passwords.problemWith(next, { email: user.email });
  if (problem) return render(res.status(400), { error: problem });
  if (next !== confirm) return render(res.status(400), { error: "The new passwords don't match." });
  if (await bcrypt.compare(next, user.password_hash)) {
    return render(res.status(400), { error: 'Choose a password that is different from your current one.' });
  }

  const updated = await User.update(user.id, {
    password_hash: await passwords.hash(next),
    must_change_password: false,
  });
  // Sign out this user's other sessions (connect-pg-simple stores the session as JSON).
  await db('user_sessions')
    .whereRaw("(sess -> 'user' ->> 'id')::int = ?", [user.id])
    .whereNot('sid', req.sessionID)
    .del();

  await signIn(req, updated);
  req.flash('success', 'Your password has been changed.');
  res.redirect(303, '/');
}

module.exports = { showPassword, changePassword };
