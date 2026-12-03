/**
 * FILE: services/photoFile.service.js — Send a stored photo to a signed-in staff member
 *
 * PURPOSE: One safe way to send an uploaded image (photos.file_path is a storage key, see
 *          services/storage.service.js). Only images (or PDFs when allowed, for signed consent forms),
 *          and only safe relative keys, so a stored path can never point anywhere else.
 * USED BY: controllers/projects.controller.js, controllers/review.controller.js, controllers/consent.controller.js
 *          (routes are behind ANY_STAFF; staff pages are sent with Cache-Control: no-store, see index.js)
 *          controllers/home.controller.js sends public story photos; its model checks consent first.
 */

const storage = require('./storage.service');

/**
 * @param {object} res        Express response
 * @param {object|null} photo { file_path, mime_type } or null when not found / not allowed
 * @param {Function} notFound called when the file can't be sent
 * @param {object} opts       { allowPdf } also send PDFs (signed consent forms)
 */
function sendPhoto(res, photo, notFound, { allowPdf = false } = {}) {
  const typeOk = photo && (/^image\//.test(photo.mime_type) || (allowPdf && photo.mime_type === 'application/pdf'));
  if (!typeOk || !storage.cleanKey(photo.file_path)) return notFound();
  return storage.send(res, photo.file_path, photo.mime_type, notFound);
}

/** True if the stored file is there (S3 in production; local uploads/ on a laptop). */
async function storedFileExists(filePath) {
  return storage.exists(filePath).catch(() => false);
}

module.exports = { sendPhoto, storedFileExists };
