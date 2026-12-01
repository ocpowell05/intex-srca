/**
 * FILE: models/document.model.js
 *
 * TABLES: documents (title, type: annual_report|governance|financial, year, file_path), spending_breakdown
 * PURPOSE: Accountability material: where the money goes, annual reports, governance documents.
 * USED BY: Page 3 (accountability), Page 6 (upload/edit)
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
