/**
 * FILE: controllers/crm.controller.js — PAGE 5: Lite CRM
 *
 * FUNCTIONS:
 *   loadNavCounts                          sidebar badges (contacts needing a response, reports to review)
 *   showBoard                              board (by status) or table; filters: type, status, pillar, owner, search, needs-response
 *   exportCsv (admin)                      same filters, as a CSV download
 *   showNewContact, createContact          add a contact by hand (editor+)
 *   showContact                            detail: inquiries, notes, people, donations, timeline
 *   showEditContact, updateContact         edit details (editor+)
 *   removeContact (admin)
 *   changeStatus, assignOwner              pipeline moves + owner (owner is emailed)
 *   addNote, removeNote                    notes (author or admin can delete)
 *   markResponded, removeInquiry (admin)   inquiry handling
 *   addPerson, removePerson                additional contacts at an organization
 *   addDonation, removeDonation (admin)    gifts and pledges on donor records
 *   triageNew (editor+)                    board button "Triage N new contacts": AI triage for every inquiry from a
 *                                          contact in the New column that has no finished triage yet
 *   decideTriage (editor+)                 review an inquiry's AI suggestions on the contact page: accept or change
 *                                          each value (type, pillar, likely value, owner, spam), logged per field
 *   draftReply, sendReply, discardReply    AI (or template) first reply to an inquiry; staff edit, then send by
 *     (editor+)                            email (Reply-To: the sender) and the inquiry is marked responded
 *
 * RESPONSES: "first_response_at" on inquiries is what the 5-business-day flag watches. It is set when
 *   staff move the contact to a new status, tick "I've replied" on a note, or click "Mark as responded".
 *
 * Still to build on this page (see routes/crm.routes.js): university applications, rubric, milestones.
 *
 * MODELS: contact, inquiry, user, triage, replyDraft
 * SERVICES: email (owner notice, replies), csvExport, businessDays, formatters, formHelpers, ai, triage, replyDraft
 * VIEWS: views/admin/crm/list.ejs, detail.ejs, form.ejs
 */

const db = require('../config/db');
const Contact = require('../models/contact.model');
const FieldEntry = require('../models/fieldEntry.model');
const Inquiry = require('../models/inquiry.model');
const User = require('../models/user.model');
const Holiday = require('../models/holiday.model');
const Triage = require('../models/triage.model');
const ReplyDraft = require('../models/replyDraft.model');
const { isConfigured: aiOn } = require('../services/ai.service');
const triageService = require('../services/triage.service');
const replyService = require('../services/replyDraft.service');
const { toCsv } = require('../services/csvExport.service');
const { sendOwnerAssigned, sendReply: emailReply } = require('../services/email.service');
const { businessDaysBetween, localDay } = require('../services/businessDays.service');
const fmt = require('../services/formatters');
const { readValues, isOption, isEmail, isPhone, hasErrors } = require('../services/formHelpers');
const {
  PILLARS, CONTACT_TYPES, CONTACT_STATUSES, INTERESTS, DONATION_KINDS, LIKELY_VALUES,
} = require('../config/constants');

const TITLE = (page) => `${page} | Solomon Rise & Care Association`;
const BASE = '/admin/crm';

// Lists every CRM view needs for labels and dropdowns.
const OPTIONS = {
  pillars: PILLARS, contactTypes: CONTACT_TYPES, statuses: CONTACT_STATUSES, interests: INTERESTS, donationKinds: DONATION_KINDS,
  likelyValues: LIKELY_VALUES,
};

const toId = (value) => (/^\d{1,9}$/.test(String(value)) ? Number(value) : null);

// Return to the page the form was on (the board keeps its filters) — only ever a CRM path.
function backTo(req, fallback) {
  const target = typeof req.body.return_to === 'string' ? req.body.return_to : '';
  return target.startsWith(`${BASE}`) && !target.includes('//') && !/[\r\n\\]/.test(target) ? target : fallback;
}

// ---------- sidebar badge ----------

async function loadNavCounts(req, res, next) {
  const [stale, reports] = await Promise.all([Contact.countNeedingResponse(), FieldEntry.countByTab()]);
  res.locals.staleInquiryCount = stale;
  // "Review queue" badge: reports waiting for review plus sync conflicts, with the split for its label.
  res.locals.reviewCounts = { waiting: reports.pending_review, conflicts: reports.conflict };
  res.locals.pendingReviewCount = reports.pending_review + reports.conflict;
  next();
}

// ---------- board / table ----------

