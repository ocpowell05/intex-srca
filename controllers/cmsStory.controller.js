/**
 * FILE: controllers/cmsStory.controller.js — PAGE 6: Site Management, success stories
 *
 * FUNCTIONS (all editor+, enforced in routes/cms.routes.js):
 *   showList               every story with whether it's shown, its consent status and unpublished changes
 *   showNew, createStory   add a story: creates its live row HIDDEN plus draft version 1
 *   showEdit, saveDraft    the fixed fields, the consent and up to 6 photos; every save is a new version.
 *                          Each photo's alt text can be typed here too (alt_text_<photoId>); it is saved
 *                          straight onto the photo (not versioned), so it also shows on Photos & consent
 *   preview                the real story page with a version (photos through the staff-only image route)
 *   publish                copies the latest version into the live story and links its photos, but only
 *                          when its consent and photos may be on the website (publishProblems)
 *   showVersions, restore  history; restoring copies an old version into a new draft and warns if it
 *                          can't be published as it is (e.g. its consent was withdrawn since)
 *   discard                "Discard changes": drops unpublished drafts, back to the live version
 *
 * CONSENT: drafts can be saved with any consent (or none), so work isn't lost. A story can only be published
 * as shown when publishProblems() finds nothing. The public queries (models/story.model.js) apply the same
 * rule on every request too, so withdrawing a consent on Page 7 hides the story and its photos at once,
 * and no restored version can bring them back.
 *
 * Fields and the version → live row mapping: config/storyProfile.js. Workflow rules: services/versioning.service.js.
 *
 * MODELS: story, consent, project, content, photo (setAltTexts)     SERVICES: versioning
 * VIEWS: views/admin/cms/stories.ejs, story-form.ejs, versions.ejs; previews render views/public/home/story.ejs
 *        through controllers/home.controller.js renderStory
 * PUBLISHES TO: Page 2 (home "Stories" section and /stories/:slug)
 */

const db = require('../config/db');
const Story = require('../models/story.model');
const Consent = require('../models/consent.model');
const Project = require('../models/project.model');
const Content = require('../models/content.model');
const Photo = require('../models/photo.model');
const versioning = require('../services/versioning.service');
const story = require('../config/storyProfile');
const { PILLARS, PHOTO_CONSENT_STATUSES } = require('../config/constants');
const fmt = require('../services/formatters');
const { renderStory } = require('./home.controller');

const SITE = 'Solomon Rise & Care Association';
const CONTENT_URL = '/admin/content';
const LIST_URL = `${CONTENT_URL}/stories`;
const baseUrl = (id) => `${LIST_URL}/${id}`;
const editUrl = (id) => `${baseUrl(id)}/edit`;
const staffPhotoUrl = (id) => `/admin/consent/photos/${id}/file`;

const notFound = (res) => res.status(404).render('errors/404', { title: `Page not found | ${SITE}` });
const positiveInt = (value) => (/^\d{1,9}$/.test(String(value)) && Number(value) > 0 ? Number(value) : null);
const statusInfo = (value) => PHOTO_CONSENT_STATUSES.find((s) => s.value === value);
const ALT_MAX = 300; // same limit as the Photos & consent page

// Alt text typed for library photos: inputs alt_text_<photoId>. Only photos in the library count; a photo
// whose input wasn't sent is left alone. Returns { altTexts: { id: text|null }, error }.
function readAltTexts(body, photos) {
  const altTexts = {};
  let error = null;
  for (const p of photos) {
    const raw = body[`alt_text_${p.id}`];
    if (typeof raw !== 'string') continue;
    const text = raw.replace(/\s+/g, ' ').trim();
    if ([...text].length > ALT_MAX) error = `Keep each photo description to ${ALT_MAX} characters or fewer.`;
    altTexts[p.id] = text || null;
  }
  return { altTexts, error };
}

async function loadStory(req, res) {
  const id = positiveInt(req.params.id);
  const row = id && await Story.getById(id);
  if (!row) notFound(res);
  return row || null;
}

