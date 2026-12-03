/**
 * FILE: middleware/upload.js — Photo / document upload handling
 *
 * PURPOSE: Accept image + PDF uploads into uploads/tmp/, check their real type and size, then clean
 *          photos and store them (S3 in production). Temp files are always deleted afterwards.
 * USED BY:
 *   - routes/projects.routes.js  (staff add a field report with photos from the project page)  ← built
 *   - routes/cms.routes.js       (Page 6: photos on the Home and About pages)                    ← built
 *   - routes/cms.routes.js       (Page 6: Transparency documents, documentUpload)                ← built
 *   - routes/consent.routes.js   (Page 7: signed consent forms)                                  ← built
 *   - services/fieldSync.service.js (Page 8: field app photos arrive in pieces; it uses
 *                                 services/image.service.js directly)                          ← built
 *   - routes/crm.routes.js       (Page 5: progress report attachments staff save from a team's email) planned
 *
 * BUILT SO FAR — photos sent with a normal form (multipart/form-data):
 *   photoUpload(field, { maxFiles })  route middleware. Saves the files to uploads/tmp/ and never
 *       fails the request: a problem (too big, too many, not a photo) is put on req.uploadError
 *       for the controller to show, any files already received are deleted, and req.uploadDiscarded
 *       is set so the form can ask for the photos again.
 *   photoUpload(null, { maxFiles, fields })  the same for a form with several file inputs, each
 *       named freely (site page photos: one input per photo). The controller checks the names. A problem is
 *       also put on req.uploadErrorField (the input it came from), when known.
 *   storePhoto(file, folder, { crop })  cleans a checked file from uploads/tmp/ (services/image.service.js:
 *       metadata such as GPS location stripped, resized, or cropped to a fixed shape) and saves the result in
 *       storage (S3 in production, see services/storage.service.js) as <folder>/<uuid>.<ext>, then deletes
 *       the temp file. Returns { file_path, mime_type, size_bytes, original_filename } for the photos table.
 *       file_path is the storage key (see db/ERD.md, photos). Throws ImageError if it won't decode.
 *   documentUpload(field)     one PDF (Transparency documents, Page 6), up to 25 MB, on req.file. Same rules as
 *       photoUpload: never fails the request; a problem goes on req.uploadError. The file must start like a
 *       PDF and end with the PDF end marker (a cut-off upload is refused).
 *   storeDocument(file, folder)  moves a checked PDF into storage as <folder>/<uuid>.pdf and returns
 *       { file_path, mime_type, size_bytes, original_filename }.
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
const storage = require('../services/storage.service');
const { cleanPhoto, cropToSlot, ImageError } = require('../services/image.service');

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

const tempStorage = multer.diskStorage({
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
 * @param {string|null} field  form field name of the <input type="file" multiple>; null = any file input names
 * @param {object} opts   { maxFiles, allowPdf (also accept PDF, e.g. a scanned consent form),
 *                          fields (most text fields the form has; the site page editors have many) }
 */
