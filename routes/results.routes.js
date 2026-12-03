/**
 * FILE: routes/results.routes.js — PAGE 10: Result View
 * ACCESS: any staff role can look; editors and admins can force a recalculation
 *
 * ROUTES:
 *   GET  /staff/results              → headline results with as-of dates and source report counts
 *   GET  /staff/results/:id          → drill-down: which approved reports make up this number
 *   POST /staff/results/recalculate  → rebuild every number from approved reports (CAN_EDIT)
 *
 * HANDLER: controllers/results.controller.js
 * SERVICES: services/resultsCalculator.service.js
 * DATA FROM: Page 9 (approved field entries only) | SENDS TO (later): Page 2 (headline results), Page 3
 */

const express = require('express');
const results = require('../controllers/results.controller');
const { loadNavCounts } = require('../controllers/crm.controller');
const { ANY_STAFF, CAN_EDIT } = require('../middleware/auth');

const router = express.Router();

router.use(ANY_STAFF, loadNavCounts);

router.get('/', results.index);
router.post('/recalculate', CAN_EDIT, results.recalculate);
router.get('/:id', results.drillDown);

module.exports = router;
