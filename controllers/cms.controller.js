/**
 * FILE: controllers/cms.controller.js — PAGE 6: Site Management
 *
 * FUNCTIONS:
 *   showList                 every editable page with its status, plus recent changes across all pages
 *                            (any staff; viewers see only this)
 *   showEdit, saveDraft      fixed fields per section; every save is a new version (editor+)
 *   preview                  the real public template with a version's text (editor+)
 *   publish                  makes the latest version live (editor+)
 *   showVersions, restore    history; restoring copies an old version into a new draft (editor+)
 *   discard                  "Discard changes": back to the live version without publishing (editor+)
 *
 * Built so far: page text (config/contentSections.js) for the Home, About, Get Involved and Transparency
 * pages, and the words around the impact numbers ('results'; the numbers themselves come only from Page 10).
 * Business profiles and stories have their own controllers (cmsBusiness.controller.js, cmsStory.controller.js);
 * the content list links to them and its Recent changes include their saves.
 * Still to build: business profiles, result labels, stories (see db/ERD.md "How CMS editing works").
 *
 * MODELS: content        SERVICES: versioning
 * VIEWS: views/admin/cms/{list,edit,versions}.ejs; previews render the public view with `preview` set
 * PUBLISHES TO: Page 2 (home, incl. impact numbers), About, Page 3 (transparency), Page 4 (get involved)
 */

const Content = require('../models/content.model');
const versioning = require('../services/versioning.service');
const sections = require('../config/contentSections');
const fmt = require('../services/formatters');
const { renderHome } = require('./home.controller');
const { getPublishedPage } = versioning;
const { renderAbout } = require('./about.controller');
const { renderInvolved } = require('./involved.controller');
const { renderTransparency } = require('./info.controller');
const businessProfile = require('../config/businessProfile');
const storyProfile = require('../config/storyProfile');
const Business = require('../models/business.model');
const Story = require('../models/story.model');

const SITE = 'Solomon Rise & Care Association';
const LIST_URL = '/admin/content';

// How to draw each page for a preview: the same function the public route uses.
const PREVIEW_RENDERERS = {
  home: renderHome,
  about: renderAbout,
  involved: renderInvolved,
  transparency: renderTransparency,
  // Impact numbers appear on the home page: the published home text with the draft's labels.
  results: async (req, res, { content, preview }) => renderHome(req, res, { content: await getPublishedPage('home'), results: content, preview }),
};

const notFound = (res) => res.status(404).render('errors/404', { title: `Page not found | ${SITE}` });
const editUrl = (key) => `${LIST_URL}/${key}/edit`;
const RECENT_CHANGES = 15; // rows in the "Recent changes" table on the content list
const positiveInt = (value) => (/^\d{1,9}$/.test(String(value)) && Number(value) > 0 ? Number(value) : null);