// Filters from the query string, keeping only values from the fixed lists.
function readFilters(query, user) {
  const pick = (v) => (typeof v === 'string' ? v.trim() : '');
  const filters = {
    type: isOption(CONTACT_TYPES, pick(query.type)) ? pick(query.type) : '',
    // Status only filters the table view (and its CSV export); the board shows every status as a column.
    status: isOption(CONTACT_STATUSES, pick(query.status)) ? pick(query.status) : '',
    pillar: isOption(PILLARS, pick(query.pillar)) ? pick(query.pillar) : '',
    owner: '',
    q: pick(query.q).slice(0, 100),
    stale: query.stale === '1',
    view: query.view === 'table' ? 'table' : 'board',
  };
  const owner = pick(query.owner);
  if (owner === 'me') filters.owner = 'me';
  else if (owner === 'none' || toId(owner)) filters.owner = owner;
  // 'me' is kept as-is in links (so a bookmark works for anyone) and resolved for the query.
  filters.ownerId = filters.owner === 'me' ? user.id : (filters.owner === 'none' ? 'none' : toId(filters.owner));
  return filters;
}

// Build a board URL from the current filters with some changed. Empty values are left out.
function filterUrl(filters, changes = {}, path = BASE) {
  const merged = { ...filters, ...changes };
  const params = new URLSearchParams();
  for (const key of ['type', 'pillar', 'owner', 'q']) if (merged[key]) params.set(key, merged[key]);
  if (merged.status && merged.view === 'table') params.set('status', merged.status);
  if (merged.stale) params.set('stale', '1');
  if (merged.view === 'table' && path === BASE) params.set('view', 'table');
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

const queryFilters = (f, { withStatus = false } = {}) => ({ type: f.type, status: withStatus ? f.status : '', pillar: f.pillar, owner: f.ownerId, q: f.q, stale: f.stale });

async function showBoard(req, res) {
  const filters = readFilters(req.query, req.session.user);
  if (filters.view === 'board') filters.status = '';
  const [contacts, summary, owners] = await Promise.all([
    Contact.getAll(queryFilters(filters, { withStatus: true })),
    Contact.getSummary(),
    User.getAssignable(),
  ]);

  // "Waiting N business days" on cards with an unanswered inquiry.
  const oldest = contacts.reduce((min, c) => (c.oldest_unanswered_at && c.oldest_unanswered_at < min ? c.oldest_unanswered_at : min), new Date());
  const holidays = await Holiday.getDatesFrom(localDay(oldest));
  const now = new Date();
  const today = localDay(now);
  for (const c of contacts) {
    c.daysWaiting = c.oldest_unanswered_at ? businessDaysBetween(c.oldest_unanswered_at, now, holidays) : null;
    c.daysInStatus = calendarDaysBetween(localDay(c.status_since), today);
  }

  // Unreviewed AI triage: "Possible spam" / "High value" tags on cards.
  const aiFlags = await Triage.getBoardFlags(contacts.map((c) => c.id));
  for (const c of contacts) c.aiFlags = aiFlags.get(c.id) || null;
  // "Triage N new contacts" button above the board (counts every New contact, whatever the filters).
  const triage = aiOn() ? await triageService.getPending() : null;

  // The board always shows every stage; moving a card between columns changes its status.
  const columns = CONTACT_STATUSES.map((s) => ({ ...s, contacts: contacts.filter((c) => c.status === s.value) }));

  const url = (changes, path) => filterUrl(filters, changes, path);
  res.render('admin/crm/list', {
    title: TITLE('Inquiries & contacts'),
    activeNav: 'crm',
    breadcrumbs: [{ label: 'Workspace', href: BASE }, { label: 'Inquiries & contacts' }],
    ...OPTIONS,
    filters,
    contacts,
    columns,
    summary,
    owners,
    aiOn: aiOn(),
    triage: triage && { pending: triage.pendingContacts, running: triage.runningContacts },
    url,
    returnTo: req.originalUrl,
    fmt,
    hasFilters: Boolean(filters.type || filters.status || filters.pillar || filters.owner || filters.q || filters.stale),
  });
}

// Whole calendar days between two 'YYYY-MM-DD' days.
const calendarDaysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

// GET /admin/crm/export.csv (admin) — same filters as the board.
async function exportCsv(req, res) {
  const filters = readFilters(req.query, req.session.user);
  const contacts = await Contact.getAll(queryFilters(filters, { withStatus: true }));
  const csv = toCsv(contacts, [
    { header: 'ID', value: (c) => c.id },
    { header: 'First name', value: (c) => c.first_name },
    { header: 'Last name', value: (c) => c.last_name },
    { header: 'Organization', value: (c) => c.organization_name },
    { header: 'Email', value: (c) => c.email },
    { header: 'Phone', value: (c) => c.phone },
    { header: 'Type', value: (c) => fmt.label(CONTACT_TYPES, c.type) },
    { header: 'Status', value: (c) => fmt.label(CONTACT_STATUSES, c.status) },
    { header: 'Pillar', value: (c) => fmt.label(PILLARS, c.pillar_key) },
    { header: 'Owner', value: (c) => c.owner_name },
    { header: 'Latest interest', value: (c) => fmt.label(INTERESTS, c.latest_interest) },
    { header: 'Latest inquiry', value: (c) => fmt.sortable(c.latest_inquiry_at) },
    { header: 'Latest message', value: (c) => c.latest_message },
    { header: 'Unanswered inquiries', value: (c) => c.awaiting_count },
    { header: 'Needs a response', value: (c) => (c.stale_count > 0 ? 'Yes' : 'No') },
    { header: 'Last contacted', value: (c) => fmt.sortable(c.last_contacted_at) },
    { header: 'Created', value: (c) => fmt.sortable(c.created_at) },
  ]);
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="srca-contacts-${localDay(new Date())}.csv"`);
  res.set('Cache-Control', 'no-store');
  res.send(csv);
}

// ---------- contact form (new + edit) ----------

const CONTACT_FIELDS = ['first_name', 'last_name', 'email', 'phone', 'organization_name', 'type', 'status', 'pillar_key', 'owner_id'];
const MAX = { first_name: 100, last_name: 100, email: 254, phone: 30, organization_name: 200 };

async function validateContact(values, owners, currentId = null) {
  const errors = {};
  const tooLong = (f) => values[f].length > MAX[f];

  if (!values.first_name) errors.first_name = 'Enter a first name.';
  else if (tooLong('first_name')) errors.first_name = 'First name must be 100 characters or fewer.';
  if (!values.last_name) errors.last_name = 'Enter a last name.';
  else if (tooLong('last_name')) errors.last_name = 'Last name must be 100 characters or fewer.';

  if (values.email && (!isEmail(values.email) || tooLong('email'))) errors.email = 'Enter an email address like name@example.com.';
  if (values.phone && !isPhone(values.phone)) errors.phone = 'Enter a phone number using digits, spaces, dashes or a leading +.';
  if (!values.email && !values.phone) errors.email = 'Add an email address or a phone number.';

  if (!errors.email && values.email) {
    const existing = await Contact.findByEmail(values.email);
    if (existing && existing.id !== currentId) {
      errors.email = `${existing.first_name} ${existing.last_name} (contact #${existing.id}) already uses this email. Open that record instead.`;
    }
  }

  if (!isOption(CONTACT_TYPES, values.type)) errors.type = 'Choose a contact type.';
  if (tooLong('organization_name')) errors.organization_name = 'Organization name must be 200 characters or fewer.';
  if (!isOption(CONTACT_STATUSES, values.status)) errors.status = 'Choose a status.';
  if (values.pillar_key && !isOption(PILLARS, values.pillar_key)) errors.pillar_key = 'Choose a pillar from the list.';
  if (values.owner_id && !owners.some((o) => o.id === toId(values.owner_id))) errors.owner_id = 'Choose an owner from the list.';
  return errors;
}

