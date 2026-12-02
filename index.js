/**
 * FILE: index.js — Application entry point
 *
 * PURPOSE:
 *   - Create the Express app, load .env, configure EJS (views/) and static files (public/)
 *   - Configure express-session (config/session.js; Postgres-backed) and expose the logged-in
 *     user to views (middleware/auth.js attachUser)
 *   - Parse form bodies. JSON parsing (express.json) gets added with /api/sync for the offline field app
 *   - Mount every page router (routes/*.routes.js) and the sync API (routes/api/sync.routes.js)
 *   - Register services/staleInquiry.job.js to run on a schedule (Page 5)
 *   - 404 / 500 handlers → views/errors/
 *
 * ROLES (enforced by middleware/auth.js):
 *   public  → Pages 1–4
 *   user    → Pages 1–4 + /my-applications (university teams)
 *   staff   → Pages 8, 9, 10 + LIMITED access to 5, 6, 7
 *   admin   → Everything (admin also acts as "editor" for publishing on Page 6)
 *
 * ROUTE MOUNT MAP:
 *   /                 routes/home.routes.js       Page 2
 *   /login, /logout   routes/auth.routes.js       Page 1
 *   /about            routes/about.routes.js      About
 *   /transparency     routes/info.routes.js       Page 3
 *   /get-involved     routes/involved.routes.js   Page 4
 *   /my-applications  routes/account.routes.js    Page 4 (user role)
 *   /admin/crm        routes/crm.routes.js        Page 5
 *   /admin/content    routes/cms.routes.js        Page 6
 *   /admin/consent    routes/consent.routes.js    Page 7
 *   /field            routes/field.routes.js      Page 8
 *   /staff/review     routes/review.routes.js     Page 9
 *   /staff/results    routes/results.routes.js    Page 10
 *   /api/sync         routes/api/sync.routes.js   Page 8 → 9
 */

require('dotenv').config({ quiet: true });
const path = require('path');
const express = require('express');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));

// AWS load balancers sit in front of the app; trust one proxy hop so req.ip is the visitor's IP
// (rate limiting depends on it) and secure session cookies work over the ALB's HTTPS.
app.set('trust proxy', 1);

app.use(require('./config/session'));
app.use(require('./middleware/auth').attachUser);

// Lets the nav highlight the current page (views/partials/publicNav.ejs).
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  next();
});

// Cookie banner: expose the visitor's choice to views and save it.
const { readCookieConsent, saveCookieConsent } = require('./middleware/cookieConsent');
app.use(readCookieConsent);
app.post('/cookie-consent', saveCookieConsent);

// Other routers are mounted here as their pages get built (see ROUTE MOUNT MAP above).
app.use('/', require('./routes/home.routes'));
app.use('/about', require('./routes/about.routes'));
app.use('/transparency', require('./routes/info.routes'));
app.use('/get-involved', require('./routes/involved.routes'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, (err) => {
  if (err) throw err; // e.g. EADDRINUSE: another process already has this port
  console.log(`SRCA running at http://localhost:${PORT}`);
});
