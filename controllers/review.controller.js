/**
 * FILE: controllers/review.controller.js — PAGE 9: Record Conflict Handler + Review
 *
 * FUNCTIONS:
 *   queue                           tabs: Waiting for review | Conflicts | Approved | Rejected; filter by project
 *   show                            one report: values, photos (consent status), location, history
 *   photo                           a report's image file (staff only)
 *   addPhotoConsent (editor+)       record the consent of a person in one of the report's photos, right here
 *                                   (same form and rules as Page 7: services/consentForm.service.js); a photo
 *                                   with several people gets one consent per person
 *   setShowsPeople (editor+)        mark a photo as showing people or not (no people = no consent needed)
 *   showEdit, saveEdit (editor+)    correct a report; the old values go to field_entry_revisions first.
 *                                   Saving moves the report back to waiting for review. If someone else
 *                                   saved in the meantime the save is refused (version check).
 *   approve, reject, reopen (admin) same rules as the project page (services/reportReview.service.js)
 *   showConflict, resolveConflict (editor+)  side-by-side office copy (A) vs phone copy (B);
 *                                   keep A, keep B, or pick field by field. Both copies stay in
 *                                   entry_conflicts; the report goes back to waiting for review.
 *
 *   - Only approved entries feed public results, pillar pages, and the impact map
 *   - Every approve / reject / reopen recalculates the headline results (Page 10, through
 *     services/reportReview.service.js), and so does editing a report that was approved
 *   - Photos of people without usable consent are flagged here; they can't be shown publicly until
 *     consent is on file for everyone in them, but the report's figures can still be approved.
 *
 * MODELS: fieldEntry, project, consent
 * SERVICES: conflict, reportReview, photoFile, formatters, formHelpers, consentForm
 * VIEWS: views/staff/review/queue.ejs, entry.ejs, edit.ejs, conflict-compare.ejs
 */

const db = require('../config/db');
const FieldEntry = require('../models/fieldEntry.model');
const Consent = require('../models/consent.model');
const consentForm = require('../services/consentForm.service');
const { discardFiles, removeStored } = require('../middleware/upload');
const Conflict = require('../services/conflict.service');
const Review = require('../services/reportReview.service');
const Results = require('../services/resultsCalculator.service');
const { sendPhoto } = require('../services/photoFile.service');
const fmt = require('../services/formatters');
const {
  readValues, hasErrors, toDateTimeInput, parseDateTimeInput,
} = require('../services/formHelpers');
const {
  FIELD_ENTRY_TYPES, FIELD_ENTRY_STATUSES, CONSENT_RELATIONSHIPS, CONSENT_METHODS, CONSENT_SCOPES, PHOTO_CONSENT_STATUSES,
} = require('../config/constants');

const TITLE = (page) => `${page} | Solomon Rise & Care Association`;
const BASE = '/staff/review';
const toId = (value) => (/^\d{1,9}$/.test(String(value)) ? Number(value) : null);
const notFound = (res, what) => res.status(404).render('errors/404', { title: TITLE(`${what} not found`) });

const TABS = [
  { key: 'pending', status: 'pending_review', label: 'Waiting for review' },
  { key: 'conflicts', status: 'conflict', label: 'Conflicts' },
  { key: 'approved', status: 'approved', label: 'Approved' },
  { key: 'rejected', status: 'rejected', label: 'Rejected' },
];
const OPTIONS = {
  entryTypes: FIELD_ENTRY_TYPES, entryStatuses: FIELD_ENTRY_STATUSES, fmt,
  relationships: CONSENT_RELATIONSHIPS, methods: CONSENT_METHODS, scopes: CONSENT_SCOPES, statuses: PHOTO_CONSENT_STATUSES,
};
const usableStatus = (value) => PHOTO_CONSENT_STATUSES.find((s) => s.value === value).usable;

// Where a report belongs, for headings and links.
const placeOf = (e) => (e.project_id
  ? { label: e.project_name, href: `/admin/projects/${e.project_id}` }
  : { label: e.business_name || 'Business', href: null });

// ---------- queue ----------

async function queue(req, res) {
  const tab = TABS.find((t) => t.key === req.query.tab) || TABS[0];
  const projectId = toId(req.query.project);
  const [entries, counts, projects] = await Promise.all([
    FieldEntry.getQueue({ status: tab.status, projectId }),
    FieldEntry.countByTab(),
    db('projects').select('id', 'name').orderBy('name'),
  ]);
  res.render('staff/review/queue', {
    title: TITLE('Review queue'),
    activeNav: 'review',
    breadcrumbs: [{ label: 'Review queue' }],
    ...OPTIONS,
    tabs: TABS.map((t) => ({ ...t, count: counts[t.status] })),
    tab,
    entries,
    projects,
    projectId,
    placeOf,
  });
}