const contactData = (values) => ({
  first_name: values.first_name,
  last_name: values.last_name,
  email: values.email || null,
  phone: values.phone || null,
  organization_name: values.organization_name || null,
  type: values.type,
  status: values.status,
  pillar_key: values.pillar_key || null,
  owner_id: toId(values.owner_id),
});

async function renderForm(res, { contact = null, values, errors = {} }) {
  res.render('admin/crm/form', {
    title: TITLE(contact ? `Edit ${contact.first_name} ${contact.last_name}` : 'Add contact'),
    activeNav: 'crm',
    breadcrumbs: contact
      ? [{ label: 'Inquiries & contacts', href: BASE }, { label: `${contact.first_name} ${contact.last_name}`, href: `${BASE}/${contact.id}` }, { label: 'Edit' }]
      : [{ label: 'Inquiries & contacts', href: BASE }, { label: 'Add contact' }],
    ...OPTIONS,
    owners: await User.getAssignable(),
    contact,
    values,
    errors,
  });
}

function showNewContact(req, res) {
  const values = readValues({}, CONTACT_FIELDS);
  values.status = 'new';
  values.owner_id = String(req.session.user.id);
  if (isOption(CONTACT_TYPES, req.query.type)) values.type = req.query.type;
  return renderForm(res, { values });
}

async function createContact(req, res) {
  const values = readValues(req.body, CONTACT_FIELDS);
  const errors = await validateContact(values, await User.getAssignable());
  if (hasErrors(errors)) return renderForm(res.status(422), { values, errors });

  const actor = req.session.user;
  const contact = await db.transaction(async (trx) => {
    const row = await Contact.create(contactData(values), trx);
    await Contact.logActivity({ contact_id: row.id, actor_id: actor.id, activity_type: 'created', to_value: 'Added by staff' }, trx);
    if (row.owner_id) await Contact.logActivity({ contact_id: row.id, actor_id: actor.id, activity_type: 'owner_assigned', to_value: String(row.owner_id) }, trx);
    return row;
  });
  await notifyNewOwner(contact, actor);
  req.flash('success', `${contact.first_name} ${contact.last_name} was added.`);
  res.redirect(303, `${BASE}/${contact.id}`);
}

