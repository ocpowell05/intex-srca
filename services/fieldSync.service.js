/**
 * FILE: services/fieldSync.service.js — Saving what the offline field app sends (Page 8 → Page 9)
 *
 * PURPOSE: The database side of /api/sync (controllers/sync.controller.js).
 *
 *   saveEntry(input, user)  one entry from the phone. Safe to call any number of times:
 *     • new client_uuid              → insert, status 'pending_review' (Page 9 queue)    → 'received'
 *     • same client_uuid, no base    → the phone re-sent a new entry; nothing changes      → 'duplicate'
 *     • base_version = server version → an edit of a synced entry: old values go to
 *                                       field_entry_revisions, version + 1, back to review → 'received'
 *     • base_version ≠ server version → someone else changed it first: BOTH copies are kept in
 *                                       entry_conflicts (snapshot shape from conflict.service)
 *                                       and the entry is marked 'conflict' for Page 9          → 'conflict'
 *     • entry_type 'story'           → saved as an unpublished story + its consent (stories,
 *                                       consents, consent_audit); idempotent by slug field-<uuid>
 *
 *   Photo uploads: photoStatus / appendPhotoChunk. Each piece is stored on its own as
 *   field/partial/<upload_id>/<start offset> (services/storage.service.js: S3 in production), so a
 *   resumed upload works even if its pieces reach different servers. When every byte has arrived the
 *   pieces are joined, the real file type is checked (JPEG/PNG/WebP from its first bytes), the photo is
 *   cleaned (services/image.service.js: GPS location and other metadata removed, at most 2000 px) and saved
 *   as field/YYYY/MM/<upload_id>.<ext>; the pieces are then deleted.
 *
 * Every consent created here writes a consent_audit row ('created'), like models/consent.model.js.
 */

const db = require('../config/db');
const storage = require('./storage.service');
const { snapshot } = require('./conflict.service');
const { cleanPhoto, ImageError } = require('./image.service');

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ENTRY_TYPES = ['visit', 'people_served', 'business_metrics'];

class SyncError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

// ---------- validation ----------

const text = (v, max) => (v == null || v === '' ? null : String(v).trim().slice(0, max) || null);
function count(v, name) {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 1e7) throw new SyncError(`${name} must be a whole number of 0 or more`);
  return n;
}
function amount(v, name, max) {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) throw new SyncError(`${name} is out of range`);
  return Math.round(n * 100) / 100;
}
function coord(v, lim) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && Math.abs(n) <= lim ? Number(n.toFixed(6)) : null;
}
function when(v, name) {
  const d = new Date(v);
  if (!v || Number.isNaN(d.getTime())) throw new SyncError(`${name} is not a valid date`);
  if (d.getTime() > Date.now() + 36 * 3600 * 1000) throw new SyncError(`${name} is in the future`);
  return d;
}

/** A consent from the phone: { subject_name, subject_is_minor, guardian_name, agreed, given_at } */
function cleanConsent(c, what) {
  if (!c || typeof c !== 'object') throw new SyncError(`${what}: consent is missing`);
  const subject = text(c.subject_name, 200);
  const minor = c.subject_is_minor === true;
  const guardian = text(c.guardian_name, 200);
  if (!subject) throw new SyncError(`${what}: the person's name is missing`);
  if (minor && !guardian) throw new SyncError(`${what}: a parent or guardian's name is needed for someone under 18`);
  if (c.agreed !== true) throw new SyncError(`${what}: consent was not confirmed`);
  const givenAt = c.given_at ? when(c.given_at, 'Consent date') : new Date();
  return {
    subject_name: subject,
    subject_is_minor: minor,
    given_by_name: minor ? guardian : subject,
    relationship: minor ? 'guardian' : 'self',
    method: 'verbal',
    scope: 'website',
    given_at: givenAt,
    guardian_name: minor ? guardian : null,
    guardian_consent_at: minor ? givenAt : null,
    notes: 'Recorded in the SRCA field app.',
  };
}

