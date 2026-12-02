/**
 * FILE: routes/info.routes.js — PAGE 3: Transparency (governance + accountability)
 * ACCESS: public
 *
 * ROUTES:
 *   GET /transparency   → one page with two sections:
 *                         - Our businesses: one profile per SRCA business (what it does, people
 *                           employed, start date, progress toward self-sustaining)
 *                         - Accountability: where the money goes, annual reports, governance documents
 *
 *   TODO: GET /transparency/documents/:id → download a published report/governance document
 *
 * HANDLER: controllers/info.controller.js
 * DATA FROM: Page 6 (business profiles + documents edited by staff), Page 10 (business metrics
 *            from approved field entries), Page 7 (consented photos only)
 */

const express = require('express');
const info = require('../controllers/info.controller');

const router = express.Router();

router.get('/', info.showTransparency);

module.exports = router;