async function loadContact(req, res) {
  const id = toId(req.params.id);
  const contact = id && await Contact.getById(id);
  if (!contact) {
    res.status(404).render('errors/404', { title: TITLE('Contact not found') });
    return null;
  }
  return contact;
}

async function showEditContact(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const values = {};
  for (const f of CONTACT_FIELDS) values[f] = contact[f] == null ? '' : String(contact[f]);
  return renderForm(res, { contact, values });
}

// Fields whose change is worth a line on the timeline (status and owner have their own entries).
const TRACKED = { first_name: 'First name', last_name: 'Last name', email: 'Email', phone: 'Phone', organization_name: 'Organization', type: 'Type', pillar_key: 'Pillar' };

async function updateContact(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const values = readValues(req.body, CONTACT_FIELDS);
  const errors = await validateContact(values, await User.getAssignable(), contact.id);
  if (hasErrors(errors)) return renderForm(res.status(422), { contact, values, errors });

  const data = contactData(values);
  const actor = req.session.user;
  const changed = Object.keys(TRACKED).filter((k) => (contact[k] ?? null) !== (k === 'email' ? Contact.normalizeEmail(data[k]) : data[k]));
  await db.transaction(async (trx) => {
    await Contact.update(contact.id, data, trx);
    if (changed.length) {
      await Contact.logActivity({ contact_id: contact.id, actor_id: actor.id, activity_type: 'updated', to_value: changed.map((k) => TRACKED[k]).join(', ') }, trx);
    }
    await recordStatusChange(trx, contact, data.status, actor);
    await recordOwnerChange(trx, contact, data.owner_id, actor);
  });
  if (data.owner_id !== contact.owner_id) await notifyNewOwner({ ...contact, ...data }, actor);
  req.flash('success', 'Contact details saved.');
  res.redirect(303, `${BASE}/${contact.id}`);
}

async function removeContact(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  await Contact.remove(contact.id);
  req.flash('success', `${contact.first_name} ${contact.last_name} and their inquiries, notes and history were deleted.`);
  res.redirect(303, BASE);
}

// ---------- detail ----------

async function showContact(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const [inquiries, notes, people, activity, donations, owners] = await Promise.all([
    Inquiry.getByContact(contact.id),
    Contact.getNotes(contact.id),
    Contact.getPeople(contact.id),
    Contact.getActivity(contact.id),
    Contact.getDonations(contact.id),
    User.getAssignable(),
  ]);

  const holidays = await Holiday.getDatesFrom(localDay(inquiries.at(-1)?.submitted_at || new Date()));
  for (const i of inquiries) {
    i.daysWaiting = i.first_response_at ? null : businessDaysBetween(i.submitted_at, new Date(), holidays);
  }
  const [triage, replies] = await Promise.all([
    Triage.getForInquiries(inquiries.map((i) => i.id)),
    ReplyDraft.getForContact(contact.id),
  ]);
  const userNames = new Map(owners.map((o) => [String(o.id), o.name]));
  const totals = { gift: 0, pledge: 0 };
  for (const d of donations) totals[d.kind] += Number(d.amount);

  res.render('admin/crm/detail', {
    title: TITLE(`${contact.first_name} ${contact.last_name}`),
    activeNav: 'crm',
    breadcrumbs: [{ label: 'Inquiries & contacts', href: BASE }, { label: `${contact.first_name} ${contact.last_name}` }],
    ...OPTIONS,
    contact,
    inquiries,
    notes,
    people,
    activity,
    donations,
    donationTotals: totals,
    owners,
    userNames,
    fmt,
    today: localDay(new Date()),
    aiOn: aiOn(),
    triage,
    replies,
    replyLimits: { subject: replyService.SUBJECT_MAX, body: replyService.BODY_MAX },
  });
}

// ---------- status + owner ----------

// Any move out of 'new' (or between stages) means someone has acted on the inquiries.
async function recordStatusChange(trx, contact, status, actor) {
  if (status === contact.status) return;
  await Contact.logActivity({ contact_id: contact.id, actor_id: actor.id, activity_type: 'status_changed', from_value: contact.status, to_value: status }, trx);
  if (status !== 'new') await respond(trx, contact.id, actor);
}

async function recordOwnerChange(trx, contact, ownerId, actor) {
  if (ownerId === contact.owner_id) return;
  await Contact.logActivity({
    contact_id: contact.id,
    actor_id: actor.id,
    activity_type: 'owner_assigned',
    from_value: contact.owner_id ? String(contact.owner_id) : null,
    to_value: ownerId ? String(ownerId) : null,
  }, trx);
}