// ---------- one report ----------

async function loadEntry(req, res) {
  const id = toId(req.params.id);
  const entry = id && await FieldEntry.getById(id);
  if (!entry) {
    notFound(res, 'Report');
    return null;
  }
  return entry;
}

// consentForm: the "add a person" form that failed to save, { photoId, values, errors }; it opens again
// with what was typed. Every other photo gets a blank form.
async function renderShow(res, entry, { consentForm: failed = null, status = 200 } = {}) {
  const [photos, revisions, conflictId] = await Promise.all([
    FieldEntry.getPhotos(entry.id),
    FieldEntry.getRevisions(entry.id),
    entry.status === 'conflict' ? FieldEntry.getOpenConflictId(entry.id) : null,
  ]);
  const place = placeOf(entry);
  res.status(status).render('staff/review/entry', {
    title: TITLE(`${fmt.label(FIELD_ENTRY_TYPES, entry.entry_type)}: ${place.label}`),
    activeNav: 'review',
    breadcrumbs: [{ label: 'Review queue', href: BASE }, { label: `Report #${entry.id}` }],
    ...OPTIONS,
    entry,
    place,
    photos: photos.map((p) => {
      const open = failed && failed.photoId === p.id;
      return {
        ...p,
        consentForm: {
          values: open ? failed.values : consentForm.blankConsentValues(),
          errors: open ? failed.errors : {},
          open: Boolean(open),
        },
      };
    }),
    revisions,
    conflictId,
    fields: Conflict.FIELDS,
    unconsented: photos.filter((p) => !usableStatus(p.consent_status)).length,
  });
}

async function show(req, res) {
  const entry = await loadEntry(req, res);
  if (!entry) return;
  return renderShow(res, entry);
}

// One of this report's photos (the id in the URL must belong to the report), or null after a 404.
async function loadEntryPhoto(req, res) {
  const entry = await loadEntry(req, res);
  if (!entry) return {};
  const photoId = toId(req.params.photoId);
  const photo = photoId && (await FieldEntry.getPhotos(entry.id)).find((p) => p.id === photoId);
  if (!photo) {
    notFound(res, 'Photo');
    return {};
  }
  return { entry, photo };
}

const photoAnchor = (entry, photo) => `${BASE}/${entry.id}#photo-${photo.id}`;

// POST /staff/review/:id/photos/:photoId/consent   (one person's consent; optional signed form)
async function addPhotoConsent(req, res) {
  const files = req.files || [];
  const { entry, photo: p } = await loadEntryPhoto(req, res);
  if (!p) return discardFiles(files);
  const v = consentForm.readConsentValues(req.body);
  const errors = consentForm.validateConsent(v, req.uploadError);
  if (hasErrors(errors)) {
    discardFiles(files);
    if (files.length || req.uploadDiscarded) errors.form_file = errors.form_file || 'Choose the signed form again (files can’t be kept when the form has a problem).';
    return renderShow(res, entry, { consentForm: { photoId: p.id, values: v, errors }, status: 422 });
  }
  let stored = null;
  try {
    const data = consentForm.consentData(v);
    if (files[0]) data.form_file_path = stored = await consentForm.storeForm(files[0]);
    await Consent.createForPhoto(p.id, data, req.session.user.id);
  } catch (err) {
    discardFiles(files);
    if (stored) removeStored([stored]);
    throw err;
  }
  req.flash('success', `Consent recorded for ${v.subject_name}. If anyone else is in the photo, add them too.`);
  res.redirect(303, photoAnchor(entry, p));
}

// POST /staff/review/:id/photos/:photoId/people   (shows_people yes|no)
async function setShowsPeople(req, res) {
  const { entry, photo: p } = await loadEntryPhoto(req, res);
  if (!p) return;
  const showsPeople = req.body.shows_people !== 'no';
  if (showsPeople !== p.shows_people) {
    await Consent.updatePhotoDetails(p.id, { shows_people: showsPeople }, req.session.user.id);
  }
  req.flash('success', showsPeople
    ? 'Marked as showing people: everyone in it needs consent before it can be public.'
    : 'Marked as showing no people, so it doesn’t need consent.');
  res.redirect(303, photoAnchor(entry, p));
}

async function photo(req, res) {
  const id = toId(req.params.id);
  const photoId = toId(req.params.photoId);
  const found = id && photoId ? await FieldEntry.getPhoto(id, photoId) : null;
  sendPhoto(res, found, () => notFound(res, 'Photo'));
}

// ---------- edit (editor + admin) ----------

