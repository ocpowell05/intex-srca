/**
 * FILE: routes/api/sync.routes.js — Sync API for the offline field app (Page 8 → Page 9)
 * ACCESS: staff, admin (JSON; session cookie)
 *
 * ROUTES:
 *   POST /api/sync/entries           → batch upload of entries saved offline; each has a client UUID
 *                                      + base version so conflicts can be detected
 *   GET  /api/sync/status?ids=...    → server status of entries (received / conflict / approved)
 *   POST /api/sync/photos/:entryId   → resumable chunked photo upload (resume from last byte)
 *   HEAD /api/sync/photos/:uploadId  → how many bytes the server already has
 *
 * HANDLER: controllers/sync.controller.js
 * MIDDLEWARE: middleware/auth.js, middleware/upload.js
 * CALLED BY: public/js/field/sync.js, public/js/field/photo-uploader.js
 * FEEDS: Page 9 review queue (and conflict queue via services/conflict.service.js)
 */
