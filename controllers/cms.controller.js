/**
 * FILE: controllers/cms.controller.js — PAGE 6: Site Management
 *
 * FUNCTIONS:
 *   showList                 every editable page with its status, plus recent changes across all pages
 *                            (any staff; viewers see only this)
 *   showEdit, saveDraft      fixed fields per section; every save is a new version (editor+). Photo fields take an
 *                            upload: cleaned and cropped to the place's fixed shape (services/image.service.js),
 *                            stored (S3 in production) and saved as a photos row (models/photo.model.js), so it
 *                            appears on Photos & consent (Page 7)
 *   preview                  the real public template with a version's text (editor+)
 *   publish                  makes the latest version live (editor+); refused while an uploaded photo in it fails
 *                            the consent rule (services/pagePhotos.service.js publishProblems)
 *   showVersions, restore    history; restoring copies an old version into a new draft (editor+)
 *   discard                  "Discard changes": back to the live version without publishing (editor+)
 *
 * Built so far: page text (config/contentSections.js) for the Home, About, Get Involved and Transparency
 * pages, and the words around the impact numbers ('results'; the numbers themselves come only from Page 10).
 * Business profiles and stories have their own controllers (cmsBusiness.controller.js, cmsStory.controller.js);
 * the content list links to them and its Recent changes include their saves.
 *
 * MODELS: content, photo        SERVICES: versioning, pagePhotos        MIDDLEWARE: upload (photoUpload on the save route)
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
const Document = require('../models/document.model');
const documentProfile = require('../config/documentProfile');
const Photo = require('../models/photo.model');
const db = require('../config/db');
const pagePhotos = require('../services/pagePhotos.service');
const { storePhoto, discardFiles, removeStored, ImageError } = require('../middleware/upload');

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
  // Every page's, business profile's, story's and document's saves in one list, so staff can see what each change was
  // made on. Pages no longer in config/contentSections.js are skipped.
  const KINDS = {
    business: (v) => ({ baseUrl: `${LIST_URL}/businesses/${v.entity_id}`, pageLabel: `Business: ${v.business_name}`, originalLabel: 'Profile before version history', diff: businessProfile.changedFields }),
    story: (v) => ({ baseUrl: `${LIST_URL}/stories/${v.entity_id}`, pageLabel: `Story: ${v.story_title}`, originalLabel: 'Story before version history', diff: storyProfile.changedFields }),
    document: (v) => ({ baseUrl: `${LIST_URL}/documents/${v.entity_id}`, pageLabel: `Document: ${v.document_title}`, originalLabel: 'Document before version history', diff: documentProfile.changedFields }),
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
  const [businessCount, storyCount, documentCount] = (await Promise.all([Business.getAllForStaff(), Story.getAllForStaff(), Document.getAllForStaff()])).map((rows) => rows.length);
  res.render('admin/cms/list', {
    title: `Site content | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [{ label: 'Site content' }],
    pages,
    recentChanges,
    businessCount,
    storyCount,
    documentCount,
    fmt,
  });
}

// Shared by showEdit and the 422 / conflict re-renders of saveDraft.
// baseVersionId goes back in the form: the version this edit started from (see versioning.saveDraft).
// photosLost: new photos were chosen but not saved (a browser can't refill a file input), so ask again.
async function renderEdit(res, { pageKey, item, values, errors = {}, conflict = null, status = 200, baseVersionId = item.current_version_id, photosLost = false }) {
  const page = sections.getPage(pageKey);
  const [current, published] = await Promise.all([
    Content.getVersion(item.id, item.current_version_id),
    item.published_version_id ? Content.getVersion(item.id, item.published_version_id) : null,
  ]);
  const hasDraft = item.current_version_id !== item.published_version_id;
  // Each photo field: what it shows now (the staff-only image of an upload) and the upload's consent status.
  const fields = sections.imageFields(pageKey);
  const rows = await Photo.getSitePhotos(fields.map((x) => values[x.section.key][x.field.key].photo_id).filter(Boolean));
  const images = Object.fromEntries(fields.map(({ section, field, name }) => {
    const id = values[section.key][field.key].photo_id;
    const row = id ? rows.get(id) : null;
    return [name, {
      photoId: id,
      src: row ? `/admin/consent/photos/${id}/file` : field.default.src,
      missing: Boolean(id && !row),
      status: row ? pagePhotos.statusInfo(row.consent_status) : null,
      ratio: ratioOf(field.slot),
    }];
  }));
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
    hasDraft,
    images,
    photosLost,
    altMax: sections.ALT_MAX_LENGTH,
    problems: hasDraft && current ? await pagePhotos.publishProblems(pageKey, sections.withDefaults(pageKey, current.body), db) : [],
    fmt,
  });
}

// "4:3" from { width: 1600, height: 1200 }.
function ratioOf({ width, height }) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const g = gcd(width, height);
  return `${width / g}:${height / g}`;
}

/**
 * Saves the photos uploaded with the form, one per photo field (<name>__file), into values.
 * Each is cleaned and cropped to its place's shape, stored, and added to the photos table.
 * Returns { errors } (by input name; nothing is kept when there are any) or { saved: [photo rows] }.
 */
