/**
 * FILE: models/business.model.js
 *
 * TABLES: businesses (pillar_key, project_id, name, slug, province, summary, start_date, self_sustain_target,
 *         lat, lng, active, published_at)
 * PURPOSE: SRCA business profiles. Live figures (employees, revenue, self-sustaining %) are not stored here:
 *          they come from approved field entries through headline_results (models/result.model.js).
 * USED BY: Page 3 (profiles); later Page 2 (map), Page 6 (edit), Page 8 (offline dropdowns)
 *
 * All queries use the shared Knex instance from config/db.js.
 */

const db = require('../config/db');

/** Businesses shown on the public site: published and active, oldest first. */
function listPublished() {
  return db('businesses')
    .select('id', 'pillar_key', 'name', 'slug', 'province', 'summary', 'start_date')
    .whereNotNull('published_at').where({ active: true })
    .orderBy([{ column: 'start_date' }, { column: 'name' }]);
}

module.exports = { listPublished };
