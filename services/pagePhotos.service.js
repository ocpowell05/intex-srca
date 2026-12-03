/**
 * FILE: services/pagePhotos.service.js — Which photo each fixed photo place on a public page shows (Page 6)
 *
 * PURPOSE: Image fields (config/contentSections.js, type 'image') store { photo_id, alt }. This turns them into
 *          what a view needs, and says what stops a version with uploaded photos from being published.
 *
 *   withPhotos(pageKey, content, { preview })  content with each image field as
 *       { photo_id, alt, src, width, height, uploaded }:
 *       • public page: an uploaded photo only while it passes the consent rule (checked on every request, so a
 *         withdrawn consent hides it at once, even on a restored old version); otherwise the original photo
 *         (public/images) with its original description. Public src is /site-photos/:id (home.controller.js).
 *       • staff preview: the uploaded photo through the staff-only image route, whatever its consent status.
 *       Without a database every place shows its original photo.
 *   publishProblems(pageKey, body, trx)  ["Our founders: Photo: needs consent. …"] ([] = can be published).
 *
 * USED BY: controllers/home.controller.js, controllers/about.controller.js (renderers, also used for previews),
 *          controllers/cms.controller.js
 */

const Photo = require('../models/photo.model');
const { imageFields } = require('../config/contentSections');
const { PHOTO_CONSENT_STATUSES } = require('../config/constants');

const statusInfo = (value) => PHOTO_CONSENT_STATUSES.find((s) => s.value === value);
const ids = (pageKey, content) => imageFields(pageKey).map((x) => content[x.section.key][x.field.key].photo_id).filter(Boolean);

async function withPhotos(pageKey, content, { preview = false } = {}) {
  const fields = imageFields(pageKey);
  if (!fields.length) return content;
  let usable = new Set();
  const wanted = ids(pageKey, content);
  if (wanted.length && !preview) {
    try {
      usable = await Photo.usableSiteIds(wanted);
    } catch (err) {
      console.error(`Site content: could not check the "${pageKey}" page photos, showing the original ones:`, err.message);
    }
  }
  const out = Object.fromEntries(Object.entries(content).map(([k, v]) => [k, { ...v }]));
  for (const { section, field } of fields) {
    const v = content[section.key][field.key];
    const size = { width: field.slot.width, height: field.slot.height };
    if (v.photo_id && (preview || usable.has(v.photo_id))) {
      out[section.key][field.key] = { ...v, ...size, uploaded: true, src: preview ? `/admin/consent/photos/${v.photo_id}/file` : `/site-photos/${v.photo_id}` };
    } else {
      // The original photo. Its description is the saved one, unless this replaces an uploaded photo that can't be shown.
      const alt = field.decorative ? '' : (v.photo_id ? field.default.alt : v.alt);
      out[section.key][field.key] = { photo_id: null, alt, ...size, uploaded: false, src: field.default.src };
    }
  }
  return out;
}

async function publishProblems(pageKey, body, trx) {
  const fields = imageFields(pageKey);
  const rows = await Photo.getSitePhotos(ids(pageKey, body), trx);
  const problems = [];
  for (const { section, field } of fields) {
    const id = body[section.key][field.key].photo_id;
    if (!id) continue;
    const label = `${section.label}: ${field.label}`;
    const p = rows.get(id);
    if (!p) {
      problems.push(`${label}: the uploaded photo has been deleted. Upload another one, or tick “Use the original photo again” in the editor.`);
    } else if (!statusInfo(p.consent_status).usable) {
      problems.push(`${label}: ${statusInfo(p.consent_status).label.toLowerCase()}. Record it on the Photos & consent page (photo #${id}), or answer “No” to “Does the photo show people?” there if nobody is in it.`);
    }
  }
  return problems;
}

module.exports = { withPhotos, publishProblems, statusInfo };
