/**
 * FILE: middleware/auth.js — Authentication & role checks
 *
 * PURPOSE:
 *   - requireLogin: redirect to /login (Page 1) if no req.session.user, or to /account/password if
 *     an admin created the account with a temporary password that hasn't been replaced yet
 *   - requireRole(...roles): 403 unless the session user's role is in the list
 *   - attachUser: expose the session user to all EJS views (res.locals.user) for nav menus
 *   - signIn / signOut: start or end a logged-in session (used by controllers/auth.controller.js)
 *
 * ROLES: 'staff' | 'admin'  (admin covers the "editor" role). The public never logs in.
 *
 * ACCESS RULES USED ACROSS ROUTES:
 *   Pages 1–4         public
 *   Page 5 CRM        staff (view, notes, contacts, status, assign) | admin (+ delete, CSV export, rubric config)
 *   Page 6 CMS        staff (create/edit drafts)                    | admin (+ publish, restore versions, delete)
 *   Page 7 Consent    staff (record consent, withdraw items)        | admin (+ delete, override)
 *   Pages 8–10        staff, admin
 *
 * USAGE:  router.use(requireRole('staff', 'admin'));          // whole staff router
 *         router.post('/:id/delete', requireRole('admin'), …); // admin-only action
 *
 * COMMUNICATES WITH: routes/*.routes.js (applied per route), Page 1 (redirect target)
 */

function attachUser(req, res, next) {
  res.locals.user = req.session?.user || null;
  next();
}

const CHANGE_PASSWORD_PATH = '/account/password';

function requireLogin(req, res, next) {
  const user = req.session?.user;
  if (user?.mustChangePassword) return res.redirect(303, CHANGE_PASSWORD_PATH);
  if (user) return next();
  if (req.method === 'GET') req.session.returnTo = req.originalUrl;
  res.redirect('/login');
}

// For the change-password page itself: signed in is enough, even with a temporary password.
function requireSignedIn(req, res, next) {
  if (req.session?.user) return next();
  res.redirect('/login');
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session?.user || req.session.user.mustChangePassword) return requireLogin(req, res, next);
    if (roles.includes(req.session.user.role)) return next();
    res.status(403).render('errors/403');
  };
}

// Call only after BOTH the password and the MFA code are verified. Regenerating the session ID
// prevents session fixation (an attacker planting a known session ID before login).
function signIn(req, user) {
  const returnTo = req.session.returnTo;
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.user = { id: user.id, name: user.name, email: user.email, role: user.role };
      if (user.must_change_password) req.session.user.mustChangePassword = true;
      req.session.save((saveErr) => (saveErr ? reject(saveErr) : resolve(returnTo)));
    });
  });
}

function signOut(req, res) {
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => {
      if (err) return reject(err);
      res.clearCookie('srca.sid');
      resolve();
    });
  });
}

module.exports = {
  attachUser, requireLogin, requireSignedIn, requireRole, signIn, signOut, CHANGE_PASSWORD_PATH,
};
