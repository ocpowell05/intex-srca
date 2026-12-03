/**
 * FILE: middleware/devFieldUser.js — Local-only sign-in stand-in for the field app and sync API
 *
 * PURPOSE: Lets a developer test /field and /api/sync on their own machine without the real
 *          login + MFA. Set FIELD_DEV_USER in .env to the EMAIL of an editor/admin in your local
 *          database (e.g. one created by db/seeds/02_demo_crm.js). Entries are then recorded as that user.
 *          Does nothing in production (NODE_ENV=production) or when FIELD_DEV_USER is unset, and never
 *          replaces a real session.
 * USED BY: routes/field.routes.js, routes/api/sync.routes.js
 */

const db = require('../config/db');

async function devFieldUser(req, res, next) {
  const email = process.env.FIELD_DEV_USER;
  if (process.env.NODE_ENV === 'production' || !email || req.session?.user) return next();
  const user = await db('users').where({ email: email.trim().toLowerCase() }).first('id', 'name', 'email', 'role');
  if (user && ['admin', 'editor'].includes(user.role)) {
    req.session.user = { id: user.id, name: user.name, email: user.email, role: user.role, devStandIn: true };
  }
  next();
}

module.exports = { devFieldUser };
