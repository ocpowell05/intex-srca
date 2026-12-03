/**
 * FILE: controllers/cmsDocument.controller.js — PAGE 6: Site Management, Transparency documents
 *
 * FUNCTIONS (all editor+, enforced in routes/cms.routes.js):
 *   showList                 every document with its status (shown, hidden, unpublished changes)
 *   showNew, createDocument  add a document (a PDF is required): creates its live row HIDDEN plus draft version 1
 *   showEdit, saveDraft      title, kind, year, "show on the website", and optionally a replacement PDF;
 *                            every save is a new version
 *   versionFile              a version's PDF, for staff (drafts aren't public)
 *   preview                  the real Transparency page with a version of the document
 *   publish                  copies the latest version into the live documents row
 *   showVersions, restore    history; restoring copies an old version (and its PDF) into a new draft
 *   discard                  "Discard changes": drops unpublished drafts, back to the live version
 *
 * Fields, checks and the version → live row mapping: config/documentProfile.js. Workflow rules:
 * services/versioning.service.js. Uploads: middleware/upload.js documentUpload (PDF only, checked by its bytes,
 * up to 25 MB) and storeDocument (S3 in production, key documents/<uuid>.pdf). A PDF is never overwritten
 * or deleted: replacing it stores a new file, so every version keeps the PDF it had.
 *
 * MODELS: document, content     SERVICES: versioning, storage
 * VIEWS: views/admin/cms/documents.ejs, document-form.ejs, versions.ejs; previews render
 *        views/public/info/transparency.ejs through controllers/info.controller.js renderTransparency
 * PUBLISHES TO: Page 3 (Transparency, "Annual reports" and "Governance documents")
 */

const db = require('../config/db');
const Document = require('../models/document.model');
const Content = require('../models/content.model');
const versioning = require('../services/versioning.service');
const storage = require('../services/storage.service');
const profile = require('../config/documentProfile');
const { DOCUMENT_TYPES } = require('../config/constants');
const { storeDocument, discardFiles, removeStored } = require('../middleware/upload');
const fmt = require('../services/formatters');
const { renderTransparency } = require('./info.controller');

const SITE = 'Solomon Rise & Care Association';
const CONTENT_URL = '/admin/content';
const LIST_URL = `${CONTENT_URL}/documents`;
const FOLDER = 'documents';
const baseUrl = (id) => `${LIST_URL}/${id}`;
const editUrl = (id) => `${baseUrl(id)}/edit`;
const typeLabel = (value) => DOCUMENT_TYPES.find((t) => t.value === value)?.label || value;

const notFound = (res) => res.status(404).render('errors/404', { title: `Page not found | ${SITE}` });
const positiveInt = (value) => (/^\d{1,9}$/.test(String(value)) && Number(value) > 0 ? Number(value) : null);

// The document from :id, or null after sending a 404.
async function loadDocument(req, res) {
  const id = positiveInt(req.params.id);
  const doc = id && await Document.getById(id);
  if (!doc) notFound(res);
  return doc || null;
}

// The document's content item; one added outside Site content gets version 1 from its live row.
const ensureItem = (doc) => versioning.ensureRecordItem('document', doc.id, {
  initialBody: profile.bodyFromRow(doc), listed: Boolean(doc.published_at),
});

// The file fields of a body, from a stored upload.
const fileFields = (stored) => ({ file_path: stored.file_path, file_name: stored.original_filename || '', size_bytes: String(stored.size_bytes) });

// GET /admin/content/documents
async function showList(req, res) {
  const rows = (await Document.getAllForStaff()).map((d) => ({
    ...d,
    size: profile.fileSize(d.size_bytes),
    hasDraft: Boolean(d.current_version_id && d.current_version_id !== d.published_version_id),
  }));
  res.render('admin/cms/documents', {
    title: `Documents | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [{ label: 'Site content', href: CONTENT_URL }, { label: 'Documents' }],
    groups: DOCUMENT_TYPES.map((t) => ({ ...t, documents: rows.filter((d) => d.type === t.value) })),
    fmt,
  });
}

// Shared by new/edit and their 422 / 409 re-renders. fileLost: a chosen PDF wasn't kept, so ask again.
async function renderForm(res, { doc = null, item = null, values, errors = {}, conflict = null, status = 200, baseVersionId = item?.current_version_id ?? null, fileLost = false }) {
  const [current, published] = item ? await Promise.all([
    Content.getVersion(item.id, item.current_version_id),
    item.published_version_id ? Content.getVersion(item.id, item.published_version_id) : null,
  ]) : [null, null];
  res.status(status).render('admin/cms/document-form', {
    title: `${doc ? `Edit ${doc.title}` : 'Add a document'} | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [
      { label: 'Site content', href: CONTENT_URL },
      { label: 'Documents', href: LIST_URL },
      { label: doc ? doc.title : 'Add a document' },
    ],
    doc,
    values,
    errors,
    conflict,
    baseVersionId,
    current,
    published,
    hasDraft: Boolean(item && item.current_version_id !== item.published_version_id),
    // The PDF the form's version has (the edited one, or the one they started from).
    file: values.file_path ? { name: values.file_name, size: profile.fileSize(values.size_bytes) } : null,
    fileUrl: doc && baseVersionId ? `${baseUrl(doc.id)}/file?version=${baseVersionId}` : null,
    fileLost,
    labels: profile.LABELS,
    max: profile.MAX,
    types: DOCUMENT_TYPES,
    maxMb: 25,
    fmt,
  });
}

