/**
 * FILE: controllers/projects.controller.js — Project management (/admin/projects)
 *
 * Office staff create and manage SRCA projects. Field staff add reports and photos to a project
 * from the field app (built separately); those sync through /api/sync into field_entries and photos
 * and appear on the project page here.
 *
 * FUNCTIONS:
 *   showList                     all projects, filter by status, pillar, province, search
 *   showProject                  details, field reports (newest first) with their photos, other photos
 *   showNew, createProject       add a project (editor+)
 *   showEdit, updateProject      edit a project (editor+). Only admins can change "Show on website".
 *   changeStatus                 quick Active / Completed switch on the project page (editor+)
 *   removeProject (admin)        only when no reports point at it (field_entries.project_id is RESTRICT)
 *   showNewReport, createReport  office staff add a report with up to 6 photos (editor+); waits for review
 *   approveReport, rejectReport, reopenReport (admin)  review a report from the project page.
 *                                Reports with a sync conflict are left for the review queue (Page 9).
 *   servePhoto                   staff-only image file for a photo that belongs to the project
 *
 * MODELS: project
 * MIDDLEWARE: upload (photoUpload on the route; storePhoto / discardFiles / removeStored here)
 * SERVICES: formatters, formHelpers, reportReview (approve / reject / reopen rules), photoFile
 * VIEWS: views/admin/projects/list.ejs, detail.ejs, form.ejs, report-form.ejs
 */

const db = require('../config/db');
const Project = require('../models/project.model');
const fmt = require('../services/formatters');
const {
  readValues, isOption, hasErrors, toDateTimeInput, parseDateTimeInput,
} = require('../services/formHelpers');
const { storePhoto, discardFiles, removeStored, ImageError } = require('../middleware/upload');
const Review = require('../services/reportReview.service');
const { sendPhoto } = require('../services/photoFile.service');
const {
  PILLARS, PROVINCES, PROJECT_STATUSES, FIELD_ENTRY_TYPES, FIELD_ENTRY_STATUSES,
} = require('../config/constants');

const TITLE = (page) => `${page} | Solomon Rise & Care Association`;
const BASE = '/admin/projects';

// Lists every projects view needs for labels and dropdowns.
const OPTIONS = {
  pillars: PILLARS, provinces: PROVINCES, projectStatuses: PROJECT_STATUSES, entryTypes: FIELD_ENTRY_TYPES, entryStatuses: FIELD_ENTRY_STATUSES,
};

const toId = (value) => (/^\d{1,9}$/.test(String(value)) ? Number(value) : null);

// ---------- list ----------

function readFilters(query) {
  const str = (v) => (typeof v === 'string' ? v.trim() : '');
  const f = { status: str(query.status), pillar: str(query.pillar), province: str(query.province), q: str(query.q).slice(0, 100) };
  if (!isOption(PROJECT_STATUSES, f.status)) f.status = '';
  if (!isOption(PILLARS, f.pillar)) f.pillar = '';
  if (!isOption(PROVINCES, f.province)) f.province = '';
  return f;
}

async function showList(req, res) {
  const filters = readFilters(req.query);
  const projects = await Project.getAll(filters);
  res.render('admin/projects/list', {
    title: TITLE('Projects'),
    activeNav: 'projects',
    breadcrumbs: [{ label: 'Projects' }],
    ...OPTIONS,
    projects,
    filters,
    hasFilters: Boolean(filters.status || filters.pillar || filters.province || filters.q),
    fmt,
  });
}

// ---------- add / edit ----------

const FIELDS = ['name', 'pillar_key', 'province', 'summary', 'status', 'start_date', 'end_date', 'lat', 'lng', 'published'];
// Column lengths from db/ERD.md (summary is text; the limit keeps map popups readable).
const MAX = { name: 200, summary: 2000 };
// Roughly the Solomon Islands, so a swapped or mistyped coordinate is caught before it hits the map.
const BOUNDS = { lat: [-13, -5], lng: [155, 171] };

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))
  && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
// Google Maps copies coordinates with 7+ decimals; any precision is accepted and rounded to the
// 6 places the decimal(9,6) columns store (about 11 cm).
const isNumber = (v) => /^-?\d{1,3}(\.\d{1,15})?$/.test(v);
const COORD_DECIMALS = 6;
const roundCoord = (v) => Number(Number(v).toFixed(COORD_DECIMALS));

// "-9.4280123, 159.9490456" pasted (as Google Maps copies it) into Latitude is split into both fields.
const PAIR = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;
function readProjectValues(body) {
  const values = readValues(body, FIELDS);
  for (const field of ['lat', 'lng']) {
    const pair = PAIR.exec(values[field]);
    if (pair && (field === 'lat' ? !values.lng || values.lng === values.lat : !values.lat || values.lat === values.lng)) {
      [, values.lat, values.lng] = pair;
      break;
    }
  }
  return values;
}

