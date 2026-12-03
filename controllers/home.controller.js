/**
 * FILE: controllers/home.controller.js — PAGE 2: Home
 *
 * BUILT: showHome (with the impact numbers and Stories sections), renderHome (also used for Page 6
 *        previews of the 'home' and 'results' content), showStory, renderStory (also used for Page 6 story
 *        previews), sendStoryPhoto, sendSitePhoto (a photo staff uploaded into a page, Page 6)
 * FUNCTIONS TO BUILD: showPillar, showMap, mapData
 *   - Page text is the PUBLISHED version from Site content (services/versioning.service.js,
 *     fields in config/contentSections.js); it falls back to the default text without a database
 *   - Map data: approved field entries with GPS + project/business details (Page 9)
 *
 * Stories and their photos come from models/story.model.js, which only returns published stories with
 * valid consent and photos that pass the website consent rule (Page 7).
 * The impact numbers are the organization-wide headline results (models/result.model.js), which Page 10
 * calculates from approved field reports only; each shows its as-of date. Their heading, note and labels
 * are the published 'results' content (Page 6); staff can hide or rename a number but never change it.
 *
 * MODELS: content, organization, pillar, story, photo, consent, result, fieldEntry, business
 * VIEWS: views/public/home/*
 */

const { PILLARS } = require('../config/constants');
const storyModel = require('../models/story.model');
const Result = require('../models/result.model');
const { METRICS } = require('../services/resultsCalculator.service');
const fmt = require('../services/formatters');
const { sendPhoto, storedFileExists } = require('../services/photoFile.service');
const { getPublishedPage } = require('../services/versioning.service');
const { withPhotos } = require('../services/pagePhotos.service');
const Photo = require('../models/photo.model');

const SITE = 'Solomon Rise & Care Association';
const EXCERPT_LENGTH = 240;

// TODO: Placeholder projects. Replace with published rows from the projects table (db/ERD.md).
// Field names already match the table's columns, so the view won't need to change.
const SAMPLE_PROJECTS = [
  { id: 1, name: 'Auki Clean Water Project', pillar_key: 'basic_needs', province: 'Malaita', lat: -8.77, lng: 160.7, summary: 'Water tanks and washing sinks for families in Auki.' },
  { id: 2, name: 'Honiara Tuition Sponsorships', pillar_key: 'education', province: 'Guadalcanal', lat: -9.43, lng: 159.95, summary: 'School fees, uniforms and books for students from families without a steady income.' },
  { id: 3, name: 'Gizo Home Repair Crew', pillar_key: 'jobs', province: 'Western', lat: -8.1, lng: 156.84, summary: 'Local workers employed to repair homes for widows and elderly families.' },
  { id: 4, name: 'Buala School Supplies', pillar_key: 'education', province: 'Isabel', lat: -8.14, lng: 159.59, summary: 'Books, uniforms and classroom materials for village schools.' },
  { id: 5, name: 'Kirakira Home Repairs', pillar_key: 'basic_needs', province: 'Makira-Ulawa', lat: -10.45, lng: 161.92, summary: 'Structural repairs and storm reinforcement for vulnerable families.' },
  { id: 6, name: 'Tulagi Water Tank Installers', pillar_key: 'jobs', province: 'Central', lat: -9.1, lng: 160.15, summary: 'Paid work installing water tanks and washing sinks in nearby villages.' },
];

const paragraphs = (body) => String(body).split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean);

function excerpt(body) {
  const first = paragraphs(body)[0] || '';
  if (first.length <= EXCERPT_LENGTH) return first;
  const cut = first.lastIndexOf(' ', EXCERPT_LENGTH);
  return `${first.slice(0, cut > 0 ? cut : EXCERPT_LENGTH).replace(/[,.;:]$/, '')}…`;
}

// Drop photos whose file is missing (e.g. old uploads lost before the S3 move) so the page never shows a broken image.
async function withFiles(story) {
  const kept = await Promise.all(story.photos.map((p) => storedFileExists(p.file_path)));
  return { ...story, photos: story.photos.filter((p, i) => kept[i]) };
}

