/**
 * FILE: routes/team.routes.js — Team access: staff accounts
 * ACCESS: admin only
 *
 * ROUTES:
 *   GET  /admin/team                        → every account + recent account changes
 *   GET  /admin/team/new | POST /admin/team → add a person (shows their temporary password once)
 *   POST /admin/team/:id/role               → admin | editor | viewer
 *   POST /admin/team/:id/deactivate         → sign them out and block sign-in (never deletes)
 *   POST /admin/team/:id/reactivate
 *   POST /admin/team/:id/reset-password     → new temporary password, shown once
 *   POST /admin/team/:id/reset-mfa          → authenticator setup again at next sign-in
 *
 * HANDLER: controllers/team.controller.js
 * MIDDLEWARE: middleware/auth.js ADMIN on the router; the CRM's nav badge loader for the sidebar
 * RELATED: /account/password (routes/account.routes.js), where anyone changes their own password
 */

const express = require('express');
const team = require('../controllers/team.controller');
const { loadNavCounts } = require('../controllers/crm.controller');
const { ADMIN } = require('../middleware/auth');

const router = express.Router();

router.use(ADMIN, loadNavCounts);

router.get('/', team.showTeam);
router.get('/new', team.showNewPerson);
router.post('/', team.addPerson);
router.post('/:id/role', team.changeRole);
router.post('/:id/deactivate', team.deactivate);
router.post('/:id/reactivate', team.reactivate);
router.post('/:id/reset-password', team.resetPassword);
router.post('/:id/reset-mfa', team.resetMfa);

module.exports = router;
