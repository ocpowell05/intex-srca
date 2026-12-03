/**
 * FILE: controllers/consent.controller.js — PAGE 7: Story & Photo Consent
 *
 * FUNCTIONS:
 *   list                         photo library with consent status; filter by status and project
 *   show                         one photo: large view, details, consent, other photos it covers, change log
 *   photoFile, formFile          staff-only image / signed consent form
 *   savePhotoDetails (editor+)   caption, alt text, "shows people"
 *   recordConsent (editor+)      new consent for the photo (optional signed form: photo or PDF)
 *   linkConsent (editor+)        reuse an existing consent (another photo of the same person)
 *   updateConsent (editor+)      correct details, e.g. add the guardian's consent later
 *   withdraw (editor+)           hides every photo under that consent from the public site at once
 *   reinstate, removePhoto (admin)
 *
 *   - Every story/photo records: who gave consent, date, method, scope, and (if a child)
 *     the guardian's name + consent date — children without guardian consent cannot be public
 *   - The rule itself lives in models/consent.model.js (statusOf / whereUsableOnWebsite)
 *   - Every consent change is logged in consent_audit
 *   - Stories (Page 6, controllers/cmsStory.controller.js) choose one of these consents. Withdrawing it here
 *     hides the story too, straight away (the public story queries check the consent on every request).
 *
 * MODELS: consent
 * VIEWS: views/admin/consent/list.ejs, detail.ejs
 * AFFECTS: Pages 2, 3, 6, 8, 9
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../config/db');
const Consent = require('../models/consent.model');
const fmt = require('../services/formatters');
const { sendPhoto, UPLOADS_DIR } = require('../services/photoFile.service');
const { discardFiles, removeStored } = require('../middleware/upload');
const { readValues, isOption, hasErrors, toDateTimeInput } = require('../services/formHelpers');
const {
  CONSENT_RELATIONSHIPS, CONSENT_METHODS, CONSENT_SCOPES, PHOTO_CONSENT_STATUSES,
} = require('../config/constants');

const TITLE = (page) => `${page} | Solomon Rise & Care Association`;
const BASE = '/admin/consent';
const toId = (value) => (/^\d{1,9}$/.test(String(value)) ? Number(value) : null);
const notFound = (res, what) => res.status(404).render('errors/404', { title: TITLE(`${what} not found`) });
const OPTIONS = {
  relationships: CONSENT_RELATIONSHIPS, methods: CONSENT_METHODS, scopes: CONSENT_SCOPES, statuses: PHOTO_CONSENT_STATUSES, fmt,
};

// Dates on the consent form are calendar days in Solomon Islands time (UTC+11, no daylight saving).
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00+11:00`))
  && toDateTimeInput(new Date(`${v}T12:00:00+11:00`)).startsWith(v);
const fromDateInput = (v) => new Date(`${v}T12:00:00+11:00`);
const toDateInput = (d) => (d ? toDateTimeInput(d).slice(0, 10) : '');
const today = () => toDateTimeInput().slice(0, 10);

// ---------- list ----------

async function list(req, res) {
  const status = isOption(PHOTO_CONSENT_STATUSES, req.query.status) ? req.query.status : '';
  const projectId = toId(req.query.project);
  const [{ photos, counts }, projects] = await Promise.all([
    Consent.listPhotos({ status, projectId }),
    db('projects').select('id', 'name').orderBy('name'),
  ]);
  res.render('admin/consent/list', {
    title: TITLE('Photos & consent'),
    activeNav: 'consent',
    breadcrumbs: [{ label: 'Photos & consent' }],
    ...OPTIONS,
    photos,
    counts,
    projects,
    filters: { status, projectId },
    needsAttention: PHOTO_CONSENT_STATUSES.filter((s) => !s.usable).reduce((n, s) => n + counts[s.value], 0),
  });
}

// ---------- one photo ----------

async function loadPhoto(req, res) {
  const id = toId(req.params.id);
  const photo = id && await Consent.getPhoto(id);
  if (!photo) {
    notFound(res, 'Photo');
    return null;
  }
  return photo;
}

const CONSENT_FIELDS = ['subject_name', 'subject_is_minor', 'given_by_name', 'relationship', 'method', 'scope',
  'given_at', 'guardian_name', 'guardian_consent_at', 'notes'];

function blankConsentValues() {
  const v = readValues({}, CONSENT_FIELDS);
  v.relationship = 'self';
  v.method = 'written_form';
  v.scope = 'all';
  v.given_at = today();
  return v;
}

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

async function render(res, photo, { consentValuesIn = null, consentErrors = {}, consentFormOpen = false, detailErrors = {}, status = 200 } = {}) {
  const [consent, others, history, active] = await Promise.all([
    photo.consent_id ? Consent.getById(photo.consent_id) : null,
    photo.consent_id ? Consent.photosWithConsent(photo.consent_id, photo.id) : [],
    Consent.getAudit(photo.id, photo.consent_id),
    Consent.listActive(),
  ]);
  res.status(status).render('admin/consent/detail', {
    title: TITLE(`Photo #${photo.id}`),
    activeNav: 'consent',
    breadcrumbs: [{ label: 'Photos & consent', href: BASE }, { label: `Photo #${photo.id}` }],
    ...OPTIONS,
    photo,
    consent,
    others,
    history,
    activeConsents: active.filter((c) => c.id !== photo.consent_id),
    // The consent form: editing the current consent, or recording a new one.
    consentValues: consentValuesIn || (consent ? consentValues(consent) : blankConsentValues()),
    consentErrors,
    consentFormOpen,
    detailErrors,
  });
}

async function show(req, res) {
  const photo = await loadPhoto(req, res);
  if (!photo) return;
  return render(res, photo);
}

async function photoFile(req, res) {
  const photo = await loadPhoto(req, res);
  if (!photo) return;
  sendPhoto(res, photo, () => notFound(res, 'Photo'));
}

const MIME_BY_EXT = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

async function formFile(req, res) {
  const id = toId(req.params.consentId);
  const c = id && await Consent.getById(id);
  const ext = c && c.form_file_path ? path.extname(c.form_file_path).slice(1).toLowerCase() : '';
  if (!c || !MIME_BY_EXT[ext]) return notFound(res, 'Form');
  sendPhoto(res, { file_path: c.form_file_path, mime_type: MIME_BY_EXT[ext] }, () => notFound(res, 'Form'), { allowPdf: true });
}

// ---------- photo details (editor+) ----------

async function savePhotoDetails(req, res) {
  const photo = await loadPhoto(req, res);
  if (!photo) return;
  const v = readValues(req.body, ['caption', 'alt_text', 'shows_people']);
  const errors = {};
  if (v.caption.length > 500) errors.caption = 'Keep the caption to 500 characters or fewer.';
  if (v.alt_text.length > 300) errors.alt_text = 'Keep the description to 300 characters or fewer.';
  if (hasErrors(errors)) return render(res, photo, { detailErrors: errors, status: 422 });
  await Consent.updatePhotoDetails(photo.id, {
    caption: v.caption || null, alt_text: v.alt_text || null, shows_people: v.shows_people !== 'no',
  }, req.session.user.id);
  req.flash('success', 'Photo details saved.');
  res.redirect(303, `${BASE}/photos/${photo.id}`);
}

// ---------- consent (editor+) ----------

function validateConsent(v, uploadError) {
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

// Move an uploaded form into uploads/consents/ and return its path.
async function storeForm(file) {
  const dir = path.join(UPLOADS_DIR, 'consents');
  await fs.promises.mkdir(dir, { recursive: true });
  const name = `${crypto.randomUUID()}.${file.detected.ext}`;
  await fs.promises.rename(file.path, path.join(dir, name));
  return `consents/${name}`;
}

/** POST .../consent: record a new consent, or (with consent_id in the URL) update the current one. */
async function saveConsent(req, res) {
  const files = req.files || [];
  const photo = await loadPhoto(req, res);
  if (!photo) return discardFiles(files);
  const editing = req.params.consentId ? toId(req.params.consentId) : null;
  if (req.params.consentId && editing !== photo.consent_id) {
    discardFiles(files);
    return notFound(res, 'Consent');
  }
  const v = readValues(req.body, CONSENT_FIELDS);
  const errors = validateConsent(v, req.uploadError);
  if (hasErrors(errors)) {
    discardFiles(files);
    if (files.length || req.uploadDiscarded) errors.form_file = errors.form_file || 'Choose the signed form again (files can’t be kept when the form has a problem).';
    return render(res, photo, { consentValuesIn: v, consentErrors: errors, consentFormOpen: true, status: 422 });
  }

  let stored = null;
  try {
    const data = consentData(v);
    if (files[0]) data.form_file_path = stored = await storeForm(files[0]);
    if (editing) {
      await Consent.update(editing, data, req.session.user.id, photo.id);
      req.flash('success', 'Consent updated. The earlier details are kept in the change log.');
    } else {
      await Consent.createForPhoto(photo.id, data, req.session.user.id);
      req.flash('success', 'Consent recorded for this photo.');
    }
    res.redirect(303, `${BASE}/photos/${photo.id}`);
  } catch (err) {
    discardFiles(files);
    if (stored) removeStored([stored]);
    throw err;
  }
}

