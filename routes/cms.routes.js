/**
 * FILE: routes/cms.routes.js — PAGE 6: Site Management
 * ACCESS: any staff can see the list; only editors and admins can open, edit, preview, publish or
 *         restore (viewers see the content list only). Enforced here, not just by hiding buttons.
 *
 * ROUTES:
 *   GET  /admin/content                                  → editable pages and their status (any staff)
 *   GET  /admin/content/:page/edit                       → fixed fields for the page (editor+)
 *   POST /admin/content/:page                            → save a new draft version (editor+)
 *   GET  /admin/content/:page/preview?version=ID         → real public template with that version (editor+)
 *   POST /admin/content/:page/publish                    → make the latest version live (editor+)
 *   GET  /admin/content/:page/versions                   → version history with what changed (editor+)
 *   POST /admin/content/:page/versions/:versionId/restore → copy an old version into a new draft (editor+)
 *
 * BUSINESS PROFILES (all editor+; registered before /:page so "businesses" is never read as a page key):
 *   GET  /admin/content/businesses                        → every business and its status
 *   GET  /admin/content/businesses/new                    → add a business (saved hidden, as draft version 1)
 *   POST /admin/content/businesses                        → create it
 *   GET  /admin/content/businesses/:id/edit               → the profile fields
 *   POST /admin/content/businesses/:id                    → save a new draft version
 *   GET  /admin/content/businesses/:id/preview?version=ID → the Transparency page with that version
 *   POST /admin/content/businesses/:id/publish            → copy the latest version into the live row
 *   GET  /admin/content/businesses/:id/versions           → history
 *   POST /admin/content/businesses/:id/versions/:versionId/restore → copy an old version into a new draft
 *
 * :page is a key from config/contentSections.js (e.g. 'home'); anything else is a 404.
 *
 * HANDLERS: controllers/cms.controller.js, controllers/cmsBusiness.controller.js
 * SERVICES: services/versioning.service.js
 * PUBLISHES TO: Pages 2, 3, 4 and About
 */

const express = require('express');
const cms = require('../controllers/cms.controller');
const biz = require('../controllers/cmsBusiness.controller');
const { loadNavCounts } = require('../controllers/crm.controller');
const { ANY_STAFF, CAN_EDIT } = require('../middleware/auth');

const router = express.Router();

router.use(ANY_STAFF, loadNavCounts);

router.get('/', cms.showList);

router.get('/businesses', CAN_EDIT, biz.showList);
router.get('/businesses/new', CAN_EDIT, biz.showNew);
router.post('/businesses', CAN_EDIT, biz.createBusiness);
router.get('/businesses/:id/edit', CAN_EDIT, biz.showEdit);
router.post('/businesses/:id', CAN_EDIT, biz.saveDraft);
router.get('/businesses/:id/preview', CAN_EDIT, biz.preview);
router.post('/businesses/:id/publish', CAN_EDIT, biz.publish);
router.get('/businesses/:id/versions', CAN_EDIT, biz.showVersions);
router.post('/businesses/:id/versions/:versionId/restore', CAN_EDIT, biz.restore);

router.get('/:page/edit', CAN_EDIT, cms.showEdit);
router.post('/:page', CAN_EDIT, cms.saveDraft);
router.get('/:page/preview', CAN_EDIT, cms.preview);
router.post('/:page/publish', CAN_EDIT, cms.publish);
router.get('/:page/versions', CAN_EDIT, cms.showVersions);
router.post('/:page/versions/:versionId/restore', CAN_EDIT, cms.restore);

module.exports = router;
