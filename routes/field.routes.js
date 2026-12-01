/**
 * FILE: routes/field.routes.js — PAGE 8: Offline Recording (field app)
 * ACCESS: staff, admin
 *
 * ROUTES:
 *   GET /field            → field app shell (installable PWA; works offline via public/service-worker.js)
 *   GET /field/new        → new entry form: project visit, people served, business metrics
 *                           (employees, hours, monthly revenue), photos + consent, GPS, short note
 *   GET /field/queue      → entries saved on this phone and their sync status
 *   GET /field/lookups.json → projects/businesses/pillars lists cached for offline dropdowns
 *
 * NOTE: Entries are saved in the browser (IndexedDB) — the server only receives them through
 *       /api/sync (routes/api/sync.routes.js).
 * HANDLER: controllers/field.controller.js
 * CLIENT JS: public/js/field/*
 * SENDS DATA TO: Page 9 (via sync API)
 */