async function saveUploads(pageKey, files, values, form, userId) {
  const page = sections.getPage(pageKey);
  const slots = new Map(sections.imageFields(pageKey).map((x) => [`${x.name}__file`, x]));
  const stored = [];
  try {
    for (const file of files) {
      const slot = slots.get(file.fieldname);
      try {
        stored.push({ slot, ...(await storePhoto(file, Photo.SITE_FOLDER, { crop: slot.field.slot })) });
      } catch (err) {
        if (!(err instanceof ImageError)) throw err;
        discardFiles(files);
        removeStored(stored.map((p) => p.file_path));
        return { errors: { [file.fieldname]: err.message } };
      }
    }
    const saved = await db.transaction((trx) => Promise.all(stored.map(({ slot, ...p }) => Photo.createSitePhoto({
      ...p,
      caption: `${page.label}: ${slot.section.label}`,
      alt_text: slot.field.decorative ? null : values[slot.section.key][slot.field.key].alt,
      shows_people: form[`${slot.name}__no_people`] !== 'yes',
      uploaded_by: userId,
    }, trx).then((row) => {
      values[slot.section.key][slot.field.key].photo_id = row.id;
      return row;
    }))));
    return { saved };
  } catch (err) {
    discardFiles(files);
    removeStored(stored.map((p) => p.file_path));
    throw err;
  }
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
  const baseVersionId = positiveInt(req.body.base_version_id);

  // Photos: one file per photo field; anything else sent is dropped.
  const slots = new Map(sections.imageFields(pageKey).map((x) => [`${x.name}__file`, x]));
  const files = req.files || [];
  const uploads = files.filter((f) => slots.has(f.fieldname));
  discardFiles(files.filter((f) => !slots.has(f.fieldname)));
  // (A page without photo fields takes no files, so an upload problem there is ignored with the files.)
  if (req.uploadError && slots.size) errors[slots.has(req.uploadErrorField) ? req.uploadErrorField : [...slots.keys()][0]] = req.uploadError;
  const startedFrom = baseVersionId && await Content.getVersion(item.id, baseVersionId);
  const before = sections.withDefaults(pageKey, startedFrom?.body);
  const kept = sections.imageFields(pageKey).filter(({ section, field }) => values[section.key][field.key].photo_id);
  const keptRows = await Photo.getSitePhotos(kept.map(({ section, field }) => values[section.key][field.key].photo_id));
  for (const { section, field, name } of sections.imageFields(pageKey)) {
    const v = values[section.key][field.key];
    const replacing = uploads.some((f) => f.fieldname === `${name}__file`);
    // A new photo needs its own description, not the old photo's.
    if (replacing && !field.decorative && v.alt && v.alt === before[section.key][field.key].alt && !errors[`${name}__alt`]) {
      errors[`${name}__alt`] = 'Describe the new photo. This still describes the photo it replaces.';
    }
    // Only an uploaded site photo can stay in a photo field.
    if (!replacing && v.photo_id && !keptRows.has(v.photo_id) && !errors[`${name}__file`]) {
      errors[`${name}__file`] = 'This photo has been deleted. Upload another one, or tick “Use the original photo again”.';
    }
  }

  if (Object.keys(errors).length) {
    discardFiles(uploads);
    // Keep the version they started from, so a later save still detects someone else's changes.
    return renderEdit(res, { pageKey, item, values, errors, status: 422, baseVersionId: baseVersionId ?? item.current_version_id, photosLost: uploads.length > 0 || Boolean(req.uploadDiscarded) });
  }

  if (uploads.length) {
    const up = await saveUploads(pageKey, uploads, values, req.body, req.session.user.id);
    if (up.errors) {
      return renderEdit(res, { pageKey, item, values, errors: up.errors, status: 422, baseVersionId: baseVersionId ?? item.current_version_id, photosLost: true });
    }
  }

  const result = await versioning.saveDraft({
    itemId: item.id, pageKey, body: values, baseVersionId, userId: req.session.user.id,
  });

  if (result.status === 'conflict') {
    // Nothing saved. Show their text again, now based on the newer version, so saving again is a choice.
    const fresh = await Content.findPageBySlug(pageKey);
    return renderEdit(res, { pageKey, item: fresh, values, conflict: result.current, status: 409 });
  }
  if (result.status === 'unchanged') {
    req.flash('success', 'Nothing changed, so no new version was saved.');
  } else {
    const n = uploads.length;
    const photos = n ? ` with ${n === 1 ? 'the new photo' : `${n} new photos`}` : '';
    req.flash('success', `Saved as draft version ${result.version.version_number}${photos}. The public site hasn’t changed. Preview it, then publish when it’s ready.`);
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
  const result = await versioning.publish({
    itemId: item.id,
    versionId: positiveInt(req.body.version_id),
    userId: req.session.user.id,
    // An uploaded photo must pass the consent rule before it goes live.
    onPublish: async (trx, body) => {
      const problems = await pagePhotos.publishProblems(pageKey, sections.withDefaults(pageKey, body), trx);
      return problems.length ? { status: 'blocked', reasons: problems } : null;
    },
  });

  if (result.status === 'blocked') {
    req.flash('error', `Not published. ${result.reasons.join(' ')}`);
  } else if (result.status === 'stale') {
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
    const problems = await pagePhotos.publishProblems(pageKey, sections.withDefaults(pageKey, result.version.body), db);
    req.flash('success', `Version ${result.from.version_number} was copied into a new draft, version ${result.version.version_number}. It isn’t live until you publish it.${problems.length ? ` It can’t be published yet: ${problems.join(' ')}` : ''}`);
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
