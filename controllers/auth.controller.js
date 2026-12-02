/**
 * FILE: controllers/auth.controller.js — PAGE 1: Login + multi-factor authentication
 *
 * FUNCTIONS TO BUILD: showLogin, login, showMfa, verifyMfa, showMfaSetup, confirmMfaSetup, logout
 *
 *   login (password step)
 *     - If req.rateLimited → re-render with "Too many attempts, try again in 15 minutes"
 *     - User.findByEmail → bcrypt.compare(password, user.password_hash); reject if !user.active
 *     - Same error message for wrong email and wrong password (don't reveal which accounts exist).
 *       When the email isn't found, still run bcrypt.compare against a dummy hash so timing matches.
 *     - Success → req.session.mfaPending = { userId, expiresAt: Date.now() + 5 min }
 *                 → /login/mfa, or /login/mfa/setup if !user.mfa_enabled
 *
 *   verifyMfa (code step)
 *     - Require a non-expired req.session.mfaPending, else back to /login
 *     - otplib verify({ token, secret: secretBox.decrypt(user.mfa_secret) }), allow ±1 step of clock drift
 *     - Or accept an unused recovery code: bcrypt.compare against mfa_recovery_codes, then set used_at
 *     - Success → User.recordLogin → signIn(req, user) (regenerates the session) → redirect by role
 *
 *   showMfaSetup / confirmMfaSetup (first login)
 *     - otplib generateSecret() → store secretBox.encrypt(secret) on the user (mfa_enabled stays false)
 *     - otplib generateURI({ issuer: 'SRCA', label: user.email, secret }) → qrcode.toDataURL() for the page
 *     - On the first valid code: mfa_enabled = true, mfa_enrolled_at = now, create ~10 recovery codes
 *       (show once, store bcrypt hashes), then signIn()
 *
 *   logout → signOut(req, res) → redirect('/')
 *
 *   Only staff and admin accounts exist (role CHECK in the users table); there is no public sign-up.
 *   The public browses Pages 2–4 without logging in. MFA is required: an account with
 *   mfa_enabled = false goes to /login/mfa/setup after the password step, every time, until enrolled.
 *
 * MODELS: user.model.js
 * SERVICES: secretBox.service.js
 * PACKAGES: bcrypt, otplib, qrcode
 * VIEWS: views/public/login.ejs (+ MFA code and setup views)
 */
