/**
 * FILE: controllers/cmsBusiness.controller.js — PAGE 6: Site Management, business profiles
 *
 * FUNCTIONS (all editor+, enforced in routes/cms.routes.js):
 *   showList                 every business with its status (published, unpublished changes, hidden)
 *   showNew, createBusiness  add a business: creates its live row HIDDEN plus draft version 1
 *   showEdit, saveDraft      the fixed profile fields; every save is a new version
 *   preview                  the real Transparency page with a version of the profile
 *   publish                  copies the latest version into the live businesses row
 *   showVersions, restore    history; restoring copies an old version into a new draft
 *
 * Fields, checks and the version → live row mapping: config/businessProfile.js. The workflow rules
 * (never overwrite, publish only the latest, restore never publishes) are services/versioning.service.js.
 * Employees, revenue and progress are never edited here: they come from approved field reports
 * (headline_results, Page 10). Publishing a new self-sustaining target recalculates progress.
 *
 * MODELS: business, content     SERVICES: versioning, resultsCalculator
 * VIEWS: views/admin/cms/businesses.ejs, business-form.ejs, versions.ejs; previews render
 *        views/public/info/transparency.ejs through controllers/info.controller.js renderTransparency
 * PUBLISHES TO: Page 3 (Transparency, "Our businesses")
 */

const db = require('../config/db');
const Business = require('../models/business.model');
const Content = require('../models/content.model');
const versioning = require('../services/versioning.service');
const profile = require('../config/businessProfile');
const { PILLARS, PROVINCES } = require('../config/constants');
const { recalculateQuietly } = require('../services/resultsCalculator.service');
const fmt = require('../services/formatters');
const { renderTransparency } = require('./info.controller');

const SITE = 'Solomon Rise & Care Association';
const CONTENT_URL = '/admin/content';
const LIST_URL = `${CONTENT_URL}/businesses`;
const baseUrl = (id) => `${LIST_URL}/${id}`;
const editUrl = (id) => `${baseUrl(id)}/edit`;

const notFound = (res) => res.status(404).render('errors/404', { title: `Page not found | ${SITE}` });
const positiveInt = (value) => (/^\d{1,9}$/.test(String(value)) && Number(value) > 0 ? Number(value) : null);

// The business from :id, or null after sending a 404.
async function loadBusiness(req, res) {
  const id = positiveInt(req.params.id);
  const business = id && await Business.getById(id);
  if (!business) notFound(res);
  return business || null;
}

// The business's content item, creating it if the business was added before profiles were versioned:
// version 1 is the live row as it is (published if the business is on the site).
async function ensureItem(business) {
  const existing = await Content.findByEntity('business', business.id);
  if (existing) return existing;
  try {
    return await db.transaction(async (trx) => {
      const listed = Boolean(business.published_at);
      const item = await Content.createItem({ entity_type: 'business', entity_id: business.id, status: listed ? 'published' : 'draft' }, trx);
      const version = await Content.createVersion({ content_item_id: item.id, body: profile.bodyFromRow(business), author_id: null }, trx);
      if (listed) await Content.markVersionPublished(version.id, null, trx);
      return Content.updateItem(item.id, { current_version_id: version.id, published_version_id: listed ? version.id : null }, trx);
    });
  } catch (err) {
    if (err.code === '23505') return Content.findByEntity('business', business.id); // created by a request at the same moment
    throw err;
  }
}

// "Gizo Fish Co-op" → "gizo-fish-co-op", plus "-2", "-3"… if taken. Set once when the business is added.
async function uniqueSlug(name, trx) {
  const base = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 180) || 'business';
  for (let n = 1; n < 100; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await Business.slugExists(slug, trx))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

