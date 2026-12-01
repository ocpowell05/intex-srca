/**
 * FILE: models/photo.model.js
 *
 * TABLES: photos (file_path, caption, subject_is_minor, entry_id, story_id, business_id, consent_id, upload_status)
 * PURPOSE: Photos from CMS uploads and field entries. Public queries must filter to valid consent.
 * USED BY: Pages 2/3 (display), Page 6 (upload), Page 7 (consent), Page 8 (field upload), Page 9 (review)
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
