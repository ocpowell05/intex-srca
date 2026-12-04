/**
 * FILE: models/organization.model.js
 *
 * TABLES: organization_info (mission, history, legal status), board_members, partners
 * PURPOSE: Non-profit 'about' content shown on the home page. Editable as drafts in Page 6.
 * USED BY: Page 2 (display), Page 6 (edit)
 *
 * NOT BUILT: this file has no functions yet and nothing requires it. It describes the planned model.
 *   When it is built, its queries use the shared Knex instance from config/db.js, each taking trx = db last.
 *   The About and Home page text is edited today as Site content (config/contentSections.js,
 *   services/versioning.service.js), not through these tables.
 */
