/**
 * FILE: middleware/rateLimit.js — Rate limiting for public submissions
 *
 * PURPOSE: Limit how often one IP/email can submit the inquiry form, university applications,
 *          and login attempts (brute-force protection).
 * USED BY: routes/involved.routes.js (Page 4), routes/auth.routes.js (Page 1)
 * SUPPORTS: Page 5 requirement "spam protection and rate limiting"
 */

const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

// 5 inquiry submissions per IP per 15 minutes. Instead of a bare 429 text response, the limiter
// flags the request so the controller can re-render the form with a friendly message.
const inquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res, next) => {
    req.rateLimited = true;
    next();
  },
});

// Login: 10 password attempts per IP per 15 minutes. Successful logins don't count, so staff sharing
// an office IP aren't locked out by each other. Same req.rateLimited flag pattern as above.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res, next) => {
    req.rateLimited = true;
    next();
  },
});

// MFA codes: 5 attempts per pending login per 15 minutes. A 6-digit code has 1,000,000 options, so
// this (keyed by account, not IP) is what stops guessing. Falls back to IP if there's no pending login.
const mfaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => {
    const userId = req.session?.mfaPending?.userId;
    return userId ? `mfa-user-${userId}` : ipKeyGenerator(req.ip);
  },
  handler: (req, res, next) => {
    req.rateLimited = true;
    next();
  },
});

module.exports = { inquiryLimiter, loginLimiter, mfaLimiter };
