/**
 * FILE: routes/field.routes.js — PAGE 8: Offline Recording (field app)
 * ACCESS: editor, admin (CAN_EDIT)
 *
 * ROUTES:
 *   GET /field              → home: online/offline, "waiting to sync" count, New entry, recent entries
 *   GET /field/new          → new entry form: project visit, people served, business metrics
 *                             (employees, hours, monthly revenue), photos + consent, GPS, short note
 *   GET /field/queue        → entries saved on this phone and their sync status
 *   GET /field/lookups.json → projects, businesses and pillars, cached on the phone for offline dropdowns
 *
 * NOTE: Entries are saved in the browser (IndexedDB) — the server only receives them through
 *       /api/sync (routes/api/sync.routes.js, not built yet). Until then they wait on the phone.
 * HANDLER: controllers/field.controller.js
 * CLIENT JS: public/js/field/*
 * SENDS DATA TO: Page 9 (via sync API)
 */

const express = require('express');
const field = require('../controllers/field.controller');
const { CAN_EDIT } = require('../middleware/auth');

const router = express.Router();

// Recording field entries creates records, so it needs an editor or admin (viewers are read-only).
// Dev-only stand-in for local testing without a database login: set FIELD_DEV_USER in .env
// (e.g. FIELD_DEV_USER="Mere Tagini"). Ignored in production, where only real sessions get in.
function fieldAccess(req, res, next) {
  const devName = process.env.FIELD_DEV_USER;
  if (process.env.NODE_ENV !== 'production' && devName && !req.session?.user) {
    req.fieldUser = { id: null, name: devName, role: 'editor', dev: true };
    res.locals.user = req.fieldUser;
    return next();
  }
  return CAN_EDIT(req, res, () => {
    req.fieldUser = req.session.user;
    next();
  });
}

router.use(fieldAccess);
router.get('/', field.showApp);
router.get('/new', field.showNewEntry);
router.get('/queue', field.showQueue);
router.get('/lookups.json', field.lookups);

module.exports = router;