// The story's content item; a story added before stories were versioned gets version 1 from its live row.
async function ensureItem(row) {
  return versioning.ensureRecordItem('story', row.id, {
    initialBody: story.bodyFromRow(row, await Story.getPhotoIds(row.id)),
    listed: Boolean(row.published_at),
  });
}

// "Back in class" → "back-in-class", plus "-2", "-3"… if taken. Set once when the story is added (it's the URL).
async function uniqueSlug(title, trx) {
  const base = title.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 180) || 'story';
  for (let n = 1; n < 100; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await Story.slugExists(slug, trx))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/**
 * Why this version can't be published as shown, in words for staff ([] = it can). A hidden story
 * (listed 'no') can always be published. Checked again inside the publish transaction.
 */
async function publishProblems(body, storyId, trx = db) {
  const b = story.normalize(body);
  if (b.listed !== 'yes') return [];
  const problems = [];

  const consent = b.consent_id ? await Consent.getById(Number(b.consent_id), trx) : null;
  if (!b.consent_id) {
    problems.push('Choose the consent for this story. Every story features a person, so it needs their recorded consent.');
  } else if (!consent) {
    problems.push('The chosen consent no longer exists. Choose another one.');
  } else {
    const status = Consent.storyConsentStatus(consent);
    if (status === 'withdrawn') problems.push(`The consent from ${consent.subject_name} was withdrawn${consent.withdrawn_at ? ` on ${fmt.calendarDate(consent.withdrawn_at)}` : ''}. Choose another consent, or untick “Show this story on the website”.`);
    else if (status === 'guardian_needed') problems.push(`${consent.subject_name} is a child, and the consent has no parent or guardian consent yet. Add it on the Photos & consent page.`);
    else if (status === 'not_for_website') problems.push(`The consent from ${consent.subject_name} doesn’t cover the website.`);
  }

  if (b.photo_ids.length) {
    const photos = new Map((await Story.listPhotoChoices(trx)).map((p) => [p.id, p]));
    for (const id of b.photo_ids) {
      const p = photos.get(id);
      const name = p ? `“${p.caption || p.alt_text || `Photo ${id}`}”` : `Photo ${id}`;
      if (!p) problems.push(`${name} has been deleted. Untick it and save again.`);
      else if (p.story_id && p.story_id !== storyId) problems.push(`${name} is already used in “${p.story_title}”. A photo can be in one story only.`);
      else if (!statusInfo(p.consent_status).usable) problems.push(`${name}: ${statusInfo(p.consent_status).label.toLowerCase()}. Fix it on the Photos & consent page or untick it.`);
      else if (!p.alt_text) problems.push(`${name} has no alt text (a description for people who can’t see it). Type it under the photo below and save.`);
    }
  }
  return problems;
}

