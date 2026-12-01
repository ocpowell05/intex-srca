/**
 * FILE: models/pillar.model.js
 *
 * TABLES: pillars, pillar_goals, projects (with GPS lat/lng)
 * PURPOSE: Pillars of focus and the projects under each. Projects are the pins on the impact map.
 * USED BY: Page 2 (pillar pages + map), Page 6 (edit), Page 8 (offline dropdowns), Page 9/10 (grouping results)
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
