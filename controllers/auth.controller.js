/**
 * FILE: controllers/auth.controller.js — PAGE 1: Login + multi-factor authentication
 *
 * FUNCTIONS: showLogin, login, showMfa, verifyMfa, showMfaSetup, confirmMfaSetup, logout
 *
 * FLOW (only staff and admin accounts exist; the public never logs in):
 *   1. POST /login checks email + password. On success the user is NOT logged in yet:
 *      req.session.mfaPending = { userId, expiresAt } (5 minutes), then
 *      → /login/mfa, or /login/mfa/setup if the account hasn't enrolled (enrollment is forced).
 *   2a. POST /login/mfa accepts a 6-digit authenticator code (±1 step of clock drift)
 *       or an unused recovery code → signIn() → redirect.
 *   2b. POST /login/mfa/setup confirms the first code from a freshly scanned QR code, turns MFA on,
 *       creates 10 recovery codes (shown once, stored as bcrypt hashes) → signIn().
 *
 * SECURITY NOTES:
 *   - Same message for an unknown email, a wrong password and a disabled account; an unknown email
 *     still runs bcrypt against a dummy hash so response times match.
 *   - Failed attempts respond 401 so the rate limiters count them (they skip responses under 400).
 *   - The TOTP secret is stored encrypted (services/secretBox.service.js).
 *   - signIn() regenerates the session ID, which also clears mfaPending.
 *
 * MODELS: user.model.js
 * SERVICES: secretBox.service.js
 * PACKAGES: bcrypt, otplib, qrcode
 * VIEWS: views/public/login.ejs, login-mfa.ejs, login-mfa-setup.ejs, login-recovery-codes.ejs
 */

const crypto = require('crypto');
const bcrypt = require('bcrypt');
const otp = require('otplib');
const QRCode = require('qrcode');
const db = require('../config/db');
const User = require('../models/user.model');
const secretBox = require('../services/secretBox.service');
const { signIn, signOut, CHANGE_PASSWORD_PATH } = require('../middleware/auth');

const PENDING_MS = 5 * 60 * 1000;
const RECOVERY_CODE_COUNT = 10;
const TITLE = 'Admin and Staff sign-in | Solomon Rise & Care Association';
const RATE_LIMITED = 'Too many attempts. Please wait 15 minutes and try again.';
const BAD_LOGIN = 'That email and password combination is not correct.';
const BAD_CODE = "That code didn't work. Check your authenticator app and try again.";
const EXPIRED = 'Your sign-in timed out. Please enter your email and password again.';

// Same cost as real password hashes (db/seeds/01_admin_user.js) so timing matches.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

// Where to go after signing in. TODO: send staff to /staff/review and admins to /admin/crm once
// those routers are mounted in index.js; until then they would 404.
function destinationFor(returnTo, user) {
  // Accounts created with a temporary password choose their own before going anywhere else.
  if (user?.must_change_password) return CHANGE_PASSWORD_PATH;
  // Only same-site paths (blocks "//evil.com" and absolute URLs).
  if (typeof returnTo === 'string' && /^\/(?!\/)/.test(returnTo)) return returnTo;
  return '/';
}

function render(res, view, locals = {}) {
  res.render(`public/${view}`, { title: TITLE, error: null, ...locals });
}

// Returns the pending user's id, or null (and clears it) if there is none or it expired.
function pendingUserId(req) {
  const pending = req.session?.mfaPending;
  if (!pending) return null;
  if (Date.now() > pending.expiresAt) {
    delete req.session.mfaPending;
    return null;
  }
  return pending.userId;
}

// Loads the user behind a pending login, or redirects to /login and returns null.
async function loadPendingUser(req, res) {
  const userId = pendingUserId(req);
  const user = userId && (await User.getById(userId));
  if (!user || !user.active) {
    if (req.session) delete req.session.mfaPending;
    if (userId) req.flash('error', EXPIRED);
    res.redirect(303, '/login');
    return null;
  }
  return user;
}

// Codes look like "k7m2p-x9q4r": easy to read aloud, no 0/o or 1/l mix-ups.
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
function newRecoveryCode() {
  const chars = Array.from({ length: 10 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]);
  return `${chars.slice(0, 5).join('')}-${chars.slice(5).join('')}`;
}
const normalizeRecoveryCode = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const normalizeTotp = (s) => String(s || '').replace(/\s+/g, '');

async function totpValid(secret, token) {
  if (!/^\d{6}$/.test(token)) return false;
  const result = await otp.verify({ secret, token, epochTolerance: 30 });
  return result.valid;
}

async function useRecoveryCode(userId, input) {
  const code = normalizeRecoveryCode(input);
  if (code.length !== 10) return false;
  const rows = await User.getUnusedRecoveryCodes(userId);
  for (const row of rows) {
    // eslint-disable-next-line no-await-in-loop
    if (await bcrypt.compare(code, row.code_hash)) return User.markRecoveryCodeUsed(row.id);
  }
  return false;
}