// Mark unanswered inquiries as responded, and note when SRCA last reached out.
async function respond(trx, contactId, actor, inquiryId = null) {
  const rows = await Inquiry.markResponded(contactId, actor.id, inquiryId, trx);
  if (rows.length) {
    await Contact.update(contactId, { last_contacted_at: trx.fn.now() }, trx);
    await Contact.logActivity({ contact_id: contactId, actor_id: actor.id, activity_type: 'inquiry_responded', details: { inquiry_ids: rows.map((r) => r.id) } }, trx);
  }
  return rows;
}

// Email the new owner, unless they assigned the record to themselves.
async function notifyNewOwner(contact, actor) {
  if (!contact.owner_id || contact.owner_id === actor.id) return;
  const owner = await User.getById(contact.owner_id);
  if (owner?.active && await sendOwnerAssigned(owner, contact, actor)) {
    await Contact.logActivity({ contact_id: contact.id, actor_id: actor.id, activity_type: 'email_sent', to_value: `Owner notice to ${owner.name}` });
  }
}

// POST /admin/crm/:id/status. A form post redirects back; the board's drag and drop
// (public/js/crm.js, Accept: application/json) gets JSON with the new headline counts instead.
async function changeStatus(req, res) {
  const wantsJson = req.accepts(['html', 'json']) === 'json';
  const contact = await loadContact(req, res);
  if (!contact) return;
  const status = req.body.status;
  if (!isOption(CONTACT_STATUSES, status)) {
    if (wantsJson) return res.status(422).json({ error: 'Choose a status from the list.' });
    req.flash('error', 'Choose a status from the list.');
    return res.redirect(303, backTo(req, `${BASE}/${contact.id}`));
  }
  if (status !== contact.status) {
    await db.transaction(async (trx) => {
      await Contact.update(contact.id, { status }, trx);
      await recordStatusChange(trx, contact, status, req.session.user);
    });
  }
  const message = `${contact.first_name} ${contact.last_name} moved to ${fmt.label(CONTACT_STATUSES, status)}.`;
  if (wantsJson) {
    const [summary, staleCount] = await Promise.all([Contact.getSummary(), Contact.countNeedingResponse()]);
    return res.json({ status, message, summary, staleCount });
  }
  if (status !== contact.status) req.flash('success', message);
  res.redirect(303, backTo(req, `${BASE}/${contact.id}`));
}

async function assignOwner(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const ownerId = toId(req.body.owner_id);
  const owners = await User.getAssignable();
  if (req.body.owner_id && !owners.some((o) => o.id === ownerId)) {
    req.flash('error', 'Choose an owner from the list.');
    return res.redirect(303, backTo(req, `${BASE}/${contact.id}`));
  }
  if (ownerId !== contact.owner_id) {
    await db.transaction(async (trx) => {
      await Contact.update(contact.id, { owner_id: ownerId }, trx);
      await recordOwnerChange(trx, contact, ownerId, req.session.user);
    });
    await notifyNewOwner({ ...contact, owner_id: ownerId }, req.session.user);
    const owner = owners.find((o) => o.id === ownerId);
    req.flash('success', owner ? `${owner.name} now owns this contact${owner.id !== req.session.user.id ? ' and has been emailed' : ''}.` : 'Owner removed.');
  }
  res.redirect(303, backTo(req, `${BASE}/${contact.id}`));
}

// ---------- notes ----------

async function addNote(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
  if (!body || body.length > 5000) {
    req.flash('error', body ? 'Keep notes to 5,000 characters or fewer.' : 'Write something before adding the note.');
    return res.redirect(303, `${BASE}/${contact.id}#notes`);
  }
  const actor = req.session.user;
  await db.transaction(async (trx) => {
    const note = await Contact.addNote({ contact_id: contact.id, author_id: actor.id, body }, trx);
    await Contact.logActivity({ contact_id: contact.id, actor_id: actor.id, activity_type: 'note_added', details: { note_id: note.id } }, trx);
    if (req.body.replied === '1') await respond(trx, contact.id, actor);
    await Contact.update(contact.id, {}, trx); // bump updated_at so the board shows recent activity
  });
  req.flash('success', 'Note added.');
  res.redirect(303, `${BASE}/${contact.id}#notes`);
}

async function removeNote(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const note = await Contact.getNote(contact.id, toId(req.params.noteId));
  if (!note) return res.status(404).render('errors/404', { title: TITLE('Note not found') });
  const actor = req.session.user;
  if (note.author_id !== actor.id && actor.role !== 'admin') {
    return res.status(403).render('errors/403', { title: TITLE('Access denied') });
  }
  await db.transaction(async (trx) => {
    await Contact.removeNote(contact.id, note.id, trx);
    await Contact.logActivity({ contact_id: contact.id, actor_id: actor.id, activity_type: 'note_deleted' }, trx);
  });
  req.flash('success', 'Note deleted.');
  res.redirect(303, `${BASE}/${contact.id}#notes`);
}

// ---------- inquiries ----------