// GET /admin/content/documents/new   (?type=annual_report|governance preselects the kind)
async function showNew(req, res) {
  const type = DOCUMENT_TYPES.some((t) => t.value === req.query.type) ? req.query.type : '';
  await renderForm(res, { values: profile.normalize({ listed: 'yes', type }) });
}

// POST /admin/content/documents   (multipart: the PDF is required)
// Adds the live row hidden (published_at null) and the person's details as draft version 1.
async function createDocument(req, res) {
  const { values, errors } = profile.readForm(req.body);
  if (req.uploadError) errors.file = req.uploadError;
  else if (!req.file) errors.file = 'Choose the PDF to publish.';
  if (Object.keys(errors).length) {
    if (req.file) discardFiles([req.file]);
    return renderForm(res, { values, errors, status: 422, fileLost: Boolean(req.file || req.uploadDiscarded) });
  }

  const stored = await storeDocument(req.file, FOLDER);
  const body = { ...values, ...fileFields(stored) };
  let doc;
  try {
    doc = await db.transaction(async (trx) => {
      const row = await Document.create({ ...profile.toLiveRow(body, null), published_at: null, uploaded_by: req.session.user.id }, trx);
      await versioning.createRecordItem(trx, { entityType: 'document', entityId: row.id, body: profile.normalize(body), userId: req.session.user.id });
      return row;
    });
  } catch (err) {
    removeStored([stored.file_path]);
    throw err;
  }
  req.flash('success', `“${doc.title}” was added as draft version 1. It isn’t on the public site yet: preview it, then publish when it’s ready.`);
  res.redirect(303, editUrl(doc.id));
}

// GET /admin/content/documents/:id/edit
async function showEdit(req, res) {
  const doc = await loadDocument(req, res);
  if (!doc) return;
  const item = await ensureItem(doc);
  const current = await Content.getVersion(item.id, item.current_version_id);
  await renderForm(res, { doc, item, values: profile.normalize(current?.body) });
}

// POST /admin/content/documents/:id   (save draft; multipart, a new PDF is optional)
async function saveDraft(req, res) {
  const doc = await loadDocument(req, res);
  if (!doc) {
    if (req.file) discardFiles([req.file]);
    return;
  }
  const item = await ensureItem(doc);
  const baseVersionId = positiveInt(req.body.base_version_id);
  const { values, errors } = profile.readForm(req.body);
  if (req.uploadError) errors.file = req.uploadError;
  // Without a new PDF the draft keeps the file of the version the form was opened on.
  const startedFrom = (baseVersionId && await Content.getVersion(item.id, baseVersionId))
    || await Content.getVersion(item.id, item.current_version_id);
  const keptFile = profile.normalize(startedFrom?.body);
  const withKept = { ...values, file_path: keptFile.file_path, file_name: keptFile.file_name, size_bytes: keptFile.size_bytes };

  if (Object.keys(errors).length) {
    if (req.file) discardFiles([req.file]);
    return renderForm(res, { doc, item, values: withKept, errors, status: 422, baseVersionId: baseVersionId ?? item.current_version_id, fileLost: Boolean(req.file || req.uploadDiscarded) });
  }

  const stored = req.file ? await storeDocument(req.file, FOLDER) : null;
  const body = profile.normalize(stored ? { ...values, ...fileFields(stored) } : withKept);
  const result = await versioning.saveDraft({
    itemId: item.id, normalize: profile.normalize, body, baseVersionId, userId: req.session.user.id,
  });
  if (result.status === 'conflict') {
    if (stored) removeStored([stored.file_path]); // nothing was saved, so the new file isn't needed
    const fresh = await Content.findByEntity('document', doc.id);
    return renderForm(res, { doc, item: fresh, values: withKept, conflict: result.current, status: 409, fileLost: Boolean(stored) });
  }
  req.flash('success', result.status === 'unchanged'
    ? 'Nothing changed, so no new version was saved.'
    : `Saved as draft version ${result.version.version_number}${stored ? ' with the new PDF' : ''}. The public site hasn’t changed. Preview it, then publish when it’s ready.`);
  res.redirect(303, editUrl(doc.id));
}

