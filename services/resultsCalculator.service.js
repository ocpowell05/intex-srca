/**
 * FILE: services/resultsCalculator.service.js
 *
 * PURPOSE: Recompute headline results from APPROVED field entries only and stamp each with an as-of date
 *          (the Solomon Islands date of the latest approved entry included). Runs after every review
 *          decision (services/reportReview.service.js), after a staff edit of an approved report
 *          (controllers/review.controller.js), and on demand from Page 10.
 * USED BY: Page 9 (review), Page 10 (view/recalculate) → later shown on Pages 2 and 3
 *
 * WHAT IS COUNTED (METRICS below; each has an organization-wide row and one per pillar):
 *   people_served         sum of people served on approved reports
 *   site_visits           number of approved visit reports
 *   businesses_supported  businesses with at least one approved report
 *   jobs_created          employees at each business, from its latest approved monthly figures
 *   revenue_generated     monthly revenue, one figure per business per month (the latest approved one)
 * PER BUSINESS (BUSINESS_METRICS; business_id set, pillar null), from its latest approved monthly figures:
 *   employees, monthly_revenue, self_sustaining_pct (latest revenue ÷ businesses.self_sustain_target)
 */

const Result = require('../models/result.model');
const { localDay } = require('./businessDays.service');

const METRICS = [
  { key: 'people_served', label: 'People served', unit: 'people',
    how: 'The total of “people served” on every approved report.' },
  { key: 'site_visits', label: 'Site visits', unit: 'visits',
    how: 'The number of approved site visit reports.' },
  { key: 'businesses_supported', label: 'Businesses supported', unit: 'businesses',
    how: 'Businesses with at least one approved report.' },
  { key: 'jobs_created', label: 'Jobs at supported businesses', unit: 'jobs',
    how: 'For each business, the employee count on its latest approved monthly figures, added together.' },
  { key: 'revenue_generated', label: 'Revenue generated', unit: 'SBD',
    how: 'Monthly revenue of supported businesses, added up. If a month was reported twice, only the latest approved figure counts.' },
];
const BUSINESS_METRICS = [
  { key: 'employees', label: 'Employees', unit: 'people', how: 'From the business’s latest approved monthly figures.' },
  { key: 'monthly_revenue', label: 'Latest monthly revenue', unit: 'SBD', how: 'From the business’s latest approved monthly figures.' },
  { key: 'self_sustaining_pct', label: 'Self-sustaining', unit: '%',
    how: 'Latest approved monthly revenue as a share of the revenue the business needs to cover its own costs.' },
];
const ALL_METRICS = [...METRICS, ...BUSINESS_METRICS];

const time = (e) => new Date(e.recorded_at).getTime();
const newest = (a, b) => (time(b) - time(a)) || (b.id - a.id);
// period_month is a date-only column, returned as a local-midnight Date; read it as written.
const monthOf = (e) => {
  if (!e.period_month) return localDay(e.recorded_at).slice(0, 7);
  const d = new Date(e.period_month);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// The latest approved business_metrics entry per business that has the given field filled in.
function latestPerBusiness(entries, field) {
  const best = new Map();
  for (const e of entries) {
    if (e.entry_type !== 'business_metrics' || !e.business_id || e[field] == null) continue;
    const cur = best.get(e.business_id);
    const key = monthOf(e);
    if (!cur || key > monthOf(cur) || (key === monthOf(cur) && newest(e, cur) < 0)) best.set(e.business_id, e);
  }
  return [...best.values()];
}

// One figure per business per month: the latest approved entry with revenue.
function revenuePerBusinessMonth(entries) {
  const best = new Map();
  for (const e of entries) {
    if (e.entry_type !== 'business_metrics' || !e.business_id || e.monthly_revenue == null) continue;
    const key = `${e.business_id}:${monthOf(e)}`;
    const cur = best.get(key);
    if (!cur || newest(e, cur) < 0) best.set(key, e);
  }
  return [...best.values()];
}

/** Pure: approved entries in, result rows out (no database access, so it can be checked by hand). */
function calculate(entries) {
  const results = [];
  const add = (metric, scope, sources, value) => {
    if (sources.length === 0) return;
    results.push({
      metric_key: metric.key, label: metric.label, unit: metric.unit,
      pillar_key: scope.pillar_key || null, business_id: scope.business_id || null,
      value: Math.round(value * 100) / 100,
      as_of_date: localDay(new Date(Math.max(...sources.map(time)))),
      sourceIds: [...new Set(sources.map((e) => e.id))],
    });
  };
  const sum = (rows, field) => rows.reduce((t, e) => t + Number(e[field]), 0);

  const pillars = [null, ...new Set(entries.map((e) => e.pillar_key).filter(Boolean))];
  for (const pillar of pillars) {
    const inScope = pillar ? entries.filter((e) => e.pillar_key === pillar) : entries;
    const scope = { pillar_key: pillar };

    const served = inScope.filter((e) => e.people_served != null);
    add(METRICS[0], scope, served, sum(served, 'people_served'));

    const visits = inScope.filter((e) => e.entry_type === 'visit');
    add(METRICS[1], scope, visits, visits.length);

    const withBusiness = inScope.filter((e) => e.business_id);
    add(METRICS[2], scope, withBusiness, new Set(withBusiness.map((e) => e.business_id)).size);

    const staff = latestPerBusiness(inScope, 'employees');
    add(METRICS[3], scope, staff, sum(staff, 'employees'));

    const revenue = revenuePerBusinessMonth(inScope);
    add(METRICS[4], scope, revenue, sum(revenue, 'monthly_revenue'));
  }

  const [employees, monthlyRevenue, selfSustaining] = BUSINESS_METRICS;
  for (const e of latestPerBusiness(entries, 'employees')) {
    add(employees, { business_id: e.business_id }, [e], Number(e.employees));
  }
  for (const e of latestPerBusiness(entries, 'monthly_revenue')) {
    add(monthlyRevenue, { business_id: e.business_id }, [e], Number(e.monthly_revenue));
    if (Number(e.self_sustain_target) > 0) {
      add(selfSustaining, { business_id: e.business_id }, [e], (Number(e.monthly_revenue) / Number(e.self_sustain_target)) * 100);
    }
  }
  return results;
}

/** Rebuild every headline result. userId null = automatic (after a review decision). */
async function recalculate(userId = null) {
  const results = calculate(await Result.getApprovedEntries());
  await Result.replaceAll(results, userId);
  return results.length;
}

/**
 * For callers whose own work is already saved (a review decision): a failed recalculation is logged,
 * not thrown, so the decision still reports success. Results can be recalculated from Page 10.
 */
async function recalculateQuietly() {
  try {
    await recalculate(null);
  } catch (err) {
    console.error('Results: automatic recalculation failed:', err.message);
  }
}

module.exports = { METRICS, BUSINESS_METRICS, ALL_METRICS, calculate, recalculate, recalculateQuietly };
