/**
 * FILE: routes/guide.routes.js — Staff tutorial
 * ACCESS: any staff role
 *
 * ROUTES:
 *   GET  /staff/guide       → Getting started: the CRM in depth, then the other staff areas
 *   POST /staff/guide/done  → mark the tutorial finished or dismissed (hides the "New here?" banner)
 *
 * HANDLER: controllers/guide.controller.js
 * MIDDLEWARE: middleware/auth.js ANY_STAFF on the router
 */

const express = require('express');
const guide = require('../controllers/guide.controller');
const { loadNavCounts } = require('../controllers/crm.controller');
const { ANY_STAFF } = require('../middleware/auth');

const router = express.Router();

router.use(ANY_STAFF, loadNavCounts);

router.get('/', guide.showGuide);
router.post('/done', guide.finishGuide);

module.exports = router;
