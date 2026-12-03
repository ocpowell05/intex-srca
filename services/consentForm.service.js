/**
 * FILE: services/consentForm.service.js
 *
 * PURPOSE: The consent form (one person in a photo), shared by every page that records consent:
 *          reading and checking the fields, turning them into a consents row, and storing the signed form.
 *          The form's markup is views/partials/consentFields.ejs.
 * USED BY: controllers/consent.controller.js (Page 7, Photos & consent),
 *          controllers/review.controller.js (Page 9, consent recorded from a field report)
 */

const crypto = require('crypto');
const storage = require('./storage.service');
const { readValues, isOption, toDateTimeInput } = require('./formHelpers');
const { CONSENT_RELATIONSHIPS, CONSENT_METHODS, CONSENT_SCOPES } = require('../config/constants');

// Dates on the consent form are calendar days in Solomon Islands time (UTC+11, no daylight saving).
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00+11:00`))
  && toDateTimeInput(new Date(`${v}T12:00:00+11:00`)).startsWith(v);
const fromDateInput = (v) => new Date(`${v}T12:00:00+11:00`);
const toDateInput = (d) => (d ? toDateTimeInput(d).slice(0, 10) : '');
const today = () => toDateTimeInput().slice(0, 10);

const CONSENT_FIELDS = ['subject_name', 'subject_is_minor', 'given_by_name', 'relationship', 'method', 'scope',
  'given_at', 'guardian_name', 'guardian_consent_at', 'notes'];

const readConsentValues = (body) => readValues(body, CONSENT_FIELDS);

function blankConsentValues() {
  const v = readValues({}, CONSENT_FIELDS);
  v.relationship = 'self';
  v.method = 'written_form';
  v.scope = 'all';
  v.given_at = today();
  return v;
}

// A saved consent as form values (to edit it).
function consentValues(c) {
  return {
    subject_name: c.subject_name,
    subject_is_minor: c.subject_is_minor ? 'yes' : '',
    given_by_name: c.given_by_name,
    relationship: c.relationship,
    method: c.method,
    scope: c.scope,
    given_at: toDateInput(c.given_at),
    guardian_name: c.guardian_name || '',
    guardian_consent_at: toDateInput(c.guardian_consent_at),
    notes: c.notes || '',
  };
}

/** Errors keyed by field name ({} = fine). uploadError: the upload middleware's message for the signed form. */
function validateConsent(v, uploadError = null) {
  const e = {};
  if (!v.subject_name) e.subject_name = 'Enter the name of the person in the photo.';
  else if (v.subject_name.length > 200) e.subject_name = 'Keep the name to 200 characters or fewer.';
  if (!v.given_by_name) e.given_by_name = 'Enter who gave consent.';
  else if (v.given_by_name.length > 200) e.given_by_name = 'Keep the name to 200 characters or fewer.';
  if (!isOption(CONSENT_RELATIONSHIPS, v.relationship)) e.relationship = 'Choose how they are related to the person.';
  if (!isOption(CONSENT_METHODS, v.method)) e.method = 'Choose how consent was given.';
  if (!isOption(CONSENT_SCOPES, v.scope)) e.scope = 'Choose where the photo may be used.';
  if (!isDate(v.given_at)) e.given_at = 'Enter the date consent was given.';
  else if (v.given_at > today()) e.given_at = 'The date can’t be in the future.';
  if (v.subject_is_minor === 'yes') {
    if (v.guardian_name.length > 200) e.guardian_name = 'Keep the name to 200 characters or fewer.';
    if (v.guardian_consent_at && !isDate(v.guardian_consent_at)) e.guardian_consent_at = 'Enter a real date.';
    else if (v.guardian_consent_at && v.guardian_consent_at > today()) e.guardian_consent_at = 'The date can’t be in the future.';
    if (v.guardian_name && !v.guardian_consent_at) e.guardian_consent_at = 'Enter the date the guardian gave consent.';
    if (!v.guardian_name && v.guardian_consent_at) e.guardian_name = 'Enter the guardian’s name.';
  }
  if (v.notes.length > 2000) e.notes = 'Keep the notes to 2,000 characters or fewer.';
  if (uploadError) e.form_file = uploadError;
  return e;
}

/** Checked form values → the consents row to insert or update. */
function consentData(v) {
  const minor = v.subject_is_minor === 'yes';
  return {
    subject_name: v.subject_name,
    subject_is_minor: minor,
    given_by_name: v.given_by_name,
    relationship: v.relationship,
    method: v.method,
    scope: v.scope,
    given_at: fromDateInput(v.given_at),
    guardian_name: minor ? (v.guardian_name || null) : null,
    guardian_consent_at: minor && v.guardian_consent_at ? fromDateInput(v.guardian_consent_at) : null,
    notes: v.notes || null,
  };
}

// Move an uploaded signed form into storage under consents/ and return its key.
async function storeForm(file) {
  const key = `consents/${crypto.randomUUID()}.${file.detected.ext}`;
  await storage.putFile(key, file.path, file.detected.mime);
  return key;
}

module.exports = {
  CONSENT_FIELDS, readConsentValues, blankConsentValues, consentValues, validateConsent, consentData, storeForm,
};
