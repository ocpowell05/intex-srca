/**
 * FILE: controllers/info.controller.js — PAGE 3: Transparency
 *
 * FUNCTIONS: showTransparency, renderTransparency (also used for Page 6 previews), downloadDocument
 *   - Business profiles: the 8 most recently added published, active businesses (the page shows 3, and
 *     "Load more businesses" shows the rest: public/js/load-more.js), with their latest figures from
 *     headline_results (Page 10, approved field reports only): employees and progress toward
 *     self-sustaining (latest monthly revenue ÷ the business's self_sustain_target)
 *   - Accountability: annual reports and governance documents are the published documents rows (Page 6
 *     Documents, PDFs in storage). The spending breakdown is still sample data.
 *
 *   - Page text and card labels: the published 'transparency' content (Page 6, config/contentSections.js).
 *     Business names, summaries etc. are the live businesses rows, which change only when a business
 *     profile version is published (Page 6 Business profiles).
 *
 * MODELS: business, result, document
 * VIEWS: views/public/info/transparency.ejs
 */

const { PILLARS } = require('../config/constants');
const Business = require('../models/business.model');
const Result = require('../models/result.model');
const fmt = require('../services/formatters');
const { getPublishedPage } = require('../services/versioning.service');
const Document = require('../models/document.model');
const storage = require('../services/storage.service');
const { DOCUMENT_TYPES } = require('../config/constants');
const { fileSize, downloadName } = require('../config/documentProfile');

// The page lists at most this many businesses (the most recently added) and shows the first few until
// the visitor clicks "Load more businesses".
const PUBLIC_BUSINESS_LIMIT = 8;
const BUSINESSES_SHOWN_FIRST = 3;

// TODO: Sample data. Replace with the latest audited figures (Page 6).
const SPENDING = {
  asOf: 'June 30, 2026',
  rows: [
    { label: 'Programs and projects', pct: 78 },
    { label: 'Operations and staff', pct: 14 },
    { label: 'Fundraising', pct: 8 },
  ],
};

// Published documents for each card: { annual_report: [...], governance: [...] }, each { id, title, href, size }.
// draft (previews only): { id, row, href } — that document as the draft would publish it: row replaces its live
// data, or is added if it isn't listed yet; row null leaves it out. href is the staff-only link to the draft's file.
async function loadDocuments(draft = null) {
  let docs = await Document.listPublished();
  if (draft) {
    docs = docs.filter((d) => d.id !== draft.id);
    if (draft.row) docs.push({ id: draft.id, ...draft.row, href: draft.href });
    // Same order as listPublished: annual reports newest year first, then by title.
    docs.sort((a, b) => ((b.year ?? -1) - (a.year ?? -1)) || a.title.localeCompare(b.title));
  }
  return Object.fromEntries(DOCUMENT_TYPES.map((t) => [t.value, docs.filter((d) => d.type === t.value).map((d) => ({
    id: d.id,
    title: d.title,
    href: d.href || `/transparency/documents/${d.id}`,
    size: fileSize(d.size_bytes),
  }))]));
}

// 'YYYY-MM-DD' (or a Date from a Postgres date column) → "March 2022".
function formatMonth(date) {
  const d = date instanceof Date ? date : new Date(`${date}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// Published businesses with their latest approved figures. A figure no approved report has given yet is null,
// and the card says so instead of showing a number.
// draft (previews only): { id, slug, createdAt, row } — that business shown as the draft would publish it: row replaces its
// live data, or is added if it isn't listed yet; row null leaves it out (the draft hides it).
async function loadBusinesses(draft = null) {
  let businesses = await Business.listPublished(PUBLIC_BUSINESS_LIMIT);
  if (draft) {
    businesses = businesses.filter((b) => b.id !== draft.id);
    if (draft.row) businesses.push({ id: draft.id, slug: draft.slug, created_at: draft.createdAt, ...draft.row });
    // Same order and limit as listPublished: the most recently added first.
    const added = (b) => new Date(b.created_at).getTime();
    businesses.sort((a, b) => (added(b) - added(a)) || (b.id - a.id));
    businesses = businesses.slice(0, PUBLIC_BUSINESS_LIMIT);
  }
  const results = await Result.getForBusinesses(businesses.map((b) => b.id));
  const figure = (b, key) => results.find((r) => r.business_id === b.id && r.metric_key === key);
  return businesses.map((b) => {
    const employees = figure(b, 'employees');
    const selfSustaining = figure(b, 'self_sustaining_pct');
    const asOf = [employees, selfSustaining].filter(Boolean).map((r) => new Date(r.as_of_date)).sort((x, y) => y - x)[0];
    return {
      ...b,
      pillarInfo: PILLARS.find((p) => p.key === b.pillar_key) || null, // null → card shows no pillar label
      startLabel: formatMonth(b.start_date),
      employees: employees ? Math.round(Number(employees.value)) : null,
      selfSustainingPct: selfSustaining ? Math.round(Number(selfSustaining.value)) : null,
      figuresAsOf: asOf ? fmt.calendarDate(asOf) : null,
    };
  });
}

// Renders the Transparency page with the given text. Used for the public page (published text) and by
// Page 6 previews: page text drafts (content + preview) and business profile drafts (draftBusiness + preview).
// draftDocument: the same for a document draft (see loadDocuments).
async function renderTransparency(req, res, { content, preview = null, draftBusiness = null, draftDocument = null }) {
  // Public pages render without a database: the businesses and document cards then show their empty state.
  let businesses = [];
  let documents = Object.fromEntries(DOCUMENT_TYPES.map((t) => [t.value, []]));
  try {
    businesses = await loadBusinesses(draftBusiness);
  } catch (err) {
    console.error('Transparency page: could not load businesses:', err.message);
  }
  try {
    documents = await loadDocuments(draftDocument);
  } catch (err) {
    console.error('Transparency page: could not load documents:', err.message);
  }
  res.render('public/info/transparency', {
    title: 'Transparency | Solomon Rise & Care Association',
    description: "See SRCA's businesses, where the money goes, our annual reports and governance documents.",
    content,
    preview,
    businesses,
    businessesShownFirst: BUSINESSES_SHOWN_FIRST,
    spending: SPENDING,
    reports: documents.annual_report,
    governanceDocs: documents.governance,
  });
}

// GET /transparency
async function showTransparency(req, res) {
  await renderTransparency(req, res, { content: await getPublishedPage('transparency') });
}

// GET /transparency/documents/:id — a published document's PDF, opened in the browser's PDF viewer.
// no-cache, so hiding or replacing a document takes effect right away.
async function downloadDocument(req, res) {
  const id = Number(req.params.id);
  const doc = Number.isInteger(id) && id > 0 ? await Document.getPublished(id) : null;
  const notFound = () => res.status(404).render('errors/404', { title: 'Page not found | Solomon Rise & Care Association' });
  if (!doc || doc.mime_type !== 'application/pdf') return notFound();
  res.set('Cache-Control', 'no-cache');
  res.set('Content-Disposition', `inline; filename="${downloadName(doc.title)}"`);
  return storage.send(res, doc.file_path, 'application/pdf', notFound);
}

module.exports = { showTransparency, renderTransparency, downloadDocument };
