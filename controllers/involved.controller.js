/**
 * FILE: controllers/involved.controller.js — PAGE 4: Get Involved
 *
 * FUNCTIONS: showInvolved, submitInquiry
 * FUNCTIONS TO BUILD: listProjects, showProject, showApplyForm, submitApplication (university board;
 *                     public form, no login — the team is matched to a contact like an inquiry)
 *
 *   submitInquiry:
 *     1. contactMatcher.service → find the contact by email or create one (shows up in Page 5 CRM)
 *     2. Save the inquiry (contacts.status starts as 'new'); Page 5 picks it up from there
 *     3. TODO: email.service → auto-reply to the submitter + notify staff
 *
 * WRITES (the Page 4 → Page 5 contract, see docs/CONVENTIONS.md):
 *   contacts  { first_name, last_name, email (lowercased by the model), phone, organization_name, type, pillar_key }
 *   inquiries { contact_id, type, interest, pillar_key, message }
 *
 * MODELS: contact (via contactMatcher), inquiry, university, content
 * SERVICES: contactMatcher, formHelpers, email
 * VIEWS: views/public/involved/index.ejs (+ project board views when built)
 */

const db = require('../config/db');
const Inquiry = require('../models/inquiry.model');
const { findOrCreateContact } = require('../services/contactMatcher.service');
const { readValues, isOption, isEmail, isPhone, hasErrors } = require('../services/formHelpers');
const { PILLARS, CONTACT_TYPES, INTERESTS } = require('../config/constants');

// Based on the SRCA company profile. TODO: move to published content (Page 6) so staff can edit it.
const NEEDS = [
  {
    pillar: 'education',
    title: 'School costs keep children home',
    body: "Families without a steady income often can't cover tuition, uniforms or books, so children fall behind or leave school.",
    helps: ["Sponsor a student's tuition", 'Fund uniforms, books and supplies', 'Mentor a student'],
  },
  {
    pillar: 'basic_needs',
    title: 'Unsafe homes and water',
    body: 'Widows, elderly people and single parents often live in homes that need repair, and many rural families lack safe drinking water and sanitation.',
    helps: ['Fund a water tank or washing sink', 'Support a home repair for a vulnerable family', 'Give to emergency relief after disasters'],
  },
  {
    pillar: 'jobs',
    title: 'A path to self-reliance',
    body: 'Steady work is hard to find, and families want to provide for themselves rather than depend on aid.',
    helps: ['Fund paid work on SRCA projects', 'Share your skills or training', 'Help build long-term funding'],
  },
];

const FIELDS = ['first_name', 'last_name', 'email', 'phone', 'organization_name', 'type', 'interest', 'pillar', 'message'];
// Column lengths from db/ERD.md.
const MAX = { first_name: 100, last_name: 100, email: 254, phone: 30, organization_name: 200, message: 2000 };

function validate(values) {
  const errors = {};
  const tooLong = (f) => values[f].length > MAX[f];

  if (!values.first_name) errors.first_name = 'Enter your first name.';
  else if (tooLong('first_name')) errors.first_name = 'First name must be 100 characters or fewer.';

  if (!values.last_name) errors.last_name = 'Enter your last name.';
  else if (tooLong('last_name')) errors.last_name = 'Last name must be 100 characters or fewer.';

  if (values.email && (!isEmail(values.email) || tooLong('email'))) {
    errors.email = 'Enter an email address like name@example.com.';
  }
  if (values.phone && !isPhone(values.phone)) {
    errors.phone = 'Enter a phone number using digits, spaces, dashes or a leading +.';
  }
  if (!values.email && !values.phone) {
    errors.email = 'Give us an email address or a phone number so we can reach you.';
  }

  if (!isOption(CONTACT_TYPES, values.type)) errors.type = 'Choose who you are reaching out as.';

  if (values.type && values.type !== 'individual' && !values.organization_name) {
    errors.organization_name = 'Enter the name of your organization.';
  } else if (tooLong('organization_name')) {
    errors.organization_name = 'Organization name must be 200 characters or fewer.';
  }

  if (!isOption(INTERESTS, values.interest)) errors.interest = "Choose how you'd like to help.";
  if (values.pillar && !isOption(PILLARS, values.pillar)) errors.pillar = 'Choose an area from the list.';
  if (tooLong('message')) errors.message = 'Keep your message to 2,000 characters or fewer.';

  return errors;
}

function renderPage(res, { values = readValues({}, FIELDS), errors = {}, formError = null, submitted = false } = {}) {
  res.render('public/involved/index', {
    title: 'Get Involved | Solomon Rise & Care Association',
    description: 'Give, volunteer, partner or sponsor a project with SRCA. Tell us how you would like to help and our team will reach out.',
    pillars: PILLARS,
    needs: NEEDS,
    contactTypes: CONTACT_TYPES,
    interests: INTERESTS,
    values,
    errors,
    formError,
    submitted,
    formStarted: Date.now(),
  });
}

// GET /get-involved. ?type=, ?interest= and ?pillar= pre-fill the form (e.g. from a "Help with this" link).
function showInvolved(req, res) {
  const values = readValues({}, FIELDS);
  if (isOption(CONTACT_TYPES, req.query.type)) values.type = req.query.type;
  if (isOption(INTERESTS, req.query.interest)) values.interest = req.query.interest;
  if (isOption(PILLARS, req.query.pillar)) values.pillar = req.query.pillar;
  renderPage(res, { values, submitted: req.query.submitted === '1' });
}

// POST /get-involved/inquiry (after spamGuard + inquiryLimiter)
async function submitInquiry(req, res) {
  const values = readValues(req.body, FIELDS);

  if (req.rateLimited) {
    return renderPage(res.status(429), {
      values,
      formError: "You've sent several requests in a short time. Please wait 15 minutes and try again.",
    });
  }
  // Look successful to bots, but save nothing.
  if (req.isSpam) return res.redirect(303, '/get-involved?submitted=1#inquiry');

  const errors = validate(values);
  if (hasErrors(errors)) return renderPage(res.status(422), { values, errors });

  try {
    await db.transaction(async (trx) => {
      const contact = await findOrCreateContact({
        first_name: values.first_name,
        last_name: values.last_name,
        email: values.email || null,
        phone: values.phone || null,
        organization_name: values.organization_name || null,
        type: values.type,
        pillar_key: values.pillar || null,
      }, trx);
      await Inquiry.create({
        contact_id: contact.id,
        type: values.type,
        interest: values.interest,
        pillar_key: values.pillar || null,
        message: values.message || null,
      }, trx);
    });
  } catch (err) {
    console.error('Failed to save inquiry:', err);
    return renderPage(res.status(500), {
      values,
      formError: "We couldn't save your message just now. Please try again in a few minutes.",
    });
  }

  // TODO: email.service auto-reply to the submitter + notify staff (needs SMTP settings in .env).
  res.redirect(303, '/get-involved?submitted=1#inquiry');
}

module.exports = { showInvolved, submitInquiry };
