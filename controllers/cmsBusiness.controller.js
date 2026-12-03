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
 *   discard                  "Discard changes": drops unpublished drafts, back to the live version
 *   addFigures               monthly figures (people employed, monthly revenue) saved as a business-figures
 *                            field report. An admin picks "Publish now" (approved by them at once, results
 *                            recalculated) or "Send to Review queue"; an editor's always wait for review (Page 9).
 *   removeBusiness (admin)   delete a business that has no field reports, with its profile drafts
 *   archiveBusiness, restoreBusiness (admin)  a business with reports is archived instead (active false):
 *                            off the public site and the field app, its reports kept; restoring brings it back
 *
 * Fields, checks and the version → live row mapping: config/businessProfile.js. The workflow rules
 * (never overwrite, publish only the latest, restore never publishes) are services/versioning.service.js.
 * Employees, revenue and progress are not part of the profile versions: the public card shows them from
 * approved business-figures reports (headline_results, Page 10), which addFigures creates.
 * Publishing a new self-sustaining target recalculates progress.
 *
 * MODELS: business, content, fieldEntry     SERVICES: versioning, resultsCalculator, formHelpers, businessDays
 * VIEWS: views/admin/cms/businesses.ejs, business-form.ejs, versions.ejs; previews render
 *        views/public/info/transparency.ejs through controllers/info.controller.js renderTransparency
 * PUBLISHES TO: Page 3 (Transparency, "Our businesses")
 */

const db = require('../config/db');
const Business = require('../models/business.model');
const Content = require('../models/content.model');
const FieldEntry = require('../models/fieldEntry.model');
const versioning = require('../services/versioning.service');
const profile = require('../config/businessProfile');
const { PILLARS, PROVINCES, FIELD_ENTRY_STATUSES } = require('../config/constants');
const { recalculateQuietly } = require('../services/resultsCalculator.service');
const { readValues, hasErrors } = require('../services/formHelpers');
const { localDay } = require('../services/businessDays.service');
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

// The business's content item; a business added before profiles were versioned gets version 1 from its live row.
const ensureItem = (business) => versioning.ensureRecordItem('business', business.id, {
  initialBody: profile.bodyFromRow(business), listed: Boolean(business.published_at),
});

// ---------- monthly figures ----------

const FIGURE_FIELDS = ['period_month', 'employees', 'monthly_revenue', 'note'];
const FIGURE_LABELS = {
  period_month: 'Month',
  employees: 'People employed',
  monthly_revenue: 'Monthly revenue',
  note: 'Note',
};
const thisMonth = () => localDay(new Date()).slice(0, 7); // Solomon Islands time
const emptyFigures = () => ({ ...readValues({}, FIGURE_FIELDS), period_month: thisMonth() });

