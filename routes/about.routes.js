/**
 * FILE: routes/about.routes.js — About SRCA
 * ACCESS: public
 *
 * ROUTES:
 *   GET /about   → founders, what we do, values, how we work, our team
 *
 * HANDLER: controllers/about.controller.js
 */

const express = require('express');
const about = require('../controllers/about.controller');

const router = express.Router();

router.get('/', about.showAbout);

module.exports = router;
