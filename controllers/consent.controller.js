/**
 * FILE: controllers/consent.controller.js — PAGE 7: Story & Photo Consent
 *
 * FUNCTIONS:
 *   list                         photo library with consent status; filter by status and project
 *   show                         one photo: large view, details, the consent of each person shown (one card each),
 *                                other photos each consent covers, change log
 *   photoFile, formFile          staff-only image / signed consent form
 *   savePhotoDetails (editor+)   caption, alt text, "shows people"
 *   saveConsent (editor+)        "Add another person": a new consent for the photo (optional signed form:
 *                                photo or PDF); or, with :consentId, correct one person's details
 *   linkConsent (editor+)        reuse an existing consent (another photo of the same person)
 *   unlinkConsent (editor+)      take a person off this photo (linked by mistake); the consent itself is kept
 *   withdraw (editor+)           one person's consent (body consent_id): hides every photo under it at once
 *   reinstate, removePhoto (admin)
 *
 *   - A photo can show several people: each has their own consent (photo_consents). The photo is only
 *     public when it has at least one and every one of them is usable.
 *
 *   - Every story/photo records: who gave consent, date, method, scope, and (if a child)
 *     the guardian's name + consent date — children without guardian consent cannot be public
 *   - The rule itself lives in models/consent.model.js (statusOf / whereUsableOnWebsite)
 *   - Every consent change is logged in consent_audit
 *   - Stories (Page 6, controllers/cmsStory.controller.js) choose one of these consents. Withdrawing it here
 *     hides the story too, straight away (the public story queries check the consent on every request).
 *
 * MODELS: consent   SERVICES: consentForm (the consent form fields, shared with Page 9)
 * VIEWS: views/admin/consent/list.ejs, detail.ejs (+ partials/consentFields.ejs)
 * AFFECTS: Pages 2, 3, 6, 8, 9
 */

const path = require('path');
const db = require('../config/db');
const Consent = require('../models/consent.model');
const fmt = require('../services/formatters');
const { sendPhoto } = require('../services/photoFile.service');
const { discardFiles, removeStored } = require('../middleware/upload');
const { readValues, isOption, hasErrors } = require('../services/formHelpers');
const consentForm = require('../services/consentForm.service');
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

/**
 * form: which consent form is open after a failed save, with what was typed:
 *   { key: 'new' | <consent id>, values, errors }. Other forms show their saved values.
 */
