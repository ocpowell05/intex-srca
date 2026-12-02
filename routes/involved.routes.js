/**
 * FILE: routes/involved.routes.js — PAGE 4: Get Involved + University Project Board
 * ACCESS: public (nobody logs in; university teams apply through a public form too)
 *
 * ROUTES (built):
 *   GET  /get-involved                  → needs + inquiry form on one page. ?type=, ?interest= and
 *                                         ?pillar= pre-fill the form (e.g. ?type=university&interest=university_project)
 *   POST /get-involved/inquiry          → inquiryLimiter + spamGuard → find/create CRM contact + save inquiry (Page 5)
 *
 * ROUTES (planned):
 *   GET  /get-involved/projects            → university project board (open problems)
 *   GET  /get-involved/projects/:slug      → problem detail
 *   GET  /get-involved/projects/:slug/apply  → application form (public, no login)
 *   POST /get-involved/projects/:slug/apply  → rate limit + spamGuard → find/create contact → save application
 *                                              → reviewed/scored in Page 5
 *
 * HANDLER: controllers/involved.controller.js
 * MIDDLEWARE: middleware/rateLimit.js, middleware/spamGuard.js (every public POST)
 * SENDS DATA TO: Page 5 (contacts, inquiries, university_applications)
 */

const express = require('express');
const involved = require('../controllers/involved.controller');
const { spamGuard } = require('../middleware/spamGuard');
const { inquiryLimiter } = require('../middleware/rateLimit');

const router = express.Router();

router.get('/', involved.showInvolved);
router.post('/inquiry', inquiryLimiter, spamGuard, involved.submitInquiry);

module.exports = router;
