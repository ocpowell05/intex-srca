/**
 * FILE: controllers/involved.controller.js — PAGE 4: Get Involved
 *
 * FUNCTIONS: showInvolved, submitInquiry, renderInvolved (also used for Page 6 previews)
 * FUNCTIONS TO BUILD: listProjects, showProject, showApplyForm, submitApplication (university board;
 *                     public form, no login — the team is matched to a contact like an inquiry)
 *
 *   submitInquiry:
 *     1. contactMatcher.service → find the contact by email or create one (shows up in Page 5 CRM)
 *     2. Save the inquiry (contacts.status starts as 'new'); Page 5 picks it up from there.
 *        Logs it on the contact's timeline, and a returning 'closed' contact is reopened as 'new'.
 *     3. email.service → auto-reply to the submitter + alert the owner (or admins if unassigned)
 *
 * WRITES (the Page 4 → Page 5 contract, see docs/CONVENTIONS.md):
 *   contacts  { first_name, last_name, email (lowercased by the model), phone, organization_name, type, pillar_key,
 *               newsletter_opt_in, newsletter_opt_in_at }
 *   inquiries { contact_id, type, interest, pillar_key, message }
 *
 * Page text is the PUBLISHED version from Site content (Page 6; fields in config/contentSections.js
 * under 'involved'), falling back to the original text without a database. The form never changes.
 *
 * MODELS: contact (via contactMatcher), inquiry, university, content
 * SERVICES: contactMatcher, formHelpers, email, versioning, triage (AI suggestions for staff, run after the redirect)
 * VIEWS: views/public/involved/index.ejs (+ project board views when built)
 */

const db = require('../config/db');
const Inquiry = require('../models/inquiry.model');
const Contact = require('../models/contact.model');
const User = require('../models/user.model');
const { findOrCreateContact } = require('../services/contactMatcher.service');
const { sendInquiryAutoReply, sendNewInquiryAlert } = require('../services/email.service');
const { runInBackground } = require('../services/triage.service');
const { readValues, isOption, isEmail, isPhone, hasErrors } = require('../services/formHelpers');
const { PILLARS, CONTACT_TYPES, INTERESTS } = require('../config/constants');
const { getPublishedPage } = require('../services/versioning.service');

// The three "Where your help goes" cards: pillar (fixed) → content section with the card's text.
const NEEDS = [
  { pillar: 'education', section: 'need_education' },
  { pillar: 'basic_needs', section: 'need_basic_needs' },
  { pillar: 'jobs', section: 'need_jobs' },
];

// newsletter is the optional checkbox: 'yes' when ticked, '' otherwise.
const FIELDS = ['first_name', 'last_name', 'email', 'phone', 'organization_name', 'type', 'interest', 'pillar', 'message', 'newsletter'];
// Column lengths from db/ERD.md.
const MAX = { first_name: 100, last_name: 100, email: 254, phone: 30, organization_name: 200, message: 2000 };

// Label for the organization field. Universities name their school; every other non-individual
// type names an organization. Keep in sync with public/js/involved.js, which switches it live.
function orgLabelFor(type) {
  return type === 'university' ? 'University name' : 'Organization name';
}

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

  // Individuals don't see the organization field (it's ignored for them on save), so skip it.
  if (values.type !== 'individual') {
    if (values.type && !values.organization_name) {
      errors.organization_name = values.type === 'university'
        ? 'Enter the name of your university or school.'
        : 'Enter the name of your organization.';
    } else if (tooLong('organization_name')) {
      errors.organization_name = `${orgLabelFor(values.type)} must be 200 characters or fewer.`;
    }
  }

  if (!isOption(INTERESTS, values.interest)) errors.interest = "Choose how you'd like to help.";
  if (values.pillar && !isOption(PILLARS, values.pillar)) errors.pillar = 'Choose an area from the list.';
  if (tooLong('message')) errors.message = 'Keep your message to 2,000 characters or fewer.';

  return errors;
}

// content: the page text (published, or a draft for a Page 6 preview). preview: set only for previews.
function renderPage(res, { content, preview = null, values = readValues({}, FIELDS), errors = {}, formError = null, submitted = false }) {
  res.render('public/involved/index', {
    title: 'Get Involved | Solomon Rise & Care Association',
    description: 'Give, volunteer, partner or sponsor a project with SRCA. Tell us how you would like to help and our team will reach out.',
    pillars: PILLARS,
    content,
    preview,
    needs: NEEDS.map(({ pillar, section }) => {
      const c = content[section];
      return { pillar, title: c.title, body: c.body, helps: [c.help1, c.help2, c.help3] };
    }),
    contactTypes: CONTACT_TYPES,
    interests: INTERESTS,
    orgLabel: orgLabelFor(values.type),
    values,
    errors,
    formError,
    submitted,
    formStarted: Date.now(),
  });
}

