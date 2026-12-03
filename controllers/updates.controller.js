/**
 * FILE: controllers/updates.controller.js — Donor updates (newsletter drafts)
 *
 * FUNCTIONS:
 *   list     GET  /admin/updates            drafts so far + "New draft" for a period (default: last month, or
 *                                           ?start=&end=), with a preview of the approved field reports and
 *                                           stories in that period: exactly what create would draft from
 *   create   POST /admin/updates            build the figures from approved field entries and consented stories in
 *                                           the period, draft the update (AI, or plain wording while AI is off), save
 *   show     GET  /admin/updates/:id        preview (each figure links to its source reports), warnings, editor,
 *                                           and a plain-text copy for pasting into an email tool
 *   save     POST /admin/updates/:id        save edits to the title and body
 *   remove   POST /admin/updates/:id/delete (admin)
 *
 * MODELS: newsletter   SERVICES: newsletter (facts, drafting, checks), ai (isConfigured)
 * VIEWS: views/admin/updates/list.ejs, detail.ejs
 */

const Newsletter = require('../models/newsletter.model');
const service = require('../services/newsletter.service');
const { isConfigured: aiOn } = require('../services/ai.service');
const { FIELD_ENTRY_TYPES } = require('../config/constants');
const { localDay } = require('../services/businessDays.service');
const fmt = require('../services/formatters');

const TITLE = (page) => `${page} | Solomon Rise & Care Association`;
const BASE = '/admin/updates';
const toId = (value) => (/^\d{1,9}$/.test(String(value)) ? Number(value) : null);
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

// Last full calendar month in Solomon Islands time.
function lastMonth() {
  const [y, m] = localDay(new Date()).split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 2, 1));
  const end = new Date(Date.UTC(y, m - 1, 0));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

function periodError(values) {
  if (!isDay(values.start) || !isDay(values.end)) return 'Choose a start and an end date.';
  if (values.end < values.start) return 'The end date must be on or after the start date.';
  if (daysBetween(values.start, values.end) > 366) return 'Choose a period of a year or less.';
  return null;
}

// The same two queries create() drafts from, so the preview always matches the draft.
function loadMaterial(values) {
  return Promise.all([
    Newsletter.getApprovedEntries(values.start, values.end),
    Newsletter.getPublicStories(values.start, values.end),
  ]);
}

async function renderList(res, { values, error = null, status = 200, preview = null }) {
  let material = preview;
  if (!material && !periodError(values)) {
    const [entries, stories] = await loadMaterial(values);
    material = { entries, stories };
  }
  res.status(status).render('admin/updates/list', {
    title: TITLE('Donor updates'),
    activeNav: 'updates',
    breadcrumbs: [{ label: 'Donor updates' }],
    drafts: await Newsletter.getAll(),
    values,
    error,
    preview: material,
    entryTypes: FIELD_ENTRY_TYPES,
    aiOn: aiOn(),
    fmt,
  });
}

async function list(req, res) {
  const asked = req.query.start !== undefined || req.query.end !== undefined;
  const values = asked ? { start: String(req.query.start || ''), end: String(req.query.end || '') } : lastMonth();
  await renderList(res, { values, error: asked ? periodError(values) : null });
}

async function create(req, res) {
  const values = { start: String(req.body.start || ''), end: String(req.body.end || '') };
  const error = periodError(values);
  if (error) return renderList(res, { values, error, status: 422 });

  const [entries, stories] = await loadMaterial(values);
  if (!entries.length && !stories.length) {
    return renderList(res, { values, error: 'There are no approved field reports or published stories in that period, so there is nothing to report yet.', status: 422, preview: { entries, stories } });
  }
  const material = service.buildMaterial(entries, stories);
  const d = await service.draft({ start: values.start, end: values.end, material });
  const row = await Newsletter.create({
    period_start: values.start, period_end: values.end, title: d.title, body: d.body,
    facts: material.facts, stories: material.stories, source: d.source, model: d.model,
    created_by: req.session.user.id, updated_by: req.session.user.id,
  });
  req.flash(d.source === 'ai' ? 'success' : 'error', d.notice);
  res.redirect(303, `${BASE}/${row.id}`);
}

async function load(req, res) {
  const id = toId(req.params.id);
  const draft = id && await Newsletter.getById(id);
  if (!draft) res.status(404).render('errors/404', { title: TITLE('Donor update not found') });
  return draft || null;
}

function renderShow(res, draft, { values = null, errors = {}, status = 200 } = {}) {
  const material = { facts: draft.facts, stories: draft.stories };
  const title = values ? values.title : draft.title;
  const body = values ? values.body : draft.body;
  res.status(status).render('admin/updates/detail', {
    title: TITLE(draft.title),
    activeNav: 'updates',
    breadcrumbs: [{ label: 'Donor updates', href: BASE }, { label: draft.title }],
    draft,
    values: { title, body },
    errors,
    warnings: service.check(body, material),
    paragraphs: service.segments(body, material),
    plain: service.plainText(title, body, material),
    limits: { title: service.TITLE_MAX, body: service.BODY_MAX },
    fmt,
  });
}

async function show(req, res) {
  const draft = await load(req, res);
  if (draft) renderShow(res, draft);
}

async function save(req, res) {
  const draft = await load(req, res);
  if (!draft) return;
  const values = {
    title: typeof req.body.title === 'string' ? req.body.title.trim() : '',
    body: typeof req.body.body === 'string' ? req.body.body.trim() : '',
  };
  const errors = {};
  if (!values.title || values.title.length > service.TITLE_MAX) errors.title = `Give the update a title of up to ${service.TITLE_MAX} characters.`;
  if (!values.body || values.body.length > service.BODY_MAX) errors.body = `Write the update in up to ${service.BODY_MAX.toLocaleString('en-AU')} characters.`;
  if (Object.keys(errors).length) return renderShow(res, draft, { values, errors, status: 422 });
  await Newsletter.update(draft.id, values, req.session.user.id);
  const warnings = service.check(values.body, { facts: draft.facts, stories: draft.stories });
  req.flash(warnings.length ? 'error' : 'success', warnings.length ? 'Saved, with warnings to fix below.' : 'Saved.');
  res.redirect(303, `${BASE}/${draft.id}`);
}

async function remove(req, res) {
  const draft = await load(req, res);
  if (!draft) return;
  await Newsletter.remove(draft.id);
  req.flash('success', 'Draft deleted.');
  res.redirect(303, BASE);
}

module.exports = { list, create, show, save, remove };
