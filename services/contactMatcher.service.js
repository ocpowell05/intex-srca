/**
 * FILE: services/contactMatcher.service.js
 *
 * PURPOSE: Normalize email (lowercase/trim) and find an existing contact, or create a new one, so repeat submitters map to ONE contact record. New inquiry is attached to that contact.
 * USED BY: Page 4 (inquiry + application submit), Page 5 (merge duplicates)
 */

const Contact = require('../models/contact.model');

function normalizeEmail(email) {
  return email ? email.trim().toLowerCase() : null;
}

/**
 * Find the contact for this email, or create one. Without an email there is no reliable
 * match key, so a new contact is created.
 * @param {object} details { first_name, last_name, email, phone, organization_name, type, pillar }
 * @param {object} trx     Knex transaction
 */
async function findOrCreateContact(details, trx) {
  const email = normalizeEmail(details.email);
  if (email) {
    const existing = await Contact.findByEmail(email, trx);
    if (existing) {
      return Contact.fillMissing(existing, { phone: details.phone, organization_name: details.organization_name }, trx);
    }
  }
  return Contact.create({ ...details, email }, trx);
}

module.exports = { normalizeEmail, findOrCreateContact };
