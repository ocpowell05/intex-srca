/**
 * FILE: routes/account.routes.js — The signed-in user's own account
 * ACCESS: any signed-in staff or admin user (including one who still has a temporary password)
 *
 * ROUTES:
 *   GET  /account/password  → change-password form
 *   POST /account/password  → loginLimiter → check current password → save new one
 *
 * HANDLER: controllers/account.controller.js
 */

const express = require('express');
const account = require('../controllers/account.controller');
const { requireSignedIn } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimit');

const router = express.Router();

router.use(requireSignedIn, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.get('/password', account.showPassword);
router.post('/password', loginLimiter, account.changePassword);

module.exports = router;
