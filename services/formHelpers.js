/**
 * FILE: services/formHelpers.js — Shared form reading and validation helpers
 *
 * PURPOSE: The same small checks every form needs (Page 4 inquiry, Page 5 CRM contact forms,
 *          Page 1 login), so each controller validates the same way and shows the same messages.
 * USED BY: controllers/involved.controller.js, and the CRM / login controllers as they're built
 *
 * Pattern (see docs/CONVENTIONS.md):
 *   const values = readValues(req.body, FIELDS);   // trimmed strings, '' when missing
 *   const errors = validate(values);                // { field: 'Message to show' }
 *   if (hasErrors(errors)) return res.status(422).render(view, { values, errors });
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[\d\s().-]{7,30}$/;

// Trimmed string for each field name; anything that isn't a string (missing, array) becomes ''.
function readValues(source, fields) {
  const values = {};
  for (const f of fields) values[f] = typeof source?.[f] === 'string' ? source[f].trim() : '';
  return values;
}

// True if value is one of the options in a config/constants.js list ({ value } or { key } items).
function isOption(list, value) {
  return list.some((o) => (o.value ?? o.key) === value);
}

const isEmail = (value) => EMAIL_RE.test(value);
const isPhone = (value) => PHONE_RE.test(value);
const hasErrors = (errors) => Object.keys(errors).length > 0;

module.exports = { EMAIL_RE, PHONE_RE, readValues, isOption, isEmail, isPhone, hasErrors };
