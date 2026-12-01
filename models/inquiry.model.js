/**
 * FILE: models/inquiry.model.js
 *
 * TABLES: inquiries (contact_id, type, message, pillar, submitted_at, first_response_at, stale_flag)
 * PURPOSE: Every inquiry form submission. first_response_at drives the 5-business-day stale flag.
 * USED BY: Page 4 (submit), Page 5 (CRM), services/staleInquiry.job
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
