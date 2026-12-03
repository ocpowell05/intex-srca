/**
 * FILE: models/consent.model.js
 *
 * TABLES: consents (given_by, relationship, given_at, guardian_name, guardian_consent_at, scope, form_file, withdrawn_at, withdrawn_by), consent_audit
 * PURPOSE: Who gave consent and when, guardian consent for children, withdrawals. Exposes a reusable 'publicly visible' filter for other models.
 * USED BY: Page 7 (manage), Pages 2/3 (filter public media), Page 6 (publish check), Page 8/9 (field photos)
 *
 * THE RULE (db/ERD.md "Publicly visible photo or story"): a photo may appear on the public website when
 *   it shows no people, OR it has a consent that is not withdrawn, covers the website (scope 'website'
 *   or 'all'), and, for a child, comes from a parent or guardian (relationship 'parent' / 'guardian'),
 *   or else records a parent's or guardian's name and consent date separately.
 *   statusOf(photo)             → one of PHOTO_CONSENT_STATUSES (config/constants.js) for staff pages
 *   whereUsableOnWebsite(q, t)  → the same rule as a query filter; public pages MUST use it for photos
 *   whereStoryUsableOnWebsite(q) → the consent half of the rule for stories (they always need a consent)
 *   storyConsentStatus(consent) → statusOf for a story's consent (a story always features a person)
 *
 * Every consent change writes a consent_audit row (who, when, before/after), which survives deletes.
 * All queries use the shared Knex instance from config/db.js. Pass a transaction (trx) to run inside one.
 */

const db = require('../config/db');
const { PHOTO_CONSENT_STATUSES } = require('../config/constants');

const WEBSITE_SCOPES = ['website', 'all'];
const GUARDIAN_RELATIONSHIPS = ['parent', 'guardian']; // their consent counts as guardian consent for a child

// ---------- the rule ----------

/**
 * @param {object} p photo row joined with its consent as c_* columns (see photoQuery)
 * @returns {string} a PHOTO_CONSENT_STATUSES value
 */
function statusOf(p) {
  if (!p.shows_people) return 'no_people';
  if (!p.consent_id) return 'missing';
  if (p.c_withdrawn_at) return 'withdrawn';
  if (p.c_subject_is_minor && !GUARDIAN_RELATIONSHIPS.includes(p.c_relationship)
    && !(p.c_guardian_name && p.c_guardian_consent_at)) return 'guardian_needed';
  if (!WEBSITE_SCOPES.includes(p.c_scope)) return 'not_for_website';
  return 'ok';
}
const isUsable = (p) => PHOTO_CONSENT_STATUSES.find((s) => s.value === statusOf(p)).usable;

/** Status of a story's consent (a consents row, or null), by the same rule as a photo that shows people. */
function storyConsentStatus(c) {
  return statusOf({
    shows_people: true,
    consent_id: c ? c.id : null,
    c_withdrawn_at: c?.withdrawn_at,
    c_subject_is_minor: c?.subject_is_minor,
    c_relationship: c?.relationship,
    c_guardian_name: c?.guardian_name,
    c_guardian_consent_at: c?.guardian_consent_at,
    c_scope: c?.scope,
  });
}

// Subquery: the row's consent is not withdrawn, covers the website, and (for a child) has guardian consent.
function usableConsent(table) {
  return db('consents as uc').select(db.raw('1'))
    .whereRaw(`uc.id = ${table}.consent_id`)
    .whereNull('uc.withdrawn_at')
    .whereIn('uc.scope', WEBSITE_SCOPES)
    .where((m) => m.where('uc.subject_is_minor', false)
      .orWhereIn('uc.relationship', GUARDIAN_RELATIONSHIPS)
      .orWhere((g) => g.whereNotNull('uc.guardian_name').whereNotNull('uc.guardian_consent_at')));
}

/** Query filter: only photos the public website may show. Use on every public photo query. */
function whereUsableOnWebsite(q, table = 'photos') {
  return q.where((w) => w.where(`${table}.shows_people`, false).orWhereExists(usableConsent(table)));
}

/** Query filter for stories: a story always features a person, so it always needs a usable consent. */
function whereStoryUsableOnWebsite(q, table = 'stories') {
  return q.whereExists(usableConsent(table));
}

// ---------- photos with their consent ----------

