/**
 * FILE: services/photoFile.service.js — Send a stored photo to a signed-in staff member
 *
 * PURPOSE: One safe way to send an uploaded image (photos.file_path is relative to uploads/).
 *          Only images (or PDFs when allowed, for signed consent forms), and only files that
 *          resolve to a path inside uploads/, so a stored path can never point anywhere else.
 * USED BY: controllers/projects.controller.js, controllers/review.controller.js, controllers/consent.controller.js
 *          (routes are behind ANY_STAFF; staff pages are sent with Cache-Control: no-store, see index.js)
 *          controllers/home.controller.js sends public story photos; its model checks consent first.
 */

const fs = require('fs');
const path = require('path');

const UPLOADS_DIR = path.resolve(__dirname, '..', 'uploads');

/**
 * @param {object} res        Express response
 * @param {object|null} photo { file_path, mime_type } or null when not found / not allowed
 * @param {Function} notFound called when the file can't be sent
 * @param {object} opts       { allowPdf } also send PDFs (signed consent forms)
 */
function sendPhoto(res, photo, notFound, { allowPdf = false } = {}) {
  const file = photo && path.resolve(UPLOADS_DIR, photo.file_path);
  const typeOk = photo && (/^image\//.test(photo.mime_type) || (allowPdf && photo.mime_type === 'application/pdf'));
  if (!typeOk || !file.startsWith(UPLOADS_DIR + path.sep)) return notFound();
  res.type(photo.mime_type);
  res.sendFile(file, { dotfiles: 'deny' }, (err) => {
    if (err && !res.headersSent) notFound();
  });
}

/** True if the stored file is still on disk (uploads/ is wiped on each deploy until the S3 move). */
async function storedFileExists(filePath) {
  const file = path.resolve(UPLOADS_DIR, filePath);
  if (!file.startsWith(UPLOADS_DIR + path.sep)) return false;
  return fs.promises.access(file).then(() => true, () => false);
}

module.exports = { sendPhoto, storedFileExists, UPLOADS_DIR };
