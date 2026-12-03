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
 *   GET /stories/:slug    → one published, consented success story with its photos
 *   GET /stories/photos/:id → a story photo file, only while its story is public and its consent is valid
 *   GET /site-photos/:id  → a photo staff put on a page (Home, About; Page 6), only while it is on the page's
 *                           published version and its consent is valid
 *
 * HANDLER: controllers/home.controller.js
 * DATA FROM: Page 6 (published content), Page 7 (consented media only), Page 10 (headline results),
 *            Page 9 (approved field entries for the map)
 */

const express = require('express');
const home = require('../controllers/home.controller');

const router = express.Router();

router.get('/', home.showHome);
router.get('/stories/photos/:id', home.sendStoryPhoto);
router.get('/stories/:slug', home.showStory);
router.get('/site-photos/:id', home.sendSitePhoto);

module.exports = router;
