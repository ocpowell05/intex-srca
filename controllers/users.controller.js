/**
 * FILE: controllers/users.controller.js — Team accounts (admin only)
 *
 * FUNCTIONS: list, showNew, create
 *
 * FLOW for adding a teammate:
 *   1. An admin enters the person's name, email and role (staff or admin).
 *   2. The server makes a random temporary password, stores only its bcrypt hash, marks the account
 *      must_change_password, and shows the password ONCE on the next page (rendered, not
 *      redirected, so it is never kept in the session or anywhere else).
 *   3. The admin gives it to the teammate privately. On first sign-in the teammate enrolls MFA,
 *      then must choose their own password (controllers/account.controller.js).
 *
 * MODELS: user.model.js   SERVICES: password.service.js
 * VIEWS: views/admin/users/list.ejs, new.ejs, created.ejs
 */

const User = require('../models/user.model');
const passwords = require('../services/password.service');

const ROLES = [
  { value: 'staff', label: 'Staff: CRM, content drafts, consent records, field data' },
  { value: 'admin', label: 'Admin: everything staff can do, plus publish, delete, export and team accounts' },
];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const crumbs = (...more) => [{ label: 'Team accounts', href: '/admin/users' }, ...more];
const page = (title) => `${title} | SRCA staff workspace`;

// GET /admin/users
async function list(req, res) {
  res.render('admin/users/list', {
    title: page('Team accounts'),
    activeNav: 'users',
    breadcrumbs: crumbs(),
    users: await User.getAll(),
  });
}

function renderNew(res, { values = {}, errors = {} } = {}) {
  res.render('admin/users/new', {
    title: page('Add a team member'),
    activeNav: 'users',
    breadcrumbs: crumbs({ label: 'Add a team member' }),
    roles: ROLES,
    values: { name: '', email: '', role: 'staff', ...values },
    errors,
  });
}

// GET /admin/users/new
function showNew(req, res) {
  renderNew(res);
}

// POST /admin/users
async function create(req, res) {
  const values = {
    name: String(req.body.name || '').trim().slice(0, 200),
    email: String(req.body.email || '').trim().toLowerCase().slice(0, 254),
    role: String(req.body.role || ''),
  };
  const errors = {};
  if (!values.name) errors.name = 'Enter their name.';
  if (!EMAIL_PATTERN.test(values.email)) errors.email = 'Enter a valid email address.';
  if (!ROLES.some((r) => r.value === values.role)) errors.role = 'Choose staff or admin.';
  if (!errors.email && (await User.findByEmail(values.email))) {
    errors.email = 'There is already an account with this email.';
  }
  if (Object.keys(errors).length) return renderNew(res.status(400), { values, errors });

  const temporaryPassword = passwords.newTemporaryPassword();
  let account;
  try {
    account = await User.create({
      ...values,
      password_hash: await passwords.hash(temporaryPassword),
      must_change_password: true,
    });
  } catch (err) {
    if (err.code !== '23505') throw err; // unique_violation: someone added the same email just now
    return renderNew(res.status(400), { values, errors: { email: 'There is already an account with this email.' } });
  }
  console.log(`Admin user ${req.session.user.id} created ${account.role} account ${account.id}`);

  res.set('Cache-Control', 'no-store');
  res.render('admin/users/created', {
    title: page('Account created'),
    activeNav: 'users',
    breadcrumbs: crumbs({ label: 'Account created' }),
    account,
    temporaryPassword,
  });
}

module.exports = { list, showNew, create };
