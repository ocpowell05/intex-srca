/**
 * FILE: config/constants.js — Shared option lists
 *
 * PURPOSE: One source for values used by forms, validation and the CRM, so keys stay consistent
 *          between what the public submits (Page 4) and what staff filter on (Page 5).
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

// How they want to help. Stored on inquiries.interest.
const INTERESTS = [
  { value: 'donate', label: 'Give or donate' },
  { value: 'volunteer', label: 'Volunteer' },
  { value: 'partner', label: 'Partner with SRCA' },
  { value: 'sponsor', label: 'Sponsor a project' },
  { value: 'university_project', label: 'University student project' },
  { value: 'other', label: 'Something else' },
];

module.exports = { PILLARS, CONTACT_TYPES, INTERESTS };