// GET /admin/content
async function showList(req, res) {
  const items = Object.fromEntries((await Content.listPages()).map((row) => [row.slug, row]));
  const pages = sections.pageKeys.map((key) => {
    const page = sections.getPage(key);
    const item = items[key];
    return {
      key,
      label: page.label,
      path: page.path,
      summary: page.summary,
      hasDraft: Boolean(item && item.current_version_id !== item.published_version_id),
      currentNumber: item?.current_number ?? null,
      publishedNumber: item?.published_number ?? null,
      savedAt: item?.current_saved_at ?? null,
      authorName: item?.current_author_name ?? null,
      publishedAt: item?.published_at ?? null,
    };
  });
  // Every page's, business profile's and story's saves in one list, so staff can see what each change was
  // made on. Pages no longer in config/contentSections.js are skipped.
  const KINDS = {
    business: (v) => ({ baseUrl: `${LIST_URL}/businesses/${v.entity_id}`, pageLabel: `Business: ${v.business_name}`, originalLabel: 'Profile before version history', diff: businessProfile.changedFields }),
    story: (v) => ({ baseUrl: `${LIST_URL}/stories/${v.entity_id}`, pageLabel: `Story: ${v.story_title}`, originalLabel: 'Story before version history', diff: storyProfile.changedFields }),
    page: (v) => ({ baseUrl: `${LIST_URL}/${v.slug}`, pageLabel: sections.getPage(v.slug).label, originalLabel: 'Original site text', diff: (a, b) => sections.changedFields(v.slug, a, b) }),
  };
  const recentChanges = (await Content.listRecentVersions(RECENT_CHANGES))
    .filter((v) => v.entity_type !== 'page' || sections.getPage(v.slug))
    .map((v) => {
      const { diff, ...kind } = KINDS[v.entity_type](v);
      return {
        ...v,
        ...kind,
        changes: v.version_number === 1 ? null : diff(v.previous_body, v.body),
        isLatest: v.id === v.current_version_id,
        isLive: v.id === v.published_version_id,
      };
    });
  const [businessCount, storyCount] = (await Promise.all([Business.getAllForStaff(), Story.getAllForStaff()])).map((rows) => rows.length);
  res.render('admin/cms/list', {
    title: `Site content | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [{ label: 'Site content' }],
    pages,
    recentChanges,
    businessCount,
    storyCount,
    fmt,
  });
}

// Shared by showEdit and the 422 / conflict re-renders of saveDraft.
// baseVersionId goes back in the form: the version this edit started from (see versioning.saveDraft).
async function renderEdit(res, { pageKey, item, values, errors = {}, conflict = null, status = 200, baseVersionId = item.current_version_id }) {
  const page = sections.getPage(pageKey);
  const [current, published] = await Promise.all([
    Content.getVersion(item.id, item.current_version_id),
    item.published_version_id ? Content.getVersion(item.id, item.published_version_id) : null,
  ]);
  res.status(status).render('admin/cms/edit', {
    title: `Edit ${page.label} | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [{ label: 'Site content', href: LIST_URL }, { label: page.label }],
    pageKey,
    page,
    values,
    errors,
    conflict,
    baseVersionId,
    inputName: sections.inputName,
    current,
    published,
    hasDraft: item.current_version_id !== item.published_version_id,
    fmt,
  });
}

// GET /admin/content/:page/edit
async function showEdit(req, res) {
  const pageKey = req.params.page;
  if (!sections.getPage(pageKey)) return notFound(res);
  const item = await versioning.ensurePageItem(pageKey);
  const current = await Content.getVersion(item.id, item.current_version_id);
  await renderEdit(res, { pageKey, item, values: sections.withDefaults(pageKey, current?.body) });
}

// POST /admin/content/:page   (save draft)
async function saveDraft(req, res) {
  const pageKey = req.params.page;
  if (!sections.getPage(pageKey)) return notFound(res);
  const item = await versioning.ensurePageItem(pageKey);
  const { values, errors } = sections.readForm(pageKey, req.body);

  if (Object.keys(errors).length) {
    // Keep the version they started from, so a later save still detects someone else's changes.
    return renderEdit(res, { pageKey, item, values, errors, status: 422, baseVersionId: positiveInt(req.body.base_version_id) ?? item.current_version_id });
  }

  const result = await versioning.saveDraft({
    itemId: item.id, pageKey, body: values, baseVersionId: positiveInt(req.body.base_version_id), userId: req.session.user.id,
  });

  if (result.status === 'conflict') {
    // Nothing saved. Show their text again, now based on the newer version, so saving again is a choice.
    const fresh = await Content.findPageBySlug(pageKey);
    return renderEdit(res, { pageKey, item: fresh, values, conflict: result.current, status: 409 });
  }
  if (result.status === 'unchanged') {
    req.flash('success', 'Nothing changed, so no new version was saved.');
  } else {
    req.flash('success', `Saved as draft version ${result.version.version_number}. The public site hasn’t changed. Preview it, then publish when it’s ready.`);
  }
  res.redirect(303, editUrl(pageKey));
}

