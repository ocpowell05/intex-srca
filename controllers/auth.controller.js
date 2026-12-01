/**
 * FILE: controllers/auth.controller.js — PAGE 1: Login
 *
 * FUNCTIONS TO BUILD: showLogin, login, logout
 *   - Verify email + hashed password (models/user.model.js)
 *   - Store { id, name, email, role } in req.session.user
 *   - Redirect by role (user → /my-applications, staff → /field or /staff/review, admin → /admin/crm)
 *   - Login is optional: the public can browse Pages 2–4 without logging in
 *
 * MODELS: user.model.js
 * VIEWS: views/public/login.ejs
 */
