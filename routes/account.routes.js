/**
 * FILE: routes/account.routes.js — A signed-in staff member's own account
 * ACCESS: any signed-in staff member
 *
 * ROUTES:
 *   GET  /account/password  → set (after an admin gave a temporary password) or change your password
 *   POST /account/password
 *
 * HANDLER: controllers/account.controller.js
 * MIDDLEWARE: middleware/auth.js requireLogin (which sends temporary-password accounts here first)
 */

const express = require('express');
const account = require('../controllers/account.controller');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

router.use(requireLogin);

router.get('/password', account.showPasswordForm);
router.post('/password', account.changePassword);

module.exports = router;
