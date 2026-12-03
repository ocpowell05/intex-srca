/**
 * FILE: controllers/info.controller.js — PAGE 3: Transparency
 *
 * FUNCTIONS: showTransparency
 * FUNCTIONS TO BUILD: downloadDocument
 *   - Business profiles: published, active rows from businesses, with their latest figures from
 *     headline_results (Page 10, approved field reports only): employees and progress toward
 *     self-sustaining (latest monthly revenue ÷ the business's self_sustain_target)
 *   - Accountability: spending breakdown, annual reports, governance docs
 *
 * MODELS: business, result (later: document, photo, consent)
 * VIEWS: views/public/info/transparency.ejs
 */

const { PILLARS } = require('../config/constants');
const Business = require('../models/business.model');
const Result = require('../models/result.model');
const fmt = require('../services/formatters');

// TODO: Sample data. Replace with the latest audited figures (Page 6).
const SPENDING = {
  asOf: 'June 30, 2026',
  rows: [
    { label: 'Programs and projects', pct: 78 },
    { label: 'Operations and staff', pct: 14 },
    { label: 'Fundraising', pct: 8 },
  ],
};

// TODO: Sample data. Replace with published documents (Page 6) once downloads are built.
const SAMPLE_REPORTS = [
  { title: 'Annual Report 2025', year: 2025 },
  { title: 'Annual Report 2024', year: 2024 },
  { title: 'Annual Report 2023', year: 2023 },
];

const SAMPLE_GOVERNANCE_DOCS = [
  { title: 'Constitution and bylaws' },
  { title: 'Board members and conflict-of-interest policy' },
  { title: 'Financial controls policy' },
];

// 'YYYY-MM-DD' (or a Date from a Postgres date column) → "March 2022".
function formatMonth(date) {
  const d = date instanceof Date ? date : new Date(`${date}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// Published businesses with their latest approved figures. A figure no approved report has given yet is null,
// and the card says so instead of showing a number.
async function loadBusinesses() {
  const businesses = await Business.listPublished();
  const results = await Result.getForBusinesses(businesses.map((b) => b.id));
  const figure = (b, key) => results.find((r) => r.business_id === b.id && r.metric_key === key);
  return businesses.map((b) => {
    const employees = figure(b, 'employees');
    const selfSustaining = figure(b, 'self_sustaining_pct');
    const asOf = [employees, selfSustaining].filter(Boolean).map((r) => new Date(r.as_of_date)).sort((x, y) => y - x)[0];
    return {
      ...b,
      pillarInfo: PILLARS.find((p) => p.key === b.pillar_key) || null, // null → card shows no pillar label
      startLabel: formatMonth(b.start_date),
      employees: employees ? Math.round(Number(employees.value)) : null,
      selfSustainingPct: selfSustaining ? Math.round(Number(selfSustaining.value)) : null,
      figuresAsOf: asOf ? fmt.calendarDate(asOf) : null,
    };
  });
}

// GET /transparency
async function showTransparency(req, res) {
  // Public pages render without a database: the businesses section then shows its empty state.
  let businesses = [];
  try {
    businesses = await loadBusinesses();
  } catch (err) {
    console.error('Transparency page: could not load businesses:', err.message);
  }
  res.render('public/info/transparency', {
    title: 'Transparency | Solomon Rise & Care Association',
    description: "See SRCA's businesses, where the money goes, our annual reports and governance documents.",
    businesses,
    spending: SPENDING,
    reports: SAMPLE_REPORTS,
    governanceDocs: SAMPLE_GOVERNANCE_DOCS,
  });
}

module.exports = { showTransparency };
