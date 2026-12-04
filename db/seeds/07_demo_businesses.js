/**
 * Demo SRCA business with monthly figures for LOCAL DEVELOPMENT, so the Results page (/staff/results)
 * has per-business numbers without sending reports from the field app:
 *   - October and November figures, approved
 *   - a second, later November report (approved), so "one figure per business per month" can be checked
 *   - December figures still waiting for review (not counted)
 * Then recalculates the headline results.
 *
 * Runs only against a database on this computer (DB_HOST localhost) and never with NODE_ENV=production.
 * Skips if any business already exists. Names are made up.
 */

const crypto = require('crypto');

const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY);

exports.seed = async function seed(knex) {
  const host = process.env.DB_HOST || 'localhost';
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1'].includes(host)) {
    console.log('Skipping demo businesses seed: only runs against a local development database.');
    return;
  }
  const [{ count }] = await knex('businesses').count({ count: '*' });
  if (Number(count) > 0) {
    console.log('Skipping demo businesses: businesses already exist.');
    return;
  }
  const users = Object.fromEntries((await knex('users').whereIn('email', ['demo-admin@srca.test', 'demo-editor@srca.test'])).map((u) => [u.role, u]));
  if (!users.admin || !users.editor) {
    console.log('Skipping demo businesses: run 02_demo_crm.js first (it creates the demo staff).');
    return;
  }

  const [business] = await knex('businesses').insert({
    pillar_key: 'jobs', name: 'Gizo Fish Co-op', slug: 'gizo-fish-co-op', province: 'Western',
    summary: 'A member-owned co-op that catches, chills and sells fish to markets in Gizo and Honiara.',
    start_date: '2025-03-01', self_sustain_target: 15000, lat: -8.1, lng: 156.84, published_at: ago(60),
  }).returning('*');

  const figures = [
    { month: '2026-10-01', employees: 6, revenue: 9200, days: 33, status: 'approved' },
    { month: '2026-11-01', employees: 7, revenue: 11800, days: 4, status: 'approved' },
    { month: '2026-11-01', employees: 8, revenue: 12400, days: 2, status: 'approved', note: 'Corrected November total after late market sales.' },
    { month: '2026-12-01', employees: 8, revenue: 3100, days: 0, status: 'pending_review', note: 'First week of December.' },
  ];
  for (const f of figures) {
    const approved = f.status === 'approved';
    await knex('field_entries').insert({
      client_uuid: crypto.randomUUID(), entry_type: 'business_metrics', business_id: business.id,
      period_month: f.month, employees: f.employees, monthly_revenue: f.revenue,
      note: f.note || 'Monthly figures from the co-op ledger.', recorded_by: users.editor.id,
      recorded_at: ago(f.days), received_at: ago(f.days), status: f.status,
      reviewed_by: approved ? users.admin.id : null, reviewed_at: approved ? ago(Math.max(f.days - 1, 0)) : null,
    });
  }

  await require('../../services/resultsCalculator.service').recalculate(null);
  console.log('Demo business ready: Gizo Fish Co-op with 4 monthly reports; results recalculated.');
};
