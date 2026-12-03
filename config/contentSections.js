/**
 * FILE: config/contentSections.js — What staff can edit on each public page (Page 6)
 *
 * PURPOSE: The fixed list of editable text on each page. Staff change the words, never the layout:
 *          each page has set sections, each section has set fields, and every field has a length limit.
 *          There is no way to add a section, a field or a page from the browser.
 *
 * STORAGE: one content_items row per page (entity_type 'page', slug = the page key, e.g. 'home').
 *          Every save adds a content_versions row whose body is { section: { field: 'text' } }.
 *          db/seeds/08_site_content.js creates version 1 from the defaults below.
 *
 * DEFAULTS: the text the page showed before it became editable. Public pages fall back to them when
 *           the database is unavailable or a field is missing (e.g. a field added after a version was
 *           saved), so a page always has something to show.
 *
 * FIELD TYPES (both plain text; whitespace and line breaks collapse to single spaces, and views print
 *              them with <%= %>, so typed HTML shows as text):
 *   line   one-line input
 *   text   a few sentences, shown as one paragraph (textarea in the form)
 *
 * ADDING A FIELD: add it here with a default, use content.<section>.<field> in the view.
 * ADDING A PAGE: add it here, then give controllers/cms.controller.js a preview renderer for it.
 *
 * USED BY: services/versioning.service.js, controllers/cms.controller.js, the public controllers,
 *          db/seeds/08_site_content.js
 */

const PAGES = {
  home: {
    label: 'Home page',
    path: '/',
    summary: 'The first page visitors see: the top banner, who we are, and the headings above projects and stories.',
    sections: [
      {
        key: 'hero',
        label: 'Top banner',
        hint: 'The text over the photo at the very top of the page. The two buttons stay the same.',
        fields: [
          { key: 'eyebrow', label: 'Tagline', type: 'line', maxLength: 60, default: 'Rising Together, Caring Forever' },
          { key: 'title', label: 'Main heading', type: 'line', maxLength: 120, default: 'Helping Solomon Islands families rise, one family at a time.' },
          { key: 'lead', label: 'Introduction', type: 'text', maxLength: 400, rows: 3, default: 'We bridge the gap between need and opportunity with education support, safe homes, clean water and humanitarian aid, so families can live with dignity, faith and self-reliance.' },
        ],
      },
      {
        key: 'about',
        label: 'Who we are',
        hint: 'Shown just below the banner, above the three pillar cards.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Who we are' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 120, default: 'Rooted in faith, focused on what lasts.' },
          { key: 'body', label: 'Paragraph', type: 'text', maxLength: 1000, rows: 6, default: 'Solomon Rise and Care Association is a registered charitable trust based in Honiara. We work alongside local congregations of The Church of Jesus Christ of Latter-day Saints, whose leaders and volunteers help us find the families most in need. Most of the families we serve are Church members, and we also help neighbors in the wider community when local Church leaders ask us to. Our faith guides the work, and we aim for lasting change, one family at a time.' },
        ],
      },
      {
        key: 'projects',
        label: 'Projects heading',
        hint: 'The heading above the map. The projects themselves are managed separately.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Our projects' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'Across the islands' },
        ],
      },
      {
        key: 'stories',
        label: 'Stories heading',
        hint: 'The heading above the stories. The stories themselves are managed separately.',
        fields: [
          { key: 'eyebrow', label: 'Small heading', type: 'line', maxLength: 40, default: 'Stories' },
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'Families and workers, in their own words' },
          { key: 'empty', label: 'Message when there are no stories yet', type: 'text', maxLength: 200, rows: 2, default: 'Stories from the families and workers we serve will be shared here soon.' },
        ],
      },
      {
        key: 'cta',
        label: 'Closing invitation',
        hint: 'The box near the bottom of the page. The "Get Involved" button stays the same.',
        fields: [
          { key: 'title', label: 'Heading', type: 'line', maxLength: 100, default: 'Your support goes further here.' },
          { key: 'body', label: 'Paragraph', type: 'text', maxLength: 300, rows: 3, default: "Give, volunteer, partner or sponsor a project. Tell us how you'd like to help and our team will reach out." },
        ],
      },
    ],
  },
};

const pageKeys = Object.keys(PAGES);
const getPage = (key) => (Object.hasOwn(PAGES, key) ? PAGES[key] : null);

// Form input name for a field: "hero__title" (the body parser doesn't build nested objects).
const inputName = (section, field) => `${section.key}__${field.key}`;

// Plain text only: drop control characters, collapse all whitespace (line breaks included) to one space.
function cleanText(value) {
  return (typeof value === 'string' ? value : '')
    .normalize('NFC')
    .replace(/[\u0000-\u001F\u007F]/g, ' ') // eslint-disable-line no-control-regex
    .replace(/\s+/g, ' ')
    .trim();
}

// Length as people count it (an emoji or accented letter is one character).
const charCount = (s) => [...s].length;

// The page's default body: { section: { field: default } }.
function defaultBody(pageKey) {
  return Object.fromEntries(getPage(pageKey).sections.map((s) => [
    s.key, Object.fromEntries(s.fields.map((f) => [f.key, f.default])),
  ]));
}

// A stored body reduced to the current fields, with defaults for anything missing or empty.
// Unknown sections/fields in old versions are dropped, so a view only ever sees known keys.
function withDefaults(pageKey, body) {
  const src = body && typeof body === 'object' ? body : {};
  return Object.fromEntries(getPage(pageKey).sections.map((s) => [
    s.key, Object.fromEntries(s.fields.map((f) => {
      const v = src[s.key]?.[f.key];
      return [f.key, typeof v === 'string' && v.trim() ? v : f.default];
    })),
  ]));
}

// Reads a submitted form into { values (body shape), errors { inputName: message } }.
function readForm(pageKey, formBody) {
  const values = {};
  const errors = {};
  for (const s of getPage(pageKey).sections) {
    values[s.key] = {};
    for (const f of s.fields) {
      const name = inputName(s, f);
      const text = cleanText(formBody?.[name]);
      values[s.key][f.key] = text;
      if (!text) errors[name] = 'This can’t be empty.';
      else if (charCount(text) > f.maxLength) errors[name] = `Keep this to ${f.maxLength} characters or fewer (it’s ${charCount(text)} now).`;
    }
  }
  return { values, errors };
}

// Labels of the fields that differ between two bodies, e.g. ['Top banner: Main heading'].
function changedFields(pageKey, before, after) {
  const a = withDefaults(pageKey, before);
  const b = withDefaults(pageKey, after);
  const out = [];
  for (const s of getPage(pageKey).sections) {
    for (const f of s.fields) if (a[s.key][f.key] !== b[s.key][f.key]) out.push(`${s.label}: ${f.label}`);
  }
  return out;
}

module.exports = {
  PAGES, pageKeys, getPage, inputName, cleanText, defaultBody, withDefaults, readForm, changedFields,
};
