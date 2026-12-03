/**
 * FILE: models/newsletter.model.js
 *
 * TABLES: newsletter_drafts (period_start, period_end, title, body with {{F1}}/{{S1}} placeholders, facts jsonb,
 *         stories jsonb, source 'ai'|'template', model, created_by, updated_by); reads field_entries, projects,
 *         businesses and stories.
 * PURPOSE: Donor update drafts, and the material they are built from: approved field entries recorded in the
 *          period (Solomon Islands dates) and stories published in the period whose consent allows public use.
 * USED BY: controllers/updates.controller.js, services/newsletter.service.js
 *
 * All queries use the shared Knex instance from config/db.js.
 */

const db = require('../config/db');
const { whereStoryUsableOnWebsite } = require('./consent.model');
const { TIME_ZONE } = require('../config/constants');

const localDate = (column) => db.raw(`(${column} AT TIME ZONE '${TIME_ZONE}')::date`);

/** Approved field entries recorded between two 'YYYY-MM-DD' days (inclusive, Solomon Islands time). */
function getApprovedEntries(start, end) {
  return db('field_entries as fe')
    .select('fe.id', 'fe.entry_type', 'fe.project_id', 'fe.business_id', 'fe.period_month', 'fe.people_served',
      'fe.employees', 'fe.monthly_revenue', 'fe.recorded_at', 'p.name as project_name', 'b.name as business_name',
      db.raw('COALESCE(p.pillar_key, b.pillar_key) AS pillar_key'))
    .leftJoin('projects as p', 'p.id', 'fe.project_id')
    .leftJoin('businesses as b', 'b.id', 'fe.business_id')
    .where('fe.status', 'approved')
    .whereBetween(localDate('fe.recorded_at'), [start, end])
    .orderBy('fe.recorded_at');
}

/** Stories published in the period that may be used publicly (published + valid consent). */
function getPublicStories(start, end) {
  return whereStoryUsableOnWebsite(db('stories')
    .select('stories.id', 'stories.title', 'stories.slug', 'stories.body', 'stories.person_name', 'stories.pillar_key')
    .whereNotNull('stories.published_at')
    .whereBetween(localDate('stories.published_at'), [start, end]))
    .orderBy('stories.published_at');
}

async function create(data) {
  const [row] = await db('newsletter_drafts')
    .insert({ ...data, facts: JSON.stringify(data.facts), stories: JSON.stringify(data.stories) }).returning('*');
  return row;
}

function getAll() {
  return db('newsletter_drafts as n').leftJoin('users as u', 'u.id', 'n.created_by')
    .select('n.id', 'n.title', 'n.period_start', 'n.period_end', 'n.source', 'n.created_at', 'n.updated_at', 'u.name as created_by_name')
    .orderBy('n.created_at', 'desc').limit(100);
}

function getById(id) {
  return db('newsletter_drafts as n')
    .leftJoin('users as cu', 'cu.id', 'n.created_by').leftJoin('users as uu', 'uu.id', 'n.updated_by')
    .select('n.*', 'cu.name as created_by_name', 'uu.name as updated_by_name')
    .where('n.id', id).first();
}

function update(id, data, userId) {
  return db('newsletter_drafts').where({ id }).update({ ...data, updated_by: userId, updated_at: db.fn.now() });
}

function remove(id) {
  return db('newsletter_drafts').where({ id }).del();
}

module.exports = { getApprovedEntries, getPublicStories, create, getAll, getById, update, remove };
