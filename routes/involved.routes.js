/**
 * FILE: routes/involved.routes.js — PAGE 4: Get Involved + University Project Board
 * ACCESS: public (applying to a project requires a 'user' account)
 *
 * ROUTES:
 *   GET  /get-involved                  → choose a path
 *   GET  /get-involved/donors           → donor path       → ends at inquiry form (type=donor)
 *   GET  /get-involved/universities     → university path  → ends at inquiry form (type=university)
 *   GET  /get-involved/businesses       → business path    → ends at inquiry form (type=business)
 *   GET  /get-involved/inquiry?type=... → inquiry form with type pre-filled
 *   POST /get-involved/inquiry          → spamGuard + rateLimit → create/match CRM contact (Page 5)
 *   GET  /get-involved/projects         → university project board (open problems)
 *   GET  /get-involved/projects/:id     → problem detail
 *   GET  /get-involved/projects/:id/apply  (user) → application form
 *   POST /get-involved/projects/:id/apply  (user) → submit application → reviewed/scored in Page 5
 *
 * HANDLER: controllers/involved.controller.js
 * MIDDLEWARE: middleware/spamGuard.js, middleware/rateLimit.js, middleware/auth.js (apply only)
 * SENDS DATA TO: Page 5 (inquiries, contacts, applications)
 */

const express = require('express');
const involved = require('../controllers/involved.controller');
const { spamGuard } = require('../middleware/spamGuard');
const { inquiryLimiter } = require('../middleware/rateLimit');

const router = express.Router();

router.get('/', involved.showInvolved);
router.post('/inquiry', inquiryLimiter, spamGuard, involved.submitInquiry);

module.exports = router;
