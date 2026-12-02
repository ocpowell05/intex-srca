/**
 * FILE: middleware/flash.js — One-time messages after a redirect
 *
 * PURPOSE: After a successful POST, controllers redirect (303) and show a message on the next page:
 *            req.flash('success', 'Contact saved.');
 *            res.redirect(303, '/admin/crm/42');
 *          The message is kept in the session, shown once by views/partials/flash.ejs
 *          (res.locals.flash), then removed.
 *
 * Needs a session, so use it on logged-in pages (Pages 1, 5–10). Public pages without a login
 * re-render with their own message instead (see controllers/involved.controller.js), so anonymous
 * visitors never get a session row.
 * USED BY: index.js (applied to every route)
 */

function flash(req, res, next) {
  res.locals.flash = req.session?.flash || null;
  if (req.session?.flash) delete req.session.flash;

  req.flash = (type, message) => {
    req.session.flash = [].concat(req.session.flash || [], { type, message });
  };
  next();
}

module.exports = { flash };