// 'YYYY-MM' → "March 2026".
const monthLabel = (month) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Reads the figures form into { values, errors, figures (numbers to store) }. */
function readFigures(formBody) {
  const values = readValues(formBody, FIGURE_FIELDS);
  values.monthly_revenue = profile.cleanMoney(values.monthly_revenue);
  values.employees = values.employees.replace(/[\s,]/g, '');
  const errors = {};

  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(values.period_month) || values.period_month < '2020-01') {
    errors.period_month = 'Choose the month these figures cover (2020 or later).';
  } else if (values.period_month > thisMonth()) {
    errors.period_month = 'The month can’t be in the future.';
  }
  if (values.employees && (!/^\d{1,6}$/.test(values.employees) || Number(values.employees) > 100000)) {
    errors.employees = 'Enter a whole number of people, 0 or more.';
  }
  if (values.monthly_revenue && !/^\d{1,10}(\.\d{1,2})?$/.test(values.monthly_revenue)) {
    errors.monthly_revenue = 'Enter an amount in SBD, like 9000 or 9000.50.';
  }
  if (!values.employees && !values.monthly_revenue && !errors.employees && !errors.monthly_revenue) {
    errors.employees = 'Enter the people employed, the monthly revenue, or both.';
  }
  if (values.note.length > 2000) errors.note = 'Keep the note to 2,000 characters or fewer.';

  return {
    values,
    errors,
    figures: {
      periodMonth: values.period_month,
      employees: values.employees ? Number(values.employees) : null,
      monthlyRevenue: values.monthly_revenue ? Number(values.monthly_revenue) : null,
      note: values.note,
    },
  };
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
    archived: !b.active,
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
// figuresValues / figuresErrors: the monthly figures form (editing only), refilled after a 422.
async function renderForm(res, {
  business = null, item = null, values, errors = {}, conflict = null, status = 200, baseVersionId = item?.current_version_id ?? null,
  figuresValues = emptyFigures(), figuresErrors = {},
}) {
  const [current, published, figures, reportCount] = await Promise.all([
    item ? Content.getVersion(item.id, item.current_version_id) : null,
    item?.published_version_id ? Content.getVersion(item.id, item.published_version_id) : null,
    business ? FieldEntry.listBusinessFigures(business.id) : [],
    business ? Business.countFieldEntries(business.id) : 0,
  ]);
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
    figures,
    figuresValues,
    figuresErrors,
    figureLabels: FIGURE_LABELS,
    entryStatuses: FIELD_ENTRY_STATUSES,
    reportCount,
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
    await versioning.createRecordItem(trx, { entityType: 'business', entityId: row.id, body: values, userId: req.session.user.id });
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
    draftBusiness: { id: business.id, slug: business.slug, createdAt: business.created_at, row: body.listed === 'yes' ? profile.toLiveRow(body, business) : null },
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
  if (!business.active) {
    req.flash('error', `${business.name} is archived. Restore it before publishing.`);
    return res.redirect(303, editUrl(business.id));
  }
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


// POST /admin/content/businesses/:id/discard   body: current_version_id
// "Discard changes": drops the unpublished draft(s), back to the live version. Nothing is published or deleted.
async function discard(req, res) {
  const business = await loadBusiness(req, res);
  if (!business) return;
  const item = await ensureItem(business);
  const result = await versioning.discardDraft({ itemId: item.id, currentVersionId: positiveInt(req.body.current_version_id), userId: req.session.user.id });
  const message = versioning.discardMessage(result);
  req.flash(message.type, message.text);
  res.redirect(303, editUrl(business.id));
}

// POST /admin/content/businesses/:id/figures   body: period_month, employees, monthly_revenue, note, action
// action 'publish' (admins only) approves the report at once; anything else leaves it waiting for review.
async function addFigures(req, res) {
  const business = await loadBusiness(req, res);
  if (!business) return;
  const { values, errors, figures } = readFigures(req.body);
  if (hasErrors(errors)) {
    const item = await ensureItem(business);
    const current = await Content.getVersion(item.id, item.current_version_id);
    return renderForm(res, {
      business, item, values: profile.normalize(current?.body), status: 422, figuresValues: values, figuresErrors: errors,
    });
  }

  const approve = req.body.action === 'publish' && req.session.user.role === 'admin';
  await FieldEntry.createBusinessFigures({ ...figures, businessId: business.id, userId: req.session.user.id, approve });
  const month = monthLabel(figures.periodMonth);
  if (approve) {
    await recalculateQuietly();
    const shown = business.active && business.published_at;
    const noTarget = figures.monthlyRevenue != null && !business.self_sustain_target
      ? ' Add a self-sustaining target and publish it to show the progress bar.' : '';
    req.flash('success', `Figures for ${month} are approved${shown ? ' and live on the Transparency page' : ''}.${noTarget}`);
  } else {
    req.flash('success', `Figures for ${month} were saved and are waiting in the Review queue. They go live once an admin approves them.`);
  }
  res.redirect(303, `${editUrl(business.id)}#figures`);
}

// ---------- remove (admin) ----------

// POST /admin/content/businesses/:id/delete
// Only a business with no field reports (field_entries.business_id is RESTRICT); otherwise archive it.
async function removeBusiness(req, res) {
  const business = await loadBusiness(req, res);
  if (!business) return;
  const reports = await db.transaction(async (trx) => {
    await Business.lockById(business.id, trx);
    const count = await Business.countFieldEntries(business.id, trx);
    if (count === 0) await Business.remove(business.id, trx);
    return count;
  });
  if (reports > 0) {
    req.flash('error', `${business.name} has ${reports} field ${reports === 1 ? 'report' : 'reports'}, so it can’t be deleted. Archive it instead.`);
    return res.redirect(303, editUrl(business.id));
  }
  req.flash('success', `${business.name} was deleted.`);
  res.redirect(303, LIST_URL);
}

// POST /admin/content/businesses/:id/archive and /unarchive
const setArchived = (archived) => async (req, res) => {
  const business = await loadBusiness(req, res);
  if (!business) return;
  await Business.setActive(business.id, !archived);
  req.flash('success', archived
    ? `${business.name} was archived. It’s off the Transparency page and the field app; its reports are kept.`
    : `${business.name} was restored.${business.published_at ? ' It’s back on the Transparency page.' : ''}`);
  res.redirect(303, archived ? LIST_URL : editUrl(business.id));
};
const archiveBusiness = setArchived(true);
const restoreBusiness = setArchived(false);

module.exports = {
  showList, showNew, createBusiness, showEdit, saveDraft, preview, publish, showVersions, restore, discard,
  addFigures, removeBusiness, archiveBusiness, restoreBusiness,
};
