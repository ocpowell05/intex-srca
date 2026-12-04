/**
 * FILE: index.js — Application entry point
 *
 * PURPOSE:
 *   - Create the Express app, load .env, configure EJS (views/) and static files (public/)
 *   - Security headers (helmet) and cross-site request protection (middleware/sameOrigin.js)
 *   - Configure express-session (config/session.js; Postgres-backed), expose the logged-in
 *     user to views (middleware/auth.js attachUser) and one-time messages (middleware/flash.js)
 *   - Parse form bodies. JSON is parsed only on the sync API route that needs it (routes/api/sync.routes.js)
 *   - Mount every page router (routes/*.routes.js) and the sync API (routes/api/sync.routes.js)
 *   - Register services/staleInquiry.job.js to run on a schedule (Page 5)
 *   - 404 / 500 handlers → views/errors/
 *
 * ROLES (enforced by middleware/auth.js). Only SRCA staff have accounts; the public never logs in.
 *   public  → Pages 2–4 (browse, stories, transparency, inquiry form). The university project board is planned.
 *   viewer  → read-only access to the staff pages
 *   editor  → create and edit records (CRM, site content incl. publishing, consent, field entries)
 *   admin   → Everything, plus delete and CSV export
 *
 * ROUTE MOUNT MAP: (the sidebar pages below are mounted from config/staffMenu.js)
 *   /                 routes/home.routes.js       Page 2
 *   /login, /logout   routes/auth.routes.js       Page 1
 *   /about            routes/about.routes.js      About
 *   /privacy          routes/privacy.routes.js    Privacy policy
 *   /transparency     routes/info.routes.js       Page 3
 *   /get-involved     routes/involved.routes.js   Page 4
 *   /admin/crm        routes/crm.routes.js        Page 5
 *   /admin/team       routes/team.routes.js       Team access (admin)
 *   /account          routes/account.routes.js    Own password (any staff)
 *   /admin/projects   routes/projects.routes.js   Project management (field reports + photos)
 *   /admin/content    routes/cms.routes.js        Page 6
 *   /admin/consent    routes/consent.routes.js    Page 7
 *   /admin/updates    routes/updates.routes.js    Donor updates (AI drafts from approved field data)
 *   /field            routes/field.routes.js      Page 8
 *   /staff/review     routes/review.routes.js     Page 9
 *   /staff/guide      routes/guide.routes.js      Getting started guide + CRM tour (any staff)
 *   /staff/results    routes/results.routes.js    Page 10
 *   /api/sync         routes/api/sync.routes.js   Page 8 → 9
 */

require('dotenv').config({ quiet: true });
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const { asset, cacheHeaders } = require('./config/assets');
const { sameOrigin } = require('./middleware/sameOrigin');
const { flash } = require('./middleware/flash');
const { attachUser } = require('./middleware/auth');
const { mountStaffPages } = require('./config/staffMenu');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');

// AWS load balancers sit in front of the app; trust one proxy hop so req.ip is the visitor's IP
// (rate limiting depends on it) and secure session cookies work over the ALB's HTTPS.
app.set('trust proxy', 1);

// Security headers. The Content-Security-Policy lists every outside source the pages use:
// Leaflet (unpkg), Google Fonts, and OpenStreetMap tiles for the project map. Add a source here
// when a page starts using a new one, or the browser will block it.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://unpkg.com'],
      // 'unsafe-inline' only covers style="" attributes (progress bar widths), not scripts.
      styleSrc: ["'self'", "'unsafe-inline'", 'https://unpkg.com', 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://*.tile.openstreetmap.org', 'https://tile.openstreetmap.org', 'https://unpkg.com'],
      connectSrc: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      // Only upgrade sub-requests to HTTPS in production; local development runs on plain HTTP.
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
    },
  },
  // Send the full URL as Referer within the site (middleware/sameOrigin.js falls back to it when a
  // browser omits Origin), and only the origin to other sites.
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));

// Faster pages: gzip text, cache files in the browser, version-tag CSS/JS links (config/assets.js).
app.use(compression());
app.use(cacheHeaders);
app.locals.asset = asset;
app.use(express.static(path.join(__dirname, 'public'), { cacheControl: false }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use(sameOrigin);

app.use(require('./config/session'));
app.use(attachUser);
app.use(flash);

// Lets the nav highlight the current page (views/partials/publicNav.ejs).
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  next();
});

// Public pages and login (see ROUTE MOUNT MAP above). Staff pages are mounted further down.
app.use('/', require('./routes/home.routes'));
app.use('/about', require('./routes/about.routes'));
app.use('/privacy', require('./routes/privacy.routes'));
app.use('/transparency', require('./routes/info.routes'));
app.use('/get-involved', require('./routes/involved.routes'));
app.use('/', require('./routes/auth.routes'));

// Staff pages hold private contact details: never let the browser or a proxy cache them.
app.use(['/admin', '/staff', '/field', '/account', '/api'], (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
// Staff pages in the menu are mounted from config/staffMenu.js, which also draws the menu, so a menu
// link only appears once its page exists. Add new staff menu pages there, not here.
app.locals.staffMenu = mountStaffPages(app);
// Staff pages that aren't in the sidebar menu:
app.use('/account', require('./routes/account.routes'));
app.use('/api/sync', require('./routes/api/sync.routes'));
app.use('/staff/guide', require('./routes/guide.routes'));

// No route matched.
app.use((req, res) => {
  res.status(404).render('errors/404', { title: 'Page not found | Solomon Rise & Care Association' });
});

// Anything thrown (or passed to next(err)) in a route ends up here. Express 5 also catches
// rejected promises from async handlers. Visitors never see the stack trace; the logs do.
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (res.headersSent) return next(err);
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  // Visitor mistakes (4xx, e.g. a form over the size limit) get one log line; real bugs get the stack.
  if (status === 500) console.error(`Error on ${req.method} ${req.originalUrl}:`, err);
  else console.warn(`${status} on ${req.method} ${req.originalUrl}: ${err.message}`);
  if (status === 404) return res.status(404).render('errors/404', { title: 'Page not found | Solomon Rise & Care Association' });
  if (status === 403) return res.status(403).render('errors/403', { title: 'Access denied | Solomon Rise & Care Association' });
  // 4xx from body parsing (e.g. a form over the size limit) shows the generic error page with its status.
  res.status(status).render('errors/500', { title: 'Something went wrong | Solomon Rise & Care Association' });
});

// Flags inquiries with no staff response after 5 business days and emails a reminder (Page 5).
require('./services/staleInquiry.job').start();

const PORT = process.env.PORT || 3000;
app.listen(PORT, (err) => {
  if (err) throw err; // e.g. EADDRINUSE: another process already has this port
  console.log(`SRCA running at http://localhost:${PORT}`);
});
