/**
 * FILE: models/fieldEntry.model.js
 *
 * TABLES: field_entries (client_uuid, type: visit|people_served|business_metrics, project_id, business_id, people_served, employees, hours, monthly_revenue, lat, lng, note, recorded_by, recorded_at, version, status: pending_review|approved|rejected|conflict), entry_conflicts (entry_id, version_a, version_b, resolved_by, resolution)
 * PURPOSE: Records synced from the offline field app, their review status, and conflict pairs.
 * USED BY: Page 8 (via sync API), Page 9 (review + conflicts), Page 10 (calculations), Page 2 (map)
 *
 * BUILT (Page 9 review queue + project pages):
 *   countByTab, getQueue, getById, getPhotos, getPhoto, getRevisions
 *   updateWithRevision  staff correction: saves the old version to field_entry_revisions first
 *   setReview           approve / reject / reopen
 *   getConflict, getOpenConflictId, resolveConflict
 *   createBusinessFigures, listBusinessFigures  business figures typed in on the business profile page
 *                       (Page 6, controllers/cmsBusiness.controller.js addFigures)
 *   Still to build for Page 8: create/upsert from sync (by client_uuid) and recording conflicts.
 *
 * Every change to an entry's values bumps `version` and keeps the previous values in
 * field_entry_revisions, so nothing is ever lost (db/ERD.md).
 *
 * All queries use the shared Knex instance from config/db.js.
 */

const crypto = require('crypto');
const db = require('../config/db');
const { snapshot } = require('../services/conflict.service');
const { consentsJson, statusOf } = require('./consent.model');

const TABLE = 'field_entries';

// Reports per status; the sidebar badge and the queue tabs use it.
async function countByTab() {
  const rows = await db(TABLE).select('status').count({ n: '*' }).groupBy('status');
  const out = { pending_review: 0, conflict: 0, approved: 0, rejected: 0 };
  for (const r of rows) out[r.status] = Number(r.n);
  return out;
}

const withNames = (q) => q
  .select('field_entries.*', 'p.name as project_name', 'b.name as business_name',
    'rec.name as recorded_by_name', 'rev.name as reviewed_by_name')
  .leftJoin('projects as p', 'p.id', 'field_entries.project_id')
  .leftJoin('businesses as b', 'b.id', 'field_entries.business_id')
  .leftJoin('users as rec', 'rec.id', 'field_entries.recorded_by')
  .leftJoin('users as rev', 'rev.id', 'field_entries.reviewed_by');

/**
 * Reports for one queue tab, oldest first while waiting (fair order), newest first once decided.
 * @param {object} f { status, projectId }
 */
function getQueue(f) {
  const photos = db('photos').select('field_entry_id').count({ photo_count: '*' })
    .where('upload_status', 'complete').whereNotNull('field_entry_id').groupBy('field_entry_id').as('ph');
  const q = withNames(db(TABLE))
    .select(db.raw('COALESCE(ph.photo_count, 0)::int AS photo_count'))
    .leftJoin(photos, 'ph.field_entry_id', 'field_entries.id')
    .where('field_entries.status', f.status);
  if (f.projectId) q.where('field_entries.project_id', f.projectId);
  if (f.status === 'conflict') {
    q.select('c.id as conflict_id', 'c.detected_at')
      .leftJoin('entry_conflicts as c', (j) => j.on('c.entry_id', 'field_entries.id').andOnNull('c.resolved_at'));
  }
  const waiting = f.status === 'pending_review' || f.status === 'conflict';
  return q.orderBy(waiting ? 'field_entries.received_at' : 'field_entries.reviewed_at', waiting ? 'asc' : 'desc').limit(200);
}

function getById(id) {
  return withNames(db(TABLE)).where('field_entries.id', id).first();
}

// A report's photos, each with its consents (one per person shown) and consent_status (consent.model.js statusOf).
async function getPhotos(entryId) {
  const rows = await db('photos')
    .select('photos.id', 'photos.caption', 'photos.alt_text', 'photos.shows_people', 'photos.consent_id',
      'photos.taken_at', 'photos.created_at', 'u.name as uploaded_by_name', consentsJson())
    .leftJoin('users as u', 'u.id', 'photos.uploaded_by')
    .where({ 'photos.field_entry_id': entryId, 'photos.upload_status': 'complete' })
    .orderByRaw('COALESCE(photos.taken_at, photos.created_at)');
  return rows.map((p) => ({ ...p, consent_status: statusOf(p) }));
}

// One finished photo, only if it belongs to this report.
function getPhoto(entryId, photoId) {
  return db('photos').select('id', 'file_path', 'mime_type')
    .where({ id: photoId, field_entry_id: entryId, upload_status: 'complete' }).first();
}

function getRevisions(entryId) {
  return db('field_entry_revisions as r').select('r.*', 'u.name as changed_by_name')
    .leftJoin('users as u', 'u.id', 'r.changed_by')
    .where('r.entry_id', entryId).orderBy('r.version', 'desc');
}

