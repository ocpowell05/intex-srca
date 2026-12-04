/**
 * FILE: models/project.model.js
 *
 * TABLES: projects; field_entries and photos for one project
 * PURPOSE: Projects that office staff create and manage (Project management, /admin/projects).
 *          Field staff attach reports (field_entries) and photos to a project from the field app;
 *          they arrive through the sync API and show up here. From the project page, office staff
 *          can also add a report themselves (addReport). Review decisions go through
 *          services/reportReview.service.js and models/fieldEntry.model.js. The field app's sync writes through its own models (fieldEntry, photo).
 * USED BY: controllers/projects.controller.js; controllers/home.controller.js (listPublicMap, the Home
 *          page's impact map)
 *
 * PHOTO FILES: photos.file_path is relative to the uploads/ folder (e.g. "field/2026/12/abc.jpg").
 *   Only photos with upload_status 'complete' are shown.
 *
 * All queries use the shared Knex instance from config/db.js. Pass a transaction (trx) to run inside one.
 */

const crypto = require('crypto');
const db = require('../config/db');

const TABLE = 'projects';

// A photo belongs to a project directly (photos.project_id) or through one of its reports.
function photosOfProject(q, projectId) {
  return q.where((w) => w
    .where('photos.project_id', projectId)
    .orWhereIn('photos.field_entry_id', db('field_entries').select('id').where('project_id', projectId)));
}

/**
 * Project list with report and photo counts.
 * @param {object} f { status, pillar, province, q } — empty values are ignored
 */
function getAll(f = {}) {
  const reports = db('field_entries')
    .select('project_id')
    .select(db.raw('COUNT(*) AS report_count'))
    .select(db.raw("COUNT(*) FILTER (WHERE status IN ('pending_review', 'conflict')) AS pending_count"))
    .select(db.raw('MAX(recorded_at) AS last_report_at'))
    .whereNotNull('project_id')
    .groupBy('project_id')
    .as('r');
  const photos = db('photos')
    .select(db.raw('COALESCE(photos.project_id, fe.project_id) AS project_id'))
    .count({ photo_count: '*' })
    .leftJoin('field_entries as fe', 'fe.id', 'photos.field_entry_id')
    .where('photos.upload_status', 'complete')
    .groupByRaw('COALESCE(photos.project_id, fe.project_id)')
    .as('ph');

  const q = db(TABLE)
    .select('projects.*', 'r.last_report_at')
    .select(db.raw('COALESCE(r.report_count, 0)::int AS report_count'))
    .select(db.raw('COALESCE(r.pending_count, 0)::int AS pending_count'))
    .select(db.raw('COALESCE(ph.photo_count, 0)::int AS photo_count'))
    .leftJoin(reports, 'r.project_id', 'projects.id')
    .leftJoin(photos, 'ph.project_id', 'projects.id');

  if (f.status) q.where('projects.status', f.status);
  if (f.pillar) q.where('projects.pillar_key', f.pillar);
  if (f.province) q.where('projects.province', f.province);
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    q.where((w) => w.whereILike('projects.name', like).orWhereILike('projects.summary', like));
  }
  // Active first, then the most recent activity.
  return q.orderByRaw("projects.status = 'active' DESC, COALESCE(r.last_report_at, projects.created_at) DESC, projects.id DESC");
}

/**
 * Projects for the public impact map on the Home page (Page 2): only those an admin chose to show on
 * the website (published_at set) that have a map location. Active projects first, then completed ones,
 * newest first within each.
 * @returns {Promise<object[]>} { id, name, pillar_key, province, summary, status, lat, lng }
 */
function listPublicMap(trx = db) {
  return trx(TABLE)
    .select('id', 'name', 'pillar_key', 'province', 'summary', 'status', 'lat', 'lng')
    .whereNotNull('published_at')
    .whereNotNull('lat')
    .whereNotNull('lng')
    .orderByRaw("status = 'active' DESC, COALESCE(start_date, published_at::date) DESC, id DESC");
}

function getById(id, trx = db) {
  return trx(TABLE).where({ id }).first();
}

async function slugExists(slug, trx = db) {
  return Boolean(await trx(TABLE).where({ slug }).first('id'));
}

async function create(data, trx = db) {
  const [row] = await trx(TABLE).insert(data).returning('*');
  return row;
}

async function update(id, data, trx = db) {
  const [row] = await trx(TABLE).where({ id }).update({ ...data, updated_at: trx.fn.now() }).returning('*');
  return row;
}

function remove(id, trx = db) {
  return trx(TABLE).where({ id }).del();
}

async function countReports(projectId) {
  const row = await db('field_entries').where({ project_id: projectId }).count({ n: '*' }).first();
  return Number(row.n);
}

// Every report for the project, newest first, with who recorded and reviewed it.
function getReports(projectId) {
  return db('field_entries')
    .select('field_entries.*', 'rec.name as recorded_by_name', 'rev.name as reviewed_by_name')
    .leftJoin('users as rec', 'rec.id', 'field_entries.recorded_by')
    .leftJoin('users as rev', 'rev.id', 'field_entries.reviewed_by')
    .where('field_entries.project_id', projectId)
    .orderBy('field_entries.recorded_at', 'desc');
}

// Finished photo uploads for the project (directly or through a report), newest first.
function getPhotos(projectId) {
  return photosOfProject(
    db('photos')
      .select('photos.id', 'photos.field_entry_id', 'photos.caption', 'photos.alt_text', 'photos.shows_people',
        'photos.consent_id', 'photos.taken_at', 'photos.created_at', 'u.name as uploaded_by_name')
      .leftJoin('users as u', 'u.id', 'photos.uploaded_by')
      .where('photos.upload_status', 'complete'),
    projectId,
  ).orderByRaw('COALESCE(photos.taken_at, photos.created_at) DESC');
}

// One finished photo, only if it belongs to this project (so ids can't be used to read other files).
function getPhoto(projectId, photoId) {
  return photosOfProject(
    db('photos').select('photos.id', 'photos.file_path', 'photos.mime_type').where('photos.id', photoId).where('photos.upload_status', 'complete'),
    projectId,
  ).first();
}

/**
 * A report entered by office staff on the project page. Saved like a synced field report
 * (client_uuid, received_at now) and waits for review like any other.
 * @param {object} entry   { entry_type, people_served, hours, note, recorded_by, recorded_at }
 * @param {object[]} photos rows from middleware/upload.js storePhoto (+ shows_people)
 */
async function addReport(projectId, entry, photos, trx) {
  const [row] = await trx('field_entries').insert({
    ...entry,
    client_uuid: crypto.randomUUID(),
    project_id: projectId,
    status: 'pending_review',
  }).returning('*');
  if (photos.length) {
    await trx('photos').insert(photos.map((p) => ({
      ...p,
      field_entry_id: row.id,
      project_id: projectId,
      uploaded_by: entry.recorded_by,
      upload_id: crypto.randomUUID(),
      bytes_expected: p.size_bytes,
      bytes_received: p.size_bytes,
      upload_status: 'complete',
      taken_at: entry.recorded_at,
    })));
  }
  return row;
}

// One report, only if it belongs to this project.
function getReport(projectId, entryId) {
  return db('field_entries').where({ id: entryId, project_id: projectId }).first();
}

module.exports = {
  getAll, listPublicMap, getById, slugExists, create, update, remove, countReports, getReports, getPhotos, getPhoto,
  addReport, getReport,
};
