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
 * :page is a key from config/contentSections.js (e.g. 'home'); anything else is a 404.
 *
 * HANDLER: controllers/cms.controller.js
 * SERVICES: services/versioning.service.js
 * PUBLISHES TO: Pages 2, 3, 4
 */

const express = require('express');
const cms = require('../controllers/cms.controller');
const { loadNavCounts } = require('../controllers/crm.controller');
const { ANY_STAFF, CAN_EDIT } = require('../middleware/auth');

const router = express.Router();

router.use(ANY_STAFF, loadNavCounts);

router.get('/', cms.showList);
router.get('/:page/edit', CAN_EDIT, cms.showEdit);
router.post('/:page', CAN_EDIT, cms.saveDraft);
router.get('/:page/preview', CAN_EDIT, cms.preview);
router.post('/:page/publish', CAN_EDIT, cms.publish);
router.get('/:page/versions', CAN_EDIT, cms.showVersions);
router.post('/:page/versions/:versionId/restore', CAN_EDIT, cms.restore);

module.exports = router;
