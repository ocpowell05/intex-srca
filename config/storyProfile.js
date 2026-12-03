/**
 * FILE: config/storyProfile.js — What staff can edit on a success story (Page 6)
 *
 * PURPOSE: The fixed fields of a story, how a form is read and checked, and how a saved version maps to
 *          the live `stories` row and its photos.
 *
 * STORAGE (the hybrid model in db/ERD.md "How CMS editing works"):
 *   content_items  one per story (entity_type 'story', entity_id = stories.id)
 *   content_versions.body  { title, body, pillar_key, project_id, person_name, consent_id, photo_ids, listed }
 *                          strings except photo_ids (ascending photo ids); '' = not set; listed 'yes' | 'no'
 *   stories        the LIVE row the public pages read; photos.story_id links its photos. Only publishing
 *                  copies a version into them (toLiveRow + Story.setPhotos).
 *
 * CONSENT (models/consent.model.js holds the rule): a story can only be published as shown when its consent
 * is usable for the website (not withdrawn, covers the website, guardian consent for a child) and every
 * photo it uses passes the photo rule. That is checked when publishing (controllers/cmsStory.controller.js
 * publishProblems), and the public queries check it AGAIN on every request, so a consent withdrawn later,
 * or an old version restored, can never put a story or photo back on the site.
 *
 * TEXT: plain text. A blank line starts a new paragraph; everything else collapses to single spaces.
 *
 * USED BY: controllers/cmsStory.controller.js
 */

const { PILLARS } = require('./constants');
const { cleanText } = require('./contentSections');

const MAX = { title: 200, body: 5000, person_name: 200 };
const MAX_PHOTOS = 6;
const FIELDS = ['title', 'body', 'pillar_key', 'project_id', 'person_name', 'consent_id', 'photo_ids', 'listed'];

const LABELS = {
  title: 'Title',
  body: 'Story',
  pillar_key: 'Pillar',
  project_id: 'Project',
  person_name: 'Person’s name',
  consent_id: 'Consent',
  photo_ids: 'Photos',
  listed: 'Shown on the website',
};

const charCount = (s) => [...s].length;
const idString = (v) => (/^\d{1,9}$/.test(String(v ?? '').trim()) && Number(v) > 0 ? String(Number(v)) : '');

// Paragraphs survive (split on blank lines); inside each, all whitespace collapses as in page text.
function cleanParagraphs(value) {
  return (typeof value === 'string' ? value : '')
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/)
    .map(cleanText)
    .filter(Boolean)
    .join('\n\n');
}

// Photo ids from a form (one value or an array) or a stored body: unique, ascending numbers.
function photoIds(value) {
  const list = Array.isArray(value) ? value : (value == null || value === '' ? [] : [value]);
  return [...new Set(list.map(idString).filter(Boolean).map(Number))].sort((a, b) => a - b);
}

/**
 * Reads a submitted form into { values (body shape), errors { field: message } }.
 * Whether project, consent and photo ids exist is checked by the controller, which has the lists.
 */
function readForm(formBody = {}) {
  const v = {
    title: cleanText(formBody.title),
    body: cleanParagraphs(formBody.body),
    pillar_key: cleanText(formBody.pillar_key),
    project_id: idString(formBody.project_id),
    person_name: cleanText(formBody.person_name),
    consent_id: idString(formBody.consent_id),
    photo_ids: photoIds(formBody.photo_ids),
    listed: formBody.listed === 'yes' ? 'yes' : 'no',
  };
  const errors = {};
  if (!v.title) errors.title = 'Enter a title.';
  else if (charCount(v.title) > MAX.title) errors.title = `Keep the title to ${MAX.title} characters or fewer.`;
  if (!v.body) errors.body = 'Write the story.';
  else if (charCount(v.body) > MAX.body) errors.body = `Keep the story to ${MAX.body.toLocaleString('en-AU')} characters or fewer (it’s ${charCount(v.body).toLocaleString('en-AU')} now).`;
  if (charCount(v.person_name) > MAX.person_name) errors.person_name = `Keep the name to ${MAX.person_name} characters or fewer.`;
  if (v.pillar_key && !PILLARS.some((p) => p.key === v.pillar_key)) errors.pillar_key = 'Choose a pillar from the list.';
  if (v.photo_ids.length > MAX_PHOTOS) errors.photo_ids = `Choose up to ${MAX_PHOTOS} photos.`;
  return { values: v, errors };
}

/** A live stories row (and its photo ids) as a version body: version 1 for stories added before versioning. */
function bodyFromRow(row, ids = []) {
  return normalize({
    title: row.title,
    body: row.body,
    pillar_key: row.pillar_key || '',
    project_id: row.project_id ? String(row.project_id) : '',
    person_name: row.person_name || '',
    consent_id: row.consent_id ? String(row.consent_id) : '',
    photo_ids: ids,
    listed: row.published_at ? 'yes' : 'no',
  });
}

/** A stored body with every field present, in a fixed key order (so two bodies compare reliably). */
function normalize(body) {
  const src = body && typeof body === 'object' ? body : {};
  const str = (f) => (typeof src[f] === 'string' ? src[f] : '');
  return {
    title: str('title'),
    body: str('body'),
    pillar_key: str('pillar_key'),
    project_id: idString(src.project_id),
    person_name: str('person_name'),
    consent_id: idString(src.consent_id),
    photo_ids: photoIds(src.photo_ids),
    listed: src.listed === 'yes' ? 'yes' : 'no',
  };
}

/** Columns to write into the live stories row when a version is published. Photos are set separately. */
function toLiveRow(body, existing) {
  const b = normalize(body);
  return {
    title: b.title,
    body: b.body,
    pillar_key: b.pillar_key || null,
    project_id: b.project_id ? Number(b.project_id) : null,
    person_name: b.person_name || null,
    consent_id: b.consent_id ? Number(b.consent_id) : null,
    // Keep the first publish date (shown on the story) while it stays listed; hiding it clears it.
    published_at: b.listed === 'yes' ? (existing?.published_at || new Date()) : null,
  };
}

/** Labels of the fields that differ between two bodies, e.g. ['Story', 'Photos', 'Hidden from the website']. */
function changedFields(before, after) {
  const a = normalize(before);
  const b = normalize(after);
  return FIELDS.filter((f) => JSON.stringify(a[f]) !== JSON.stringify(b[f]))
    .map((f) => (f === 'listed' ? (b.listed === 'yes' ? 'Shown on the website' : 'Hidden from the website') : LABELS[f]));
}

const paragraphs = (body) => String(body).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

module.exports = {
  MAX, MAX_PHOTOS, FIELDS, LABELS, readForm, bodyFromRow, normalize, toLiveRow, changedFields, paragraphs,
};
