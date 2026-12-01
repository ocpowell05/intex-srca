/**
 * FILE: routes/review.routes.js — PAGE 9: Record Conflict Handler + Review Before Publishing
 * ACCESS: staff, admin
 *
 * ROUTES:
 *   GET  /staff/review                  → queue: pending entries + open conflicts
 *   GET  /staff/review/:id              → entry detail (data, photos, consent status, GPS on map)
 *   POST /staff/review/:id/approve      → approve → feeds Page 10 results, Page 2 pillars + map
 *   POST /staff/review/:id/reject       → reject with reason
 *   POST /staff/review/:id/edit         → correct entry before approving
 *   GET  /staff/review/conflicts/:id    → side-by-side compare of both versions
 *   POST /staff/review/conflicts/:id/resolve → keep A, keep B, or merge field-by-field
 *
 * HANDLER: controllers/review.controller.js
 * SERVICES: services/conflict.service.js, services/resultsCalculator.service.js (recalc on approve)
 * DATA FROM: Page 8 (sync) | SENDS TO: Page 10, Page 2, Page 3
 */
