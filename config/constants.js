/**
 * FILE: config/constants.js — Shared option lists
 *
 * PURPOSE: One source for values used by forms, validation and the CRM, so keys stay consistent
 *          between what the public submits (Page 4) and what staff filter on (Page 5).
 *
 * The database CHECK constraints are generated from these lists by the migrations
 * (db/migrations/20261202000000_align_accounts_and_crm_with_erd.js). Adding a value later needs a migration that updates the CHECK.
 * Always use these lists in forms and validation; never hard-code the values.
 */

const PILLARS = [
  {
    key: 'education',
    label: 'Education',
    short: 'Education',
    icon: 'graduation-cap',
    body: 'Tuition, uniforms, books and mentoring for children and youth from nursery to Form 7.',
  },
  {
    key: 'basic_needs',
    label: 'Basic Human Needs',
    short: 'Basic needs',
    icon: 'heart-handshake',
    body: 'Home repairs, water tanks and sanitation, and emergency relief for widows, the elderly and families in need.',
  },
  {
    key: 'jobs',
    label: 'Job Creation',
    short: 'Jobs',
    icon: 'hammer',
    body: 'Paid work on SRCA projects and support that helps families build lasting self-reliance.',
  },
];

// Who is reaching out. Stored on contacts.type; the CRM filters on these.
const CONTACT_TYPES = [
  { value: 'individual', label: 'Individual' },
  { value: 'business', label: 'Business' },
  { value: 'university', label: 'University or school' },
  { value: 'funder', label: 'Foundation or funder' },
  { value: 'organization', label: 'Church or community group' },
];

// Where a contact is in the relationship. Stored on contacts.status; Page 5 filters and updates it.
const CONTACT_STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'in_conversation', label: 'In conversation' },
  { value: 'partner', label: 'Partner/Donor' },
  { value: 'closed', label: 'Closed' },
];

// How they want to help. Stored on inquiries.interest.
const INTERESTS = [
  { value: 'donate', label: 'Give or donate' },
  { value: 'volunteer', label: 'Volunteer' },
  { value: 'partner', label: 'Partner with SRCA' },
  { value: 'sponsor', label: 'Sponsor a project' },
  { value: 'university_project', label: 'University student project' },
  { value: 'other', label: 'Something else' },
];

// Staff login roles (users.role). Enforced by middleware/auth.js; the public never logs in.
//   viewer  read-only: sees the CRM and records, changes nothing
//   editor  day-to-day staff: edits contacts, notes, statuses, owners; edits and publishes site content
//   admin   everything an editor can do, plus deleting records, CSV export and managing team accounts
const ROLES = [
  { value: 'admin', label: 'Admin', access: 'Admin access', description: 'Everything an editor can do, plus deleting records, CSV export and managing team accounts.' },
  { value: 'editor', label: 'Editor', access: 'Editor access', description: 'Adds and updates contacts, notes, statuses and owners, and edits and publishes site content. Can’t delete or export.' },
  { value: 'viewer', label: 'Viewer', access: 'View-only access', description: 'Can look at everything in the workspace but can’t change anything.' },
];

// Pledge vs. received gift on a donor record (contact_donations.kind).
const DONATION_KINDS = [
  { value: 'gift', label: 'Gift received' },
  { value: 'pledge', label: 'Pledge' },
];

// Business days without a staff response before an inquiry is flagged (Page 5).
// AI triage (services/triage.service.js): how promising an inquiry looks. Same list as the CHECKs in
// db/migrations/20261203000001_ai_assist.js.
const LIKELY_VALUES = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

const STALE_AFTER_BUSINESS_DAYS = 5;

// SRCA works on Solomon Islands time; business days and "today" are counted in this zone.
const TIME_ZONE = 'Pacific/Guadalcanal';

// Solomon Islands provinces plus Honiara (projects.province). Same list as the CHECK in
// db/migrations/20261202000002_create_site_content_tables.js.
const PROVINCES = [
  'Central', 'Choiseul', 'Guadalcanal', 'Isabel', 'Makira-Ulawa', 'Malaita',
  'Rennell and Bellona', 'Temotu', 'Western', 'Honiara',
].map((p) => ({ value: p, label: p === 'Honiara' ? 'Honiara (Capital Territory)' : p }));

// projects.status (CHECK in the same migration).
const PROJECT_STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
];

// field_entries.entry_type and .status: reports synced from the field app (Pages 8 → 9).
const FIELD_ENTRY_TYPES = [
  { value: 'visit', label: 'Site visit' },
  { value: 'people_served', label: 'People served' },
  { value: 'business_metrics', label: 'Business figures' },
];
const FIELD_ENTRY_STATUSES = [
  { value: 'pending_review', label: 'Waiting for review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'conflict', label: 'Conflict' },
];

// Photo & story consent (consents table, Page 7). Values match the CHECKs in
// db/migrations/20261202000004_create_consent_and_media_tables.js.
const CONSENT_RELATIONSHIPS = [
  { value: 'self', label: 'The person in the photo' },
  { value: 'parent', label: 'Parent' },
  { value: 'guardian', label: 'Legal guardian' },
  { value: 'other', label: 'Someone else' },
];
const CONSENT_METHODS = [
  { value: 'written_form', label: 'Signed form' },
  { value: 'verbal', label: 'Spoken (verbal)' },
  { value: 'digital', label: 'Online or by message' },
];
const CONSENT_SCOPES = [
  { value: 'all', label: 'Everywhere (website, social media and print)' },
  { value: 'website', label: 'Website only' },
  { value: 'social', label: 'Social media only' },
  { value: 'print', label: 'Print only' },
];
// Where a photo stands for use on the public website (models/consent.model.js statusOf).
const PHOTO_CONSENT_STATUSES = [
  { value: 'missing', label: 'Needs consent', usable: false },
  { value: 'guardian_needed', label: 'Child: needs parent consent', usable: false },
  { value: 'not_for_website', label: 'Consent doesn’t cover the website', usable: false },
  { value: 'withdrawn', label: 'Consent withdrawn', usable: false },
  { value: 'ok', label: 'Consent on file', usable: true },
  { value: 'no_people', label: 'No people shown', usable: true },
];
// Documents on the Transparency page (Page 6 Documents, documents.type). Each type has its own card there.
// The table's CHECK also allows 'financial', which no page shows yet, so it isn't offered here.
const DOCUMENT_TYPES = [
  { value: 'annual_report', label: 'Annual report', icon: 'file-text' },
  { value: 'governance', label: 'Governance document', icon: 'shield-check' },
];

module.exports = {
  PILLARS, CONTACT_TYPES, CONTACT_STATUSES, INTERESTS, ROLES, DONATION_KINDS, STALE_AFTER_BUSINESS_DAYS, TIME_ZONE, LIKELY_VALUES,
  PROVINCES, PROJECT_STATUSES, FIELD_ENTRY_TYPES, FIELD_ENTRY_STATUSES,
  CONSENT_RELATIONSHIPS, CONSENT_METHODS, CONSENT_SCOPES, PHOTO_CONSENT_STATUSES, DOCUMENT_TYPES,
};
