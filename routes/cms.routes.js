/**
 * FILE: routes/cms.routes.js — PAGE 6: Site Management
 * ACCESS: any staff can see the list; only editors and admins can open, edit, preview, publish or
 *         restore (viewers see the content list only). Enforced here, not just by hiding buttons.
 *
 * ROUTES:
 *   GET  /admin/content                                  → editable pages and their status (any staff)
 *   GET  /admin/content/:page/edit                       → fixed fields for the page (editor+)
 *   POST /admin/content/:page                            → save a new draft version (editor+). multipart/form-data:
 *                                                          the page's photo fields can each take a new photo
 *   GET  /admin/content/:page/preview?version=ID         → real public template with that version (editor+)
 *   POST /admin/content/:page/publish                    → make the latest version live (editor+)
 *   GET  /admin/content/:page/versions                   → version history with what changed (editor+)
 *   POST /admin/content/:page/versions/:versionId/restore → copy an old version into a new draft (editor+)
 *   POST /admin/content/:page/discard                    → drop unpublished drafts, back to the live version (editor+)
 *
 * BUSINESS PROFILES (editor+ unless marked admin; registered before /:page so "businesses" is never read as a page key):
 *   GET  /admin/content/businesses                        → every business and its status
 *   GET  /admin/content/businesses/new                    → add a business (saved hidden, as draft version 1)
 *   POST /admin/content/businesses                        → create it
 *   GET  /admin/content/businesses/:id/edit               → the profile fields
 *   POST /admin/content/businesses/:id                    → save a new draft version
 *   GET  /admin/content/businesses/:id/preview?version=ID → the Transparency page with that version
 *   POST /admin/content/businesses/:id/publish            → copy the latest version into the live row
 *   GET  /admin/content/businesses/:id/versions           → history
 *   POST /admin/content/businesses/:id/versions/:versionId/restore → copy an old version into a new draft
 *   POST /admin/content/businesses/:id/discard            → drop unpublished drafts, back to the live version
 *   POST /admin/content/businesses/:id/figures            → monthly figures as a business-figures report
 *                                                          (admin: publish now or send to review; editor: review)
 *   POST /admin/content/businesses/:id/delete             → delete one with no field reports (admin)
 *   POST /admin/content/businesses/:id/archive|unarchive  → archive / restore one (admin)
 *
 * STORIES (all editor+; same shape as business profiles, under /admin/content/stories):
 *   GET  /admin/content/stories, /stories/new, /stories/:id/edit, /stories/:id/preview, /stories/:id/versions
 *   POST /admin/content/stories, /stories/:id, /stories/:id/publish, /stories/:id/versions/:versionId/restore,
 *        /stories/:id/discard
 *   Publishing refuses a story shown on the website unless its consent and photos pass the consent rule.
 *
 * DOCUMENTS (all editor+; annual reports and governance documents on the Transparency page, same shape):
 *   GET  /admin/content/documents, /documents/new, /documents/:id/edit, /documents/:id/preview, /documents/:id/versions
 *   GET  /admin/content/documents/:id/file?version=ID     → that version's PDF (staff only; drafts aren't public)
 *   POST /admin/content/documents, /documents/:id (multipart: one PDF, required when adding), /documents/:id/publish,
 *        /documents/:id/versions/:versionId/restore, /documents/:id/discard
 *
 * :page is a key from config/contentSections.js (e.g. 'home'); anything else is a 404.
 *
 * HANDLERS: controllers/cms.controller.js, cmsBusiness.controller.js, cmsStory.controller.js, cmsDocument.controller.js
 * SERVICES: services/versioning.service.js
 * PUBLISHES TO: Pages 2 (incl. stories), 3, 4 and About
 */

const express = require('express');
const cms = require('../controllers/cms.controller');
const biz = require('../controllers/cmsBusiness.controller');
const stories = require('../controllers/cmsStory.controller');
const docs = require('../controllers/cmsDocument.controller');
const { loadNavCounts } = require('../controllers/crm.controller');
const { ANY_STAFF, CAN_EDIT, ADMIN } = require('../middleware/auth');
const { photoUpload, documentUpload } = require('../middleware/upload');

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
router.post('/businesses/:id/discard', CAN_EDIT, biz.discard);
router.post('/businesses/:id/figures', CAN_EDIT, biz.addFigures);
router.post('/businesses/:id/delete', ADMIN, biz.removeBusiness);
router.post('/businesses/:id/archive', ADMIN, biz.archiveBusiness);
router.post('/businesses/:id/unarchive', ADMIN, biz.restoreBusiness);

router.get('/stories', CAN_EDIT, stories.showList);
router.get('/stories/new', CAN_EDIT, stories.showNew);
router.post('/stories', CAN_EDIT, stories.createStory);
router.get('/stories/:id/edit', CAN_EDIT, stories.showEdit);
router.post('/stories/:id', CAN_EDIT, stories.saveDraft);
router.get('/stories/:id/preview', CAN_EDIT, stories.preview);
router.post('/stories/:id/publish', CAN_EDIT, stories.publish);
router.get('/stories/:id/versions', CAN_EDIT, stories.showVersions);
router.post('/stories/:id/versions/:versionId/restore', CAN_EDIT, stories.restore);
router.post('/stories/:id/discard', CAN_EDIT, stories.discard);

// Role check first, so a viewer's upload is refused before any file is received.
router.get('/documents', CAN_EDIT, docs.showList);
router.get('/documents/new', CAN_EDIT, docs.showNew);
router.post('/documents', CAN_EDIT, documentUpload('file'), docs.createDocument);
router.get('/documents/:id/edit', CAN_EDIT, docs.showEdit);
router.post('/documents/:id', CAN_EDIT, documentUpload('file'), docs.saveDraft);
router.get('/documents/:id/file', CAN_EDIT, docs.versionFile);
router.get('/documents/:id/preview', CAN_EDIT, docs.preview);
router.post('/documents/:id/publish', CAN_EDIT, docs.publish);
router.get('/documents/:id/versions', CAN_EDIT, docs.showVersions);
router.post('/documents/:id/versions/:versionId/restore', CAN_EDIT, docs.restore);
router.post('/documents/:id/discard', CAN_EDIT, docs.discard);

router.get('/:page/edit', CAN_EDIT, cms.showEdit);
// Role check first, so a viewer's upload is refused before any file is received. The About page has 7 photo
// fields and about 60 text fields.
router.post('/:page', CAN_EDIT, photoUpload(null, { maxFiles: 8, fields: 150 }), cms.saveDraft);
router.get('/:page/preview', CAN_EDIT, cms.preview);
router.post('/:page/publish', CAN_EDIT, cms.publish);
router.get('/:page/versions', CAN_EDIT, cms.showVersions);
router.post('/:page/versions/:versionId/restore', CAN_EDIT, cms.restore);
router.post('/:page/discard', CAN_EDIT, cms.discard);

module.exports = router;
