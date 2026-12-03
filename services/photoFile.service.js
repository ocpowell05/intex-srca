/**
 * FILE: services/photoFile.service.js — Send a stored photo to a signed-in staff member
 *
 * PURPOSE: One safe way to send an uploaded image (photos.file_path is relative to uploads/).
 *          Only images, and only files that resolve to a path inside uploads/, so a stored path can
 *          never point anywhere else on the server.
 * USED BY: controllers/projects.controller.js, controllers/review.controller.js
 *          (routes are behind ANY_STAFF; staff pages are sent with Cache-Control: no-store, see index.js)
 */

const path = require('path');

const UPLOADS_DIR = path.resolve(__dirname, '..', 'uploads');

/**
 * @param {object} res       Express response
 * @param {object|null} photo { file_path, mime_type } or null when not found / not allowed
 * @param {Function} notFound called when the photo can't be sent
 */
function sendPhoto(res, photo, notFound) {
  const file = photo && path.resolve(UPLOADS_DIR, photo.file_path);
  if (!photo || !/^image\//.test(photo.mime_type) || !file.startsWith(UPLOADS_DIR + path.sep)) return notFound();
  res.type(photo.mime_type);
  res.sendFile(file, { dotfiles: 'deny' }, (err) => {
    if (err && !res.headersSent) notFound();
  });
}

module.exports = { sendPhoto };