async function markResponded(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const inquiryId = toId(req.params.inquiryId);
  const rows = await db.transaction(async (trx) => {
    const answered = await respond(trx, contact.id, req.session.user, inquiryId);
    // Answering a brand-new contact moves it along the pipeline too.
    if (answered.length && contact.status === 'new') {
      await Contact.update(contact.id, { status: 'contacted' }, trx);
      await Contact.logActivity({ contact_id: contact.id, actor_id: req.session.user.id, activity_type: 'status_changed', from_value: 'new', to_value: 'contacted' }, trx);
    }
    return answered;
  });
  req.flash('success', rows.length ? 'Marked as responded.' : 'That inquiry was already marked as responded.');
  res.redirect(303, backTo(req, `${BASE}/${contact.id}#inquiries`));
}

async function removeInquiry(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const removed = await Inquiry.remove(contact.id, toId(req.params.inquiryId));
  if (!removed) return res.status(404).render('errors/404', { title: TITLE('Inquiry not found') });
  await Contact.logActivity({ contact_id: contact.id, actor_id: req.session.user.id, activity_type: 'updated', to_value: 'Inquiry deleted' });
  req.flash('success', 'Inquiry deleted.');
  res.redirect(303, `${BASE}/${contact.id}#inquiries`);
}

// ---------- AI triage (suggestions; staff decide) ----------

// The inquiry, only if it belongs to this contact.
async function loadInquiry(req, res, contact) {
  const inquiryId = toId(req.params.inquiryId);
  const inquiry = inquiryId && (await Inquiry.getByContact(contact.id)).find((i) => i.id === inquiryId);
  if (!inquiry) res.status(404).render('errors/404', { title: TITLE('Inquiry not found') });
  return inquiry || null;
}

// How long the button waits for the batch before answering. Beanstalk's proxy gives up after 60 seconds;
// anything not finished by then keeps running and appears on the board when the page is refreshed.
const TRIAGE_WAIT_MS = 40 * 1000;
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

// POST /admin/crm/triage — AI triage for every New contact that hasn't been triaged (or whose last try failed).
async function triageNew(req, res) {
  const back = backTo(req, BASE);
  if (!aiOn()) {
    req.flash('error', 'AI triage isn’t switched on yet. An admin needs to add ANTHROPIC_API_KEY.');
    return res.redirect(303, back);
  }
  const { pending, pendingContacts, runningContacts } = await triageService.getPending();
  if (!pending.length) {
    req.flash('success', runningContacts
      ? `Triage is already running for ${plural(runningContacts, 'contact')}. Refresh in a minute to see the results.`
      : 'Every new contact has already been triaged.');
    return res.redirect(303, back);
  }

  const batch = triageService.startBatch(pending);
  let timer;
  const summary = await Promise.race([batch, new Promise((resolve) => { timer = setTimeout(resolve, TRIAGE_WAIT_MS, null); })]);
  clearTimeout(timer);
  if (!summary) {
    req.flash('success', `Triage is still running for some of the ${plural(pendingContacts, 'new contact')}. Refresh in a minute to see the rest.`);
  } else if (!summary.failed) {
    req.flash('success', `Triaged ${plural(pendingContacts, 'new contact')}. Open a card to review the AI’s suggestions.`);
  } else {
    const reason = [...summary.errors][0];
    req.flash('error', `${summary.done ? `${plural(summary.done, 'inquiry', 'inquiries')} triaged; ` : ''}${plural(summary.failed, 'inquiry', 'inquiries')} didn’t finish${reason ? `: ${reason}` : '.'} Select the button again to retry.`);
  }
  res.redirect(303, back);
}