async function linkConsent(req, res) {
  const photo = await loadPhoto(req, res);
  if (!photo) return;
  const consentId = toId(req.body.consent_id);
  const c = consentId && await Consent.linkToPhoto(photo.id, consentId, req.session.user.id);
  if (!c) req.flash('error', 'Choose a consent from the list (withdrawn consents can’t be used).');
  else req.flash('success', `This photo is now covered by ${c.subject_name}’s consent.`);
  res.redirect(303, `${BASE}/photos/${photo.id}`);
}

// Withdraw / reinstate act on the photo's current consent.
const consentAction = (run, done) => async (req, res) => {
  const photo = await loadPhoto(req, res);
  if (!photo) return;
  if (!photo.consent_id) {
    req.flash('error', 'This photo has no consent recorded.');
    return res.redirect(303, `${BASE}/photos/${photo.id}`);
  }
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  const result = await run(photo, reason, req);
  if (result && result.error) req.flash('error', result.error);
  else if (!result) req.flash('error', 'That change was already made.');
  else req.flash('success', done(result));
  res.redirect(303, `${BASE}/photos/${photo.id}`);
};

const withdraw = consentAction(async (photo, reason, req) => {
  if (!reason) return { error: 'Give a reason for the withdrawal (for example, who asked and when).' };
  if (reason.length > 500) return { error: 'Keep the reason to 500 characters or fewer.' };
  return Consent.withdraw(photo.consent_id, reason, req.session.user.id, photo.id);
}, (c) => `Consent withdrawn. Every photo and story covered by ${c.subject_name}’s consent is now hidden from the public site.`);

const reinstate = consentAction(async (photo, reason, req) => {
  if (reason.length > 500) return { error: 'Keep the reason to 500 characters or fewer.' };
  return Consent.reinstate(photo.consent_id, reason || null, req.session.user.id, photo.id);
}, () => 'Consent reinstated.');

// ---------- delete (admin) ----------

async function removePhoto(req, res) {
  const photo = await loadPhoto(req, res);
  if (!photo) return;
  await Consent.deletePhoto(photo, req.session.user.id, typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '');
  removeStored([photo.file_path]);
  req.flash('success', `Photo #${photo.id} was deleted. The change log keeps a record of it.`);
  res.redirect(303, BASE);
}

module.exports = {
  list, show, photoFile, formFile, savePhotoDetails, saveConsent, linkConsent, withdraw, reinstate, removePhoto,
};
