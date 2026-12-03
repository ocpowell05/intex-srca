/**
 * FILE: models/photo.model.js
 *
 * TABLES: photos (+ consents for the consent rule, content_items / content_versions for published pages)
 * PURPOSE: Site page photos (Page 6): photos staff upload into a fixed place on a public page (an image field
 *          in config/contentSections.js). They are ordinary photos rows, stored under the "site/" key folder,
 *          so they appear on Photos & consent (Page 7) and follow the same consent rule as every other photo.
 * USED BY: controllers/cms.controller.js (upload, publish check), services/pagePhotos.service.js (public pages),
 *          controllers/home.controller.js (sends a public site photo), controllers/cmsStory.controller.js
 *          (alt text typed on the story form: setAltTexts)
 *
 * Other photos are still read and written by their pages' own models (project.model.js, story.model.js,
 * consent.model.js, services/fieldSync.service.js).
 * All queries use the shared Knex instance from config/db.js. Pass a transaction (trx) to run inside one.
 */

const crypto = require('crypto');
const db = require('../config/db');
const { whereUsableOnWebsite, statusOf, consentsJson } = require('./consent.model');

const SITE_FOLDER = 'site'; // storage key folder of site page photos (middleware/upload.js storePhoto)

function sitePhotos(q) {
  return q.where('photos.file_path', 'like', `${SITE_FOLDER}/%`)
    .where('photos.upload_status', 'complete')
    .where('photos.mime_type', 'like', 'image/%');
}

/**
 * Saves an uploaded, cleaned site photo (already in storage).
 * @param {object} p { file_path, mime_type, size_bytes, original_filename, caption, alt_text, shows_people, uploaded_by }
 */
async function createSitePhoto(p, trx = db) {
  const [row] = await trx('photos').insert({
    ...p,
    upload_id: crypto.randomUUID(), // required by the table (resumable field uploads); unused here
    bytes_expected: p.size_bytes,
    bytes_received: p.size_bytes,
    upload_status: 'complete',
  }).returning('*');
  return row;
}

/** Site photos by id with their consent status (consent_status), as a Map id → row. Missing ids are left out. */
async function getSitePhotos(ids, trx = db) {
  if (!ids.length) return new Map();
  const rows = await sitePhotos(trx('photos')
    .select('photos.id', 'photos.file_path', 'photos.mime_type', 'photos.caption', 'photos.alt_text',
      'photos.shows_people', 'photos.consent_id', consentsJson('photos', trx))
    .whereIn('photos.id', ids));
  return new Map(rows.map((p) => [p.id, { ...p, consent_status: statusOf(p) }]));
}

/** The ids, out of ids, of site photos the public website may show now (consent rule checked on every call). */
async function usableSiteIds(ids) {
  if (!ids.length) return new Set();
  const rows = await whereUsableOnWebsite(sitePhotos(db('photos').select('photos.id').whereIn('photos.id', ids)));
  return new Set(rows.map((r) => r.id));
}

/**
 * A site photo the public may load: usable under the consent rule AND on a page's published version.
 * A draft's photo, or one from an old version, is never sent to the public.
 */
function getPublicSitePhoto(id) {
  return whereUsableOnWebsite(sitePhotos(db('photos').select('photos.id', 'photos.file_path', 'photos.mime_type')))
    .where('photos.id', id)
    .whereExists(db('content_items as ci').select(db.raw('1'))
      .join('content_versions as cv', 'cv.id', 'ci.published_version_id')
      .where('ci.entity_type', 'page')
      // Any field of any section whose photo_id is this photo. The path is a binding: Knex reads "?" as a placeholder.
      .whereRaw("jsonb_path_exists(cv.body, ?::jsonpath, jsonb_build_object('id', photos.id))", ['$.*.* ? (@.photo_id == $id)']))
    .first();
}

/**
 * Saves alt text (the description for screen readers) for several photos at once: { [photoId]: text|null }.
 * Alt text belongs to the photo, not to a story version, so it applies wherever the photo is used.
 * Returns how many photos actually changed.
 */
async function setAltTexts(altTexts, trx = db) {
  const ids = Object.keys(altTexts).map(Number);
  if (!ids.length) return 0;
  const before = new Map((await trx('photos').whereIn('id', ids).select('id', 'alt_text')).map((r) => [r.id, r.alt_text]));
  let changed = 0;
  for (const id of ids) {
    if (!before.has(id) || (before.get(id) || null) === altTexts[id]) continue;
    await trx('photos').where({ id }).update({ alt_text: altTexts[id] });
    changed += 1;
  }
  return changed;
}

module.exports = { SITE_FOLDER, createSitePhoto, getSitePhotos, usableSiteIds, getPublicSitePhoto, setAltTexts };
