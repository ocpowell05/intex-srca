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
 *   GET /field/session.json → PUBLIC: { signedIn, canRecord, name } so the app knows whether it can send
 *   GET /field/sign-in      → the app's "Sign in" link: login (+ MFA) if needed, then back to /field
 *
 * SIGNED OUT: once a phone has opened /field while signed in, the service worker serves these pages
 *       from the phone, so staff can keep recording while signed out or offline. Entries made then
 *       are held on the phone until the person signs in and chooses to send or delete them.
 *
 * NOTE: Entries are saved in the browser (IndexedDB) — the server only receives them through
 *       /api/sync (routes/api/sync.routes.js) when the person is signed in and online. Until then
 *       they wait on the phone.
 * HANDLER: controllers/field.controller.js
 * CLIENT JS: public/js/field/*
 * SENDS DATA TO: Page 9 (via sync API)
 */

const express = require('express');
const field = require('../controllers/field.controller');
const { CAN_EDIT } = require('../middleware/auth');
const { devFieldUser } = require('../middleware/devFieldUser');

const router = express.Router();

// Recording field entries creates records, so it needs an editor or admin (viewers are read-only).
// For local testing without login + MFA, see middleware/devFieldUser.js (ignored in production).
router.use(devFieldUser);
// Before CAN_EDIT on purpose: a signed-out phone must get an answer here, not a redirect to /login.
router.get('/session.json', field.sessionStatus);
router.use(CAN_EDIT, (req, res, next) => {
  req.fieldUser = req.session.user;
  next();
});
router.get('/', field.showApp);
router.get('/new', field.showNewEntry);
router.get('/queue', field.showQueue);
router.get('/lookups.json', field.lookups);
router.get('/sign-in', (req, res) => res.redirect('/field'));

module.exports = router;
