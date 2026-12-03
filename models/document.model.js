/**
 * FILE: models/document.model.js
 *
 * TABLES: documents (title, type: annual_report|governance|financial, year, file_path, mime_type, size_bytes,
 *         sort_order, published_at), spending_breakdown (not used yet: "Where the money goes" is still sample data)
 * PURPOSE: Accountability material on the Transparency page: annual reports and governance documents (PDFs).
 * USED BY: Page 3 (controllers/info.controller.js: the lists and downloads),
 *          Page 6 (controllers/cmsDocument.controller.js: staff add and edit documents as drafts)
 *
 * The live row changes only when a document version is published (config/documentProfile.js), except
 * create(), which adds a new document hidden (published_at null) so drafts can point at it.
 * All queries use the shared Knex instance from config/db.js. Pass a transaction (trx) to run inside one.
 */

const db = require('../config/db');

// Annual reports newest year first; others in their set order, then by title.
const ORDER = [{ column: 'type' }, { column: 'year', order: 'desc', nulls: 'last' }, { column: 'sort_order' }, { column: 'title' }];

/** Documents shown on the Transparency page (published), in display order. */
function listPublished(trx = db) {
  return trx('documents')
    .select('id', 'title', 'type', 'year', 'size_bytes', 'published_at')
    .whereNotNull('published_at')
    .orderBy(ORDER);
}

/** A document the public may download: published only. */
function getPublished(id) {
  return db('documents').select('id', 'title', 'file_path', 'mime_type').where({ id }).whereNotNull('published_at').first();
}

/** Every document for the staff list, with its content item's version numbers. */
function getAllForStaff(trx = db) {
  return trx('documents as d')
    .leftJoin('content_items as i', function joinItem() {
      this.on('i.entity_id', 'd.id').andOn('i.entity_type', '=', trx.raw('?', ['document']));
    })
    .leftJoin('content_versions as c', 'c.id', 'i.current_version_id')
    .leftJoin('content_versions as p', 'p.id', 'i.published_version_id')
    .leftJoin('users as a', 'a.id', 'c.author_id')
    .select(
      'd.id', 'd.title', 'd.type', 'd.year', 'd.size_bytes', 'd.published_at',
      'i.current_version_id', 'i.published_version_id',
      'c.version_number as current_number', 'c.created_at as current_saved_at', 'a.name as current_author_name',
      'p.version_number as published_number',
    )
    .orderBy(ORDER.map((o) => ({ ...o, column: `d.${o.column}` })));
}

function getById(id, trx = db) {
  return trx('documents').where({ id }).first();
}

// Row lock for the rest of the transaction (publishing reads then rewrites the row).
function lockById(id, trx) {
  return trx('documents').where({ id }).forUpdate().first();
}

async function create(data, trx = db) {
  const [row] = await trx('documents').insert(data).returning('*');
  return row;
}

async function update(id, data, trx = db) {
  const [row] = await trx('documents').where({ id }).update({ ...data, updated_at: trx.fn.now() }).returning('*');
  return row;
}

module.exports = { listPublished, getPublished, getAllForStaff, getById, lockById, create, update };