// GET /admin/content/:page/preview?version=ID   (default: the latest version)
async function preview(req, res) {
  const pageKey = req.params.page;
  const render = PREVIEW_RENDERERS[pageKey];
  if (!sections.getPage(pageKey) || !render) return notFound(res);
  const item = await versioning.ensurePageItem(pageKey);
  const versionId = req.query.version === undefined ? item.current_version_id : positiveInt(req.query.version);
  const version = versionId && await Content.getVersion(item.id, versionId);
  if (!version) return notFound(res);

  const isLatest = version.id === item.current_version_id;
  const isLive = version.id === item.published_version_id;
  res.locals.currentPath = sections.getPage(pageKey).path; // highlight the page in the public nav
  res.locals.fmt = fmt;
  await render(req, res, {
    content: sections.withDefaults(pageKey, version.body),
    preview: {
      baseUrl: `${LIST_URL}/${pageKey}`,
      pageLabel: sections.getPage(pageKey).label,
      versionId: version.id,
      versionNumber: version.version_number,
      authorName: version.author_name,
      savedAt: version.created_at,
      isLatest,
      isLive,
      canPublish: isLatest && !isLive,
    },
  });
}

// POST /admin/content/:page/publish   body: version_id (the version they were looking at)
async function publish(req, res) {
  const pageKey = req.params.page;
  if (!sections.getPage(pageKey)) return notFound(res);
  const item = await versioning.ensurePageItem(pageKey);
  const result = await versioning.publish({ itemId: item.id, versionId: positiveInt(req.body.version_id), userId: req.session.user.id });

  if (result.status === 'stale') {
    req.flash('error', 'Not published: someone saved a newer version after you opened this one. Preview the latest version, then publish it.');
  } else if (result.status === 'already') {
    req.flash('success', 'That version is already live.');
  } else {
    req.flash('success', `Version ${result.version.version_number} is now live on the public site.`);
  }
  res.redirect(303, editUrl(pageKey));
}

// GET /admin/content/:page/versions
async function showVersions(req, res) {
  const pageKey = req.params.page;
  const page = sections.getPage(pageKey);
  if (!page) return notFound(res);
  const item = await versioning.ensurePageItem(pageKey);
  const rows = await Content.listVersions(item.id);
  // rows are newest first; each version's changes are measured against the one before it.
  const versions = rows.map((v, i) => ({
    ...v,
    changes: rows[i + 1] ? sections.changedFields(pageKey, rows[i + 1].body, v.body) : null,
    isLatest: v.id === item.current_version_id,
    isLive: v.id === item.published_version_id,
  }));
  res.render('admin/cms/versions', {
    title: `${page.label} history | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [{ label: 'Site content', href: LIST_URL }, { label: page.label, href: editUrl(pageKey) }, { label: 'History' }],
    baseUrl: `${LIST_URL}/${pageKey}`,
    itemLabel: page.label,
    originalLabel: 'Original site text',
    versions,
    fmt,
  });
}

// POST /admin/content/:page/versions/:versionId/restore
async function restore(req, res) {
  const pageKey = req.params.page;
  if (!sections.getPage(pageKey)) return notFound(res);
  const versionId = positiveInt(req.params.versionId);
  if (!versionId) return notFound(res);
  const item = await versioning.ensurePageItem(pageKey);
  const result = await versioning.restore({ itemId: item.id, pageKey, versionId, userId: req.session.user.id });

  if (result.status === 'not_found') return notFound(res);
  if (result.status === 'unchanged') {
    req.flash('success', 'The latest version already has that text, so nothing was restored.');
  } else {
    req.flash('success', `Version ${result.from.version_number} was copied into a new draft, version ${result.version.version_number}. It isn’t live until you publish it.`);
  }
  res.redirect(303, editUrl(pageKey));
}

// POST /admin/content/:page/discard   body: current_version_id (the latest version they were looking at)
// Drops the unpublished draft(s); the editor goes back to the live text. Nothing is published or deleted.
async function discard(req, res) {
  const pageKey = req.params.page;
  if (!sections.getPage(pageKey)) return notFound(res);
  const item = await versioning.ensurePageItem(pageKey);
  const result = await versioning.discardDraft({ itemId: item.id, currentVersionId: positiveInt(req.body.current_version_id), userId: req.session.user.id });

  const message = versioning.discardMessage(result);
  req.flash(message.type, message.text);
  res.redirect(303, editUrl(pageKey));
}

module.exports = { showList, showEdit, saveDraft, preview, publish, showVersions, restore, discard };