const revisionOf = (entry, source, userId) => ({
  entry_id: entry.id,
  version: entry.version,
  data: { ...snapshot(entry), status: entry.status },
  source,
  changed_by: userId,
});

// After a change to the values, any earlier decision no longer applies.
const backToReview = { status: 'pending_review', reviewed_by: null, reviewed_at: null, rejection_reason: null };

/**
 * Staff correction. Refuses (returns null) if someone else changed the entry since it was loaded.
 * @param {object} entry   the row as loaded (its version is the one the editor started from)
 * @param {object} values  changed columns
 */
async function updateWithRevision(entry, values, userId) {
  return db.transaction(async (trx) => {
    const current = await trx(TABLE).where({ id: entry.id }).forUpdate().first();
    if (!current || current.version !== entry.version) return null;
    await trx('field_entry_revisions').insert(revisionOf(current, 'staff_edit', userId));
    const [row] = await trx(TABLE).where({ id: entry.id }).update({
      ...values, ...backToReview, version: current.version + 1, updated_at: trx.fn.now(),
    }).returning('*');
    return row;
  });
}

/**
 * Approve, reject or reopen. status 'pending_review' clears the earlier decision.
 * @param {object} review { status, reviewerId, reason }
 */
async function setReview(entryId, { status, reviewerId, reason = null }) {
  const reopened = status === 'pending_review';
  const [row] = await db(TABLE).where({ id: entryId }).update({
    status,
    reviewed_by: reopened ? null : reviewerId,
    reviewed_at: reopened ? null : db.fn.now(),
    rejection_reason: status === 'rejected' ? reason : null,
    updated_at: db.fn.now(),
  }).returning('*');
  return row;
}

async function getOpenConflictId(entryId) {
  const row = await db('entry_conflicts').where({ entry_id: entryId }).whereNull('resolved_at').orderBy('detected_at', 'desc').first('id');
  return row ? row.id : null;
}

function getConflict(id) {
  return db('entry_conflicts as c').select('c.*', 'u.name as resolved_by_name')
    .leftJoin('users as u', 'u.id', 'c.resolved_by').where('c.id', id).first();
}

/**
 * Apply a resolution: the entry gets the final values (back to waiting for review), the conflict is
 * closed with both copies kept, and the entry's previous values go to field_entry_revisions.
 * Returns null if the conflict was already resolved by someone else.
 */
async function resolveConflict(conflictId, { choice, values, userId }) {
  return db.transaction(async (trx) => {
    const conflict = await trx('entry_conflicts').where({ id: conflictId }).forUpdate().first();
    if (!conflict || conflict.resolved_at) return null;
    const entry = await trx(TABLE).where({ id: conflict.entry_id }).forUpdate().first();
    await trx('field_entry_revisions').insert(revisionOf(entry, 'conflict_resolution', userId));
    const [row] = await trx(TABLE).where({ id: entry.id }).update({
      ...values, ...backToReview, version: entry.version + 1, updated_at: trx.fn.now(),
    }).returning('*');
    await trx('entry_conflicts').where({ id: conflictId }).update({
      resolved_by: userId, resolved_at: trx.fn.now(), resolution: choice, merged_result: values,
    });
    return row;
  });
}

/**
 * A business-figures report typed in by office staff on the business profile page (Page 6).
 * approve true = an admin chose "Publish now": the report is approved by them straight away;
 * otherwise it waits in the review queue like any other report.
 * @param {{ businessId, periodMonth 'YYYY-MM', employees, monthlyRevenue, note, userId, approve }} figures
 */
async function createBusinessFigures({ businessId, periodMonth, employees, monthlyRevenue, note, userId, approve }, trx = db) {
  const [row] = await trx(TABLE).insert({
    client_uuid: crypto.randomUUID(),
    entry_type: 'business_metrics',
    business_id: businessId,
    period_month: `${periodMonth}-01`,
    employees,
    monthly_revenue: monthlyRevenue,
    note: note || null,
    recorded_by: userId,
    recorded_at: trx.fn.now(),
    status: approve ? 'approved' : 'pending_review',
    reviewed_by: approve ? userId : null,
    reviewed_at: approve ? trx.fn.now() : null,
  }).returning('*');
  return row;
}

/** A business's figures reports (any status), latest month first, with who recorded them. */
function listBusinessFigures(businessId, limit = 12) {
  return db(`${TABLE} as fe`)
    .select('fe.id', 'fe.period_month', 'fe.employees', 'fe.monthly_revenue', 'fe.status', 'fe.rejection_reason',
      'fe.recorded_at', 'u.name as recorded_by_name')
    .leftJoin('users as u', 'u.id', 'fe.recorded_by')
    .where({ 'fe.business_id': businessId, 'fe.entry_type': 'business_metrics' })
    .orderByRaw('fe.period_month DESC NULLS LAST, fe.recorded_at DESC, fe.id DESC')
    .limit(limit);
}

module.exports = {
  countByTab, getQueue, getById, getPhotos, getPhoto, getRevisions,
  updateWithRevision, setReview, getOpenConflictId, getConflict, resolveConflict,
  createBusinessFigures, listBusinessFigures,
};