function photoQuery() {
  return db('photos')
    .select('photos.*',
      'c.subject_name as c_subject_name', 'c.subject_is_minor as c_subject_is_minor', 'c.scope as c_scope',
      'c.relationship as c_relationship',
      'c.guardian_name as c_guardian_name', 'c.guardian_consent_at as c_guardian_consent_at',
      'c.withdrawn_at as c_withdrawn_at',
      db.raw('COALESCE(photos.project_id, fe.project_id) AS any_project_id'),
      'p.name as project_name', 'fe.status as entry_status', 'u.name as uploaded_by_name')
    .leftJoin('consents as c', 'c.id', 'photos.consent_id')
    .leftJoin('field_entries as fe', 'fe.id', 'photos.field_entry_id')
    .leftJoin('projects as p', 'p.id', db.raw('COALESCE(photos.project_id, fe.project_id)'))
    .leftJoin('users as u', 'u.id', 'photos.uploaded_by')
    .where('photos.upload_status', 'complete');
}

/**
 * All finished photos with their consent status, newest first, plus a count per status.
 * @param {object} f { status, projectId }
 */
async function listPhotos(f = {}) {
  const q = photoQuery().orderByRaw('COALESCE(photos.taken_at, photos.created_at) DESC').limit(500);
  if (f.projectId) q.whereRaw('COALESCE(photos.project_id, fe.project_id) = ?', [f.projectId]);
  const rows = (await q).map((p) => ({ ...p, consent_status: statusOf(p) }));
  const counts = Object.fromEntries(PHOTO_CONSENT_STATUSES.map((s) => [s.value, 0]));
  for (const p of rows) counts[p.consent_status] += 1;
  return { photos: f.status ? rows.filter((p) => p.consent_status === f.status) : rows, counts };
}

async function getPhoto(id) {
  const p = await photoQuery().where('photos.id', id).first();
  return p ? { ...p, consent_status: statusOf(p) } : null;
}

// Other photos covered by the same consent (one consent can cover several photos of a person).
function photosWithConsent(consentId, exceptPhotoId) {
  return db('photos').select('id', 'caption', 'alt_text')
    .where({ consent_id: consentId, upload_status: 'complete' }).whereNot('id', exceptPhotoId).orderBy('id');
}

// ---------- consents ----------

function getById(id, trx = db) {
  return trx('consents as c').select('c.*', 'r.name as recorded_by_name', 'w.name as withdrawn_by_name')
    .leftJoin('users as r', 'r.id', 'c.recorded_by').leftJoin('users as w', 'w.id', 'c.withdrawn_by')
    .where('c.id', id).first();
}

/** Every consent with its status for a story, for the story form (withdrawn ones too, so an old choice still shows). */
async function listForStories(trx = db) {
  const rows = await trx('consents')
    .select('id', 'subject_name', 'subject_is_minor', 'given_by_name', 'relationship', 'scope', 'given_at',
      'guardian_name', 'guardian_consent_at', 'withdrawn_at')
    .orderBy('subject_name').orderBy('id').limit(1000);
  return rows.map((c) => ({ ...c, status: storyConsentStatus(c) }));
}

// Consents staff can attach to another photo of the same person (not withdrawn).
function listActive() {
  return db('consents').select('id', 'subject_name', 'given_at', 'subject_is_minor', 'scope')
    .whereNull('withdrawn_at').orderBy('subject_name').limit(500);
}

// The consent columns an audit snapshot keeps (no internal ids beyond the consent's own).
const snap = (c) => (c ? {
  subject_name: c.subject_name, subject_is_minor: c.subject_is_minor, given_by_name: c.given_by_name,
  relationship: c.relationship, method: c.method, scope: c.scope, given_at: c.given_at,
  guardian_name: c.guardian_name, guardian_consent_at: c.guardian_consent_at, form_file_path: c.form_file_path,
  notes: c.notes, withdrawn_at: c.withdrawn_at, withdrawal_reason: c.withdrawal_reason,
} : null);

function audit(trx, { consentId = null, photoId = null, action, userId, before = null, after = null, reason = null }) {
  return trx('consent_audit').insert({
    consent_id: consentId,
    item_type: photoId ? 'photo' : null,
    item_id: photoId,
    action,
    changed_by: userId,
    before: before ? JSON.stringify(before) : null,
    after: after ? JSON.stringify(after) : null,
    reason,
  });
}

/** Record a new consent and attach it to the photo. */
async function createForPhoto(photoId, data, userId) {
  return db.transaction(async (trx) => {
    const previous = await trx('photos').where({ id: photoId }).first('consent_id');
    const [c] = await trx('consents').insert({ ...data, recorded_by: userId }).returning('*');
    await trx('photos').where({ id: photoId }).update({ consent_id: c.id });
    await audit(trx, { consentId: c.id, photoId, action: 'created', userId, after: snap(c),
      reason: previous && previous.consent_id ? `Replaced consent #${previous.consent_id} on this photo` : null });
    return c;
  });
}

