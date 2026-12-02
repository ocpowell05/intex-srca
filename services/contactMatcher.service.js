/**
 * FILE: services/contactMatcher.service.js
 *
 * PURPOSE: Find an existing contact by email, or create a new one, so repeat submitters map to ONE
 *          contact record. The new inquiry or university application is attached to that contact.
 *          Email normalizing (lowercase/trim) happens in models/contact.model.js.
 * USED BY: Page 4 (inquiry + university application submit), Page 5 (merge duplicates)
 */

const Contact = require('../models/contact.model');

/**
 * Find the contact for this email, or create one. Without an email there is no reliable
 * match key, so a new contact is created.
 * @param {object} details { first_name, last_name, email, phone, organization_name, type, pillar_key }
 * @param {object} trx     Knex transaction
 */
async function findOrCreateContact(details, trx) {
  const existing = await Contact.findByEmail(details.email, trx);
  if (existing) {
    return Contact.fillMissing(existing, { phone: details.phone, organization_name: details.organization_name }, trx);
  }
  return Contact.create(details, trx);
}

module.exports = { findOrCreateContact };