// GET /admin/content/documents/:id/file?version=ID   (default: the latest version) — staff only
async function versionFile(req, res) {
  const doc = await loadDocument(req, res);
  if (!doc) return;
  const item = await ensureItem(doc);
  const versionId = req.query.version === undefined ? item.current_version_id : positiveInt(req.query.version);
  const version = versionId && await Content.getVersion(item.id, versionId);
  if (!version) return notFound(res);
  const body = profile.normalize(version.body);
  res.set('Content-Disposition', `inline; filename="${profile.downloadName(body.title)}"`);
  return storage.send(res, body.file_path, 'application/pdf', () => notFound(res));
}

// GET /admin/content/documents/:id/preview?version=ID   (default: the latest version)
async function preview(req, res) {
  const doc = await loadDocument(req, res);
  if (!doc) return;
  const item = await ensureItem(doc);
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
    // A version that hides the document shows the page without it. Its link opens this version's PDF.
    draftDocument: {
      id: doc.id,
      row: body.listed === 'yes' ? profile.toLiveRow(body, doc) : null,
      href: `${baseUrl(doc.id)}/file?version=${version.id}`,
    },
    preview: {
      baseUrl: baseUrl(doc.id),
      pageLabel: body.title,
      versionId: version.id,
      versionNumber: version.version_number,
      authorName: version.author_name,
      savedAt: version.created_at,
      isLatest,
      isLive,
      canPublish: isLatest && !isLive,
      note: body.listed === 'yes'
        ? `Scroll to “How we use what we receive” to see it with the ${typeLabel(body.type).toLowerCase()}s. Its link opens this version’s PDF.`
        : 'This version hides the document, so it isn’t on the page.',
    },
  });
}

// POST /admin/content/documents/:id/publish   body: version_id
async function publish(req, res) {
  const doc = await loadDocument(req, res);
  if (!doc) return;
  const item = await ensureItem(doc);
  const result = await versioning.publish({
    itemId: item.id,
    versionId: positiveInt(req.body.version_id),
    userId: req.session.user.id,
    onPublish: async (trx, body) => {
      const live = await Document.lockById(doc.id, trx);
      await Document.update(doc.id, profile.toLiveRow(body, live), trx);
    },
  });

  if (result.status === 'stale') {
    req.flash('error', 'Not published: someone saved a newer version after you opened this one. Preview the latest version, then publish it.');
  } else if (result.status === 'already') {
    req.flash('success', 'That version is already live.');
  } else {
    const listed = profile.normalize(result.version.body).listed === 'yes';
    req.flash('success', `Version ${result.version.version_number} is now live. ${listed ? 'The document is on the Transparency page.' : 'The document is hidden from the public site.'}`);
  }
  res.redirect(303, editUrl(doc.id));
}

// GET /admin/content/documents/:id/versions
async function showVersions(req, res) {
  const doc = await loadDocument(req, res);
  if (!doc) return;
  const item = await ensureItem(doc);
  const rows = await Content.listVersions(item.id);
  const versions = rows.map((v, i) => ({
    ...v,
    changes: rows[i + 1] ? profile.changedFields(rows[i + 1].body, v.body) : null,
    isLatest: v.id === item.current_version_id,
    isLive: v.id === item.published_version_id,
  }));
  res.render('admin/cms/versions', {
    title: `${doc.title} history | ${SITE}`,
    activeNav: 'content',
    breadcrumbs: [
      { label: 'Site content', href: CONTENT_URL },
      { label: 'Documents', href: LIST_URL },
      { label: doc.title, href: editUrl(doc.id) },
      { label: 'History' },
    ],
    baseUrl: baseUrl(doc.id),
    itemLabel: doc.title,
    originalLabel: 'Document before version history',
    versions,
    fmt,
  });
}

// POST /admin/content/documents/:id/versions/:versionId/restore
async function restore(req, res) {
  const doc = await loadDocument(req, res);
  if (!doc) return;
  const versionId = positiveInt(req.params.versionId);
  if (!versionId) return notFound(res);
  const item = await ensureItem(doc);
  const result = await versioning.restore({ itemId: item.id, normalize: profile.normalize, versionId, userId: req.session.user.id });

  if (result.status === 'not_found') return notFound(res);
  req.flash('success', result.status === 'unchanged'
    ? 'The latest version already matches that one, so nothing was restored.'
    : `Version ${result.from.version_number} (with its PDF) was copied into a new draft, version ${result.version.version_number}. It isn’t live until you publish it.`);
  res.redirect(303, editUrl(doc.id));
}

// POST /admin/content/documents/:id/discard   body: current_version_id
async function discard(req, res) {
  const doc = await loadDocument(req, res);
  if (!doc) return;
  const item = await ensureItem(doc);
  const result = await versioning.discardDraft({ itemId: item.id, currentVersionId: positiveInt(req.body.current_version_id), userId: req.session.user.id });
  const message = versioning.discardMessage(result);
  req.flash(message.type, message.text);
  res.redirect(303, editUrl(doc.id));
}

module.exports = { showList, showNew, createDocument, showEdit, saveDraft, versionFile, preview, publish, showVersions, restore, discard };
