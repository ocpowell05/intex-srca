/**
 * FILE: routes/updates.routes.js — Donor updates (newsletter drafts from approved field entries and stories)
 * ACCESS: any staff can read drafts; editors and admins create and edit; admins delete
 *
 * ROUTES:
 *   GET  /admin/updates             → drafts + "New draft" form (period)
 *   POST /admin/updates             → build figures for the period and draft the update (CAN_EDIT)
 *   GET  /admin/updates/:id         → preview with linked figures, warnings, editor, plain-text copy
 *   POST /admin/updates/:id         → save title and body (CAN_EDIT)
 *   POST /admin/updates/:id/delete  → delete the draft (ADMIN)
 *
 * HANDLER: controllers/updates.controller.js
 * MIDDLEWARE: middleware/auth.js ANY_STAFF on the router; CAN_EDIT / ADMIN per route
 */

const express = require('express');
const updates = require('../controllers/updates.controller');
const { loadNavCounts } = require('../controllers/crm.controller');
const { ANY_STAFF, CAN_EDIT, ADMIN } = require('../middleware/auth');

const router = express.Router();

router.use(ANY_STAFF, loadNavCounts);

router.get('/', updates.list);
router.post('/', CAN_EDIT, updates.create);
router.get('/:id', updates.show);
router.post('/:id', CAN_EDIT, updates.save);
router.post('/:id/delete', ADMIN, updates.remove);

module.exports = router;