// Staff preview (controllers/cms.controller.js): the page with an empty form and the draft's text.
function renderInvolved(req, res, { content, preview = null }) {
  renderPage(res, { content, preview });
}

// GET /get-involved. ?type=, ?interest= and ?pillar= pre-fill the form (e.g. from a "Help with this" link).
async function showInvolved(req, res) {
  const values = readValues({}, FIELDS);
  if (isOption(CONTACT_TYPES, req.query.type)) values.type = req.query.type;
  if (isOption(INTERESTS, req.query.interest)) values.interest = req.query.interest;
  if (isOption(PILLARS, req.query.pillar)) values.pillar = req.query.pillar;
  renderPage(res, { content: await getPublishedPage('involved'), values, submitted: req.query.submitted === '1' });
}

// POST /get-involved/inquiry (after spamGuard + inquiryLimiter)
async function submitInquiry(req, res) {
  const values = readValues(req.body, FIELDS);

  if (req.rateLimited) {
    return renderPage(res.status(429), {
      content: await getPublishedPage('involved'),
      values,
      formError: "You've sent several requests in a short time. Please wait 15 minutes and try again.",
    });
  }
  // Honeypot filled: look successful to bots, but save nothing.
  if (req.isSpam) return res.redirect(303, '/get-involved?submitted=1#inquiry');
  // Sent too quickly (often autofill): could be a person, so keep what they typed and ask again.
  // The re-rendered form has a fresh form_started, so sending it again after a moment goes through.
  if (req.submittedTooFast) {
    return renderPage(res.status(422), {
      content: await getPublishedPage('involved'),
      values,
      formError: 'Please check your details below, then select "Send my details" again.',
    });
  }

  const errors = validate(values);
  if (hasErrors(errors)) return renderPage(res.status(422), { content: await getPublishedPage('involved'), values, errors });

  let saved;
  try {
    saved = await db.transaction(async (trx) => {
      const { contact: matched, isNew } = await findOrCreateContact({
        first_name: values.first_name,
        last_name: values.last_name,
        email: values.email || null,
        phone: values.phone || null,
        organization_name: (values.type !== 'individual' && values.organization_name) || null,
        type: values.type,
        pillar_key: values.pillar || null,
        // Only an explicit tick opts in. An unticked box never unsubscribes an existing contact.
        newsletter_opt_in: values.newsletter === 'yes',
        newsletter_opt_in_at: values.newsletter === 'yes' ? new Date() : null,
      }, trx);
      let contact = matched;
      const inquiry = await Inquiry.create({
        contact_id: contact.id,
        type: values.type,
        interest: values.interest,
        pillar_key: values.pillar || null,
        message: values.message || null,
      }, trx);

      if (isNew) {
        await Contact.logActivity({ contact_id: contact.id, actor_id: null, activity_type: 'created', to_value: 'Get Involved form' }, trx);
      }
      await Contact.logActivity({
        contact_id: contact.id, actor_id: null, activity_type: 'inquiry_received', to_value: values.interest, details: { inquiry_id: inquiry.id },
      }, trx);
      // A closed contact writing in again needs attention: put it back at the start of the pipeline.
      if (contact.status === 'closed') {
        contact = await Contact.update(contact.id, { status: 'new' }, trx);
        await Contact.logActivity({ contact_id: contact.id, actor_id: null, activity_type: 'reopened', from_value: 'closed', to_value: 'new' }, trx);
      }
      return { contact, inquiry };
    });
  } catch (err) {
    console.error('Failed to save inquiry:', err);
    return renderPage(res.status(500), {
      content: await getPublishedPage('involved'),
      values,
      formError: "We couldn't save your message just now. Please try again in a few minutes.",
    });
  }

  // Emails go out after the redirect so a slow mail server never delays the visitor.
  res.redirect(303, '/get-involved?submitted=1#inquiry');
  notifyAboutInquiry(saved.contact, saved.inquiry).catch((err) => console.error('Inquiry emails failed:', err));
  // AI triage suggestions for staff (does nothing while AI is off; never affects the visitor).
  runInBackground(saved.inquiry.id);
}

// Auto-reply to the submitter, and alert the contact's owner (or the admins if nobody owns it yet).
async function notifyAboutInquiry(contact, inquiry) {
  if (await sendInquiryAutoReply(contact)) {
    await Contact.logActivity({ contact_id: contact.id, actor_id: null, activity_type: 'email_sent', to_value: 'Auto-reply to submitter' });
  }
  const owner = contact.owner_id ? await User.getById(contact.owner_id) : null;
  const recipients = owner?.active ? [owner] : await User.getAdmins();
  await sendNewInquiryAlert(recipients, contact, inquiry);
}

module.exports = { showInvolved, submitInquiry, renderInvolved };
