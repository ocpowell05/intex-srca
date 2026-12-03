/**
 * FILE: models/result.model.js
 *
 * TABLES: headline_results (metric_key, label, value, unit, pillar_key, business_id, as_of_date,
 *         calculated_at, calculated_by), result_sources (result_id, field_entry_id); reads field_entries
 * PURPOSE: Calculated headline numbers, each with an as-of date, derived only from approved field entries.
 *          services/resultsCalculator.service.js decides the numbers; this file reads and stores them.
 * USED BY: Page 10 (view/recalculate), Page 2 (home page numbers), Page 3 (business figures)
 *
 * All queries use the shared Knex instance from config/db.js.
 */

const db = require('../config/db');

/** Every approved field entry with the pillar it counts toward and its business's target. */
function getApprovedEntries() {
  return db('field_entries as fe')
    .select('fe.id', 'fe.entry_type', 'fe.project_id', 'fe.business_id', 'fe.period_month', 'fe.people_served',
      'fe.employees', 'fe.monthly_revenue', 'fe.recorded_at',
      db.raw('COALESCE(p.pillar_key, b.pillar_key) AS pillar_key'), 'b.self_sustain_target')
    .leftJoin('projects as p', 'p.id', 'fe.project_id')
    .leftJoin('businesses as b', 'b.id', 'fe.business_id')
    .where('fe.status', 'approved');
}

/**
 * Store a full set of results. Rows keep their id when the same metric/pillar/business comes back
 * (so drill-down links stay valid), rows no longer produced are removed, and each row's sources
 * are replaced. An advisory lock stops two recalculations from interleaving.
 * @param {Array} results [{ metric_key, label, value, unit, pillar_key, business_id, as_of_date, sourceIds }]
 * @param {number|null} userId null = automatic recalculation
 */
async function replaceAll(results, userId = null) {
  return db.transaction(async (trx) => {
    await trx.raw("SELECT pg_advisory_xact_lock(hashtext('headline_results'))");
    const keep = [];
    for (const r of results) {
      const [row] = await trx('headline_results')
        .insert({
          metric_key: r.metric_key, label: r.label, value: r.value, unit: r.unit,
          pillar_key: r.pillar_key, business_id: r.business_id, as_of_date: r.as_of_date,
          calculated_at: trx.fn.now(), calculated_by: userId,
        })
        .onConflict(trx.raw('ON CONSTRAINT headline_results_metric_unique'))
        .merge(['label', 'value', 'unit', 'as_of_date', 'calculated_at', 'calculated_by'])
        .returning('id');
      keep.push(row.id);
      await trx('result_sources').where({ result_id: row.id }).del();
      if (r.sourceIds.length) {
        await trx('result_sources').insert(r.sourceIds.map((id) => ({ result_id: row.id, field_entry_id: id })));
      }
    }
    const stale = trx('headline_results');
    if (keep.length) stale.whereNotIn('id', keep);
    await stale.del();
  });
}

/** All stored results with business names and how many reports each is built from. */
function getAll() {
  return db('headline_results as r')
    .select('r.*', 'b.name as business_name', 'b.slug as business_slug',
      db.raw('(SELECT COUNT(*)::int FROM result_sources s WHERE s.result_id = r.id) AS source_count'))
    .leftJoin('businesses as b', 'b.id', 'r.business_id')
    .orderBy('r.id');
}

function getById(id) {
  return db('headline_results as r')
    .select('r.*', 'b.name as business_name', 'u.name as calculated_by_name')
    .leftJoin('businesses as b', 'b.id', 'r.business_id')
    .leftJoin('users as u', 'u.id', 'r.calculated_by')
    .where('r.id', id).first();
}

/** The approved reports behind one result, newest first. */
function getSources(resultId) {
  return db('result_sources as s')
    .select('fe.id', 'fe.entry_type', 'fe.status', 'fe.people_served', 'fe.employees', 'fe.monthly_revenue',
      'fe.period_month', 'fe.recorded_at', 'p.name as project_name', 'b.name as business_name', 'u.name as recorded_by_name')
    .join('field_entries as fe', 'fe.id', 's.field_entry_id')
    .leftJoin('projects as p', 'p.id', 'fe.project_id')
    .leftJoin('businesses as b', 'b.id', 'fe.business_id')
    .leftJoin('users as u', 'u.id', 'fe.recorded_by')
    .where('s.result_id', resultId)
    .orderBy('fe.recorded_at', 'desc');
}

/** When the numbers were last calculated, and by whom (null name = automatic). */
function getLastCalculation() {
  return db('headline_results as r').select('r.calculated_at', 'u.name as calculated_by_name')
    .leftJoin('users as u', 'u.id', 'r.calculated_by')
    .orderBy('r.calculated_at', 'desc').first();
}

/** Organization-wide numbers (no pillar, no business) for the public home page. */
function getOrganizationWide() {
  return db('headline_results').select('metric_key', 'label', 'value', 'unit', 'as_of_date')
    .whereNull('pillar_key').whereNull('business_id');
}

/** Per-business numbers for the given businesses (Page 3), e.g. employees and self_sustaining_pct. */
function getForBusinesses(businessIds) {
  if (!businessIds.length) return Promise.resolve([]);
  return db('headline_results').select('business_id', 'metric_key', 'value', 'as_of_date')
    .whereIn('business_id', businessIds);
}

module.exports = {
  getApprovedEntries, replaceAll, getAll, getById, getSources, getLastCalculation, getOrganizationWide, getForBusinesses,
};
