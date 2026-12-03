/**
 * FILE: middleware/spamGuard.js — Spam protection for public forms
 *
 * PURPOSE: Reject bot submissions (hidden honeypot field, minimum time-to-submit check,
 *          optional CAPTCHA) before they reach the CRM.
 * USED BY: routes/involved.routes.js (Page 4 inquiry form + university applications)
 * SUPPORTS: Page 5 Lite CRM — keeps spam out of contact/inquiry records
 */

const MIN_SECONDS_TO_SUBMIT = 3;

/**
 * Forms using this must include:
 *   <input type="text" name="website" ...>  hidden from people (honeypot; bots fill it)
 *   <input type="hidden" name="form_started" value="<ms timestamp when the form was rendered>">
 *
 * Sets two flags for the handler:
 *   req.isSpam            the honeypot was filled. People never see that field, so this is a bot:
 *                         act as if the submission succeeded without saving anything, so bots get
 *                         no signal to adapt to.
 *   req.submittedTooFast  sent within MIN_SECONDS_TO_SUBMIT of the form loading, or without a valid
 *                         form_started. Usually a bot, but a person using autofill (or an old copy of
 *                         the page) can do this too, so never drop it silently: show the form again
 *                         with their details kept and a fresh form_started, and ask them to send it again.
 */
function spamGuard(req, res, next) {
  const honeypot = String(req.body.website || '').trim();
  const started = Number(req.body.form_started);
  req.isSpam = honeypot !== '';
  req.submittedTooFast = !req.isSpam && (!Number.isFinite(started) || Date.now() - started < MIN_SECONDS_TO_SUBMIT * 1000);
  next();
}

module.exports = { spamGuard };