// GET /admin/content/businesses
async function showList(req, res) {
  const businesses = (await Business.getAllForStaff()).map((b) => ({
    ...b,
    pillarLabel: PILLARS.find((p) => p.key === b.pillar_key)?.label || null,
    // No content item yet = never edited here; it's whatever the live row says.
    hasDraft: Boolean(b.current_version_id && b.current_version_id !== b.published_version_id),
  }));
  res.render('admin/cms/businesses', {
    title: `Business profiles | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [{ label: 'Site content', href: CONTENT_URL }, { label: 'Business profiles' }],
    businesses,
    fmt,
  });
}

// Shared by new/edit and their 422 / 409 re-renders.
async function renderForm(res, { business = null, item = null, values, errors = {}, conflict = null, status = 200, baseVersionId = item?.current_version_id ?? null }) {
  const [current, published] = item ? await Promise.all([
    Content.getVersion(item.id, item.current_version_id),
    item.published_version_id ? Content.getVersion(item.id, item.published_version_id) : null,
  ]) : [null, null];
  res.status(status).render('admin/cms/business-form', {
    title: `${business ? `Edit ${business.name}` : 'Add a business'} | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [
      { label: 'Site content', href: CONTENT_URL },
      { label: 'Business profiles', href: LIST_URL },
      { label: business ? business.name : 'Add a business' },
    ],
    business,
    values,
    errors,
    conflict,
    baseVersionId,
    current,
    published,
    hasDraft: Boolean(item && item.current_version_id !== item.published_version_id),
    labels: profile.LABELS,
    max: profile.MAX,
    pillars: PILLARS,
    provinces: PROVINCES,
    fmt,
  });
}

// GET /admin/content/businesses/new
async function showNew(req, res) {
  await renderForm(res, { values: profile.normalize({ listed: 'yes' }) });
}

// POST /admin/content/businesses
// Adds the live row hidden (published_at null; the ERD's step 1) and the person's text as draft version 1.
async function createBusiness(req, res) {
  const { values, errors } = profile.readForm(req.body);
  if (Object.keys(errors).length) return renderForm(res, { values, errors, status: 422 });

  const business = await db.transaction(async (trx) => {
    const row = await Business.create({
      ...profile.toLiveRow(values, null),
      published_at: null,
      slug: await uniqueSlug(values.name, trx),
      active: true,
    }, trx);
    const item = await Content.createItem({ entity_type: 'business', entity_id: row.id, status: 'draft', created_by: req.session.user.id }, trx);
    const version = await Content.createVersion({ content_item_id: item.id, body: values, author_id: req.session.user.id }, trx);
    await Content.updateItem(item.id, { current_version_id: version.id }, trx);
    return row;
  });
  req.flash('success', `${business.name} was added as draft version 1. It isn’t on the public site yet: preview it, then publish when it’s ready.`);
  res.redirect(303, editUrl(business.id));
}

// GET /admin/content/businesses/:id/edit
async function showEdit(req, res) {
  const business = await loadBusiness(req, res);
  if (!business) return;
  const item = await ensureItem(business);
  const current = await Content.getVersion(item.id, item.current_version_id);
  await renderForm(res, { business, item, values: profile.normalize(current?.body) });
}

// POST /admin/content/businesses/:id   (save draft)
async function saveDraft(req, res) {
  const business = await loadBusiness(req, res);
  if (!business) return;
  const item = await ensureItem(business);
  const { values, errors } = profile.readForm(req.body);
  if (Object.keys(errors).length) {
    return renderForm(res, { business, item, values, errors, status: 422, baseVersionId: positiveInt(req.body.base_version_id) ?? item.current_version_id });
  }

  const result = await versioning.saveDraft({
    itemId: item.id, normalize: profile.normalize, body: values, baseVersionId: positiveInt(req.body.base_version_id), userId: req.session.user.id,
  });
  if (result.status === 'conflict') {
    const fresh = await Content.findByEntity('business', business.id);
    return renderForm(res, { business, item: fresh, values, conflict: result.current, status: 409 });
  }
  req.flash('success', result.status === 'unchanged'
    ? 'Nothing changed, so no new version was saved.'
    : `Saved as draft version ${result.version.version_number}. The public site hasn’t changed. Preview it, then publish when it’s ready.`);
  res.redirect(303, editUrl(business.id));
}