async function insertConsent(trx, consent, userId, item) {
  const [c] = await trx('consents').insert({ ...consent, recorded_by: userId }).returning('*');
  await trx('consent_audit').insert({
    consent_id: c.id,
    item_type: item.type,
    item_id: item.id,
    action: 'created',
    changed_by: userId,
    after: JSON.stringify({ subject_name: c.subject_name, subject_is_minor: c.subject_is_minor, given_by_name: c.given_by_name,
      relationship: c.relationship, method: c.method, scope: c.scope, given_at: c.given_at, guardian_name: c.guardian_name }),
    reason: 'Recorded in the field app',
  });
  return c;
}

// ---------- entries ----------

async function cleanEntry(e, trx) {
  if (!e || typeof e !== 'object') throw new SyncError('Entry is not an object');
  if (!UUID.test(String(e.client_uuid || ''))) throw new SyncError('client_uuid is missing or not a UUID');
  const type = String(e.entry_type || '');
  if (![...ENTRY_TYPES, 'story'].includes(type)) throw new SyncError(`Unknown entry type "${type}"`);

  const projectId = e.project_id == null ? null : Number(e.project_id);
  const businessId = e.business_id == null ? null : Number(e.business_id);
  if (type === 'business_metrics') {
    if (!businessId || !(await trx('businesses').where({ id: businessId }).first('id'))) throw new SyncError('Choose a business that exists');
  } else if (!projectId || !(await trx('projects').where({ id: projectId }).first('id'))) {
    throw new SyncError('Choose a project that exists');
  }
  const recordedAt = when(e.recorded_at, 'Recorded date');
  let periodMonth = null;
  if (type === 'business_metrics') {
    if (!/^\d{4}-\d{2}-01$/.test(String(e.period_month || ''))) throw new SyncError('Month covered is missing');
    periodMonth = e.period_month;
  }
  const values = {
    entry_type: type,
    project_id: type === 'business_metrics' ? null : projectId,
    business_id: type === 'business_metrics' ? businessId : null,
    period_month: periodMonth,
    people_served: count(e.people_served, 'People served'),
    employees: count(e.employees, 'Employees'),
    hours: amount(e.hours, 'Hours', 100000),
    monthly_revenue: amount(e.monthly_revenue, 'Revenue', 1e10),
    lat: coord(e.lat, 90),
    lng: coord(e.lng, 180),
    gps_accuracy_m: amount(e.gps_accuracy_m, 'GPS accuracy', 1e6),
    gps_source: e.gps_source === 'device' || e.gps_source === 'manual' ? e.gps_source : null,
    note: text(e.note, 5000),
    recorded_at: recordedAt,
  };
  if (type === 'people_served' && values.people_served == null) throw new SyncError('People served is missing');
  if (type === 'business_metrics' && values.employees == null) throw new SyncError('Employees is missing');
  return values;
}

async function saveStory(e, values, user, trx) {
  const slug = `field-${String(e.client_uuid).toLowerCase()}`;
  const existing = await trx('stories').where({ slug }).first('id');
  if (existing) return { status: 'duplicate', id: existing.id, kind: 'story' };
  const title = text(e.story_title, 200);
  const body = text(e.story_body, 20000);
  if (!title) throw new SyncError('Story title is missing');
  if (!body) throw new SyncError('Story text is missing');
  const consent = cleanConsent(e.story_consent, 'Person in the story');
  const project = await trx('projects').where({ id: values.project_id }).first('pillar_key');
  const [story] = await trx('stories').insert({
    title, slug, body, pillar_key: project?.pillar_key || null, project_id: values.project_id,
    person_name: consent.subject_name, published_at: null,
  }).returning('id');
  const c = await insertConsent(trx, consent, user.id, { type: 'story', id: story.id });
  await trx('stories').where({ id: story.id }).update({ consent_id: c.id });
  return { status: 'received', id: story.id, kind: 'story' };
}

/** Save one entry from the phone. Returns { status, id, version } (see file header). */
async function saveEntry(e, user) {
  try {
    return await saveEntryOnce(e, user);
  } catch (err) {
    // Two sends of the same entry at the same moment (e.g. auto-sync + "Sync now"): the second
    // insert hits the unique key. Run it again; it now finds the first one and answers "duplicate".
    if (err.code === '23505') return saveEntryOnce(e, user);
    throw err;
  }
}

