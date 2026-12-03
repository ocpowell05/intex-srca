/**
 * FILE: controllers/about.controller.js — About SRCA
 *
 * FUNCTIONS: showAbout, renderAbout (also used for Page 6 previews)
 * VIEWS: views/public/about/index.ejs
 *
 * Page text is the PUBLISHED version from Site content (Page 6; fields in config/contentSections.js
 * under 'about'), falling back to the original text without a database. Photos, their alt text and the
 * layout stay fixed here; staff edit only the words.
 */

const { getPublishedPage } = require('../services/versioning.service');

// The four "What we do" cards: each card's text comes from the content section named here.
const WORK = [
  { section: 'work_education', image: '/images/work-education.jpg', alt: 'Students in green school uniforms gathered outside their school with visitors' },
  { section: 'work_housing', image: '/images/work-housing.jpg', alt: 'A repaired home on stilts with a new blue wall, porch and water tank' },
  { section: 'work_water', image: '/images/work-water.jpg', alt: 'Children and adults standing in front of a large new rainwater tank' },
  { section: 'work_jobs', image: '/images/work-jobs.jpg', alt: 'A local work crew in front of a new bathroom and water tank they built' },
];

// Renders the About page with the given text. Used for the public page (published text) and by
// controllers/cms.controller.js for staff previews (a draft's text plus `preview` for the banner).
function renderAbout(req, res, { content, preview = null }) {
  res.render('public/about/index', {
    title: 'About | Solomon Rise & Care Association',
    description: 'Meet the founders and team of Solomon Rise and Care Association, a charitable trust in Honiara helping Solomon Islands families with education, safe homes and clean water.',
    content,
    preview,
    work: WORK.map((w) => ({ ...w, title: content[w.section].title, body: content[w.section].body })),
    values: [1, 2, 3, 4, 5].map((n) => ({ name: content.values[`v${n}_name`], body: content.values[`v${n}_body`] })),
  });
}

// GET /about
async function showAbout(req, res) {
  renderAbout(req, res, { content: await getPublishedPage('about') });
}

module.exports = { showAbout, renderAbout };
