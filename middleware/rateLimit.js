/**
 * FILE: middleware/rateLimit.js — Rate limiting for public submissions
 *
 * PURPOSE: Limit how often one IP/email can submit the inquiry form, university applications,
 *          and login attempts (brute-force protection).
 * USED BY: routes/involved.routes.js (Page 4), routes/auth.routes.js (Page 1)
 * SUPPORTS: Page 5 requirement "spam protection and rate limiting"
 */
