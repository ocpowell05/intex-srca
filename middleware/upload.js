/**
 * FILE: middleware/upload.js — Photo / document upload handling
 *
 * PURPOSE: Accept image + PDF uploads, validate type/size, save to uploads/.
 *          Supports chunked/resumable uploads from the offline field app.
 * USED BY:
 *   - routes/projects.routes.js  (staff add a field report with photos from the project page)  ← built
 *   - routes/cms.routes.js       (Page 6: page photos, business photos, annual reports)          planned
 *   - routes/consent.routes.js   (Page 7: signed consent forms)                                  planned
 *   - routes/api/sync.routes.js  (Page 8: background photo uploads from the field)               planned
 *   - routes/crm.routes.js       (Page 5: progress report attachments staff save from a team's email) planned
 *
 * BUILT SO FAR — photos sent with a normal form (multipart/form-data):
 *   photoUpload(field, { maxFiles })  route middleware. Saves the files to uploads/tmp/ and never
 *       fails the request: a problem (too big, too many, not a photo) is put on req.uploadError
 *       for the controller to show, any files already received are deleted, and req.uploadDiscarded
 *       is set so the form can ask for the photos again.
 *   storePhoto(file, folder)  moves a checked file from uploads/tmp/ to uploads/<folder>/<uuid>.<ext>
 *       and returns { file_path, mime_type, size_bytes, original_filename } for the photos table.
 *       file_path is relative to uploads/ (see db/ERD.md, photos).
 *   discardFiles(files)       deletes temp files (call when the form has errors or the save fails).
 *   removeStored(filePaths)   deletes stored photos again if the database save fails after storePhoto.
 *
 * The file type is decided from the file's first bytes, never from its name or the browser's
 * claimed type. Allowed: JPEG, PNG, WebP. HEIC (iPhone default) is refused with a clear message
 * because browsers can't display it.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const UPLOADS_DIR = path.resolve(__dirname, '..', 'uploads');
const TMP_DIR = path.join(UPLOADS_DIR, 'tmp');
const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB, enough for a phone photo

// Image types we accept, recognised by their first bytes.
const SIGNATURES = [
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/webp', ext: 'webp', test: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
];
// Signed consent forms may also be PDFs (photoUpload(..., { allowPdf: true })).
const PDF = { mime: 'application/pdf', ext: 'pdf', test: (b) => b.toString('ascii', 0, 5) === '%PDF-' };
const isHeic = (b) => b.toString('ascii', 4, 8) === 'ftyp' && /^(heic|heix|hevc|mif1|msf1)$/.test(b.toString('ascii', 8, 12));

function sniff(filePath, allowPdf) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const head = Buffer.alloc(16);
    fs.readSync(fd, head, 0, 16, 0);
    const types = allowPdf ? [...SIGNATURES, PDF] : SIGNATURES;
    return { type: types.find((s) => s.test(head)) || null, heic: isHeic(head) };
  } finally {
    fs.closeSync(fd);
  }
}

function discardFiles(files = []) {
  for (const f of files) fs.rm(f.path, { force: true }, () => {});
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    fs.mkdir(TMP_DIR, { recursive: true }, (err) => cb(err, TMP_DIR));
  },
  filename(req, file, cb) {
    cb(null, `${crypto.randomUUID()}.upload`); // never the visitor's own file name
  },
});

const LIMIT_MESSAGES = {
  LIMIT_FILE_SIZE: 'Each photo must be 10 MB or smaller.',
  LIMIT_FILE_COUNT: 'Too many photos.',
  LIMIT_UNEXPECTED_FILE: 'Too many photos.',
  LIMIT_FIELD_VALUE: 'One of the fields is too long.',
};

/**
 * @param {string} field  form field name of the <input type="file" multiple>
 * @param {object} opts   { maxFiles, allowPdf (also accept PDF, e.g. a scanned consent form) }
 */
function photoUpload(field, { maxFiles = 6, allowPdf = false } = {}) {
  const kinds = allowPdf ? 'a JPEG, PNG, WebP or PDF file' : 'a JPEG, PNG or WebP photo';
  const upload = multer({
    storage,
    limits: { fileSize: MAX_PHOTO_BYTES, files: maxFiles, fields: 30, fieldSize: 20 * 1024, parts: maxFiles + 30 },
  }).array(field, maxFiles);

  return (req, res, next) => {
    upload(req, res, (err) => {
      req.files = (req.files || []).filter((f) => f.size > 0); // an empty file input sends one empty part
      if (err) {
        discardFiles(req.files);
        req.files = [];
        req.uploadDiscarded = true;
        if (!(err instanceof multer.MulterError)) return next(err);
        req.uploadError = err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE'
          ? `You can add up to ${maxFiles} photos at a time.`
          : (LIMIT_MESSAGES[err.code] || 'The photos couldn’t be uploaded. Try again.');
        req.body = req.body || {};
        return next();
      }
      // Check every file's real type before the controller sees it.
      for (const f of req.files) {
        const { type, heic } = sniff(f.path, allowPdf);
        if (!type) {
          discardFiles(req.files);
          req.files = [];
          req.uploadDiscarded = true;
          req.uploadError = heic
            ? `${f.originalname} is an iPhone HEIC photo, which browsers can’t show. Choose JPEG, or set the phone’s camera to “Most Compatible”.`
            : `${f.originalname} isn’t ${kinds}.`;
          return next();
        }
        f.detected = type;
      }
      next();
    });
  };
}

/** Move a checked temp file into uploads/<folder>/ and describe it for the photos table. */
async function storePhoto(file, folder) {
  const safeFolder = folder.split('/').filter((p) => /^[a-z0-9_-]+$/i.test(p)).join('/');
  const name = `${crypto.randomUUID()}.${file.detected.ext}`;
  const dir = path.join(UPLOADS_DIR, safeFolder);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.rename(file.path, path.join(dir, name));
  return {
    file_path: `${safeFolder}/${name}`,
    mime_type: file.detected.mime,
    size_bytes: file.size,
    original_filename: String(file.originalname || '').slice(0, 255) || null,
  };
}

/** Delete stored photos again (e.g. when the database save fails after the files were moved). */
function removeStored(filePaths = []) {
  for (const p of filePaths) {
    const full = path.resolve(UPLOADS_DIR, p);
    if (full.startsWith(UPLOADS_DIR + path.sep)) fs.rm(full, { force: true }, () => {});
  }
}

module.exports = { photoUpload, storePhoto, discardFiles, removeStored, MAX_PHOTO_BYTES };
