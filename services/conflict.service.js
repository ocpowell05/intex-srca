/**
 * FILE: services/conflict.service.js
 *
 * PURPOSE: Detect concurrent edits: if an incoming field entry's base version doesn't match the server's current version, keep BOTH versions in entry_conflicts and mark the entry 'conflict'. Resolve by keeping A, B, or a field-by-field merge; never silently overwrite.
 * USED BY: Page 8 (sync controller), Page 9 (conflict compare + resolve)
 *
 * BUILT (Page 9 side): the shape of a version, comparing two versions, and building the resolved values.
 *   The sync controller (Page 8, not built yet) should store entry_conflicts.version_a / version_b with
 *   snapshot() so the review queue can compare them:
 *     version_a = snapshot(the entry as the server has it)   version_b = snapshot(the incoming copy)
 *
 *   FIELDS        the report fields a conflict compares (and that a resolution may change)
 *   snapshot(row) plain JSON of those fields from a field_entries row (or an incoming copy)
 *   compare(a, b) [{ key, label, a, b, differs }] for the side-by-side view
 *   resolve(conflict, choice, picks)  final values: 'keep_a' | 'keep_b' | 'merge' (picks = { key: 'a' | 'b' })
 */

const FIELDS = [
  { key: 'entry_type', label: 'Type' },
  { key: 'recorded_at', label: 'Recorded at' },
  { key: 'period_month', label: 'Month covered' },
  { key: 'people_served', label: 'People served' },
  { key: 'employees', label: 'Employees' },
  { key: 'hours', label: 'Hours' },
  { key: 'monthly_revenue', label: 'Monthly revenue' },
  { key: 'lat', label: 'Latitude' },
  { key: 'lng', label: 'Longitude' },
  { key: 'note', label: 'Note' },
];
const KEYS = FIELDS.map((f) => f.key);

// Dates as ISO strings and numerics as numbers, so two copies compare by value.
function normalize(key, value) {
  if (value === undefined || value === null || value === '') return null;
  if (value instanceof Date) return key === 'period_month' ? value.toISOString().slice(0, 10) : value.toISOString();
  if (['people_served', 'employees', 'hours', 'monthly_revenue', 'lat', 'lng'].includes(key)) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return value;
}

function snapshot(row = {}) {
  const out = {};
  for (const k of KEYS) out[k] = normalize(k, row[k]);
  return out;
}

function compare(a = {}, b = {}) {
  return FIELDS.map(({ key, label }) => {
    const va = normalize(key, a[key]);
    const vb = normalize(key, b[key]);
    return { key, label, a: va, b: vb, differs: JSON.stringify(va) !== JSON.stringify(vb) };
  });
}

/**
 * @param {object} conflict entry_conflicts row (version_a, version_b)
 * @param {string} choice   'keep_a' | 'keep_b' | 'merge'
 * @param {object} picks    for 'merge': { fieldKey: 'a' | 'b' } for each differing field (missing → 'a')
 * @returns {object|null}   final values (snapshot shape), or null if the choice isn't valid
 */
function resolve(conflict, choice, picks = {}) {
  const a = snapshot(conflict.version_a);
  const b = snapshot(conflict.version_b);
  if (choice === 'keep_a') return a;
  if (choice === 'keep_b') return b;
  if (choice !== 'merge') return null;
  const out = {};
  for (const k of KEYS) out[k] = picks[k] === 'b' ? b[k] : a[k];
  return out;
}

module.exports = { FIELDS, KEYS, snapshot, compare, resolve };
