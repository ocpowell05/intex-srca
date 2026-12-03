/**
 * FILE: routes/projects.routes.js — Project management
 * ACCESS: viewer (read only) | editor (create + edit) | admin (+ delete, show on website)
 *
 * ROUTES (any staff role):
 *   GET  /admin/projects                         → project list; filter by status, pillar, province, q (search)
 *   GET  /admin/projects/:id                     → details, field reports and photos
 *   GET  /admin/projects/:id/photos/:photoId     → the image file (staff only; photos aren't public files)
 *
 * ROUTES (editor + admin):
 *   GET  /admin/projects/new | POST /admin/projects        → add a project
 *   GET  /admin/projects/:id/edit | POST /admin/projects/:id → edit (only admins change "Show on website")
 *   POST /admin/projects/:id/status              → quick Active / Completed switch from the project page
 *   GET  /admin/projects/:id/reports/new | POST /admin/projects/:id/reports → add a report (up to 6 photos)
 *
 * ROUTES (admin only):
 *   POST /admin/projects/:id/delete              → delete a project that has no field reports
 *   POST /admin/projects/:id/reports/:entryId/approve | reject (reason required) | reopen → review a report
 *
 * HANDLER: controllers/projects.controller.js
 * DATA FROM: field app (Page 8) via /api/sync → field_entries + photos
 * MIDDLEWARE: middleware/auth.js ANY_STAFF on the router; CAN_EDIT / ADMIN per route;
 *             middleware/upload.js photoUpload on the add-report POST
 */

const express = require('express');
const projects = require('../controllers/projects.controller');
const { loadNavCounts } = require('../controllers/crm.controller');
const { ANY_STAFF, CAN_EDIT, ADMIN } = require('../middleware/auth');
const { photoUpload } = require('../middleware/upload');

const router = express.Router();

// loadNavCounts keeps the sidebar's "needs a response" badge on these pages too.
router.use(ANY_STAFF, loadNavCounts);

// Fixed paths before /:id so "new" isn't read as an id.
router.get('/', projects.showList);
router.get('/new', CAN_EDIT, projects.showNew);
router.post('/', CAN_EDIT, projects.createProject);

router.get('/:id', projects.showProject);
router.get('/:id/edit', CAN_EDIT, projects.showEdit);
router.post('/:id', CAN_EDIT, projects.updateProject);
router.post('/:id/status', CAN_EDIT, projects.changeStatus);
router.post('/:id/delete', ADMIN, projects.removeProject);
router.get('/:id/photos/:photoId', projects.servePhoto);

// Role check first, so a viewer's upload is refused before any file is received.
router.get('/:id/reports/new', CAN_EDIT, projects.showNewReport);
router.post('/:id/reports', CAN_EDIT, photoUpload('photos', { maxFiles: 6 }), projects.createReport);
router.post('/:id/reports/:entryId/approve', ADMIN, projects.approveReport);
router.post('/:id/reports/:entryId/reject', ADMIN, projects.rejectReport);
router.post('/:id/reports/:entryId/reopen', ADMIN, projects.reopenReport);

module.exports = router;
