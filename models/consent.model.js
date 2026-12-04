/**
 * FILE: models/consent.model.js
 *
 * TABLES: consents (given_by, relationship, given_at, guardian_name, guardian_consent_at, scope, form_file, withdrawn_at, withdrawn_by),
 *         photo_consents (one row per person in a photo: photo_id, consent_id), consent_audit
 * PURPOSE: Who gave consent and when, guardian consent for children, withdrawals. Exposes a reusable 'publicly visible' filter for other models.
 * USED BY: Page 7 (manage), Pages 2/3 (filter public media), Page 6 (publish check), Page 8/9 (field photos)
 *
 * THE RULE (db/ERD.md "Publicly visible photo or story"): a photo may appear on the public website when
 *   it shows no people, OR it has at least one consent (one per person shown, in photo_consents) and EVERY
 *   one of them is usable: not withdrawn, covers the website (scope 'website' or 'all'), and, for a child,
 *   comes from a parent or guardian (relationship 'parent' / 'guardian'), or else records a parent's or
 *   guardian's name and consent date separately.
 *   statusOf(photo)             → one of PHOTO_CONSENT_STATUSES (config/constants.js) for staff pages; the
 *                                 photo carries its consents as an array (select consentsJson())
 *   whereUsableOnWebsite(q, t)  → the same rule as a query filter; public pages MUST use it for photos
 *   whereStoryUsableOnWebsite(q) → the consent half of the rule for stories (they always need a consent)
 *   storyConsentStatus(consent) → statusOf for a story's consent (a story always features a person)
 *
 * Every consent change writes a consent_audit row (who, when, before/after), which survives deletes.
 * photos.consent_id is kept in step with photo_consents (the first person linked, null when none) for code
 * that still reads it during a deploy; photo_consents is the source of truth.
 * All queries use the shared Knex instance from config/db.js. Pass a transaction (trx) to run inside one.
 */

const db = require('../config/db');
const { PHOTO_CONSENT_STATUSES } = require('../config/constants');

const WEBSITE_SCOPES = ['website', 'all'];
const GUARDIAN_RELATIONSHIPS = ['parent', 'guardian']; // their consent counts as guardian consent for a child

// ---------- the rule ----------

// The worst problem wins: a photo is only as usable as its least usable consent.
const PROBLEM_ORDER = ['withdrawn', 'guardian_needed', 'not_for_website'];

/** Status of one consent (a consents row, or null) by the rule, as if for a photo that shows people. */
function consentStatus(c) {
  if (!c) return 'missing';
  if (c.withdrawn_at) return 'withdrawn';
  if (c.subject_is_minor && !GUARDIAN_RELATIONSHIPS.includes(c.relationship)
    && !(c.guardian_name && c.guardian_consent_at)) return 'guardian_needed';
  if (!WEBSITE_SCOPES.includes(c.scope)) return 'not_for_website';
  return 'ok';
}

/**
 * @param {object} p photo row with shows_people and consents [{ withdrawn_at, subject_is_minor, relationship,
 *                   guardian_name, guardian_consent_at, scope }] (see consentsJson)
 * @returns {string} a PHOTO_CONSENT_STATUSES value
 */
function statusOf(p) {
  if (!p.shows_people) return 'no_people';
  const list = p.consents || [];
  if (!list.length) return 'missing';
  const found = new Set(list.map(consentStatus));
  return PROBLEM_ORDER.find((s) => found.has(s)) || 'ok';
}
const isUsable = (p) => PHOTO_CONSENT_STATUSES.find((s) => s.value === statusOf(p)).usable;

/** Status of a story's consent (a consents row, or null), by the same rule as a photo that shows people. */
const storyConsentStatus = consentStatus;

// SQL: the consent row `alias` is usable on the website (null-safe, so a missing value never counts as usable).
const usableSql = (alias) => `(${alias}.withdrawn_at IS NULL
  AND COALESCE(${alias}.scope, '') IN (${WEBSITE_SCOPES.map((v) => `'${v}'`).join(', ')})
  AND (${alias}.subject_is_minor IS NOT TRUE
    OR COALESCE(${alias}.relationship, '') IN (${GUARDIAN_RELATIONSHIPS.map((v) => `'${v}'`).join(', ')})
    OR (${alias}.guardian_name IS NOT NULL AND ${alias}.guardian_consent_at IS NOT NULL)))`;

// Subquery for stories: the story's single consent is usable.
function usableConsent(table) {
  return db('consents as uc').select(db.raw('1'))
    .whereRaw(`uc.id = ${table}.consent_id`)
    .whereRaw(usableSql('uc'));
}

/** Query filter: only photos the public website may show. Use on every public photo query. */
function whereUsableOnWebsite(q, table = 'photos') {
  return q.where((w) => w.where(`${table}.shows_people`, false).orWhere((h) => h
    .whereExists(db('photo_consents as pc').select(db.raw('1')).whereRaw(`pc.photo_id = ${table}.id`))
    .whereNotExists(db('photo_consents as pc').select(db.raw('1'))
      .join('consents as uc', 'uc.id', 'pc.consent_id')
      .whereRaw(`pc.photo_id = ${table}.id`)
      .whereRaw(`NOT ${usableSql('uc')}`))));
}

/** Query filter for stories: a story always features a person, so it always needs a usable consent. */
function whereStoryUsableOnWebsite(q, table = 'stories') {
  return q.whereExists(usableConsent(table));
}

/**
 * Select column: the photo's consents as a JSON array "consents", in the order they were linked
 * [{ id, subject_name, subject_is_minor, relationship, scope, guardian_name, guardian_consent_at, withdrawn_at }].
 * Add it to any photo query whose rows go through statusOf.
 */