// GET /admin/content/stories
async function showList(req, res) {
  const stories = (await Story.getAllForStaff()).map((s) => {
    const consentStatus = Consent.storyConsentStatus(s.c_id ? {
      id: s.c_id, withdrawn_at: s.c_withdrawn_at, subject_is_minor: s.c_subject_is_minor, relationship: s.c_relationship,
      guardian_name: s.c_guardian_name, guardian_consent_at: s.c_guardian_consent_at, scope: s.c_scope,
    } : null);
    return {
      ...s,
      pillarLabel: PILLARS.find((p) => p.key === s.pillar_key)?.label || null,
      consentStatus: statusInfo(consentStatus),
      hasDraft: Boolean(s.current_version_id && s.current_version_id !== s.published_version_id),
    };
  });
  res.render('admin/cms/stories', {
    title: `Stories | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [{ label: 'Site content', href: CONTENT_URL }, { label: 'Stories' }],
    stories,
    fmt,
  });
}

// Shared by new/edit and their 422 / 409 re-renders.
// altTexts: alt text as typed (a 422 re-render keeps it), else each photo's saved alt text.
async function renderForm(res, { row = null, item = null, values, errors = {}, conflict = null, status = 200, baseVersionId = item?.current_version_id ?? null, altTexts = {} }) {
  const [current, published, consents, photos, projects] = await Promise.all([
    item ? Content.getVersion(item.id, item.current_version_id) : null,
    item?.published_version_id ? Content.getVersion(item.id, item.published_version_id) : null,
    Consent.listForStories(),
    Story.listPhotoChoices(),
    Project.getAll(),
  ]);
  // Withdrawn consents are only listed when this story already uses one, so nobody picks one by mistake.
  const consentChoices = consents.filter((c) => !c.withdrawn_at || String(c.id) === values.consent_id)
    .map((c) => ({ ...c, statusInfo: statusInfo(c.status) }));
  res.status(status).render('admin/cms/story-form', {
    title: `${row ? `Edit “${row.title}”` : 'Add a story'} | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [
      { label: 'Site content', href: CONTENT_URL },
      { label: 'Stories', href: LIST_URL },
      { label: row ? row.title : 'Add a story' },
    ],
    row,
    values,
    errors,
    conflict,
    baseVersionId,
    current,
    published,
    hasDraft: Boolean(item && item.current_version_id !== item.published_version_id),
    // What would stop the latest version being published (shown above the form while it's a draft).
    problems: current && item.current_version_id !== item.published_version_id ? await publishProblems(current.body, row.id) : [],
    consents: consentChoices,
    photos: photos.map((p) => ({
      ...p, statusInfo: statusInfo(p.consent_status), src: staffPhotoUrl(p.id),
      altInput: Object.hasOwn(altTexts, p.id) ? (altTexts[p.id] || '') : (p.alt_text || ''),
    })),
    altMax: ALT_MAX,
    projects: projects.map((p) => ({ value: String(p.id), label: p.name })),
    labels: story.LABELS,
    max: story.MAX,
    maxPhotos: story.MAX_PHOTOS,
    pillars: PILLARS,
    fmt,
  });
}

// Ids in the form must be real: an unknown project, consent or photo is an error, not silently dropped.
async function checkIds(values, errors) {
  const [projects, consents, photos] = await Promise.all([Project.getAll(), Consent.listForStories(), Story.listPhotoChoices()]);
  if (values.project_id && !projects.some((p) => String(p.id) === values.project_id)) errors.project_id = 'Choose a project from the list.';
  if (values.consent_id && !consents.some((c) => String(c.id) === values.consent_id)) errors.consent_id = 'Choose a consent from the list.';
  if (values.photo_ids.some((id) => !photos.some((p) => p.id === id))) errors.photo_ids = 'One of the chosen photos no longer exists. Check the photos again.';
}

// GET /admin/content/stories/new
async function showNew(req, res) {
  await renderForm(res, { values: story.normalize({ listed: 'yes' }) });
}

// POST /admin/content/stories   (adds the live row hidden, and the text as draft version 1)
async function createStory(req, res) {
  const { values, errors } = story.readForm(req.body);
  await checkIds(values, errors);
  const { altTexts, error: altError } = readAltTexts(req.body, await Story.listPhotoChoices());
  if (altError) errors.photo_ids = altError;
  if (Object.keys(errors).length) return renderForm(res, { values, errors, status: 422, altTexts });

  const row = await db.transaction(async (trx) => {
    const created = await Story.create({
      ...story.toLiveRow(values, null),
      published_at: null,
      slug: await uniqueSlug(values.title, trx),
    }, trx);
    await Photo.setAltTexts(altTexts, trx);
    await versioning.createRecordItem(trx, { entityType: 'story', entityId: created.id, body: values, userId: req.session.user.id });
    return created;
  });
  req.flash('success', `“${row.title}” was added as draft version 1. It isn’t on the public site yet: preview it, then publish when it’s ready.`);
  res.redirect(303, editUrl(row.id));
}

