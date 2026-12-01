/**
 * FILE: models/contact.model.js
 *
 * TABLES: contacts, contact_people (additional contacts), contact_notes, contact_activity
 * PURPOSE: CRM records for partners, donors, universities, businesses, and inquiry submitters. Type, status (New, Contacted, In conversation, Partner/Donor, Closed), pillar, owner. Email is the unique match key for repeat submitters.
 * USED BY: Page 4 (created by inquiry form), Page 5 (CRM), services/contactMatcher, services/csvExport
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
