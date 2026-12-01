/**
 * FILE: routes/auth.routes.js — PAGE 1: Login
 * ACCESS: public
 *
 * ROUTES:
 *   GET  /login    → show login form (views/public/login.ejs)
 *   POST /login    → authenticate (rate limited), set session, redirect by role:
 *                      user → /my-applications | staff → /field or /staff/review | admin → /admin/crm
 *   POST /logout   → destroy session, redirect to /
 *
 * HANDLER: controllers/auth.controller.js
 * MIDDLEWARE: middleware/rateLimit.js
 */
