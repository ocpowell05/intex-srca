/**
 * FILE: routes/privacy.routes.js — Privacy policy
 * ACCESS: public
 *
 * ROUTES:
 *   GET /privacy   → privacy policy (linked from the footer)
 *
 * HANDLER: controllers/privacy.controller.js
 */

const express = require('express');
const privacy = require('../controllers/privacy.controller');

const router = express.Router();

router.get('/', privacy.showPrivacy);

module.exports = router;
