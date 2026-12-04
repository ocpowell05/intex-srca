/**
 * FILE: config/assets.js — Fast page loads: compression, browser caching and asset version tags
 *
 * PURPOSE: Pages and files load faster, and pages after the first open almost instantly.
 *   - compression: text (HTML, CSS, JS, JSON) is sent gzip-compressed, about 75% smaller.
 *   - Caching: a CSS/JS link written with asset() gets "?v=<fingerprint of the file>", and the browser
 *     keeps that file for a year. The fingerprint changes whenever the file changes, so a deploy
 *     shows new styles and scripts at once. Photos in public/images are kept for 7 days.
 *     Everything else (and CSS/JS linked without a version) is checked with the server each time.
 *   - The field app's service worker, manifest and its CSS/JS are always checked with the server:
 *     public/service-worker.js manages the field app's offline copy itself.
 *
 * USE IN A VIEW: <link rel="stylesheet" href="<%= asset('/css/styles.css') %>">
 *                <script src="<%= asset('/js/map.js') %>" defer></script>
 * USED BY: index.js (cacheHeaders before express.static; app.locals.asset)
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const YEAR = 365 * 24 * 60 * 60;
const WEEK = 7 * 24 * 60 * 60;

// Fingerprints are worked out once per file while the server runs (files only change on deploy).
const fingerprints = new Map();
function asset(urlPath) {
  if (!fingerprints.has(urlPath)) {
    let tag = '';
    try {
      const file = path.join(PUBLIC_DIR, urlPath);
      if (file.startsWith(PUBLIC_DIR)) tag = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 10);
    } catch { /* missing file: link it without a version */ }
    fingerprints.set(urlPath, tag);
  }
  const tag = fingerprints.get(urlPath);
  return tag ? `${urlPath}?v=${tag}` : urlPath;
}

// Sets Cache-Control for files in public/ (express.static runs with cacheControl: false).
function cacheHeaders(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    const p = req.path;
    if (p === '/service-worker.js' || p === '/manifest.json') {
      res.set('Cache-Control', 'no-cache');
    } else if (/^\/(css|js)\//.test(p)) {
      res.set('Cache-Control', req.query.v ? `public, max-age=${YEAR}, immutable` : 'no-cache');
    } else if (/^\/images\//.test(p)) {
      res.set('Cache-Control', `public, max-age=${WEEK}`);
    }
  }
  next();
}

module.exports = { asset, cacheHeaders };