function photoUpload(field, { maxFiles = 6, allowPdf = false, fields = 30 } = {}) {
  const kinds = allowPdf ? 'a JPEG, PNG, WebP or PDF file' : 'a JPEG, PNG or WebP photo';
  const m = multer({
    storage: tempStorage,
    limits: { fileSize: MAX_PHOTO_BYTES, files: maxFiles, fields, fieldSize: 20 * 1024, parts: maxFiles + fields },
  });
  const upload = field ? m.array(field, maxFiles) : m.any();

  return (req, res, next) => {
    upload(req, res, (err) => {
      // An empty file input sends one empty part (a form with several photo fields sends one per field).
      discardFiles((req.files || []).filter((f) => f.size === 0));
      req.files = (req.files || []).filter((f) => f.size > 0);
      if (err) {
        discardFiles(req.files);
        req.files = [];
        req.uploadDiscarded = true;
        if (!(err instanceof multer.MulterError)) return next(err);
        req.uploadErrorField = err.field || null;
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
          req.uploadErrorField = f.fieldname;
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

const safeFolderOf = (folder) => folder.split('/').filter((p) => /^[a-z0-9_-]+$/i.test(p)).join('/');

/**
 * Store a checked temp file under <folder>/ and describe it for the photos table. The photo is cleaned first
 * (services/image.service.js: metadata such as GPS location removed, at most 2000 px), so the stored copy is
 * never the file as uploaded. opts.crop { width, height } crops it to that fixed shape instead (site page photos).
 * Throws ImageError if the file can't be read as a photo. The temp file is deleted either way.
 */
async function storePhoto(file, folder, { crop = null } = {}) {
  try {
    const clean = crop ? await cropToSlot(file.path, crop) : await cleanPhoto(file.path);
    const key = `${safeFolderOf(folder)}/${crypto.randomUUID()}.${clean.ext}`;
    await storage.putBuffer(key, clean.buffer, clean.mime);
    return {
      file_path: key,
      mime_type: clean.mime,
      size_bytes: clean.buffer.length,
      original_filename: String(file.originalname || '').slice(0, 255) || null,
    };
  } finally {
    discardFiles([file]);
  }
}

const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024; // annual reports with photos can be large

// A complete PDF ends with "%%EOF" (sometimes followed by a line break or a little padding).
function endsLikePdf(filePath, size) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const n = Math.min(1024, size);
    const tail = Buffer.alloc(n);
    fs.readSync(fd, tail, 0, n, size - n);
    return tail.includes('%%EOF');
  } finally {
    fs.closeSync(fd);
  }
}

/** @param {string} field form field name of the <input type="file"> (one PDF) */
function documentUpload(field) {
  const upload = multer({
    storage: tempStorage,
    limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1, fields: 30, fieldSize: 20 * 1024, parts: 31 },
  }).single(field);

  return (req, res, next) => {
    upload(req, res, (err) => {
      let file = req.file || null;
      if (file && file.size === 0) { discardFiles([file]); file = null; } // the input was left empty
      req.file = null;
      const refuse = (message) => {
        if (file) discardFiles([file]);
        req.uploadError = message;
        req.uploadDiscarded = true;
        req.body = req.body || {};
        next();
      };
      if (err) {
        if (!(err instanceof multer.MulterError)) { if (file) discardFiles([file]); return next(err); }
        return refuse(err.code === 'LIMIT_FILE_SIZE' ? 'The file must be 25 MB or smaller. Try saving the PDF at a smaller size (e.g. “Reduce file size” or “Minimum size”).'
          : (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') ? 'Choose one file.' : 'The file couldn’t be uploaded. Try again.');
      }
      if (!file) return next();
      const { type } = sniff(file.path, true);
      if (!type || type.mime !== 'application/pdf') return refuse(`${file.originalname} isn’t a PDF. Save it as a PDF first (in Word: File → Save As → PDF), then choose that file.`);
      if (!endsLikePdf(file.path, file.size)) return refuse(`${file.originalname} looks incomplete or damaged. Save it as a PDF again and choose the new file.`);
      file.detected = type;
      req.file = file;
      next();
    });
  };
}

/** Move a checked PDF into storage under <folder>/ and describe it. The temp file is moved, not copied. */
async function storeDocument(file, folder) {
  const key = `${safeFolderOf(folder)}/${crypto.randomUUID()}.pdf`;
  try {
    await storage.putFile(key, file.path, 'application/pdf');
  } finally {
    discardFiles([file]); // already gone after a successful move; this covers a failed upload
  }
  return { file_path: key, mime_type: 'application/pdf', size_bytes: file.size, original_filename: String(file.originalname || '').slice(0, 255) || null };
}

/** Delete stored photos again (e.g. when the database save fails after the files were moved). */
function removeStored(filePaths = []) {
  storage.remove(filePaths); // never throws; runs in the background
}

module.exports = {
  photoUpload, storePhoto, documentUpload, storeDocument, discardFiles, removeStored, MAX_PHOTO_BYTES, MAX_DOCUMENT_BYTES, ImageError,
};
