/**
 * FILE: routes/consent.routes.js — PAGE 7: Story & Photo Consent
 * ACCESS: viewer (read only) | editor (record, update, withdraw consent; photo details) | admin (+ reinstate, delete)
 *
 * ROUTES (any staff role):
 *   GET  /admin/consent                                → photo library with consent status
 *                                                        (?status=missing|guardian_needed|not_for_website|withdrawn|ok|no_people, ?project=id)
 *   GET  /admin/consent/photos/:id                     → photo, details, each person's consent, other photos they cover, change log
 *   GET  /admin/consent/photos/:id/file                → the image (staff only)
 *   GET  /admin/consent/forms/:consentId               → the signed consent form (staff only)
 *
 * ROUTES (editor + admin):
 *   POST /admin/consent/photos/:id                     → caption, alt text, shows people
 *   POST /admin/consent/photos/:id/consent             → add a person: record a new consent (optional signed form: photo or PDF)
 *   POST /admin/consent/photos/:id/consent/:consentId  → update one person's consent on this photo
 *   POST /admin/consent/photos/:id/consent/:consentId/remove → take that person off this photo (consent kept)
 *   POST /admin/consent/photos/:id/link                → also use an existing consent for this photo
 *   POST /admin/consent/photos/:id/withdraw            → withdraw (body consent_id) → every photo under that consent is hidden publicly
 *
 * ROUTES (admin only):
 *   POST /admin/consent/photos/:id/reinstate           (body consent_id)
 *   POST /admin/consent/photos/:id/delete
 *
 * Stories pick one of these consents in Page 6 (/admin/content/stories); withdrawing it here hides the story too.
 *
 * HANDLER: controllers/consent.controller.js
 * AFFECTS: Pages 2, 3 (public display), Page 6 (publish check), Page 8 (field photos arrive
 *          with consent info), Page 9 (review shows consent status)
 */

const express = require('express');
const consent = require('../controllers/consent.controller');
const { loadNavCounts } = require('../controllers/crm.controller');
const { ANY_STAFF, CAN_EDIT, ADMIN } = require('../middleware/auth');
const { photoUpload } = require('../middleware/upload');

const router = express.Router();

router.use(ANY_STAFF, loadNavCounts);

router.get('/', consent.list);
router.get('/forms/:consentId', consent.formFile);
router.get('/photos/:id', consent.show);
router.get('/photos/:id/file', consent.photoFile);

// Role check first, so a viewer's upload is refused before any file is received.
const formUpload = photoUpload('form_file', { maxFiles: 1, allowPdf: true });
router.post('/photos/:id', CAN_EDIT, consent.savePhotoDetails);
router.post('/photos/:id/consent', CAN_EDIT, formUpload, consent.saveConsent);
router.post('/photos/:id/consent/:consentId', CAN_EDIT, formUpload, consent.saveConsent);
router.post('/photos/:id/consent/:consentId/remove', CAN_EDIT, consent.unlinkConsent);
router.post('/photos/:id/link', CAN_EDIT, consent.linkConsent);
router.post('/photos/:id/withdraw', CAN_EDIT, consent.withdraw);
router.post('/photos/:id/reinstate', ADMIN, consent.reinstate);
router.post('/photos/:id/delete', ADMIN, consent.removePhoto);

module.exports = router;
