/**
 * FILE: models/story.model.js
 *
 * TABLES: stories (title, body, pillar_id, project_id, person_name, status, consent_id)
 * PURPOSE: Success stories. Only shown publicly when published (Page 6) AND consented/not withdrawn (Page 7).
 * USED BY: Page 2 (pillar pages), Page 6 (edit), Page 7 (consent)
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
