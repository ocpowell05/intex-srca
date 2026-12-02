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
 * @param {object} details { first_name, last_name, email, phone, organization_name, type, pillar_key,
 *                           newsletter_opt_in, newsletter_opt_in_at }
 * @param {object} trx     Knex transaction
 * @returns {Promise<{ contact: object, isNew: boolean }>}
 */
async function findOrCreateContact(details, trx) {
  const existing = await Contact.findByEmail(details.email, trx);
  if (existing) {
    // fillMissing only sets blank fields, so a repeat submitter can opt in to the newsletter
    // (false → true, first opt-in date kept) but an unticked box never opts them out.
    const contact = await Contact.fillMissing(existing, {
      phone: details.phone,
      organization_name: details.organization_name,
      newsletter_opt_in: details.newsletter_opt_in,
      newsletter_opt_in_at: details.newsletter_opt_in_at,
    }, trx);
    return { contact, isNew: false };
  }
  return { contact: await Contact.create(details, trx), isNew: true };
}

module.exports = { findOrCreateContact };
