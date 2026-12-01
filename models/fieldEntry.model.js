/**
 * FILE: models/fieldEntry.model.js
 *
 * TABLES: field_entries (client_uuid, type: visit|people_served|business_metrics, project_id, business_id, people_served, employees, hours, monthly_revenue, lat, lng, note, recorded_by, recorded_at, version, status: pending_review|approved|rejected|conflict), entry_conflicts (entry_id, version_a, version_b, resolved_by, resolution)
 * PURPOSE: Records synced from the offline field app, their review status, and conflict pairs.
 * USED BY: Page 8 (via sync API), Page 9 (review + conflicts), Page 10 (calculations), Page 2 (map)
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