/** Attach an existing (active) consent to the photo. Returns null if it's withdrawn or missing. */
async function linkToPhoto(photoId, consentId, userId) {
  return db.transaction(async (trx) => {
    const c = await trx('consents').where({ id: consentId }).whereNull('withdrawn_at').first();
    if (!c) return null;
    await trx('photos').where({ id: photoId }).update({ consent_id: c.id });
    await audit(trx, { consentId: c.id, photoId, action: 'updated', userId, after: snap(c), reason: `Also covers photo #${photoId}` });
    return c;
  });
}

async function update(consentId, data, userId, photoId = null) {
  return db.transaction(async (trx) => {
    const before = await trx('consents').where({ id: consentId }).forUpdate().first();
    if (!before) return null;
    const [after] = await trx('consents').where({ id: consentId }).update({ ...data, updated_at: trx.fn.now() }).returning('*');
    await audit(trx, { consentId, photoId, action: 'updated', userId, before: snap(before), after: snap(after) });
    return after;
  });
}

async function withdraw(consentId, reason, userId, photoId = null) {
  return db.transaction(async (trx) => {
    const before = await trx('consents').where({ id: consentId }).whereNull('withdrawn_at').forUpdate().first();
    if (!before) return null;
    const [after] = await trx('consents').where({ id: consentId })
      .update({ withdrawn_at: trx.fn.now(), withdrawn_by: userId, withdrawal_reason: reason, updated_at: trx.fn.now() }).returning('*');
    await audit(trx, { consentId, photoId, action: 'withdrawn', userId, before: snap(before), after: snap(after), reason });
    return after;
  });
}

async function reinstate(consentId, reason, userId, photoId = null) {
  return db.transaction(async (trx) => {
    const before = await trx('consents').where({ id: consentId }).whereNotNull('withdrawn_at').forUpdate().first();
    if (!before) return null;
    const [after] = await trx('consents').where({ id: consentId })
      .update({ withdrawn_at: null, withdrawn_by: null, withdrawal_reason: null, updated_at: trx.fn.now() }).returning('*');
    await audit(trx, { consentId, photoId, action: 'reinstated', userId, before: snap(before), after: snap(after), reason });
    return after;
  });
}

/** Photo caption, alt text and "shows people" (logged, since it changes whether consent is needed). */
async function updatePhotoDetails(photoId, details, userId) {
  return db.transaction(async (trx) => {
    const before = await trx('photos').where({ id: photoId }).first('caption', 'alt_text', 'shows_people', 'consent_id');
    await trx('photos').where({ id: photoId }).update(details);
    if (before.shows_people !== details.shows_people) {
      await audit(trx, { consentId: before.consent_id, photoId, action: 'updated', userId,
        reason: details.shows_people ? 'Marked as showing people (needs consent)' : 'Marked as showing no people (no consent needed)' });
    }
  });
}

/** Delete a photo row (admin); the controller removes the file. The log keeps a record. */
async function deletePhoto(photo, userId, reason) {
  return db.transaction(async (trx) => {
    await audit(trx, { consentId: photo.consent_id, photoId: photo.id, action: 'deleted', userId,
      reason: reason || `Photo deleted (${photo.original_filename || photo.file_path})` });
    await trx('photos').where({ id: photo.id }).del();
  });
}

// Change log for a photo and its consent, newest first.
function getAudit(photoId, consentId) {
  return db('consent_audit as a').select('a.*', 'u.name as changed_by_name')
    .leftJoin('users as u', 'u.id', 'a.changed_by')
    .where((w) => {
      w.where({ 'a.item_type': 'photo', 'a.item_id': photoId });
      if (consentId) w.orWhere('a.consent_id', consentId);
    })
    .orderBy('a.changed_at', 'desc').orderBy('a.id', 'desc').limit(100);
}

module.exports = {
  WEBSITE_SCOPES, GUARDIAN_RELATIONSHIPS, statusOf, isUsable, whereUsableOnWebsite, whereStoryUsableOnWebsite,
  storyConsentStatus, listPhotos, getPhoto, photosWithConsent,
  getById, listActive, listForStories, createForPhoto, linkToPhoto, update, withdraw, reinstate,
  updatePhotoDetails, deletePhoto, getAudit,
};