function validate(values) {
  const errors = {};
  if (!values.name) errors.name = 'Enter a project name.';
  else if (values.name.length > MAX.name) errors.name = 'Project name must be 200 characters or fewer.';
  if (!isOption(PILLARS, values.pillar_key)) errors.pillar_key = 'Choose a pillar.';
  if (!isOption(PROVINCES, values.province)) errors.province = 'Choose a province.';
  if (!values.summary) errors.summary = 'Write a short summary of the project.';
  else if (values.summary.length > MAX.summary) errors.summary = 'Keep the summary to 2,000 characters or fewer.';
  if (!isOption(PROJECT_STATUSES, values.status)) errors.status = 'Choose a status.';

  if (values.start_date && !isDate(values.start_date)) errors.start_date = 'Enter a real date.';
  if (values.end_date && !isDate(values.end_date)) errors.end_date = 'Enter a real date.';
  if (!errors.start_date && !errors.end_date && values.start_date && values.end_date && values.end_date < values.start_date) {
    errors.end_date = 'The end date can’t be before the start date.';
  }

  if (values.lat || values.lng) {
    for (const [field, name] of [['lat', 'latitude'], ['lng', 'longitude']]) {
      const [min, max] = BOUNDS[field];
      if (!values[field]) errors[field] = `Enter a ${name} too, or leave both blank.`;
      else if (!isNumber(values[field]) || Number(values[field]) < min || Number(values[field]) > max) {
        errors[field] = `Enter a ${name} between ${min} and ${max} (Solomon Islands), as a number such as ${field === 'lat' ? '-9.4280' : '159.9490'}.`;
      }
    }
  }
  return errors;
}

// Only admins publish. For everyone else the project keeps whatever it had (new ones start unpublished).
function projectData(values, { canPublish, existing = null }) {
  let publishedAt = existing ? existing.published_at : null;
  if (canPublish) publishedAt = values.published === 'yes' ? (existing?.published_at || new Date()) : null;
  return {
    name: values.name,
    pillar_key: values.pillar_key,
    province: values.province,
    summary: values.summary,
    status: values.status,
    start_date: values.start_date || null,
    end_date: values.end_date || null,
    lat: values.lat ? roundCoord(values.lat) : null,
    lng: values.lng ? roundCoord(values.lng) : null,
    published_at: publishedAt,
  };
}

// "Auki Clean Water" → "auki-clean-water", plus "-2", "-3"… if that slug is taken. Set once, so links stay stable.
async function uniqueSlug(name) {
  const base = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 180) || 'project';
  for (let n = 1; n < 100; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await Project.slugExists(slug))) return slug;
  }
  return `${base}-${Date.now()}`;
}

function renderForm(res, { project = null, values, errors = {} }) {
  res.render('admin/projects/form', {
    title: TITLE(project ? `Edit ${project.name}` : 'New project'),
    activeNav: 'projects',
    breadcrumbs: project
      ? [{ label: 'Projects', href: BASE }, { label: project.name, href: `${BASE}/${project.id}` }, { label: 'Edit' }]
      : [{ label: 'Projects', href: BASE }, { label: 'New project' }],
    ...OPTIONS,
    project,
    values,
    errors,
  });
}

function showNew(req, res) {
  const values = readValues({}, FIELDS);
  values.status = 'active';
  if (isOption(PILLARS, req.query.pillar)) values.pillar_key = req.query.pillar;
  return renderForm(res, { values });
}

async function createProject(req, res) {
  const values = readProjectValues(req.body);
  const errors = validate(values);
  if (hasErrors(errors)) return renderForm(res.status(422), { values, errors });

  const data = projectData(values, { canPublish: res.locals.can.admin });
  let project;
  try {
    project = await Project.create({ ...data, slug: await uniqueSlug(values.name) });
  } catch (err) {
    if (err.code !== '23505') throw err; // someone took the same slug a moment ago: try once more
    project = await Project.create({ ...data, slug: `${await uniqueSlug(values.name)}-${Date.now().toString(36)}` });
  }
  req.flash('success', `${project.name} was created. Field staff can now choose it in the field app.`);
  res.redirect(303, `${BASE}/${project.id}`);
}

async function loadProject(req, res) {
  const id = toId(req.params.id);
  const project = id && await Project.getById(id);
  if (!project) {
    res.status(404).render('errors/404', { title: TITLE('Project not found') });
    return null;
  }
  return project;
}

