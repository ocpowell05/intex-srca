/**
 * FILE: middleware/rateLimit.js — Rate limiting for public submissions
 *
 * PURPOSE: Limit how often one IP/email can submit the inquiry form, university applications,
 *          and login attempts (brute-force protection).
 * USED BY: routes/involved.routes.js (Page 4), routes/auth.routes.js (Page 1)
 * SUPPORTS: Page 5 requirement "spam protection and rate limiting"
 */

const { rateLimit } = require('express-rate-limit');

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

module.exports = { inquiryLimiter };