function consentsJson(table = 'photos', knex = db) {
  return knex.raw(`(SELECT COALESCE(json_agg(json_build_object(
      'id', jc.id, 'subject_name', jc.subject_name, 'subject_is_minor', jc.subject_is_minor,
      'relationship', jc.relationship, 'scope', jc.scope, 'guardian_name', jc.guardian_name,
      'guardian_consent_at', jc.guardian_consent_at, 'withdrawn_at', jc.withdrawn_at)
      ORDER BY jpc.created_at, jpc.id), '[]'::json)
    FROM photo_consents jpc JOIN consents jc ON jc.id = jpc.consent_id
    WHERE jpc.photo_id = ${table}.id) AS consents`);
}

// ---------- photos with their consent ----------

function photoQuery() {
  return db('photos')
    .select('photos.*', consentsJson(),
      db.raw('COALESCE(photos.project_id, fe.project_id) AS any_project_id'),
      'p.name as project_name', 'fe.status as entry_status', 'u.name as uploaded_by_name')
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
  return db('photos').select('photos.id', 'photos.caption', 'photos.alt_text')
    .join('photo_consents as pc', 'pc.photo_id', 'photos.id')
    .where({ 'pc.consent_id': consentId, 'photos.upload_status': 'complete' })
    .whereNot('photos.id', exceptPhotoId).orderBy('photos.id');
}

/** The full consent rows linked to a photo, in the order they were linked (one per person shown). */
function getForPhoto(photoId, trx = db) {
  return trx('photo_consents as pc')
    .join('consents as c', 'c.id', 'pc.consent_id')
    .leftJoin('users as r', 'r.id', 'c.recorded_by').leftJoin('users as w', 'w.id', 'c.withdrawn_by')
    .where('pc.photo_id', photoId)
    .select('c.*', 'r.name as recorded_by_name', 'w.name as withdrawn_by_name')
    .orderBy('pc.created_at').orderBy('pc.id');
}

/** Whether consentId is linked to the photo. */
async function isLinked(photoId, consentId, trx = db) {
  return Boolean(await trx('photo_consents').where({ photo_id: photoId, consent_id: consentId }).first('id'));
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

// photos.consent_id follows photo_consents: the first person linked, or null (see the file header).
async function syncPrimaryConsent(photoId, trx) {
  const first = await trx('photo_consents').where({ photo_id: photoId }).orderBy('created_at').orderBy('id').first('consent_id');
  await trx('photos').where({ id: photoId }).update({ consent_id: first ? first.consent_id : null });
}

/** Link a consent to a photo (no-op if already linked) and keep photos.consent_id in step. Inside a transaction. */
async function attach(photoId, consentId, userId, trx) {
  await trx('photo_consents').insert({ photo_id: photoId, consent_id: consentId, created_by: userId })
    .onConflict(['photo_id', 'consent_id']).ignore();
  await syncPrimaryConsent(photoId, trx);
}

/** Record a new consent (another person in the photo) and attach it to the photo. */
async function createForPhoto(photoId, data, userId, trx = null) {
  const run = async (t) => {
    const [c] = await t('consents').insert({ ...data, recorded_by: userId }).returning('*');
    await attach(photoId, c.id, userId, t);
    await audit(t, { consentId: c.id, photoId, action: 'created', userId, after: snap(c) });
    return c;
  };
  return trx ? run(trx) : db.transaction(run);
}

/** Attach an existing (active) consent to the photo too. Returns null if it's withdrawn or missing. */
async function linkToPhoto(photoId, consentId, userId) {
  return db.transaction(async (trx) => {
    const c = await trx('consents').where({ id: consentId }).whereNull('withdrawn_at').first();
    if (!c) return null;
    await attach(photoId, c.id, userId, trx);
    await audit(trx, { consentId: c.id, photoId, action: 'updated', userId, after: snap(c), reason: `Also covers photo #${photoId}` });
    return c;
  });
}

/**
 * Take a person off a photo (linked by mistake). The consent itself is kept, with any other photos it
 * covers. Returns the consent, or null if it wasn't linked.
 */
async function unlinkFromPhoto(photoId, consentId, userId) {
  return db.transaction(async (trx) => {
    const removed = await trx('photo_consents').where({ photo_id: photoId, consent_id: consentId }).del();
    if (!removed) return null;
    await syncPrimaryConsent(photoId, trx);
    const c = await trx('consents').where({ id: consentId }).first();
    await audit(trx, { consentId, photoId, action: 'updated', userId, before: snap(c), reason: `Removed from photo #${photoId}` });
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

// Change log for a photo and its consents (consentIds: one id, or an array), newest first.
function getAudit(photoId, consentIds) {
  const ids = [].concat(consentIds || []).filter(Boolean);
  return db('consent_audit as a').select('a.*', 'u.name as changed_by_name')
    .leftJoin('users as u', 'u.id', 'a.changed_by')
    .where((w) => {
      w.where({ 'a.item_type': 'photo', 'a.item_id': photoId });
      if (ids.length) w.orWhereIn('a.consent_id', ids);
    })
    .orderBy('a.changed_at', 'desc').orderBy('a.id', 'desc').limit(100);
}

module.exports = {
  WEBSITE_SCOPES, GUARDIAN_RELATIONSHIPS, statusOf, consentStatus, isUsable, whereUsableOnWebsite, whereStoryUsableOnWebsite,
  storyConsentStatus, consentsJson, listPhotos, getPhoto, photosWithConsent, getForPhoto, isLinked,
  getById, listActive, listForStories, createForPhoto, linkToPhoto, unlinkFromPhoto, update, withdraw, reinstate,
  updatePhotoDetails, deletePhoto, getAudit,
};
