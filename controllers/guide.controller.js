/**
 * FILE: controllers/guide.controller.js — Staff tutorial: Getting started guide + CRM tour
 *
 * FUNCTIONS:
 *   showGuide     GET  /staff/guide       the written guide (role-aware; works without JavaScript)
 *   finishGuide   POST /staff/guide/done  marks the tutorial finished or dismissed, which hides the
 *                                         "New here?" banner (views/partials/adminTopbar.ejs). The tour
 *                                         (public/js/tour.js) posts here with Accept: application/json.
 * MODELS: user (users.tutorial_done_at)
 * VIEWS: views/staff/guide/index.ejs
 */

const User = require('../models/user.model');
const { CONTACT_STATUSES, STALE_AFTER_BUSINESS_DAYS } = require('../config/constants');

// Only send people back to a page on this site's staff workspace.
const STAFF_PATH = /^\/(admin|staff|account)(\/|$)/;

function showGuide(req, res) {
  res.render('staff/guide/index', {
    title: 'Getting started | Solomon Rise & Care Association',
    activeNav: 'guide',
    breadcrumbs: [{ label: 'Getting started' }],
    statuses: CONTACT_STATUSES,
    staleDays: STALE_AFTER_BUSINESS_DAYS,
  });
}

async function finishGuide(req, res) {
  if (!req.session.user.tutorialDone) {
    await User.update(req.session.user.id, { tutorial_done_at: new Date() });
    req.session.user.tutorialDone = true;
  }
  if (req.accepts(['html', 'json']) === 'json') return res.json({ ok: true });
  const returnTo = req.body && req.body.return_to;
  const back = typeof returnTo === 'string' && STAFF_PATH.test(returnTo) && !returnTo.includes('//') ? returnTo : '/staff/guide';
  res.redirect(303, back);
}

module.exports = { showGuide, finishGuide };
