/**
 * FILE: models/result.model.js
 *
 * TABLES: headline_results (metric, value, as_of_date, pillar_id, calculated_at), result_sources
 * PURPOSE: Calculated headline numbers, each with an as-of date, derived only from approved field entries.
 * USED BY: Page 10 (view/recalculate), Page 2 (headline results), Page 3 (business metrics)
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