async function saveEntryOnce(e, user) {
  return db.transaction(async (trx) => {
    const values = await cleanEntry(e, trx);
    if (values.entry_type === 'story') return saveStory(e, values, user, trx);

    const existing = await trx('field_entries').where({ client_uuid: e.client_uuid }).forUpdate().first();
    if (!existing) {
      const [row] = await trx('field_entries').insert({
        ...values, client_uuid: e.client_uuid, recorded_by: user.id, status: 'pending_review',
      }).returning(['id', 'version']);
      return { status: 'received', id: row.id, version: row.version };
    }
    if (existing.recorded_by && existing.recorded_by !== user.id && user.role !== 'admin') {
      throw new SyncError('This entry belongs to another staff member', 403);
    }
    const base = e.base_version == null ? null : Number(e.base_version);
    if (base == null) return { status: 'duplicate', id: existing.id, version: existing.version };

    if (base === existing.version) {
      await trx('field_entry_revisions').insert({
        entry_id: existing.id, version: existing.version,
        data: { ...snapshot(existing), status: existing.status }, source: 'sync', changed_by: user.id,
      });
      const [row] = await trx('field_entries').where({ id: existing.id }).update({
        ...values, status: 'pending_review', reviewed_by: null, reviewed_at: null, rejection_reason: null,
        version: existing.version + 1, updated_at: trx.fn.now(),
      }).returning(['id', 'version']);
      return { status: 'received', id: row.id, version: row.version };
    }

    // Someone changed it since this phone's copy: keep both, never overwrite silently.
    await trx('entry_conflicts').insert({
      entry_id: existing.id, base_version: base, version_a: snapshot(existing), version_b: snapshot(values),
    });
    await trx('field_entries').where({ id: existing.id }).update({ status: 'conflict', updated_at: trx.fn.now() });
    return { status: 'conflict', id: existing.id, version: existing.version };
  });
}

// ---------- photos ----------

const partsFolder = (uploadId) => `field/partial/${uploadId}/`;
const partKey = (uploadId, start) => `${partsFolder(uploadId)}${String(start).padStart(9, '0')}`;

const SIGNATURES = [
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/webp', ext: 'webp', test: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
];

/** How many bytes of this upload the server has; null if it has never seen it. */
async function photoStatus(uploadId, user) {
  if (!UUID.test(uploadId)) throw new SyncError('Not a valid upload id');
  const row = await db('photos').where({ upload_id: uploadId }).first();
  if (!row) return null;
  if (row.uploaded_by && row.uploaded_by !== user.id && user.role !== 'admin') throw new SyncError('Not your upload', 403);
  return { received: row.upload_status === 'complete' ? row.bytes_expected : row.bytes_received, complete: row.upload_status === 'complete' };
}

/**
 * Store one piece of a photo.
 * @param {object} p { uploadId, entryUuid, start, end, total, bytes (Buffer), meta (first piece only) }
 * @returns {object} { received, complete }
 */