async function decideTriage(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const inquiry = await loadInquiry(req, res, contact);
  if (!inquiry) return;
  const anchor = `${BASE}/${contact.id}#inquiry-${inquiry.id}`;
  const triage = await Triage.getByInquiry(inquiry.id);
  if (!triage || triage.status !== 'done') {
    req.flash('error', 'There are no AI suggestions to review for this inquiry.');
    return res.redirect(303, anchor);
  }

  const owners = await User.getAssignable();
  const v = readValues(req.body, ['type', 'pillar_key', 'likely_value', 'owner_id', 'spam']);
  const chosen = {
    type: v.type,
    pillar: v.pillar_key || null,
    value: v.likely_value,
    owner_id: toId(v.owner_id),
    spam: v.spam === 'yes',
  };
  const invalid = !isOption(CONTACT_TYPES, chosen.type)
    || (chosen.pillar && !isOption(PILLARS, chosen.pillar))
    || !isOption(LIKELY_VALUES, chosen.value)
    || (v.owner_id && !owners.some((o) => o.id === chosen.owner_id))
    || !['yes', 'no'].includes(v.spam);
  if (invalid) {
    req.flash('error', 'Choose a value from each list before saving the review.');
    return res.redirect(303, anchor);
  }

  const actor = req.session.user;
  const changed = await db.transaction(async (trx) => {
    const overridden = await Triage.recordDecision(triage, contact.id, chosen, actor.id, trx);
    const updates = { type: chosen.type, pillar_key: chosen.pillar };
    if (chosen.owner_id !== contact.owner_id) {
      updates.owner_id = chosen.owner_id;
      await recordOwnerChange(trx, contact, chosen.owner_id, actor);
    }
    // Confirmed spam: close the contact. Like any move along the pipeline, that also clears "needs a response".
    if (chosen.spam && contact.status !== 'closed') {
      updates.status = 'closed';
      await recordStatusChange(trx, contact, 'closed', actor);
    }
    await Contact.update(contact.id, updates, trx);
    await Contact.logActivity({
      contact_id: contact.id, actor_id: actor.id, activity_type: 'updated',
      to_value: overridden.length ? `Reviewed AI triage (changed: ${overridden.join(', ')})` : 'Reviewed AI triage (accepted all)',
      details: { inquiry_id: inquiry.id, overridden },
    }, trx);
    return overridden;
  });
  if (chosen.owner_id !== contact.owner_id) await notifyNewOwner({ ...contact, owner_id: chosen.owner_id }, actor);

  req.flash('success', [
    chosen.spam ? 'Marked as spam and closed.' : 'Triage saved.',
    changed.length ? `You changed ${changed.length} of the AI’s suggestions (${changed.join(', ')}); that’s logged.` : 'You accepted every AI suggestion.',
  ].join(' '));
  res.redirect(303, anchor);
}

// ---------- reply drafts ----------

async function draftReply(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const inquiry = await loadInquiry(req, res, contact);
  if (!inquiry) return;
  const actor = req.session.user;
  const d = await replyService.draft({ contact, inquiry, staff: actor });
  await ReplyDraft.create({
    contact_id: contact.id, inquiry_id: inquiry.id, source: d.source, model: d.model,
    draft_subject: d.subject, draft_body: d.body, created_by: actor.id,
  });
  req.flash(d.source === 'ai' ? 'success' : 'error', d.notice);
  res.redirect(303, `${BASE}/${contact.id}#inquiry-${inquiry.id}`);
}

async function loadDraft(req, res, contact) {
  const draftId = toId(req.params.draftId);
  const draft = draftId && await ReplyDraft.getById(contact.id, draftId);
  if (!draft) res.status(404).render('errors/404', { title: TITLE('Draft not found') });
  return draft || null;
}

async function sendReply(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const draft = await loadDraft(req, res, contact);
  if (!draft) return;
  const anchor = `${BASE}/${contact.id}#inquiry-${draft.inquiry_id}`;
  if (draft.sent_at || draft.discarded_at) {
    req.flash('error', draft.sent_at ? 'This reply was already sent.' : 'This draft was discarded.');
    return res.redirect(303, anchor);
  }
  const subject = typeof req.body.subject === 'string' ? req.body.subject.trim() : '';
  const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
  let problem = null;
  if (!contact.email) problem = 'This contact has no email address. Reply by phone, then add a note.';
  else if (!subject || subject.length > replyService.SUBJECT_MAX) problem = `Give the email a subject of up to ${replyService.SUBJECT_MAX} characters.`;
  else if (/[\r\n]/.test(subject)) problem = 'The subject must be on one line.';
  else if (!body || body.length > replyService.BODY_MAX) problem = `Write a reply of up to ${replyService.BODY_MAX.toLocaleString('en-AU')} characters.`;
  if (problem) {
    req.flash('error', problem);
    return res.redirect(303, anchor);
  }

  const actor = req.session.user;
  if (!await emailReply(contact, subject, body, actor)) {
    req.flash('error', 'The email couldn’t be sent. Your draft is kept; try again in a few minutes.');
    return res.redirect(303, anchor);
  }
  await db.transaction(async (trx) => {
    const sent = await ReplyDraft.markSent(draft.id, { sent_to: contact.email, sent_subject: subject, sent_body: body, sent_by: actor.id }, trx);
    if (!sent) return;
    await Contact.logActivity({ contact_id: contact.id, actor_id: actor.id, activity_type: 'email_sent', to_value: `Reply: ${subject}`.slice(0, 200), details: { reply_draft_id: draft.id } }, trx);
    const answered = await respond(trx, contact.id, actor, draft.inquiry_id);
    if (answered.length && contact.status === 'new') {
      await Contact.update(contact.id, { status: 'contacted' }, trx);
      await Contact.logActivity({ contact_id: contact.id, actor_id: actor.id, activity_type: 'status_changed', from_value: 'new', to_value: 'contacted' }, trx);
    }
  });
  req.flash('success', `Reply sent to ${contact.email}. Their answer will come to you.`);
  res.redirect(303, anchor);
}

