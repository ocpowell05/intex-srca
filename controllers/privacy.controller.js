/**
 * FILE: controllers/privacy.controller.js — Privacy policy
 *
 * FUNCTIONS: showPrivacy
 * VIEWS: views/public/privacy.ejs
 *
 * The policy text lives in the view. Update LAST_UPDATED whenever it changes.
 */

const LAST_UPDATED = 'December 2, 2026';

// GET /privacy
function showPrivacy(req, res) {
  res.render('public/privacy', {
    title: 'Privacy Policy | Solomon Rise & Care Association',
    description: 'How Solomon Rise and Care Association collects, uses and protects your information, and the cookies this site uses.',
    lastUpdated: LAST_UPDATED,
  });
}

module.exports = { showPrivacy };
