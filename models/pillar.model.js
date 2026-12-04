/**
 * FILE: models/pillar.model.js
 *
 * TABLES: pillars, pillar_goals, projects (with GPS lat/lng)
 * PURPOSE: Pillars of focus and the projects under each. Projects are the pins on the impact map.
 * USED BY: Page 2 (pillar pages + map), Page 6 (edit), Page 8 (offline dropdowns), Page 9/10 (grouping results)
 *
 * NOT BUILT: this file has no functions yet and nothing requires it. It describes the planned model.
 *   When it is built, its queries use the shared Knex instance from config/db.js, each taking trx = db last.
 *   Projects already have their own model (models/project.model.js); the pillar list comes from
 *   PILLARS in config/constants.js.
 */
