/**
 * FILE: routes/api/sync.routes.js — Sync API for the offline field app (Page 8 → Page 9)
 * ACCESS: editor, admin (session cookie). Answers JSON 401/403 instead of redirecting, so the field
 *         app can say "Sign in again to send your entries".
 *
 * ROUTES:
 *   POST /api/sync/entries           → batch of entries saved offline (client_uuid + base_version)
 *   HEAD /api/sync/photos/:uploadId  → how many bytes the server already has (Upload-Offset header)
 *   POST /api/sync/photos/:uploadId  → one piece of a photo (raw bytes, Content-Range)
 *
 * Cross-site requests are already refused by middleware/sameOrigin.js (index.js).
 * HANDLER: controllers/sync.controller.js
 * CALLED BY: public/js/field/sync.js, public/js/field/photo-uploader.js
 * FEEDS: Page 9 review queue (and conflict queue via services/conflict.service.js)
 */

const express = require('express');
const sync = require('../../controllers/sync.controller');
const { devFieldUser } = require('../../middleware/devFieldUser');

const router = express.Router();

const CAN_RECORD = ['admin', 'editor'];
function apiAuth(req, res, next) {
  const user = req.session?.user;
  if (!user) return res.status(401).json({ error: 'Sign in again to send your entries' });
  if (!CAN_RECORD.includes(user.role)) return res.status(403).json({ error: 'Your account can view but not record field entries' });
  next();
}

router.use(devFieldUser); // local testing only; see middleware/devFieldUser.js
router.use(apiAuth);
router.post('/entries', express.json({ limit: '1mb' }), sync.receiveEntries);
router.head('/photos/:uploadId', sync.photoUploadStatus);
// Pieces are 256 KB from the app; allow a little headroom.
router.post('/photos/:uploadId', express.raw({ type: 'application/octet-stream', limit: '400kb' }), sync.receivePhotoChunk);

module.exports = router;
