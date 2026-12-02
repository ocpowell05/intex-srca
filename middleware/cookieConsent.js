/**
 * FILE: middleware/cookieConsent.js — Cookie consent banner
 *
 * PURPOSE:
 *   - readCookieConsent: expose the visitor's choice to every view as res.locals.cookieConsent
 *     ('accepted' | 'essential' | null). views/partials/cookieConsent.ejs shows the banner when null.
 *   - saveCookieConsent: POST /cookie-consent stores the choice for a year.
 *
 * Essential cookies (like the login session) don't need consent. Anything optional added later
 * (analytics, embeds that set cookies) must check res.locals.cookieConsent === 'accepted' first.
 */

const COOKIE_NAME = 'cookie_consent';
const CHOICES = ['accepted', 'essential'];
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

function readCookieConsent(req, res, next) {
  const match = (req.headers.cookie || '').match(/(?:^|;\s*)cookie_consent=([^;]*)/);
  const value = match ? match[1] : null;
  res.locals.cookieConsent = CHOICES.includes(value) ? value : null;
  next();
}

// Send the visitor back to the page they were on, but only within this site (no open redirects).
function safeReturnPath(req) {
  try {
    const referer = new URL(req.get('referer'));
    if (referer.host === req.get('host')) return referer.pathname + referer.search;
  } catch {
    // Missing or malformed Referer: fall through to the home page.
  }
  return '/';
}

function saveCookieConsent(req, res) {
  const choice = req.body.choice;
  if (!CHOICES.includes(choice)) return res.status(400).send('Invalid choice.');

  res.cookie(COOKIE_NAME, choice, {
    maxAge: ONE_YEAR_MS,
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure, // HTTPS on AWS (via trust proxy); plain HTTP locally
  });

  // public/js/cookie-consent.js submits with fetch and just needs a success status.
  if (req.get('x-requested-with') === 'fetch') return res.sendStatus(204);
  res.redirect(303, safeReturnPath(req));
}

module.exports = { readCookieConsent, saveCookieConsent };