async function setupPageLocals(user) {
  const secret = secretBox.decrypt(user.mfa_secret);
  const uri = otp.generateURI({ issuer: 'SRCA', label: user.email, secret });
  return {
    qrDataUrl: await QRCode.toDataURL(uri, { margin: 1, width: 220 }),
    // Grouped in fours so it's easier to type into an app by hand.
    manualKey: secret.match(/.{1,4}/g).join(' '),
  };
}

// GET /login
function showLogin(req, res) {
  if (req.session?.user) {
    return res.redirect(destinationFor(null, { must_change_password: req.session.user.mustChangePassword }));
  }
  render(res, 'login', { email: '' });
}

// POST /login (after loginLimiter)
async function login(req, res) {
  const email = String(req.body.email || '').trim().slice(0, 254);
  const password = String(req.body.password || '').slice(0, 200);

  if (req.rateLimited) return render(res.status(429), 'login', { email, error: RATE_LIMITED });
  if (!email || !password) {
    return render(res.status(401), 'login', { email, error: 'Enter your email and password.' });
  }

  const user = await User.findByEmail(email);
  const passwordOk = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !passwordOk || !user.active) {
    return render(res.status(401), 'login', { email, error: BAD_LOGIN });
  }

  req.session.mfaPending = { userId: user.id, expiresAt: Date.now() + PENDING_MS };
  res.redirect(303, user.mfa_enabled ? '/login/mfa' : '/login/mfa/setup');
}

// GET /login/mfa
async function showMfa(req, res) {
  const user = await loadPendingUser(req, res);
  if (!user) return;
  if (!user.mfa_enabled) return res.redirect(303, '/login/mfa/setup');
  render(res, 'login-mfa');
}

// POST /login/mfa (after mfaLimiter)
async function verifyMfa(req, res) {
  const user = await loadPendingUser(req, res);
  if (!user) return;
  if (!user.mfa_enabled) return res.redirect(303, '/login/mfa/setup');
  if (req.rateLimited) return render(res.status(429), 'login-mfa', { error: RATE_LIMITED });

  const input = String(req.body.code || '').slice(0, 40);
  const token = normalizeTotp(input);
  const ok = /^\d{6}$/.test(token)
    ? await totpValid(secretBox.decrypt(user.mfa_secret), token)
    : await useRecoveryCode(user.id, input);
  if (!ok) return render(res.status(401), 'login-mfa', { error: BAD_CODE });

  await User.recordLogin(user.id);
  const returnTo = await signIn(req, user);
  res.redirect(303, destinationFor(returnTo, user));
}

// GET /login/mfa/setup — first sign-in only. Reuses a secret that was already generated but not
// yet confirmed, so refreshing the page doesn't break a QR code the user already scanned.
async function showMfaSetup(req, res) {
  let user = await loadPendingUser(req, res);
  if (!user) return;
  if (user.mfa_enabled) return res.redirect(303, '/login/mfa'); // enrolled accounts can't re-enroll here
  if (!user.mfa_secret) {
    user = await User.update(user.id, { mfa_secret: secretBox.encrypt(otp.generateSecret()) });
  }
  render(res, 'login-mfa-setup', await setupPageLocals(user));
}

// POST /login/mfa/setup (after mfaLimiter)
async function confirmMfaSetup(req, res) {
  const user = await loadPendingUser(req, res);
  if (!user) return;
  if (user.mfa_enabled) return res.redirect(303, '/login/mfa');
  if (!user.mfa_secret) return res.redirect(303, '/login/mfa/setup');

  if (req.rateLimited) {
    return render(res.status(429), 'login-mfa-setup', { ...(await setupPageLocals(user)), error: RATE_LIMITED });
  }
  const token = normalizeTotp(req.body.code).slice(0, 20);
  if (!(await totpValid(secretBox.decrypt(user.mfa_secret), token))) {
    return render(res.status(401), 'login-mfa-setup', { ...(await setupPageLocals(user)), error: BAD_CODE });
  }

  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
  const hashes = await Promise.all(codes.map((c) => bcrypt.hash(normalizeRecoveryCode(c), 10)));
  await db.transaction(async (trx) => {
    await User.update(user.id, { mfa_enabled: true, mfa_enrolled_at: trx.fn.now() }, trx);
    await User.replaceRecoveryCodes(user.id, hashes, trx);
    await User.recordLogin(user.id, trx);
  });

  const returnTo = await signIn(req, user);
  res.locals.user = req.session.user; // attachUser ran before sign-in; show the logged-in nav
  // Rendered directly (not redirected) so the codes are never stored anywhere in plain text.
  render(res, 'login-recovery-codes', { codes, next: destinationFor(returnTo, user) });
}

// POST /logout
async function logout(req, res) {
  await signOut(req, res);
  res.redirect(303, '/');
}

module.exports = { showLogin, login, showMfa, verifyMfa, showMfaSetup, confirmMfaSetup, logout };
