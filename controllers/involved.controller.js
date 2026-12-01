/**
 * FILE: controllers/involved.controller.js — PAGE 4: Get Involved + University Project Board
 *
 * FUNCTIONS TO BUILD: showPaths, showDonorPath, showUniversityPath, showBusinessPath,
 *                     showInquiryForm, submitInquiry, listProjects, showProject,
 *                     showApplyForm, submitApplication
 *   - submitInquiry:
 *       1. contactMatcher.service → find existing contact by email or create new (Page 5)
 *       2. Save inquiry (status = New), auto-assign owner if rules exist
 *       3. email.service → auto-reply to submitter + notify assigned staff
 *   - submitApplication: save application for rubric scoring in Page 5
 *
 * MODELS: contact, inquiry, university, content
 * SERVICES: contactMatcher, email
 * VIEWS: views/public/involved/*
 */

const db = require('../config/db');
const Inquiry = require('../models/inquiry.model');
const { findOrCreateContact } = require('../services/contactMatcher.service');
const { PILLARS, CONTACT_TYPES, INTERESTS } = require('../config/constants');

// TODO: Draft copy. Confirm with SRCA, then move to published content (Page 6).
const NEEDS = [
  {
    pillar: 'education',
    title: 'Classrooms without the basics',
    body: 'In many village schools, students share a handful of textbooks and teachers pay for supplies themselves.',
    helps: ['Fund school supply kits', "Sponsor a student's school fees", 'Tutor or mentor students'],
  },
  {
    pillar: 'basic_needs',
    title: 'Clean water is a long walk away',
    body: "Families in remote communities often rely on rain or distant streams, and illness follows when the water isn't safe.",
    helps: ['Fund rain tanks and filters', 'Donate health and hygiene supplies', 'Partner on a water project'],
  },
  {
    pillar: 'jobs',
    title: 'Skills, but few local jobs',
    body: 'Young people finish school ready to work, but paid jobs outside Honiara are hard to find.',
    helps: ['Fund tools and job training', 'Mentor a small business', 'Share your professional skills'],
  },
];

const FIELDS = ['first_name', 'last_name', 'email', 'phone', 'organization_name', 'type', 'interest', 'pillar', 'message'];
const MAX = { first_name: 100, last_name: 100, email: 254, phone: 30, organization_name: 200, message: 2000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[\d\s().-]{7,30}$/;

const isOption = (list, value) => list.some((o) => (o.value || o.key) === value);

function readValues(source) {
  const values = {};
  for (const f of FIELDS) values[f] = typeof source[f] === 'string' ? source[f].trim() : '';
  return values;
}

function validate(values) {
  const errors = {};
  const tooLong = (f) => values[f].length > MAX[f];

  if (!values.first_name) errors.first_name = 'Enter your first name.';
  else if (tooLong('first_name')) errors.first_name = 'First name must be 100 characters or fewer.';

  if (!values.last_name) errors.last_name = 'Enter your last name.';
  else if (tooLong('last_name')) errors.last_name = 'Last name must be 100 characters or fewer.';

  if (values.email && (!EMAIL_RE.test(values.email) || tooLong('email'))) {
    errors.email = 'Enter an email address like name@example.com.';
  }
  if (values.phone && !PHONE_RE.test(values.phone)) {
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

function renderPage(res, { values = readValues({}), errors = {}, formError = null, submitted = false } = {}) {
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
  const values = readValues({});
  if (isOption(CONTACT_TYPES, req.query.type)) values.type = req.query.type;
  if (isOption(INTERESTS, req.query.interest)) values.interest = req.query.interest;
  if (isOption(PILLARS, req.query.pillar)) values.pillar = req.query.pillar;
  renderPage(res, { values, submitted: req.query.submitted === '1' });
}

// POST /get-involved/inquiry (after spamGuard + inquiryLimiter)
async function submitInquiry(req, res) {
  const values = readValues(req.body);

  if (req.rateLimited) {
    return renderPage(res.status(429), {
      values,
      formError: "You've sent several requests in a short time. Please wait 15 minutes and try again.",
    });
  }
  // Look successful to bots, but save nothing.
  if (req.isSpam) return res.redirect(303, '/get-involved?submitted=1#inquiry');

  const errors = validate(values);
  if (Object.keys(errors).length > 0) return renderPage(res.status(422), { values, errors });

  try {
    await db.transaction(async (trx) => {
      const contact = await findOrCreateContact({
        first_name: values.first_name,
        last_name: values.last_name,
        email: values.email || null,
        phone: values.phone || null,
        organization_name: values.organization_name || null,
        type: values.type,
        pillar: values.pillar || null,
      }, trx);
      await Inquiry.create({
        contact_id: contact.id,
        type: values.type,
        interest: values.interest,
        pillar: values.pillar || null,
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