// GET /admin/content/stories/:id/edit
async function showEdit(req, res) {
  const row = await loadStory(req, res);
  if (!row) return;
  const item = await ensureItem(row);
  const current = await Content.getVersion(item.id, item.current_version_id);
  await renderForm(res, { row, item, values: story.normalize(current?.body) });
}

// POST /admin/content/stories/:id   (save draft)
async function saveDraft(req, res) {
  const row = await loadStory(req, res);
  if (!row) return;
  const item = await ensureItem(row);
  const { values, errors } = story.readForm(req.body);
  await checkIds(values, errors);
  const { altTexts, error: altError } = readAltTexts(req.body, await Story.listPhotoChoices());
  if (altError) errors.photo_ids = altError;
  if (Object.keys(errors).length) {
    return renderForm(res, { row, item, values, errors, status: 422, altTexts, baseVersionId: positiveInt(req.body.base_version_id) ?? item.current_version_id });
  }
  // Alt text belongs to the photos, not the version, so it's saved even if the story text conflicts.
  const altChanged = await Photo.setAltTexts(altTexts);

  const result = await versioning.saveDraft({
    itemId: item.id, normalize: story.normalize, body: values, baseVersionId: positiveInt(req.body.base_version_id), userId: req.session.user.id,
  });
  if (result.status === 'conflict') {
    const fresh = await Content.findByEntity('story', row.id);
    return renderForm(res, { row, item: fresh, values, conflict: result.current, status: 409 });
  }
  const altNote = altChanged ? ` Photo descriptions saved for ${altChanged} photo${altChanged === 1 ? '' : 's'}.` : '';
  if (result.status === 'unchanged') {
    req.flash('success', altChanged ? `Photo descriptions saved for ${altChanged} photo${altChanged === 1 ? '' : 's'}. The story text didn’t change, so no new version was saved.` : 'Nothing changed, so no new version was saved.');
  } else {
    req.flash('success', `Saved as draft version ${result.version.version_number}. The public site hasn’t changed. Preview it, then publish when it’s ready.${altNote}`);
  }
  res.redirect(303, editUrl(row.id));
}

// GET /admin/content/stories/:id/preview?version=ID   (default: the latest version)
// Shows only the photos the public would see; anything that blocks publishing is listed in the banner.
async function preview(req, res) {
  const row = await loadStory(req, res);
  if (!row) return;
  const item = await ensureItem(row);
  const versionId = req.query.version === undefined ? item.current_version_id : positiveInt(req.query.version);
  const version = versionId && await Content.getVersion(item.id, versionId);
  if (!version) return notFound(res);

  const b = story.normalize(version.body);
  const [problems, choices, projects] = await Promise.all([publishProblems(b, row.id), Story.listPhotoChoices(), Project.getAll()]);
  const project = b.project_id ? projects.find((p) => String(p.id) === b.project_id) : null;
  const photos = b.photo_ids.map((id) => choices.find((p) => p.id === id))
    .filter((p) => p && statusInfo(p.consent_status).usable && (!p.story_id || p.story_id === row.id))
    .map((p) => ({ id: p.id, src: staffPhotoUrl(p.id), caption: p.caption, alt_text: p.alt_text }));

  const isLatest = version.id === item.current_version_id;
  const isLive = version.id === item.published_version_id;
  let note = '';
  if (b.listed !== 'yes') note = 'This version hides the story from the website.';
  else if (problems.length) note = `It can’t be published yet: ${problems.join(' ')}`;
  res.locals.currentPath = '/';
  renderStory(req, res, {
    story: {
      title: b.title,
      body: b.body,
      pillar_key: b.pillar_key,
      project_name: project?.name || null,
      project_province: project?.province || null,
      published_at: row.published_at || new Date(),
      photos,
    },
    preview: {
      baseUrl: baseUrl(row.id),
      pageLabel: `Story “${b.title}”`,
      versionId: version.id,
      versionNumber: version.version_number,
      authorName: version.author_name,
      savedAt: version.created_at,
      isLatest,
      isLive,
      canPublish: isLatest && !isLive && problems.length === 0,
      note,
    },
  });
}

