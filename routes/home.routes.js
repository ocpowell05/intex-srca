/**
 * FILE: routes/home.routes.js — PAGE 2: Home
 * ACCESS: public
 *
 * ROUTES:
 *   GET /                 → mission, pillars, headline results, photos/video, history,
 *                           board & leadership, legal status, partners
 *   GET /pillars/:slug    → one page per pillar: goals, projects, photos, success stories, results
 *   GET /map              → Solomon Islands impact map page
 *   GET /map/data.json    → JSON of approved project/business locations for public/js/map.js
 *
 * HANDLER: controllers/home.controller.js
 * DATA FROM: Page 6 (published content), Page 7 (consented media only), Page 10 (headline results),
 *            Page 9 (approved field entries for the map)
 */

const express = require('express');
const home = require('../controllers/home.controller');

const router = express.Router();

router.get('/', home.showHome);

module.exports = router;