// Which values can be corrected depends on the kind of report.
const EDITABLE = {
  visit: ['recorded_at', 'people_served', 'hours', 'note'],
  people_served: ['recorded_at', 'people_served', 'hours', 'note'],
  business_metrics: ['recorded_at', 'period_month', 'employees', 'hours', 'monthly_revenue', 'note'],
};
const EDIT_FIELDS = ['recorded_at', 'period_month', 'people_served', 'employees', 'hours', 'monthly_revenue', 'note', 'version'];

function editValues(entry) {
  const month = entry.period_month
    ? `${entry.period_month.getFullYear()}-${String(entry.period_month.getMonth() + 1).padStart(2, '0')}` : '';
  const num = (v) => (v == null ? '' : String(Number(v)));
  return {
    recorded_at: toDateTimeInput(entry.recorded_at),
    period_month: month,
    people_served: num(entry.people_served),
    employees: num(entry.employees),
    hours: num(entry.hours),
    monthly_revenue: num(entry.monthly_revenue),
    note: entry.note || '',
    version: String(entry.version),
  };
}

function validateEdit(entry, values) {
  const errors = {};
  const allowed = EDITABLE[entry.entry_type] || [];
  const when = parseDateTimeInput(values.recorded_at);
  if (!when) errors.recorded_at = 'Enter the date and time the report was recorded.';
  else if (when.getTime() > Date.now() + 10 * 60 * 1000) errors.recorded_at = 'The date can’t be in the future.';

  const whole = (f, label) => {
    if (values[f] && (!/^\d{1,6}$/.test(values[f]) || Number(values[f]) > 100000)) errors[f] = `Enter ${label} as a whole number, 0 or more.`;
  };
  if (allowed.includes('people_served')) {
    whole('people_served', 'people served');
    if (!values.people_served && entry.entry_type === 'people_served') errors.people_served = 'Enter how many people were served.';
  }
  if (allowed.includes('employees')) whole('employees', 'employees');
  if (values.hours && !/^\d{1,5}(\.\d{1,2})?$/.test(values.hours)) errors.hours = 'Enter hours as a number, like 6 or 7.5.';
  if (allowed.includes('monthly_revenue') && values.monthly_revenue && !/^\d{1,10}(\.\d{1,2})?$/.test(values.monthly_revenue)) {
    errors.monthly_revenue = 'Enter revenue as an amount, like 1500 or 1500.50.';
  }
  if (allowed.includes('period_month') && !/^\d{4}-(0[1-9]|1[0-2])$/.test(values.period_month)) {
    errors.period_month = 'Choose the month the figures cover.';
  }
  if (values.note.length > 2000) errors.note = 'Keep the note to 2,000 characters or fewer.';
  if (!values.note && entry.entry_type === 'visit') errors.note = 'Describe what happened on this visit.';
  return errors;
}

function renderEdit(res, { entry, values, errors = {}, stale = false }) {
  const place = placeOf(entry);
  res.render('staff/review/edit', {
    title: TITLE(`Edit report #${entry.id}`),
    activeNav: 'review',
    breadcrumbs: [{ label: 'Review queue', href: BASE }, { label: `Report #${entry.id}`, href: `${BASE}/${entry.id}` }, { label: 'Edit' }],
    ...OPTIONS,
    entry,
    place,
    values,
    errors,
    stale,
    editable: EDITABLE[entry.entry_type] || [],
  });
}

async function showEdit(req, res) {
  const entry = await loadEntry(req, res);
  if (!entry) return;
  if (entry.status === 'conflict') {
    req.flash('error', 'Resolve this report’s sync conflict before editing it.');
    return res.redirect(303, `${BASE}/${entry.id}`);
  }
  return renderEdit(res, { entry, values: editValues(entry) });
}

async function saveEdit(req, res) {
  const entry = await loadEntry(req, res);
  if (!entry) return;
  if (entry.status === 'conflict') {
    req.flash('error', 'Resolve this report’s sync conflict before editing it.');
    return res.redirect(303, `${BASE}/${entry.id}`);
  }
  const values = readValues(req.body, EDIT_FIELDS);
  // Someone saved a newer version after this form was opened: show their values instead of overwriting.
  if (values.version !== String(entry.version)) {
    return renderEdit(res.status(409), { entry, values: editValues(entry), stale: true });
  }
  const errors = validateEdit(entry, values);
  if (hasErrors(errors)) return renderEdit(res.status(422), { entry, values, errors });

  const allowed = EDITABLE[entry.entry_type] || [];
  const num = (v) => (v === '' ? null : Number(v));
  const changes = { recorded_at: parseDateTimeInput(values.recorded_at), note: values.note || null };
  if (allowed.includes('people_served')) changes.people_served = num(values.people_served);
  if (allowed.includes('employees')) changes.employees = num(values.employees);
  if (allowed.includes('hours')) changes.hours = num(values.hours);
  if (allowed.includes('monthly_revenue')) changes.monthly_revenue = num(values.monthly_revenue);
  if (allowed.includes('period_month')) changes.period_month = `${values.period_month}-01`;

  const saved = await FieldEntry.updateWithRevision(entry, changes, req.session.user.id);
  if (!saved) {
    const fresh = await FieldEntry.getById(entry.id);
    return renderEdit(res.status(409), { entry: fresh, values: editValues(fresh), stale: true });
  }
  // An approved report just left the results (it's back to waiting for review).
  if (entry.status === 'approved') await Results.recalculateQuietly();
  req.flash('success', entry.status === 'pending_review'
    ? 'Report updated. The earlier version is kept in its history.'
    : 'Report updated and moved back to waiting for review. The earlier version is kept in its history.');
  res.redirect(303, `${BASE}/${entry.id}`);
}