// POST /admin/content/stories/:id/publish   body: version_id
async function publish(req, res) {
  const row = await loadStory(req, res);
  if (!row) return;
  const item = await ensureItem(row);
  const result = await versioning.publish({
    itemId: item.id,
    versionId: positiveInt(req.body.version_id),
    userId: req.session.user.id,
    onPublish: async (trx, body) => {
      const live = await Story.lockById(row.id, trx);
      const problems = await publishProblems(body, row.id, trx);
      if (problems.length) return { status: 'blocked', reasons: problems };
      const b = story.normalize(body);
      await Story.update(row.id, story.toLiveRow(b, live), trx);
      await Story.setPhotos(row.id, b.photo_ids, trx);
      return null;
    },
  });

  if (result.status === 'blocked') {
    req.flash('error', `Not published. ${result.reasons.join(' ')}`);
  } else if (result.status === 'stale') {
    req.flash('error', 'Not published: someone saved a newer version after you opened this one. Preview the latest version, then publish it.');
  } else if (result.status === 'already') {
    req.flash('success', 'That version is already live.');
  } else {
    const listed = story.normalize(result.version.body).listed === 'yes';
    req.flash('success', `Version ${result.version.version_number} is now live. ${listed ? 'The story is on the website.' : 'The story is hidden from the website.'}`);
  }
  res.redirect(303, editUrl(row.id));
}

// GET /admin/content/stories/:id/versions
async function showVersions(req, res) {
  const row = await loadStory(req, res);
  if (!row) return;
  const item = await ensureItem(row);
  const rows = await Content.listVersions(item.id);
  const versions = rows.map((v, i) => ({
    ...v,
    changes: rows[i + 1] ? story.changedFields(rows[i + 1].body, v.body) : null,
    isLatest: v.id === item.current_version_id,
    isLive: v.id === item.published_version_id,
  }));
  res.render('admin/cms/versions', {
    title: `${row.title} history | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [
      { label: 'Site content', href: CONTENT_URL },
      { label: 'Stories', href: LIST_URL },
      { label: row.title, href: editUrl(row.id) },
      { label: 'History' },
    ],
    baseUrl: baseUrl(row.id),
    itemLabel: row.title,
    originalLabel: 'Story before version history',
    versions,
    fmt,
  });
}

// POST /admin/content/stories/:id/versions/:versionId/restore
async function restore(req, res) {
  const row = await loadStory(req, res);
  if (!row) return;
  const versionId = positiveInt(req.params.versionId);
  if (!versionId) return notFound(res);
  const item = await ensureItem(row);
  const result = await versioning.restore({ itemId: item.id, normalize: story.normalize, versionId, userId: req.session.user.id });

  if (result.status === 'not_found') return notFound(res);
  if (result.status === 'unchanged') {
    req.flash('success', 'The latest version already matches that one, so nothing was restored.');
  } else {
    req.flash('success', `Version ${result.from.version_number} was copied into a new draft, version ${result.version.version_number}. It isn’t live until you publish it.`);
    // An old version may point at a consent or photo that has been withdrawn since: say so now.
    const problems = await publishProblems(result.version.body, row.id);
    if (problems.length) req.flash('error', `This version can’t be published as it is. ${problems.join(' ')}`);
  }
  res.redirect(303, editUrl(row.id));
}


// POST /admin/content/stories/:id/discard   body: current_version_id
// "Discard changes": drops the unpublished draft(s), back to the live version. Nothing is published or deleted.
async function discard(req, res) {
  const row = await loadStory(req, res);
  if (!row) return;
  const item = await ensureItem(row);
  const result = await versioning.discardDraft({ itemId: item.id, currentVersionId: positiveInt(req.body.current_version_id), userId: req.session.user.id });
  const message = versioning.discardMessage(result);
  req.flash(message.type, message.text);
  res.redirect(303, editUrl(row.id));
}

module.exports = { showList, showNew, createStory, showEdit, saveDraft, preview, publish, showVersions, restore, discard };
