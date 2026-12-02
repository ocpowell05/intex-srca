/**
 * FILE: controllers/info.controller.js — PAGE 3: Transparency
 *
 * FUNCTIONS: showTransparency
 * FUNCTIONS TO BUILD: downloadDocument
 *   - Business profiles (published via Page 6) + latest metrics from approved field entries (Pages 9/10)
 *   - "Progress toward self-sustaining" computed from revenue/cost metrics
 *   - Accountability: spending breakdown, annual reports, governance docs
 *
 * MODELS: business, document, result, photo, consent
 * VIEWS: views/public/info/transparency.ejs
 */

const { PILLARS } = require('../config/constants');

// TODO: Sample data. Replace with published rows from the businesses table (Page 6) plus their
// latest approved metrics from headline_results (Page 10). Field names match the table's columns
// (db/ERD.md); employees and selfSustainingPct stand in for the values the results give.
const SAMPLE_BUSINESSES = [
  {
    name: 'Gizo Fishing Cooperative',
    pillar_key: 'jobs',
    province: 'Western',
    summary: 'A member-owned co-op that catches, chills and sells fish to markets in Gizo and Honiara.',
    employees: 14,
    start_date: '2022-03-01',
    selfSustainingPct: 72,
  },
  {
    name: 'Tulagi Sewing Collective',
    pillar_key: 'jobs',
    province: 'Central',
    summary: 'Local women sew school uniforms and bags, selling to schools and shops across the province.',
    employees: 9,
    start_date: '2023-08-01',
    selfSustainingPct: 45,
  },
  {
    name: 'Auki Community Bakery',
    pillar_key: 'basic_needs',
    province: 'Malaita',
    summary: 'Bakes affordable bread for families and supplies school lunch programs in Auki.',
    employees: 6,
    start_date: '2024-11-01',
    selfSustainingPct: 20,
  },
];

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

// GET /transparency
function showTransparency(req, res) {
  res.render('public/info/transparency', {
    title: 'Transparency | Solomon Rise & Care Association',
    description: "See SRCA's businesses, where the money goes, our annual reports and governance documents.",
    businesses: SAMPLE_BUSINESSES.map((b) => ({
      ...b,
      pillarInfo: PILLARS.find((p) => p.key === b.pillar_key) || null, // null → card shows no pillar label
      startLabel: formatMonth(b.start_date),
    })),
    spending: SPENDING,
    reports: SAMPLE_REPORTS,
    governanceDocs: SAMPLE_GOVERNANCE_DOCS,
  });
}

module.exports = { showTransparency };
