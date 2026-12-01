/**
 * FILE: models/user.model.js
 *
 * TABLES: users (id, name, email, password_hash, role: user|staff|admin, active, created_at)
 * PURPOSE: Accounts and roles. Staff/admin accounts are also the 'owners' assigned to CRM records.
 * USED BY: Page 1 (login), Page 4 (/my-applications), Page 5 (owner assignment), middleware/auth.js
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
