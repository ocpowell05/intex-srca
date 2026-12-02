/**
 * FILE: config/session.js — express-session setup
 *
 * PURPOSE: Sessions are stored in Postgres (user_sessions table, created by the users migration)
 *          so logins survive restarts and work across multiple AWS instances behind the load balancer.
 *
 * SESSION SHAPE (set in controllers/auth.controller.js):
 *   req.session.user       = { id, name, email, role, mustChangePassword }   set ONLY after password + MFA both pass
 *   req.session.mfaPending = { userId, expiresAt }       set after the password step, cleared after MFA
 *   req.session.returnTo   = '/path'                     where requireLogin sent someone from
 *
 * USED BY: index.js
 */

const session = require('express-session');
const PgStore = require('connect-pg-simple')(session);
const knexConfig = require('../knexfile');

const isProd = process.env.NODE_ENV === 'production';

// Production without a real SESSION_SECRET: use a random one so the site stays up and sessions
// can't be forged. Downside: logins reset on every restart and don't carry across servers, so set
// SESSION_SECRET in the Beanstalk environment before login goes live.
let secret = process.env.SESSION_SECRET;
if (!secret || secret === 'change-me') {
  if (isProd) {
    console.warn('WARNING: SESSION_SECRET is not set. Using a random secret; logins will not survive restarts.');
    secret = require('crypto').randomBytes(48).toString('hex');
  } else {
    secret = 'dev-only-secret';
  }
}

module.exports = session({
  name: 'srca.sid',
  secret,
  store: new PgStore({
    conObject: knexConfig[process.env.NODE_ENV || 'development'].connection,
    tableName: 'user_sessions',
  }),
  resave: false,
  saveUninitialized: false, // public visitors get no cookie and no DB row until they log in
  rolling: true,            // each request pushes the expiry back
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,         // HTTPS only in production (app.set('trust proxy', 1) makes this work behind the ALB)
    maxAge: 8 * 60 * 60 * 1000, // 8 hours of inactivity
  },
});