// GET /admin/content/businesses/:id/preview?version=ID   (default: the latest version)
async function preview(req, res) {
  const business = await loadBusiness(req, res);
  if (!business) return;
  const item = await ensureItem(business);
  const versionId = req.query.version === undefined ? item.current_version_id : positiveInt(req.query.version);
  const version = versionId && await Content.getVersion(item.id, versionId);
  if (!version) return notFound(res);

  const body = profile.normalize(version.body);
  const isLatest = version.id === item.current_version_id;
  const isLive = version.id === item.published_version_id;
  res.locals.currentPath = '/transparency';
  res.locals.fmt = fmt;
  await renderTransparency(req, res, {
    content: await versioning.getPublishedPage('transparency'),
    // A version that hides the business shows the page without it.
    draftBusiness: { id: business.id, slug: business.slug, row: body.listed === 'yes' ? profile.toLiveRow(body, business) : null },
    preview: {
      baseUrl: baseUrl(business.id),
      pageLabel: body.name,
      versionId: version.id,
      versionNumber: version.version_number,
      authorName: version.author_name,
      savedAt: version.created_at,
      isLatest,
      isLive,
      canPublish: isLatest && !isLive,
      note: body.listed === 'yes'
        ? 'Scroll to “Our businesses” to see this profile. Its figures come from approved field reports.'
        : 'This version hides the business, so it isn’t on the page.',
    },
  });
}

// POST /admin/content/businesses/:id/publish   body: version_id
async function publish(req, res) {
  const business = await loadBusiness(req, res);
  if (!business) return;
  const item = await ensureItem(business);
  let targetChanged = false;
  const result = await versioning.publish({
    itemId: item.id,
    versionId: positiveInt(req.body.version_id),
    userId: req.session.user.id,
    onPublish: async (trx, body) => {
      const live = await Business.lockById(business.id, trx);
      const row = profile.toLiveRow(body, live);
      targetChanged = Number(live.self_sustain_target ?? 0) !== Number(row.self_sustain_target ?? 0);
      await Business.update(business.id, row, trx);
    },
  });

  if (result.status === 'stale') {
    req.flash('error', 'Not published: someone saved a newer version after you opened this one. Preview the latest version, then publish it.');
  } else if (result.status === 'already') {
    req.flash('success', 'That version is already live.');
  } else {
    // Progress toward self-sustaining is latest revenue ÷ target, so a new target needs new figures.
    if (targetChanged) await recalculateQuietly();
    const listed = profile.normalize(result.version.body).listed === 'yes';
    req.flash('success', `Version ${result.version.version_number} is now live. ${listed ? 'The business is shown on the Transparency page.' : 'The business is hidden from the public site.'}`);
  }
  res.redirect(303, editUrl(business.id));
}

// GET /admin/content/businesses/:id/versions
async function showVersions(req, res) {
  const business = await loadBusiness(req, res);
  if (!business) return;
  const item = await ensureItem(business);
  const rows = await Content.listVersions(item.id);
  const versions = rows.map((v, i) => ({
    ...v,
    changes: rows[i + 1] ? profile.changedFields(rows[i + 1].body, v.body) : null,
    isLatest: v.id === item.current_version_id,
    isLive: v.id === item.published_version_id,
  }));
  res.render('admin/cms/versions', {
    title: `${business.name} history | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [
      { label: 'Site content', href: CONTENT_URL },
      { label: 'Business profiles', href: LIST_URL },
      { label: business.name, href: editUrl(business.id) },
      { label: 'History' },
    ],
    baseUrl: baseUrl(business.id),
    itemLabel: business.name,
    originalLabel: 'Profile before version history',
    versions,
    fmt,
  });
}

// POST /admin/content/businesses/:id/versions/:versionId/restore
async function restore(req, res) {
  const business = await loadBusiness(req, res);
  if (!business) return;
  const versionId = positiveInt(req.params.versionId);
  if (!versionId) return notFound(res);
  const item = await ensureItem(business);
  const result = await versioning.restore({ itemId: item.id, normalize: profile.normalize, versionId, userId: req.session.user.id });

  if (result.status === 'not_found') return notFound(res);
  req.flash('success', result.status === 'unchanged'
    ? 'The latest version already matches that one, so nothing was restored.'
    : `Version ${result.from.version_number} was copied into a new draft, version ${result.version.version_number}. It isn’t live until you publish it.`);
  res.redirect(303, editUrl(business.id));
}

module.exports = { showList, showNew, createBusiness, showEdit, saveDraft, preview, publish, showVersions, restore };
