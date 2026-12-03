/**
 * FILE: services/newsletter.service.js — Donor update drafts from approved field entries and stories
 *
 * PURPOSE: Every figure in a donor update must trace back to approved field reports. So figures are never typed
 *          by the AI: this service first works out the facts (each with the entries it came from), the draft
 *          refers to them as {{F1}}, {{F2}}…, and the page fills in the value and links it to its sources. Stories
 *          are referred to as {{S1}}… and become links to the published story.
 *   buildMaterial(entries, stories)  → { facts: [{ id, label, value, unit, display, entry_ids }], stories: [...] }
 *   draft({ start, end, material })  → { title, body, source: 'ai'|'template', model, notice }
 *   check(body, material)            → warnings: unknown placeholders, and numbers typed outside a placeholder
 *   segments(text, material)         → paragraphs of { text } / { fact } / { story } pieces for the view
 *   plainText(text, material)        → the update with values filled in, ready to paste into an email tool
 *
 * What goes to the AI: the facts (labels and values), project and business names, and the titles, people's names
 * and text of published stories with valid consent. No contact details.
 * USED BY: controllers/updates.controller.js
 */

const { isConfigured, generateJson, AiError } = require('./ai.service');
const { localDay } = require('./businessDays.service');

const APP_URL = (process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
const TITLE_MAX = 200;
const BODY_MAX = 20000;
const PLACEHOLDER = /\{\{\s*([FS]\d{1,3})\s*\}\}/g;

const fmtNumber = (n) => Math.round(Number(n)).toLocaleString('en-AU');
const display = (value, unit) => (unit === 'SBD' ? `SBD ${fmtNumber(value)}` : fmtNumber(value));

// Month a business figure covers: period_month (date-only, local midnight) or the month it was recorded.
const monthOf = (e) => {
  if (!e.period_month) return localDay(e.recorded_at).slice(0, 7);
  const d = new Date(e.period_month);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const newer = (a, b) => new Date(a.recorded_at) - new Date(b.recorded_at) || a.id - b.id;

function buildMaterial(entries, storyRows) {
  const facts = [];
  const add = (label, value, unit, rows) => {
    if (!rows.length || !(Number(value) > 0)) return;
    facts.push({ id: `F${facts.length + 1}`, label, value: Number(value), unit, display: display(value, unit), entry_ids: [...new Set(rows.map((e) => e.id))] });
  };

  const served = entries.filter((e) => e.people_served != null);
  add('People served (all reports)', served.reduce((t, e) => t + Number(e.people_served), 0), 'people', served);
  const projects = [...new Map(entries.filter((e) => e.project_id).map((e) => [e.project_id, e.project_name])).entries()];
  for (const [id, name] of projects) {
    const rows = served.filter((e) => e.project_id === id);
    add(`People served: ${name}`, rows.reduce((t, e) => t + Number(e.people_served), 0), 'people', rows);
  }
  const visits = entries.filter((e) => e.entry_type === 'visit');
  add('Site visits', visits.length, 'visits', visits);
  add('Projects with reports', projects.length, 'projects', entries.filter((e) => e.project_id));

  // Businesses: one figure per business per month (the latest approved one), then each business's latest month.
  const metrics = entries.filter((e) => e.entry_type === 'business_metrics' && e.business_id);
  const perMonth = new Map();
  for (const e of metrics) {
    const key = `${e.business_id}:${monthOf(e)}`;
    if (!perMonth.has(key) || newer(e, perMonth.get(key)) > 0) perMonth.set(key, e);
  }
  const monthly = [...perMonth.values()];
  add('Businesses reporting', new Set(monthly.map((e) => e.business_id)).size, 'businesses', monthly);
  const withRevenue = monthly.filter((e) => e.monthly_revenue != null);
  add('Revenue earned by supported businesses', withRevenue.reduce((t, e) => t + Number(e.monthly_revenue), 0), 'SBD', withRevenue);
  const latest = new Map();
  for (const e of monthly) {
    const cur = latest.get(e.business_id);
    if (!cur || monthOf(e) > monthOf(cur) || (monthOf(e) === monthOf(cur) && newer(e, cur) > 0)) latest.set(e.business_id, e);
  }
  const staffed = [...latest.values()].filter((e) => e.employees != null);
  add('People employed by supported businesses (latest month)', staffed.reduce((t, e) => t + Number(e.employees), 0), 'people', staffed);
  for (const e of latest.values()) {
    if (e.monthly_revenue != null) add(`Monthly revenue: ${e.business_name} (latest month)`, e.monthly_revenue, 'SBD', [e]);
  }

  const stories = storyRows.map((s, i) => ({
    id: `S${i + 1}`, story_id: s.id, title: s.title, slug: s.slug, person_name: s.person_name, text: String(s.body || '').slice(0, 1500),
  }));
  return { facts, stories };
}

// ---------- drafting ----------

const SYSTEM = `You write a short donor update for Solomon Rise & Care Association (SRCA), a charitable trust in Honiara, Solomon Islands, working alongside local congregations of The Church of Jesus Christ of Latter-day Saints. Donors want to see, plainly, what their support did in this period.

Rules:
- Every figure must come from the facts list and must be written as its placeholder, exactly like {{F3}}. Never write a number yourself: no digits, no spelled-out counts, no percentages, no rounding. The page fills in the value and links it to its source reports. If a figure isn't in the facts list, don't mention it.
- Refer to a story with its placeholder, like {{S1}}; it becomes a link titled with the story's name. You may retell what the story says, briefly, but add nothing to it.
- Don't invent people, places, quotes, plans or outcomes. Use only what the facts and stories say.
- 200 to 350 words, warm and specific, short paragraphs separated by a blank line. Plain text: no markdown, headings or bullet lists. No insider church terms. No emoji.
- Close by thanking donors. Don't add a sign-off name.
Also write a short, specific title (no placeholders in the title).`;

const SCHEMA = {
  type: 'object',
  properties: { title: { type: 'string' }, body: { type: 'string' } },
  required: ['title', 'body'],
  additionalProperties: false,
};

const periodLabel = (start, end) => {
  const f = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return `${f(start)} to ${f(end)}`;
};

function prompt(start, end, material) {
  return `Period: ${periodLabel(start, end)}

Facts (use the placeholder, never the value):
${material.facts.map((f) => `- {{${f.id}}}: ${f.label} (value ${f.display}, from ${f.entry_ids.length} approved report${f.entry_ids.length === 1 ? '' : 's'})`).join('\n') || '- none'}

Stories:
${material.stories.map((s) => `- {{${s.id}}}: "${s.title}"${s.person_name ? ` about ${s.person_name}` : ''}\n  ${s.text.replace(/\s+/g, ' ')}`).join('\n') || '- none'}`;
}

function template(start, end, material) {
  const fact = (prefix) => material.facts.find((f) => f.label.startsWith(prefix));
  const p = [];
  p.push(`Thank you for standing with families in the Solomon Islands. Here is what your support made possible from ${periodLabel(start, end)}, taken from reports our field staff sent in and our team checked.`);
  const served = fact('People served (all');
  const projects = fact('Projects with reports');
  const visits = fact('Site visits');
  const work = [
    served && `our projects served {{${served.id}}} people`,
    projects && `teams reported from {{${projects.id}}} projects`,
    visits && `staff made {{${visits.id}}} site visits`,
  ].filter(Boolean);
  if (work.length) p.push(`In this period ${work.join(', ')}.`);
  const reporting = fact('Businesses reporting');
  const revenue = fact('Revenue earned');
  const employed = fact('People employed');
  const business = [
    reporting && `{{${reporting.id}}} SRCA-supported businesses sent in their figures`,
    revenue && `together they earned {{${revenue.id}}}`,
    employed && `and they now employ {{${employed.id}}} people`,
  ].filter(Boolean);
  if (business.length) p.push(`${business.join(', ')}.`.replace(/^./, (c) => c.toUpperCase()));
  if (material.stories.length) p.push(`Read ${material.stories.map((s) => `{{${s.id}}}`).join(', ')} to meet some of the people behind these numbers.`);
  p.push('Thank you for helping families rise, one family at a time.');
  return { title: `What your support did: ${periodLabel(start, end)}`, body: p.join('\n\n') };
}

const clip = (s, max) => String(s || '').trim().slice(0, max);

async function draft({ start, end, material }) {
  if (!isConfigured()) {
    return { ...template(start, end, material), source: 'template', model: null, notice: 'AI drafting isn’t switched on yet, so this is assembled from the figures with plain wording. Edit it before sending.' };
  }
  try {
    const { data, model } = await generateJson({ system: SYSTEM, prompt: prompt(start, end, material), schema: SCHEMA, effort: 'medium', maxTokens: 16000 });
    const title = clip(data.title, TITLE_MAX).replace(PLACEHOLDER, '').trim();
    const body = clip(data.body, BODY_MAX);
    if (title && body) return { title, body, source: 'ai', model, notice: 'Drafted by AI. Every figure links to its source reports; read it through and fix any warnings before sending.' };
    throw new AiError('The AI returned an empty draft.');
  } catch (err) {
    if (!(err instanceof AiError)) throw err;
    return { ...template(start, end, material), source: 'template', model: null, notice: `${err.message} This was assembled from the figures instead.` };
  }
}

// ---------- checking and showing a draft ----------

const lookup = (material) => new Map([...material.facts, ...material.stories].map((x) => [x.id, x]));

function check(body, material) {
  const known = lookup(material);
  const warnings = [];
  const unknown = [...new Set([...body.matchAll(PLACEHOLDER)].map((m) => m[1]).filter((id) => !known.has(id)))];
  if (unknown.length) warnings.push(`These placeholders don’t match any figure or story: ${unknown.map((id) => `{{${id}}}`).join(', ')}.`);
  // Numbers typed by hand can't be traced to a report. Dates ("1 July", "3 December 2026") and years are fine.
  const MONTH = '(January|February|March|April|May|June|July|August|September|October|November|December)';
  const prose = body.replace(PLACEHOLDER, '')
    .replace(new RegExp(`\\b\\d{1,2}(st|nd|rd|th)?\\s+${MONTH}\\b`, 'gi'), '')
    .replace(new RegExp(`\\b${MONTH}\\s+\\d{1,2}(st|nd|rd|th)?\\b`, 'gi'), '');
  const typed = [...new Set((prose.match(/\d+(?:[.,]\d+)*/g) || []).filter((n) => !/^(19|20)\d\d$/.test(n)))];
  if (typed.length) warnings.push(`These numbers were typed in and aren’t linked to any report: ${typed.slice(0, 8).join(', ')}. Use a figure placeholder or remove them.`);
  return warnings;
}

/** Paragraphs → pieces the view prints safely: { text } | { fact } | { story } | { missing }. */
function segments(text, material) {
  const known = lookup(material);
  return String(text).split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean).map((para) => {
    const parts = [];
    let last = 0;
    for (const m of para.matchAll(PLACEHOLDER)) {
      if (m.index > last) parts.push({ text: para.slice(last, m.index) });
      const item = known.get(m[1]);
      parts.push(!item ? { missing: m[0] } : m[1].startsWith('F') ? { fact: item } : { story: item });
      last = m.index + m[0].length;
    }
    if (last < para.length) parts.push({ text: para.slice(last) });
    return parts;
  });
}

function plainText(title, body, material) {
  const known = lookup(material);
  const filled = body.replace(PLACEHOLDER, (all, id) => {
    const item = known.get(id);
    if (!item) return all;
    return id.startsWith('F') ? item.display : `"${item.title}" (${APP_URL}/stories/${item.slug})`;
  });
  return `${title}\n\n${filled}`;
}

module.exports = { buildMaterial, draft, check, segments, plainText, TITLE_MAX, BODY_MAX };