async function appendPhotoChunk(p, user) {
  if (!UUID.test(p.uploadId)) throw new SyncError('Not a valid upload id');
  if (!(p.total > 0 && p.total <= MAX_PHOTO_BYTES)) throw new SyncError('A photo must be 10 MB or smaller', 413);
  if (p.end - p.start + 1 !== p.bytes.length || p.end >= p.total) throw new SyncError('Content-Range does not match the data sent');

  return db.transaction(async (trx) => {
    let row = await trx('photos').where({ upload_id: p.uploadId }).forUpdate().first();

    if (!row) {
      if (p.start !== 0) return { received: 0, complete: false }; // server has nothing: start again from 0
      if (!UUID.test(String(p.entryUuid || ''))) throw new SyncError('X-Entry-UUID is missing');
      let entry = await trx('field_entries').where({ client_uuid: p.entryUuid }).first();
      let storyId = null;
      if (!entry) {
        // Story entries are saved as a story (saveStory), not a field entry: attach the photo to it.
        const story = await trx('stories as s').leftJoin('consents as c', 'c.id', 's.consent_id')
          .where('s.slug', `field-${String(p.entryUuid).toLowerCase()}`)
          .first('s.id', 's.project_id', 'c.recorded_by');
        if (!story) throw new SyncError('Send the entry before its photos', 409);
        storyId = story.id;
        entry = { id: null, project_id: story.project_id, business_id: null, recorded_by: story.recorded_by };
      }
      if (entry.recorded_by && entry.recorded_by !== user.id && user.role !== 'admin') throw new SyncError('Not your entry', 403);
      const meta = p.meta || {};
      const showsPeople = meta.shows_people !== false;
      const consent = showsPeople ? cleanConsent(meta.consent, 'Photo') : null;
      [row] = await trx('photos').insert({
        file_path: `field/partial/${p.uploadId}`,
        mime_type: 'application/octet-stream',
        shows_people: showsPeople,
        field_entry_id: entry.id,
        story_id: storyId,
        project_id: entry.project_id,
        business_id: entry.business_id,
        uploaded_by: user.id,
        upload_id: p.uploadId,
        bytes_expected: p.total,
        bytes_received: 0,
        upload_status: 'uploading',
        taken_at: meta.taken_at ? when(meta.taken_at, 'Photo date') : null,
      }).returning('*');
      if (consent) {
        const c = await insertConsent(trx, consent, user.id, { type: 'photo', id: row.id });
        await trx('photo_consents').insert({ photo_id: row.id, consent_id: c.id, created_by: user.id });
        await trx('photos').where({ id: row.id }).update({ consent_id: c.id }); // kept in step (consent.model.js)
      }
      await storage.remove(await storage.list(partsFolder(p.uploadId))); // left over from an earlier try
    }

    if (row.upload_status === 'complete') return { received: row.bytes_expected, complete: true };
    if (row.bytes_expected !== p.total) throw new SyncError('Photo size changed during upload');
    if (row.uploaded_by && row.uploaded_by !== user.id && user.role !== 'admin') throw new SyncError('Not your upload', 403);
    // A piece the server already has, or one that skips ahead: tell the phone where to continue.
    if (p.start !== row.bytes_received) return { received: row.bytes_received, complete: false };

    await storage.putBuffer(partKey(p.uploadId, p.start), p.bytes);
    const received = row.bytes_received + p.bytes.length;
    if (received < row.bytes_expected) {
      await trx('photos').where({ id: row.id }).update({ bytes_received: received });
      return { received, complete: false };
    }

    // Every byte is here: join the pieces, check the real file type, then save the photo.
    const keys = await storage.list(partsFolder(p.uploadId));
    const pieces = await Promise.all(keys.map((k) => storage.getBuffer(k)));
    const whole = Buffer.concat(pieces.filter(Boolean));
    if (whole.length !== received) {
      // A piece went missing: start this photo again from 0.
      await storage.remove(keys);
      await trx('photos').where({ id: row.id }).update({ bytes_received: 0 });
      return { received: 0, complete: false };
    }
    const type = SIGNATURES.find((s) => s.test(whole.subarray(0, 16)));
    // Store a cleaned copy (GPS location and other metadata removed, at most 2000 px), never the file as sent.
    const clean = type && await cleanPhoto(whole).catch((err) => { if (err instanceof ImageError) return null; throw err; });
    if (!clean) {
      await storage.remove(keys);
      await trx('photos').where({ id: row.id }).update({ bytes_received: received, upload_status: 'failed' });
      throw new SyncError(type ? 'That photo is damaged and can’t be read' : 'That file is not a JPEG, PNG or WebP photo', 422);
    }
    const now = new Date();
    const filePath = `field/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${p.uploadId}.${clean.ext}`;
    await storage.putBuffer(filePath, clean.buffer, clean.mime);
    await trx('photos').where({ id: row.id }).update({
      file_path: filePath, mime_type: clean.mime, size_bytes: clean.buffer.length, bytes_received: received, upload_status: 'complete',
    });
    storage.remove(keys); // pieces no longer needed
    return { received, complete: true };
  });
}

module.exports = { SyncError, saveEntry, photoStatus, appendPhotoChunk, MAX_PHOTO_BYTES };