// Organization-wide results in the order Page 10 lists them, formatted for the public: whole numbers,
// revenue in SBD without cents. Numbers that are zero are left out rather than shown as "0".
// resultsText: the published 'results' content. A metric staff turned off (metric_<key>.show 'no') is left
// out; the others use their Site content label (or the built-in one if it has none).
async function loadImpact(resultsText) {
  const rows = await Result.getOrganizationWide();
  return METRICS.map((m) => rows.find((r) => r.metric_key === m.key))
    .filter((r) => r && Number(r.value) > 0 && resultsText[`metric_${r.metric_key}`]?.show !== 'no')
    .map((r) => ({
      label: resultsText[`metric_${r.metric_key}`]?.label || r.label,
      value: `${r.unit === 'SBD' ? 'SBD ' : ''}${Math.round(Number(r.value)).toLocaleString('en-AU')}`,
      asOf: fmt.calendarDate(r.as_of_date),
    }));
}

// Renders the home page with the given text. Used for the public page (published text) and by
// controllers/cms.controller.js for staff previews (a draft's text plus `preview` for the banner).
// results: the impact strip's words ('results' content); the published version unless a preview passes a draft.
async function renderHome(req, res, { content, results = null, preview = null }) {
  const resultsText = results || await getPublishedPage('results');
  // Public pages render without a database: each section falls back to empty (impact is then hidden).
  let stories = [];
  let impact = [];
  try {
    stories = await Promise.all((await storyModel.listPublic(3)).map(withFiles));
  } catch (err) {
    console.error('Home page: could not load stories:', err.message);
  }
  try {
    impact = await loadImpact(resultsText);
  } catch (err) {
    console.error('Home page: could not load results:', err.message);
  }
  res.render('public/home/index', {
    title: `${SITE}: Rising Together, Caring Forever`,
    description: 'Solomon Rise and Care Association helps families in the Solomon Islands through education support, home repairs, clean water and humanitarian aid.',
    content: await withPhotos('home', content, { preview: Boolean(preview) }),
    resultsText,
    preview,
    pillars: PILLARS,
    projects: SAMPLE_PROJECTS,
    stories: stories.map((s) => ({ ...s, excerpt: excerpt(s.body) })),
    impact,
  });
}

// GET /  (text: the published version from Site content, Page 6)
async function showHome(req, res) {
  await renderHome(req, res, { content: await getPublishedPage('home') });
}

// Renders one story. story: { title, body, pillar_key, project_name, project_province, published_at,
// photos [{ id, src, caption, alt_text }] }. Used by the public page and by Page 6 previews, whose photo
// src points at the staff-only image route (the draft's photos aren't public yet).
function renderStory(req, res, { story, preview = null }) {
  res.render('public/home/story', {
    title: `${story.title} | ${SITE}`,
    description: excerpt(story.body),
    pillar: PILLARS.find((p) => p.key === story.pillar_key),
    story: { ...story, paragraphs: paragraphs(story.body) },
    preview,
    fmt,
  });
}

async function showStory(req, res) {
  const found = await storyModel.getPublicBySlug(req.params.slug);
  if (!found) return res.status(404).render('errors/404', { title: `Page not found | ${SITE}` });
  const story = await withFiles(found);
  renderStory(req, res, { story: { ...story, photos: story.photos.map((p) => ({ ...p, src: `/stories/photos/${p.id}` })) } });
}

// Sends a story photo to anyone, but only while the story is public and the photo's consent is valid.
// no-cache makes browsers check back each time, so a withdrawn consent hides the photo right away.
async function sendStoryPhoto(req, res) {
  const id = Number(req.params.id);
  const photo = Number.isInteger(id) && id > 0 ? await storyModel.getPublicPhoto(id) : null;
  res.set('Cache-Control', 'no-cache');
  sendPhoto(res, photo, () => res.status(404).render('errors/404', { title: `Page not found | ${SITE}` }));
}

// Sends a photo staff uploaded into a page (Page 6), but only while it is on a page's published version and
// passes the consent rule. no-cache, like story photos, so a withdrawn consent takes effect right away.
async function sendSitePhoto(req, res) {
  const id = Number(req.params.id);
  const photo = Number.isInteger(id) && id > 0 ? await Photo.getPublicSitePhoto(id) : null;
  res.set('Cache-Control', 'no-cache');
  sendPhoto(res, photo, () => res.status(404).render('errors/404', { title: `Page not found | ${SITE}` }));
}

module.exports = { showHome, renderHome, showStory, renderStory, sendStoryPhoto, sendSitePhoto };
