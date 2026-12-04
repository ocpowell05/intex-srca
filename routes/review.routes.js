/**
 * FILE: routes/review.routes.js — PAGE 9: Record Conflict Handler + Review Before Publishing
 * ACCESS: viewer (read only) | editor (+ edit reports, resolve conflicts) | admin (+ approve / reject / reopen)
 *
 * ROUTES (any staff role):
 *   GET  /staff/review                         → queue: ?tab=pending|conflicts|approved|rejected, ?project=id
 *   GET  /staff/review/:id                     → report detail (values, photos + consent status, location, history)
 *   GET  /staff/review/:id/photos/:photoId     → the report's image file
 *   GET  /staff/review/conflicts/:conflictId   → side-by-side compare of both versions
 *
 * ROUTES (editor + admin):
 *   GET  /staff/review/:id/edit | POST /staff/review/:id/edit → correct a report (back to waiting for review)
 *   POST /staff/review/:id/photos/:photoId/consent  → record one person's consent for a photo (optional signed form)
 *   POST /staff/review/:id/photos/:photoId/people   → the photo shows people: yes | no
 *   POST /staff/review/conflicts/:conflictId/resolve        → keep A, keep B, or merge field by field
 *
 * ROUTES (admin only):
 *   POST /staff/review/:id/approve | reject (reason required) | reopen
 *
 * HANDLER: controllers/review.controller.js
 * SERVICES: services/conflict.service.js, services/reportReview.service.js
 *           (each decision recalculates the Page 10 results: services/resultsCalculator.service.js)
 * DATA FROM: Page 8 (sync) and office staff (project page) | SENDS TO: Page 10, Page 2, Page 3
 */

const express = require('express');
const review = require('../controllers/review.controller');
const { loadNavCounts } = require('../controllers/crm.controller');
const { ANY_STAFF, CAN_EDIT, ADMIN } = require('../middleware/auth');
const { photoUpload } = require('../middleware/upload');

const router = express.Router();

router.use(ANY_STAFF, loadNavCounts);

// Fixed paths before /:id so "conflicts" isn't read as an id.
router.get('/', review.queue);
router.get('/conflicts/:conflictId', review.showConflict);
router.post('/conflicts/:conflictId/resolve', CAN_EDIT, review.resolveConflict);

router.get('/:id', review.show);
router.get('/:id/photos/:photoId', review.photo);
// Role check first, so a viewer's upload is refused before any file is received.
router.post('/:id/photos/:photoId/consent', CAN_EDIT, photoUpload('form_file', { maxFiles: 1, allowPdf: true }), review.addPhotoConsent);
router.post('/:id/photos/:photoId/people', CAN_EDIT, review.setShowsPeople);
router.get('/:id/edit', CAN_EDIT, review.showEdit);
router.post('/:id/edit', CAN_EDIT, review.saveEdit);
router.post('/:id/approve', ADMIN, review.approve);
router.post('/:id/reject', ADMIN, review.reject);
router.post('/:id/reopen', ADMIN, review.reopen);

module.exports = router;
