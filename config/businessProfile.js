/**
 * FILE: config/businessProfile.js — What staff can edit on a business profile (Page 6)
 *
 * PURPOSE: The fixed fields of a business profile on the Transparency page, how a form is read and
 *          checked, and how a saved version maps to the live `businesses` row.
 *
 * STORAGE (the hybrid model in db/ERD.md "How CMS editing works"):
 *   content_items  one per business (entity_type 'business', entity_id = businesses.id)
 *   content_versions.body  { name, summary, province, pillar_key, start_month, self_sustain_target, listed }
 *                          all strings: pillar_key and self_sustain_target may be '', listed is 'yes' | 'no'
 *   businesses     the LIVE row the public page reads. Only publishing copies a version into it
 *                  (toLiveRow); 'listed' becomes published_at (set = shown on the Transparency page).
 *
 * NOT IN THE PROFILE: employees, revenue and progress toward self-sustaining. They come only from
 * approved business-figures field reports through headline_results (Page 10). Staff add those reports
 * on the same edit page (controllers/cmsBusiness.controller.js addFigures), separate from the versions.
 * The self-sustaining target is the revenue the business needs to cover its costs; publishing a new one
 * recalculates the progress figure.
 *
 * USED BY: controllers/cmsBusiness.controller.js, controllers/info.controller.js (previews)
 */

const { PILLARS, PROVINCES } = require('./constants');
const { cleanText } = require('./contentSections');

const MAX = { name: 200, summary: 600 };
const FIELDS = ['name', 'summary', 'province', 'pillar_key', 'start_month', 'self_sustain_target', 'listed'];

// Labels for errors, history ("what changed") and the form.
const LABELS = {
  name: 'Business name',
  summary: 'Summary',
  province: 'Province',
  pillar_key: 'Pillar',
  start_month: 'Started',
  self_sustain_target: 'Self-sustaining target',
  listed: 'Shown on the Transparency page',
};

const charCount = (s) => [...s].length;
const isOption = (list, v) => list.some((o) => (o.value ?? o.key) === v);
const isMonth = (v) => /^(19[9]\d|20\d\d)-(0[1-9]|1[0-2])$/.test(v);
// SBD with up to 2 decimals; commas and spaces people type are dropped first.
const cleanMoney = (v) => String(v ?? '').replace(/[\s,]/g, '').replace(/^SBD/i, '');
const isMoney = (v) => /^\d{1,10}(\.\d{1,2})?$/.test(v) && Number(v) > 0;

/** Reads a submitted form into { values (body shape), errors { field: message } }. */
function readForm(formBody = {}) {
  const v = {
    name: cleanText(formBody.name),
    summary: cleanText(formBody.summary),
    province: cleanText(formBody.province),
    pillar_key: cleanText(formBody.pillar_key),
    start_month: cleanText(formBody.start_month),
    self_sustain_target: cleanMoney(cleanText(formBody.self_sustain_target)),
    listed: formBody.listed === 'yes' ? 'yes' : 'no',
  };
  const errors = {};
  if (!v.name) errors.name = 'Enter the business name.';
  else if (charCount(v.name) > MAX.name) errors.name = `Keep the name to ${MAX.name} characters or fewer.`;
  if (!v.summary) errors.summary = 'Write a short summary of what the business does.';
  else if (charCount(v.summary) > MAX.summary) errors.summary = `Keep the summary to ${MAX.summary} characters or fewer (it’s ${charCount(v.summary)} now).`;
  if (!isOption(PROVINCES, v.province)) errors.province = 'Choose a province.';
  if (v.pillar_key && !isOption(PILLARS, v.pillar_key)) errors.pillar_key = 'Choose a pillar from the list.';
  if (!isMonth(v.start_month)) errors.start_month = 'Choose the month the business started.';
  if (v.self_sustain_target && !isMoney(v.self_sustain_target)) {
    errors.self_sustain_target = 'Enter an amount in SBD above zero, like 15000 or 15000.50, or leave it blank.';
  }
  if (v.self_sustain_target) v.self_sustain_target = Number(v.self_sustain_target).toFixed(2);
  return { values: v, errors };
}

// Postgres date → 'YYYY-MM' as written (date columns come back as local-midnight Dates).
function monthOf(date) {
  if (!date) return '';
  if (typeof date === 'string') return date.slice(0, 7);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** A live businesses row as a version body (version 1 for businesses that existed before versioning). */
function bodyFromRow(row) {
  return {
    name: row.name,
    summary: row.summary,
    province: row.province,
    pillar_key: row.pillar_key || '',
    start_month: monthOf(row.start_date),
    self_sustain_target: row.self_sustain_target == null ? '' : Number(row.self_sustain_target).toFixed(2),
    listed: row.published_at ? 'yes' : 'no',
  };
}

/** A stored body with every field present, in a fixed key order (so two bodies compare reliably). */
function normalize(body) {
  const src = body && typeof body === 'object' ? body : {};
  return Object.fromEntries(FIELDS.map((f) => {
    const value = typeof src[f] === 'string' ? src[f] : '';
    return [f, f === 'listed' ? (value === 'yes' ? 'yes' : 'no') : value];
  }));
}

/** Columns to write into the live businesses row when a version is published. */
function toLiveRow(body, existing) {
  const b = normalize(body);
  return {
    name: b.name,
    summary: b.summary,
    province: b.province,
    pillar_key: b.pillar_key || null,
    start_date: `${b.start_month}-01`,
    self_sustain_target: b.self_sustain_target ? Number(b.self_sustain_target) : null,
    // Keep the first publish date while it stays listed; hiding it clears it.
    published_at: b.listed === 'yes' ? (existing?.published_at || new Date()) : null,
  };
}

/** Labels of the fields that differ between two bodies, e.g. ['Summary', 'Shown on the Transparency page: no']. */
function changedFields(before, after) {
  const a = normalize(before);
  const b = normalize(after);
  return FIELDS.filter((f) => a[f] !== b[f])
    .map((f) => (f === 'listed' ? `${b.listed === 'yes' ? 'Shown on' : 'Hidden from'} the Transparency page` : LABELS[f]));
}

module.exports = {
  MAX, FIELDS, LABELS, readForm, bodyFromRow, normalize, toLiveRow, changedFields, monthOf, cleanMoney,
};
