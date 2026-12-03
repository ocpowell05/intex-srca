/**
 * FILE: routes/users.routes.js — Team accounts (staff and admin logins)
 * ACCESS: admin only
 *
 * ROUTES:
 *   GET  /admin/users      → list of accounts (name, email, role, MFA status, last sign-in)
 *   GET  /admin/users/new  → form: name, email, role
 *   POST /admin/users      → create the account, show its temporary password once
 *
 * HANDLER: controllers/users.controller.js
 * MIDDLEWARE: middleware/auth.js requireRole('admin')
 */

const express = require('express');
const users = require('../controllers/users.controller');
const { requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireRole('admin'));
router.get('/', users.list);
router.get('/new', users.showNew);
router.post('/', users.create);

module.exports = router;