async function discardReply(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const draft = await loadDraft(req, res, contact);
  if (!draft) return;
  await ReplyDraft.discard(contact.id, draft.id);
  req.flash('success', 'Draft discarded.');
  res.redirect(303, `${BASE}/${contact.id}#inquiry-${draft.inquiry_id}`);
}

// ---------- additional people ----------

const PERSON_FIELDS = ['name', 'title', 'email', 'phone', 'is_primary'];

async function addPerson(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const v = readValues(req.body, PERSON_FIELDS);
  const problem = !v.name ? 'Enter the person’s name.'
    : v.name.length > 200 ? 'Name must be 200 characters or fewer.'
      : v.title.length > 100 ? 'Role must be 100 characters or fewer.'
        : v.email && (!isEmail(v.email) || v.email.length > 254) ? 'Enter an email address like name@example.com.'
          : v.phone && !isPhone(v.phone) ? 'Enter a phone number using digits, spaces, dashes or a leading +.'
            : null;
  if (problem) {
    req.flash('error', `Couldn't add that person: ${problem}`);
    return res.redirect(303, `${BASE}/${contact.id}#people`);
  }
  const actor = req.session.user;
  await db.transaction(async (trx) => {
    await Contact.addPerson({
      contact_id: contact.id, name: v.name, title: v.title || null, email: v.email || null, phone: v.phone || null, is_primary: v.is_primary === '1',
    }, trx);
    await Contact.logActivity({ contact_id: contact.id, actor_id: actor.id, activity_type: 'person_added', to_value: v.name }, trx);
  });
  req.flash('success', `${v.name} was added.`);
  res.redirect(303, `${BASE}/${contact.id}#people`);
}

async function removePerson(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const person = await Contact.removePerson(contact.id, toId(req.params.personId));
  if (!person) return res.status(404).render('errors/404', { title: TITLE('Person not found') });
  await Contact.logActivity({ contact_id: contact.id, actor_id: req.session.user.id, activity_type: 'person_removed', from_value: person.name });
  req.flash('success', `${person.name} was removed.`);
  res.redirect(303, `${BASE}/${contact.id}#people`);
}

// ---------- donations ----------

async function addDonation(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const v = readValues(req.body, ['kind', 'amount', 'occurred_on', 'note']);
  const amount = Number(v.amount.replace(/,/g, ''));
  const problem = !isOption(DONATION_KINDS, v.kind) ? 'choose gift or pledge.'
    : !(amount > 0 && amount < 1e10) || !/^\d+(\.\d{1,2})?$/.test(v.amount.replace(/,/g, '')) ? 'enter an amount like 250 or 250.50.'
      : !/^\d{4}-\d{2}-\d{2}$/.test(v.occurred_on) || Number.isNaN(Date.parse(v.occurred_on)) ? 'enter the date.'
        : v.note.length > 1000 ? 'keep the note to 1,000 characters.'
          : null;
  if (problem) {
    req.flash('error', `Couldn't record that: ${problem}`);
    return res.redirect(303, `${BASE}/${contact.id}#giving`);
  }
  const actor = req.session.user;
  await db.transaction(async (trx) => {
    await Contact.addDonation({
      contact_id: contact.id, kind: v.kind, amount, occurred_on: v.occurred_on, note: v.note || null, recorded_by: actor.id,
    }, trx);
    await Contact.logActivity({
      contact_id: contact.id, actor_id: actor.id, activity_type: 'donation_recorded', to_value: `${fmt.label(DONATION_KINDS, v.kind)}: ${fmt.money(amount)}`,
    }, trx);
  });
  req.flash('success', `${fmt.label(DONATION_KINDS, v.kind)} of ${fmt.money(amount)} recorded.`);
  res.redirect(303, `${BASE}/${contact.id}#giving`);
}

async function removeDonation(req, res) {
  const contact = await loadContact(req, res);
  if (!contact) return;
  const donation = await Contact.removeDonation(contact.id, toId(req.params.donationId));
  if (!donation) return res.status(404).render('errors/404', { title: TITLE('Record not found') });
  await Contact.logActivity({
    contact_id: contact.id, actor_id: req.session.user.id, activity_type: 'updated', to_value: `Deleted ${donation.kind} of ${fmt.money(donation.amount)}`,
  });
  req.flash('success', 'Giving record deleted.');
  res.redirect(303, `${BASE}/${contact.id}#giving`);
}

module.exports = {
  loadNavCounts,
  showBoard,
  exportCsv,
  showNewContact,
  createContact,
  showContact,
  showEditContact,
  updateContact,
  removeContact,
  changeStatus,
  assignOwner,
  addNote,
  removeNote,
  markResponded,
  removeInquiry,
  triageNew,
  decideTriage,
  draftReply,
  sendReply,
  discardReply,
  addPerson,
  removePerson,
  addDonation,
  removeDonation,
};
