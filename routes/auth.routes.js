/**
 * FILE: routes/auth.routes.js — PAGE 1: Login + multi-factor authentication
 * ACCESS: public pages, but only staff and admin accounts exist (no public sign-up). MFA is required.
 *
 * ROUTES:
 *   GET  /login              → show login form (views/public/login.ejs)
 *   POST /login              → loginLimiter → check email + password. On success, DON'T log in yet:
 *                                set req.session.mfaPending and redirect to /login/mfa
 *                                (or /login/mfa/setup if the account hasn't enrolled in MFA yet; enrollment is forced)
 *   GET  /login/mfa          → enter the 6-digit code from the authenticator app (or a recovery code)
 *   POST /login/mfa          → mfaLimiter → verify code → signIn() → redirect by role (or returnTo):
 *                                staff → /field or /staff/review | admin → /admin/crm
 *   GET  /login/mfa/setup    → first-time enrollment: show QR code + manual key
 *   POST /login/mfa/setup    → mfaLimiter → confirm first code → enable MFA, show recovery codes → signIn()
 *   POST /logout             → signOut(), redirect to /
 *
 * HANDLER: controllers/auth.controller.js
 * MIDDLEWARE: middleware/rateLimit.js (loginLimiter, mfaLimiter), middleware/auth.js (signIn, signOut)
 *
 * TODO: mount in index.js — app.use('/', require('./routes/auth.routes'))
 */
