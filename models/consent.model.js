/**
 * FILE: models/consent.model.js
 *
 * TABLES: consents (given_by, relationship, given_at, guardian_name, guardian_consent_at, scope, form_file, withdrawn_at, withdrawn_by), consent_audit
 * PURPOSE: Who gave consent and when, guardian consent for children, withdrawals. Exposes a reusable 'publicly visible' filter for other models.
 * USED BY: Page 7 (manage), Pages 2/3 (filter public media), Page 6 (publish check), Page 8/9 (field photos)
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