async function render(res, photo, { form = null, detailErrors = {}, status = 200 } = {}) {
  const consents = await Consent.getForPhoto(photo.id);
  const linked = new Set(consents.map((c) => c.id));
  const [others, history, active] = await Promise.all([
    Promise.all(consents.map((c) => Consent.photosWithConsent(c.id, photo.id))),
    Consent.getAudit(photo.id, [...linked]),
    Consent.listActive(),
  ]);
  res.status(status).render('admin/consent/detail', {
    title: TITLE(`Photo #${photo.id}`),
    activeNav: 'consent',
    breadcrumbs: [{ label: 'Photos & consent', href: BASE }, { label: `Photo #${photo.id}` }],
    ...OPTIONS,
    photo,
    // One card per person: the consent, its own status, its edit form values, and other photos it covers.
    consents: consents.map((c, i) => {
      const open = form && String(form.key) === String(c.id);
      return {
        ...c,
        status: Consent.consentStatus(c),
        others: others[i],
        formValues: open ? form.values : consentForm.consentValues(c),
        formErrors: open ? form.errors : {},
        formOpen: Boolean(open),
      };
    }),
    history,
    activeConsents: active.filter((c) => !linked.has(c.id)),
    newForm: {
      values: form && form.key === 'new' ? form.values : consentForm.blankConsentValues(),
      errors: form && form.key === 'new' ? form.errors : {},
      open: Boolean(form && form.key === 'new'),
    },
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

/** POST .../consent: add a person (a new consent), or (with :consentId) update one person's consent. */
async function saveConsent(req, res) {
  const files = req.files || [];
  const photo = await loadPhoto(req, res);
  if (!photo) return discardFiles(files);
  const editing = req.params.consentId ? toId(req.params.consentId) : null;
  if (req.params.consentId && !(editing && await Consent.isLinked(photo.id, editing))) {
    discardFiles(files);
    return notFound(res, 'Consent');
  }
  const v = consentForm.readConsentValues(req.body);
  const errors = consentForm.validateConsent(v, req.uploadError);
  if (hasErrors(errors)) {
    discardFiles(files);
    if (files.length || req.uploadDiscarded) errors.form_file = errors.form_file || 'Choose the signed form again (files can’t be kept when the form has a problem).';
    return render(res, photo, { form: { key: editing || 'new', values: v, errors }, status: 422 });
  }

  let stored = null;
  try {
    const data = consentForm.consentData(v);
    if (files[0]) data.form_file_path = stored = await consentForm.storeForm(files[0]);
    if (editing) {
      await Consent.update(editing, data, req.session.user.id, photo.id);
      req.flash('success', `${data.subject_name}’s consent updated. The earlier details are kept in the change log.`);
    } else {
      await Consent.createForPhoto(photo.id, data, req.session.user.id);
      req.flash('success', `Consent recorded for ${data.subject_name}. If anyone else is in the photo, add them too.`);
    }
    res.redirect(303, `${BASE}/photos/${photo.id}#consent`);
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
  else req.flash('success', `This photo is now covered by ${c.subject_name}’s consent too.`);
  res.redirect(303, `${BASE}/photos/${photo.id}#consent`);
}

async function unlinkConsent(req, res) {
  const photo = await loadPhoto(req, res);
  if (!photo) return;
  const consentId = toId(req.params.consentId);
  const c = consentId && await Consent.unlinkFromPhoto(photo.id, consentId, req.session.user.id);
  if (!c) req.flash('error', 'That person isn’t on this photo.');
  else req.flash('success', `${c.subject_name} was taken off this photo. Their consent is kept for any other photos it covers.`);
  res.redirect(303, `${BASE}/photos/${photo.id}#consent`);
}

// Withdraw / reinstate act on one person's consent on this photo (body consent_id).
const consentAction = (run, done) => async (req, res) => {
  const photo = await loadPhoto(req, res);
  if (!photo) return;
  const consentId = toId(req.body.consent_id);
  if (!consentId || !(await Consent.isLinked(photo.id, consentId))) {
    req.flash('error', 'Choose a person whose consent is on this photo.');
    return res.redirect(303, `${BASE}/photos/${photo.id}#consent`);
  }
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  const result = await run(consentId, reason, req, photo);
  if (result && result.error) req.flash('error', result.error);
  else if (!result) req.flash('error', 'That change was already made.');
  else req.flash('success', done(result));
  res.redirect(303, `${BASE}/photos/${photo.id}#consent`);
};

const withdraw = consentAction(async (consentId, reason, req, photo) => {
  if (!reason) return { error: 'Give a reason for the withdrawal (for example, who asked and when).' };
  if (reason.length > 500) return { error: 'Keep the reason to 500 characters or fewer.' };
  return Consent.withdraw(consentId, reason, req.session.user.id, photo.id);
}, (c) => `Consent withdrawn. Every photo and story covered by ${c.subject_name}’s consent is now hidden from the public site.`);

const reinstate = consentAction(async (consentId, reason, req, photo) => {
  if (reason.length > 500) return { error: 'Keep the reason to 500 characters or fewer.' };
  return Consent.reinstate(consentId, reason || null, req.session.user.id, photo.id);
}, (c) => `${c.subject_name}’s consent reinstated.`);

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
  list, show, photoFile, formFile, savePhotoDetails, saveConsent, linkConsent, unlinkConsent, withdraw, reinstate, removePhoto,
};