// Postgres returns dates and numerics in forms the inputs can't show directly.
function formValues(project) {
  const dateStr = (d) => (d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) : '');
  return {
    name: project.name,
    pillar_key: project.pillar_key,
    province: project.province,
    summary: project.summary,
    status: project.status,
    start_date: dateStr(project.start_date),
    end_date: dateStr(project.end_date),
    lat: project.lat == null ? '' : String(Number(project.lat)),
    lng: project.lng == null ? '' : String(Number(project.lng)),
    published: project.published_at ? 'yes' : '',
  };
}

async function showEdit(req, res) {
  const project = await loadProject(req, res);
  if (!project) return;
  return renderForm(res, { project, values: formValues(project) });
}

async function updateProject(req, res) {
  const project = await loadProject(req, res);
  if (!project) return;
  const values = readProjectValues(req.body);
  const errors = validate(values);
  if (hasErrors(errors)) return renderForm(res.status(422), { project, values, errors });

  await Project.update(project.id, projectData(values, { canPublish: res.locals.can.admin, existing: project }));
  req.flash('success', 'Project saved.');
  res.redirect(303, `${BASE}/${project.id}`);
}

// Quick status change from the project page (the full edit form can change it too).
async function changeStatus(req, res) {
  const project = await loadProject(req, res);
  if (!project) return;
  const { status } = req.body;
  if (!isOption(PROJECT_STATUSES, status)) {
    req.flash('error', 'Choose a status from the list.');
    return res.redirect(303, `${BASE}/${project.id}`);
  }
  if (status !== project.status) {
    await Project.update(project.id, { status });
    req.flash('success', `${project.name} is now ${fmt.label(PROJECT_STATUSES, status).toLowerCase()}.`);
  }
  res.redirect(303, `${BASE}/${project.id}`);
}

async function removeProject(req, res) {
  const project = await loadProject(req, res);
  if (!project) return;
  const reports = await Project.countReports(project.id);
  if (reports > 0) {
    req.flash('error', `${project.name} has ${reports} field ${reports === 1 ? 'report' : 'reports'}, so it can’t be deleted. Mark it Completed instead.`);
    return res.redirect(303, `${BASE}/${project.id}`);
  }
  await Project.remove(project.id);
  req.flash('success', `${project.name} was deleted.`);
  res.redirect(303, BASE);
}

// ---------- detail ----------

async function showProject(req, res) {
  const project = await loadProject(req, res);
  if (!project) return;
  const [reports, photos] = await Promise.all([Project.getReports(project.id), Project.getPhotos(project.id)]);

  // Attach each photo to its report; photos without one (or from a report on another project) are listed separately.
  const byReport = new Map(reports.map((r) => [r.id, (r.photos = [])]));
  const otherPhotos = [];
  for (const p of photos) (byReport.get(p.field_entry_id) || otherPhotos).push(p);

  res.render('admin/projects/detail', {
    title: TITLE(project.name),
    activeNav: 'projects',
    breadcrumbs: [{ label: 'Projects', href: BASE }, { label: project.name }],
    ...OPTIONS,
    project,
    reports,
    otherPhotos,
    stats: {
      reports: reports.length,
      waiting: reports.filter((r) => r.status === 'pending_review' || r.status === 'conflict').length,
      photos: photos.length,
      lastReportAt: reports[0]?.recorded_at || null,
    },
    fmt,
  });
}

// ---------- add a report (office staff) ----------

// Office staff record visits and people served; business figures belong to a business, not a project.
const REPORT_TYPES = FIELD_ENTRY_TYPES.filter((t) => t.value !== 'business_metrics');
const REPORT_FIELDS = ['entry_type', 'recorded_at', 'people_served', 'hours', 'note', 'no_people'];
const MAX_PHOTOS = 6;

function validateReport(values, uploadError) {
  const errors = {};
  if (!isOption(REPORT_TYPES, values.entry_type)) errors.entry_type = 'Choose what kind of report this is.';

  const when = parseDateTimeInput(values.recorded_at);
  if (!when || Number.isNaN(when.getTime())) errors.recorded_at = 'Enter the date and time of the visit.';
  else if (when.getTime() > Date.now() + 10 * 60 * 1000) errors.recorded_at = 'The date can’t be in the future.';
  else if (when < new Date('2020-01-01T00:00:00Z')) errors.recorded_at = 'Enter a date from 2020 onward.';

  if (values.people_served) {
    if (!/^\d{1,6}$/.test(values.people_served) || Number(values.people_served) > 100000) {
      errors.people_served = 'Enter a whole number of people, 0 or more.';
    }
  } else if (values.entry_type === 'people_served') {
    errors.people_served = 'Enter how many people were served.';
  }
  if (values.hours && (!/^\d{1,4}(\.\d{1,2})?$/.test(values.hours))) {
    errors.hours = 'Enter hours as a number, like 6 or 7.5.';
  }

  if (!values.note) errors.note = 'Describe what happened on this visit.';
  else if (values.note.length > 2000) errors.note = 'Keep the note to 2,000 characters or fewer.';
  if (uploadError) errors.photos = uploadError;
  return errors;
}

