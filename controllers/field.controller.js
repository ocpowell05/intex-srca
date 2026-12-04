/**
 * FILE: controllers/field.controller.js — PAGE 8: Offline Recording
 *
 * FUNCTIONS: showApp, showNewEntry, showQueue, lookups, sessionStatus
 *   - The three pages are shells: the browser fills them from IndexedDB (public/js/field/*),
 *     so they render the same with or without a connection once the service worker caches them.
 *   - lookups: active projects and businesses as JSON so the phone can cache them for offline
 *     dropdowns. `version` changes whenever the lists change, so phones re-download only then.
 *
 * TABLES: projects, businesses (db/ERD.md)
 * VIEWS: views/staff/field/*
 */

const crypto = require('crypto');
const db = require('../config/db');
const { PILLARS } = require('../config/constants');

function pageData(req, extra) {
  return { user: req.fieldUser, pillars: PILLARS, ...extra };
}

function showApp(req, res) {
  res.render('staff/field/index', pageData(req, { title: 'SRCA Field' }));
}

function showNewEntry(req, res) {
  res.render('staff/field/new-entry', pageData(req, { title: 'New entry · SRCA Field', back: { href: '/field', label: 'Home' } }));
}

function showQueue(req, res) {
  res.render('staff/field/queue', pageData(req, { title: 'Sync · SRCA Field', back: { href: '/field', label: 'Home' } }));
}

async function lookups(req, res) {
  const [projects, businesses] = await Promise.all([
    db('projects').select('id', 'name', 'pillar_key', 'province').where({ status: 'active' }).orderBy('name'),
    db('businesses').select('id', 'name', 'pillar_key', 'province').where({ active: true }).orderBy('name'),
  ]);
  const version = crypto.createHash('sha1').update(JSON.stringify([projects, businesses])).digest('hex').slice(0, 12);
  res.set('Cache-Control', 'no-store');
  res.json({
    version,
    pillars: PILLARS.map(({ key, short }) => ({ key, label: short })),
    projects,
    businesses,
  });
}

// Public: tells the app whether this phone's session can send entries. Reveals only the signed-in
// person's own name, to them.
function sessionStatus(req, res) {
  const user = req.session?.user;
  const signedIn = Boolean(user) && !user.mustChangePassword;
  res.set('Cache-Control', 'no-store');
  res.json({
    signedIn,
    canRecord: signedIn && ['admin', 'editor'].includes(user.role),
    name: signedIn ? user.name : null,
  });
}

module.exports = { showApp, showNewEntry, showQueue, lookups, sessionStatus };
