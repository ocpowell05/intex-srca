/**
 * FILE: middleware/sameOrigin.js — Cross-site request (CSRF) protection
 *
 * PURPOSE: Reject POST/PUT/PATCH/DELETE requests that come from another website. Browsers send an
 *          Origin header (or at least a Referer) with form posts and fetch calls; if it names a
 *          different host than ours, the request didn't come from one of our pages.
 *          Together with the session cookie's SameSite=Lax this blocks forged logins, CRM edits and
 *          form posts, without needing a session (and a database row) for every public visitor.
 * USED BY: index.js (applied to every route)
 */

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

function sameOrigin(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const source = req.get('origin') || req.get('referer');
  // No Origin or Referer at all: not a normal browser form post (e.g. curl). Allow it, since a
  // cross-site attack needs a browser, and browsers always send one of the two on POST.
  if (!source) return next();

  if (source !== 'null' && hostOf(source) === req.get('host')) return next();

  res.status(403).render('errors/403', { title: 'Request blocked | Solomon Rise & Care Association' });
}

module.exports = { sameOrigin };
