/**
 * FILE: controllers/results.controller.js — PAGE 10: Result View
 *
 * FUNCTIONS:
 *   index        GET  /staff/results              headline numbers (all of SRCA), the same by pillar, and per
 *                                                 business, each with its as-of date and how many reports it uses
 *   drillDown    GET  /staff/results/:id          one number: how it's counted and the approved reports behind it
 *   recalculate  POST /staff/results/recalculate  rebuild every number now (editors and admins). Numbers also
 *                                                 rebuild automatically after each review decision.
 *
 * MODELS: result   SERVICES: resultsCalculator (what is counted, and the calculation)
 * VIEWS: views/staff/results/index.ejs, detail.ejs
 * FEEDS (later): Page 2 headline results, Page 3 business metrics
 */

const Result = require('../models/result.model');
const Results = require('../services/resultsCalculator.service');
const fmt = require('../services/formatters');
const { PILLARS, FIELD_ENTRY_TYPES } = require('../config/constants');

const TITLE = (page) => `${page} | Solomon Rise & Care Association`;
const BASE = '/staff/results';
const toId = (value) => (/^\d{1,9}$/.test(String(value)) ? Number(value) : null);

// "1,234", "SBD 12,500.00" or "64%".
function display(value, unit) {
  if (unit === 'SBD') return fmt.money(value);
  if (unit === '%') return `${Math.round(Number(value))}%`;
  return Number(value).toLocaleString('en-AU', { maximumFractionDigits: 2 });
}

// What one report adds to the number, for the drill-down table.
function contribution(metricKey, e) {
  switch (metricKey) {
    case 'people_served': return display(e.people_served, 'people');
    case 'site_visits': return '1 visit';
    case 'businesses_supported': return e.business_name || 'Business';
    case 'jobs_created':
    case 'employees': return `${display(e.employees, 'people')} employees`;
    default: return display(e.monthly_revenue, 'SBD');
  }
}

async function index(req, res) {
  const [rows, last] = await Promise.all([Result.getAll(), Result.getLastCalculation()]);
  const results = rows.map((r) => ({ ...r, display: display(r.value, r.unit), href: `${BASE}/${r.id}` }));
  const find = (key, pillarKey = null, businessId = null) => results.find((r) => r.metric_key === key
    && (r.pillar_key || null) === pillarKey && (r.business_id || null) === businessId);

  const businesses = [...new Map(results.filter((r) => r.business_id)
    .map((r) => [r.business_id, { id: r.business_id, name: r.business_name }])).values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((b) => ({ ...b, cells: Results.BUSINESS_METRICS.map((m) => find(m.key, null, b.id)) }));

  res.render('staff/results/index', {
    title: TITLE('Results'),
    activeNav: 'results',
    breadcrumbs: [{ label: 'Results' }],
    metrics: Results.METRICS,
    businessMetrics: Results.BUSINESS_METRICS,
    headline: Results.METRICS.map((m) => ({ metric: m, result: find(m.key) })),
    pillars: PILLARS.map((p) => ({ ...p, cells: Results.METRICS.map((m) => find(m.key, p.key)) })),
    businesses,
    hasResults: results.length > 0,
    last,
    fmt,
  });
}

async function drillDown(req, res) {
  const id = toId(req.params.id);
  const result = id && await Result.getById(id);
  if (!result) return res.status(404).render('errors/404', { title: TITLE('Result not found') });
  const sources = await Result.getSources(result.id);
  const metric = Results.ALL_METRICS.find((m) => m.key === result.metric_key);
  const pillar = PILLARS.find((p) => p.key === result.pillar_key);
  const scope = result.business_name || (pillar ? pillar.label : 'All of SRCA');
  res.render('staff/results/detail', {
    title: TITLE(`${result.label}: ${scope}`),
    activeNav: 'results',
    breadcrumbs: [{ label: 'Results', href: BASE }, { label: `${result.label} (${scope})` }],
    result: { ...result, display: display(result.value, result.unit) },
    how: metric ? metric.how : '',
    scope,
    sources: sources.map((e) => ({ ...e, adds: contribution(result.metric_key, e) })),
    entryTypes: FIELD_ENTRY_TYPES,
    fmt,
  });
}

async function recalculate(req, res) {
  await Results.recalculate(req.session.user.id);
  req.flash('success', 'Results recalculated from the approved reports.');
  res.redirect(303, BASE);
}

module.exports = { index, drillDown, recalculate };
