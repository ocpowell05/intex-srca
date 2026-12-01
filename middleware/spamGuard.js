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
 * Suspected bots get req.isSpam = true. The handler should then act as if the submission
 * succeeded without saving anything, so bots get no signal to adapt to.
 */
function spamGuard(req, res, next) {
  const honeypot = (req.body.website || '').trim();
  const started = Number(req.body.form_started);
  const tooFast = !Number.isFinite(started) || Date.now() - started < MIN_SECONDS_TO_SUBMIT * 1000;
  req.isSpam = honeypot !== '' || tooFast;
  next();
}

module.exports = { spamGuard };
