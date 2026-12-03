/**
 * FILE: config/documentProfile.js — What staff can edit on a Transparency document (Page 6)
 *
 * PURPOSE: The fixed fields of an annual report or governance document, how a form is read and checked,
 *          and how a saved version maps to the live `documents` row.
 *
 * STORAGE (the hybrid model in db/ERD.md "How CMS editing works", like config/businessProfile.js):
 *   content_items  one per document (entity_type 'document', entity_id = documents.id)
 *   content_versions.body  { title, type, year, listed, file_path, file_name, size_bytes } — all strings.
 *                          file_* describe the PDF this version links to: a new upload is a new file
 *                          (storage key documents/<uuid>.pdf); old versions keep theirs, so restoring one
 *                          brings its file back. Files are never overwritten or deleted.
 *   documents      the LIVE row the public page reads. Only publishing copies a version into it (toLiveRow);
 *                  'listed' becomes published_at (set = shown and downloadable on the Transparency page).
 *
 * USED BY: controllers/cmsDocument.controller.js, controllers/info.controller.js (previews)
 */

const { DOCUMENT_TYPES } = require('./constants');
const { cleanText } = require('./contentSections');

const MAX = { title: 200 };
const FIELDS = ['title', 'type', 'year', 'listed', 'file_path', 'file_name', 'size_bytes'];
const LABELS = {
  title: 'Title',
  type: 'Kind of document',
  year: 'Year',
  file: 'PDF file',
  listed: 'Shown on the Transparency page',
};

const charCount = (s) => [...s].length;
const thisYear = () => new Date().getFullYear();

/**
 * Reads a submitted form into { values (body shape, without the file), errors { field: message } }.
 * The controller adds the file: a new upload, or the one the edited version had.
 */
function readForm(formBody = {}) {
  const v = {
    title: cleanText(formBody.title),
    type: cleanText(formBody.type),
    year: cleanText(formBody.year),
    listed: formBody.listed === 'yes' ? 'yes' : 'no',
  };
  const errors = {};
  if (!v.title) errors.title = 'Enter the title visitors will see, like “Annual Report 2025”.';
  else if (charCount(v.title) > MAX.title) errors.title = `Keep the title to ${MAX.title} characters or fewer.`;
  if (!DOCUMENT_TYPES.some((t) => t.value === v.type)) errors.type = 'Choose what kind of document this is.';
  if (v.year && !(/^\d{4}$/.test(v.year) && Number(v.year) >= 1990 && Number(v.year) <= thisYear() + 1)) {
    errors.year = `Enter a year between 1990 and ${thisYear() + 1}.`;
  } else if (!v.year && v.type === 'annual_report') {
    errors.year = 'Enter the year this annual report covers.';
  }
  return { values: v, errors };
}

/** A live documents row as a version body (version 1 for a document added outside Site content). */
function bodyFromRow(row) {
  return {
    title: row.title,
    type: row.type,
    year: row.year == null ? '' : String(row.year),
    listed: row.published_at ? 'yes' : 'no',
    file_path: row.file_path,
    file_name: '',
    size_bytes: String(row.size_bytes ?? ''),
  };
}

/** A stored body with every field present, in a fixed key order (so two bodies compare reliably). */
function normalize(body) {
  const src = body && typeof body === 'object' ? body : {};
  return Object.fromEntries(FIELDS.map((f) => {
    const value = typeof src[f] === 'string' ? src[f] : (typeof src[f] === 'number' ? String(src[f]) : '');
    return [f, f === 'listed' ? (value === 'yes' ? 'yes' : 'no') : value];
  }));
}

/** Columns to write into the live documents row when a version is published. */
function toLiveRow(body, existing) {
  const b = normalize(body);
  return {
    title: b.title,
    type: b.type,
    year: b.year ? Number(b.year) : null,
    file_path: b.file_path,
    mime_type: 'application/pdf',
    size_bytes: Number(b.size_bytes) || 0,
    // Keep the first publish date while it stays listed; hiding it clears it.
    published_at: b.listed === 'yes' ? (existing?.published_at || new Date()) : null,
  };
}

/** Labels of the fields that differ between two bodies, e.g. ['Title', 'PDF file replaced']. */
function changedFields(before, after) {
  const a = normalize(before);
  const b = normalize(after);
  const out = [];
  if (a.title !== b.title) out.push(LABELS.title);
  if (a.type !== b.type) out.push(LABELS.type);
  if (a.year !== b.year) out.push(LABELS.year);
  if (a.file_path !== b.file_path) out.push('PDF file replaced');
  if (a.listed !== b.listed) out.push(`${b.listed === 'yes' ? 'Shown on' : 'Hidden from'} the Transparency page`);
  return out;
}

/** "1.2 MB" / "350 KB" for a size in bytes. */
function fileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** The name a downloaded file gets, from its title: "Annual Report 2025" → "Annual-Report-2025.pdf". */
function downloadName(title) {
  const base = String(title || 'document').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 100);
  return `${base || 'document'}.pdf`;
}

module.exports = { MAX, FIELDS, LABELS, readForm, bodyFromRow, normalize, toLiveRow, changedFields, fileSize, downloadName };
