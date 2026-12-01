/**
 * FILE: public/js/field/sync.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 8 — When the connection returns (online event / periodic check), send unsynced entries in batches; update local status; surface conflicts.
 * TALKS TO: POST /api/sync/entries, GET /api/sync/status → Page 9
 */
