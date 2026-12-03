/**
 * FILE: middleware/auth.js — Authentication & role checks
 *
 * PURPOSE:
 *   - requireLogin: redirect to /login (Page 1) if no req.session.user
 *   - requireRole(...roles): 403 unless the session user's role is in the list
 *   - attachUser: expose the session user (res.locals.user) and what they may do (res.locals.can)
 *     to all EJS views, for nav menus and hiding buttons
 *   - signIn / signOut: start or end a logged-in session (used by controllers/auth.controller.js)
 *   - Accounts with a temporary password (users.must_change_password) are sent to /account/password
 *     by requireLogin / requireRole until they set their own, so no staff page opens before that.
 *
 * ROLES (config/constants.js ROLES; res.locals.roleInfo has the current user's label): 'admin' | 'editor' | 'viewer'. The public never logs in.
 *   viewer  read-only everywhere
 *   editor  create and edit records, edit and publish site content
 *   admin   everything, plus delete, CSV export
 *
 * Shortcuts for routes:
 *   ANY_STAFF = requireRole('admin', 'editor', 'viewer')   whole staff router
 *   CAN_EDIT  = requireRole('admin', 'editor')             create / change records, publish site content
 *   ADMIN     = requireRole('admin')                       delete, export
 *
 * USAGE:  router.use(ANY_STAFF);
 *         router.post('/:id/notes', CAN_EDIT, c.addNote);
 *         router.post('/:id/delete', ADMIN, c.removeContact);
 *   Also hide the matching buttons in views with can.edit / can.admin. The route check is what enforces it.
 *
 * COMMUNICATES WITH: routes/*.routes.js (applied per route), Page 1 (redirect target)
 */

const { ROLES } = require('../config/constants');

function attachUser(req, res, next) {
  const user = req.session?.user || null;
  res.locals.user = user;
  res.locals.roleInfo = ROLES.find((r) => r.value === user?.role) || null;
  res.locals.can = {
    view: Boolean(user),
    edit: user?.role === 'admin' || user?.role === 'editor',
    admin: user?.role === 'admin',
  };
  next();
}

// Where someone with a temporary password (set by an admin on the Team access page) must go first.
const SET_PASSWORD_PATH = '/account/password';

// True if it sent them to set their own password instead of letting the request through.
function redirectIfPasswordChangeNeeded(req, res) {
  if (!req.session?.user?.mustChangePassword || req.originalUrl.split('?')[0] === SET_PASSWORD_PATH) return false;
  res.redirect(303, SET_PASSWORD_PATH);
  return true;
}

function requireLogin(req, res, next) {
  if (req.session?.user) {
    if (redirectIfPasswordChangeNeeded(req, res)) return;
    return next();
  }
  if (req.method === 'GET') req.session.returnTo = req.originalUrl;
  res.redirect('/login');
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session?.user) return requireLogin(req, res, next);
    if (redirectIfPasswordChangeNeeded(req, res)) return;
    if (roles.includes(req.session.user.role)) return next();
    res.status(403).render('errors/403', { title: 'Access denied | Solomon Rise & Care Association' });
  };
}

const ANY_STAFF = requireRole('admin', 'editor', 'viewer');
const CAN_EDIT = requireRole('admin', 'editor');
const ADMIN = requireRole('admin');

// Call only after BOTH the password and the MFA code are verified (controllers/auth.controller.js).
// Regenerating the session ID prevents session fixation (an attacker planting a known session ID before login).
function signIn(req, user) {
  const returnTo = req.session.returnTo;
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.user = {
        id: user.id, name: user.name, email: user.email, role: user.role, mustChangePassword: Boolean(user.must_change_password),
        tutorialDone: Boolean(user.tutorial_done_at),
      };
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
  attachUser, requireLogin, requireRole, ANY_STAFF, CAN_EDIT, ADMIN, signIn, signOut, SET_PASSWORD_PATH,
};
