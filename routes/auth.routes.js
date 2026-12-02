/**
 * FILE: routes/auth.routes.js — PAGE 1: Login + multi-factor authentication
 * ACCESS: public pages, but only staff and admin accounts exist (no public sign-up). MFA is required.
 *
 * ROUTES:
 *   GET  /login              → email + password form (views/public/login.ejs)
 *   POST /login              → loginLimiter → check password → /login/mfa (or /login/mfa/setup if not enrolled)
 *   GET  /login/mfa          → enter the 6-digit code from the authenticator app (or a recovery code)
 *   POST /login/mfa          → mfaLimiter → verify code → signIn() → redirect
 *   GET  /login/mfa/setup    → first-time enrollment: QR code + manual key
 *   POST /login/mfa/setup    → mfaLimiter → confirm first code → enable MFA, show recovery codes → signIn()
 *   POST /logout             → signOut(), redirect to /
 *
 * HANDLER: controllers/auth.controller.js
 * MIDDLEWARE: middleware/rateLimit.js (loginLimiter, mfaLimiter), middleware/auth.js (signIn, signOut)
 */

const express = require('express');
const auth = require('../controllers/auth.controller');
const { loginLimiter, mfaLimiter } = require('../middleware/rateLimit');

const router = express.Router();

// Sign-in pages show QR codes, secrets and recovery codes: never let the browser or a proxy cache them.
function noStore(req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

router.get('/login', noStore, auth.showLogin);
router.post('/login', noStore, loginLimiter, auth.login);
router.get('/login/mfa', noStore, auth.showMfa);
router.post('/login/mfa', noStore, mfaLimiter, auth.verifyMfa);
router.get('/login/mfa/setup', noStore, auth.showMfaSetup);
router.post('/login/mfa/setup', noStore, mfaLimiter, auth.confirmMfaSetup);
router.post('/logout', auth.logout);

module.exports = router;
