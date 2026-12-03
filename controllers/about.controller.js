/**
 * FILE: controllers/about.controller.js — About SRCA
 *
 * FUNCTIONS: showAbout, renderAbout (also used for Page 6 previews)
 * VIEWS: views/public/about/index.ejs
 *
 * Page text and photos are the PUBLISHED version from Site content (Page 6; fields in config/contentSections.js
 * under 'about'), falling back to the original text without a database. An uploaded photo is shown only while
 * its consent is valid (services/pagePhotos.service.js); otherwise its place shows the original photo.
 * The layout stays fixed here.
 */

const { getPublishedPage } = require('../services/versioning.service');
const { withPhotos } = require('../services/pagePhotos.service');

// The four "What we do" cards, in order: each card's photo and text come from the content section named here.
const WORK = ['work_education', 'work_housing', 'work_water', 'work_jobs'];

// Renders the About page with the given content. Used for the public page (published version) and by
// controllers/cms.controller.js for staff previews (a draft plus `preview` for the banner).
async function renderAbout(req, res, { content, preview = null }) {
  const page = await withPhotos('about', content, { preview: Boolean(preview) });
  res.render('public/about/index', {
    title: 'About | Solomon Rise & Care Association',
    description: 'Meet the founders and team of Solomon Rise and Care Association, a registered charitable trust in Honiara helping Solomon Islands families with education, safe homes and clean water.',
    content: page,
    preview,
    work: WORK.map((section) => ({ photo: page[section].photo, title: page[section].title, body: page[section].body })),
    values: [1, 2, 3, 4, 5].map((n) => ({ name: content.values[`v${n}_name`], body: content.values[`v${n}_body`] })),
  });
}

// GET /about
async function showAbout(req, res) {
  await renderAbout(req, res, { content: await getPublishedPage('about') });
}

module.exports = { showAbout, renderAbout };
