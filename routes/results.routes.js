/**
 * FILE: routes/results.routes.js — PAGE 10: Result View
 * ACCESS: staff, admin
 *
 * ROUTES:
 *   GET  /staff/results              → headline results with as-of dates and source entry counts
 *   GET  /staff/results/:metric      → drill-down: which approved entries make up this number
 *   POST /staff/results/recalculate  → force recalculation from approved entries
 *
 * HANDLER: controllers/results.controller.js
 * SERVICES: services/resultsCalculator.service.js
 * DATA FROM: Page 9 (approved field entries only) | SENDS TO: Page 2 (headline results), Page 3
 */