// ---------- approve / reject / reopen (admin) ----------

const reviewAction = (run) => async (req, res) => {
  const entry = await loadEntry(req, res);
  if (!entry) return;
  const { ok, message } = await run(entry, req);
  req.flash(ok ? 'success' : 'error', message);
  res.redirect(303, `${BASE}/${entry.id}`);
};
const approve = reviewAction((entry, req) => Review.approve(entry, req.session.user));
const reject = reviewAction((entry, req) => Review.reject(entry, req.session.user, req.body.reason));
const reopen = reviewAction((entry) => Review.reopen(entry));

// ---------- conflicts (editor + admin) ----------

async function loadConflict(req, res) {
  const id = toId(req.params.conflictId);
  const conflict = id && await FieldEntry.getConflict(id);
  const entry = conflict && await FieldEntry.getById(conflict.entry_id);
  if (!conflict || !entry) {
    notFound(res, 'Conflict');
    return null;
  }
  return { conflict, entry };
}

async function showConflict(req, res) {
  const found = await loadConflict(req, res);
  if (!found) return;
  const { conflict, entry } = found;
  res.render('staff/review/conflict-compare', {
    title: TITLE(`Conflict on report #${entry.id}`),
    activeNav: 'review',
    breadcrumbs: [{ label: 'Review queue', href: `${BASE}?tab=conflicts` }, { label: `Report #${entry.id}`, href: `${BASE}/${entry.id}` }, { label: 'Conflict' }],
    ...OPTIONS,
    conflict,
    entry,
    place: placeOf(entry),
    rows: Conflict.compare(conflict.version_a, conflict.version_b),
    error: null,
  });
}

async function resolveConflict(req, res) {
  const found = await loadConflict(req, res);
  if (!found) return;
  const { conflict, entry } = found;
  if (conflict.resolved_at) {
    req.flash('error', 'This conflict was already resolved.');
    return res.redirect(303, `${BASE}/${entry.id}`);
  }
  const choice = req.body.choice;
  const picks = {};
  for (const { key } of Conflict.FIELDS) {
    const v = req.body[`pick_${key}`];
    if (v === 'a' || v === 'b') picks[key] = v;
  }
  const values = Conflict.resolve(conflict, choice, picks);
  if (!values) {
    req.flash('error', 'Choose which version to keep.');
    return res.redirect(303, `${BASE}/conflicts/${conflict.id}`);
  }
  // Required columns can't be emptied by a resolution: fall back to the entry's current value.
  if (!values.entry_type) values.entry_type = entry.entry_type;
  if (!values.recorded_at) values.recorded_at = entry.recorded_at;

  let saved;
  try {
    saved = await FieldEntry.resolveConflict(conflict.id, { choice, values, userId: req.session.user.id });
  } catch (err) {
    if (err.code !== '23514') throw err; // a CHECK constraint (e.g. negative people served) refused the values
    req.flash('error', 'Those values aren’t allowed for this report (for example a negative number). Pick the other version for that field.');
    return res.redirect(303, `${BASE}/conflicts/${conflict.id}`);
  }
  if (!saved) {
    req.flash('error', 'This conflict was already resolved by someone else.');
    return res.redirect(303, `${BASE}/${entry.id}`);
  }
  const how = { keep_a: 'kept the office copy', keep_b: 'kept the phone copy', merge: 'merged the two copies' }[choice];
  req.flash('success', `Conflict resolved: ${how}. Both copies are kept on record, and the report is waiting for review.`);
  res.redirect(303, `${BASE}/${entry.id}`);
}

module.exports = {
  queue, show, photo, addPhotoConsent, setShowsPeople, showEdit, saveEdit, approve, reject, reopen, showConflict, resolveConflict,
};
