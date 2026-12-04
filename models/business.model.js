/**
 * FILE: models/business.model.js
 *
 * TABLES: businesses (pillar_key, project_id, name, slug, province, summary, start_date, self_sustain_target,
 *         lat, lng, active, published_at)
 * PURPOSE: SRCA business profiles. Live figures (employees, revenue, self-sustaining %) are not stored here:
 *          they come from approved field entries through headline_results (models/result.model.js).
 * USED BY: Page 3 (profiles: controllers/info.controller.js), Page 6 (staff edit profiles as drafts:
 *          controllers/cmsBusiness.controller.js, cms.controller.js). The Page 8 offline dropdowns read
 *          businesses directly (controllers/field.controller.js lookups).
 *
 * The live row only changes when a profile version is published (config/businessProfile.js toLiveRow),
 * except create(), which adds a new business hidden (published_at null) so drafts can point at it, and
 * setActive() (archive / restore) and remove() (delete one with no field reports), admin only.
 * An archived business (active false) keeps its published_at, so restoring it shows it exactly as before.
 *
 * All queries use the shared Knex instance from config/db.js.
 */

const db = require('../config/db');

/** Businesses shown on the public site: published and active, the most recently added first (at most `limit`). */
function listPublished(limit = 8) {
  return db('businesses')
    .select('id', 'pillar_key', 'name', 'slug', 'province', 'summary', 'start_date', 'created_at')
    .whereNotNull('published_at').where({ active: true })
    .orderBy([{ column: 'created_at', order: 'desc' }, { column: 'id', order: 'desc' }])
    .limit(limit);
}

/** Every business for the staff list (active first), with its content item's latest and live version numbers and its field report count. */
function getAllForStaff(trx = db) {
  return trx('businesses as b')
    .leftJoin('content_items as i', function joinItem() {
      this.on('i.entity_id', 'b.id').andOn('i.entity_type', '=', trx.raw('?', ['business']));
    })
    .leftJoin('content_versions as c', 'c.id', 'i.current_version_id')
    .leftJoin('content_versions as p', 'p.id', 'i.published_version_id')
    .leftJoin('users as a', 'a.id', 'c.author_id')
    .select(
      'b.id', 'b.name', 'b.slug', 'b.province', 'b.pillar_key', 'b.active', 'b.published_at',
      'i.current_version_id', 'i.published_version_id',
      'c.version_number as current_number', 'c.created_at as current_saved_at', 'a.name as current_author_name',
      'p.version_number as published_number',
      trx.raw('(SELECT COUNT(*)::int FROM field_entries fe WHERE fe.business_id = b.id) AS report_count'),
    )
    .orderBy([{ column: 'b.active', order: 'desc' }, { column: 'b.name' }]);
}

function getById(id, trx = db) {
  return trx('businesses').where({ id }).first();
}

// Row lock for the rest of the transaction (publishing a profile reads then rewrites the row).
function lockById(id, trx) {
  return trx('businesses').where({ id }).forUpdate().first();
}

async function slugExists(slug, trx = db) {
  return Boolean(await trx('businesses').where({ slug }).first('id'));
}

async function create(data, trx = db) {
  const [row] = await trx('businesses').insert(data).returning('*');
  return row;
}

async function update(id, data, trx = db) {
  const [row] = await trx('businesses').where({ id }).update({ ...data, updated_at: trx.fn.now() }).returning('*');
  return row;
}

/** How many field reports (any type or status) point at the business; field_entries.business_id is RESTRICT. */
async function countFieldEntries(id, trx = db) {
  const row = await trx('field_entries').where({ business_id: id }).count({ n: '*' }).first();
  return Number(row.n);
}

/** Archive (false) or restore (true). Archived businesses leave the public site and the field app. */
function setActive(id, active, trx = db) {
  return update(id, { active }, trx);
}

/**
 * Delete a business that has no field reports, with its profile drafts (content item; its versions cascade).
 * headline_results rows cascade and photos.business_id is set to null by their foreign keys.
 */
async function remove(id, trx = db) {
  await trx('content_items').where({ entity_type: 'business', entity_id: id }).del();
  return trx('businesses').where({ id }).del();
}

module.exports = {
  listPublished, getAllForStaff, getById, lockById, slugExists, create, update, countFieldEntries, setActive, remove,
};
