/**
 * FILE: models/business.model.js
 *
 * TABLES: businesses (name, description, start_date, employees, self_sustain_target, GPS)
 * PURPOSE: SRCA business profiles. Live metrics (employees, hours, revenue) come from approved field entries.
 * USED BY: Page 3 (profiles), Page 2 (map), Page 6 (edit), Page 8 (offline dropdowns), Page 10 (metrics)
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
