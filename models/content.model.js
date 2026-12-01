/**
 * FILE: models/content.model.js
 *
 * TABLES: content_items (type, slug, status: draft|ready|published), content_versions (item_id, version, body JSON, author_id, created_at, published_by)
 * PURPOSE: Generic CMS storage with full version history for anything editable without a developer.
 * USED BY: Page 6 (edit/publish), Pages 2/3/4 (read published version), services/versioning
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