function renderReportForm(res, { project, values, errors = {}, photosLost = false }) {
  res.render('admin/projects/report-form', {
    title: TITLE(`Add a report: ${project.name}`),
    activeNav: 'projects',
    breadcrumbs: [{ label: 'Projects', href: BASE }, { label: project.name, href: `${BASE}/${project.id}` }, { label: 'Add a report' }],
    reportTypes: REPORT_TYPES,
    maxPhotos: MAX_PHOTOS,
    project,
    values,
    errors,
    photosLost,
  });
}

async function showNewReport(req, res) {
  const project = await loadProject(req, res);
  if (!project) return;
  const values = readValues({}, REPORT_FIELDS);
  values.entry_type = 'visit';
  values.recorded_at = toDateTimeInput();
  return renderReportForm(res, { project, values });
}

async function createReport(req, res) {
  const files = req.files || [];
  const project = await loadProject(req, res);
  if (!project) return discardFiles(files);

  const values = readValues(req.body, REPORT_FIELDS);
  const errors = validateReport(values, req.uploadError);
  if (hasErrors(errors)) {
    discardFiles(files);
    // Browsers can't refill a file input, so say so if photos had been chosen.
    return renderReportForm(res.status(422), { project, values, errors, photosLost: files.length > 0 || Boolean(req.uploadDiscarded) });
  }

  const stored = [];
  try {
    for (const f of files) {
      stored.push({ ...(await storePhoto(f, `projects/${project.id}`)), shows_people: values.no_people !== 'yes' });
    }
    const report = await db.transaction((trx) => Project.addReport(project.id, {
      entry_type: values.entry_type,
      people_served: values.people_served ? Number(values.people_served) : null,
      hours: values.hours ? Number(values.hours) : null,
      note: values.note,
      recorded_by: req.session.user.id,
      recorded_at: parseDateTimeInput(values.recorded_at),
    }, stored, trx));
    req.flash('success', `Report added${stored.length ? ` with ${stored.length} ${stored.length === 1 ? 'photo' : 'photos'}` : ''}. It’s waiting for review.`);
    res.redirect(303, `${BASE}/${project.id}#report-${report.id}`);
  } catch (err) {
    discardFiles(files);
    removeStored(stored.map((p) => p.file_path));
    // A file with photo bytes at the start that still won't decode (damaged, or not really a photo).
    if (err instanceof ImageError) {
      return renderReportForm(res.status(422), { project, values, errors: { photos: err.message }, photosLost: true });
    }
    throw err;
  }
}

// ---------- review (admin) ----------
// Rules live in services/reportReview.service.js, shared with the review queue.

async function loadReport(req, res) {
  const project = await loadProject(req, res);
  if (!project) return null;
  const entryId = toId(req.params.entryId);
  const report = entryId && await Project.getReport(project.id, entryId);
  if (!report) {
    res.status(404).render('errors/404', { title: TITLE('Report not found') });
    return null;
  }
  return { project, report };
}

// Run a review action and come back to the report on the project page.
const reviewAction = (run) => async (req, res) => {
  const found = await loadReport(req, res);
  if (!found) return;
  const { ok, message } = await run(found.report, req);
  req.flash(ok ? 'success' : 'error', message);
  res.redirect(303, `${BASE}/${found.project.id}#report-${found.report.id}`);
};
const approveReport = reviewAction((report, req) => Review.approve(report, req.session.user));
const rejectReport = reviewAction((report, req) => Review.reject(report, req.session.user, req.body.reason));
const reopenReport = reviewAction((report) => Review.reopen(report));

// ---------- photo files ----------

async function servePhoto(req, res) {
  const id = toId(req.params.id);
  const photoId = toId(req.params.photoId);
  const photo = id && photoId ? await Project.getPhoto(id, photoId) : null;
  sendPhoto(res, photo, () => res.status(404).render('errors/404', { title: TITLE('Photo not found') }));
}

module.exports = {
  showList, showProject, showNew, createProject, showEdit, updateProject, changeStatus, removeProject,
  showNewReport, createReport, approveReport, rejectReport, reopenReport, servePhoto,
};
