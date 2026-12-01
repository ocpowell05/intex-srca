/**
 * FILE: controllers/home.controller.js — PAGE 2: Home
 *
 * FUNCTIONS TO BUILD: showHome, showPillar, showMap, mapData
 *   - Load PUBLISHED content only (content.model.js, from Page 6)
 *   - Load headline results + as-of dates (result.model.js, calculated by Page 10)
 *   - Load stories/photos that have valid, non-withdrawn consent (Page 7)
 *   - Map data: approved field entries with GPS + project/business details (Page 9)
 *
 * MODELS: content, organization, pillar, story, photo, consent, result, fieldEntry, business
 * VIEWS: views/public/home/*
 */

const PILLARS = [
  {
    key: 'education',
    label: 'Education',
    short: 'Education',
    icon: 'graduation-cap',
    body: 'Tutoring, school supplies and scholarships so every child can learn and dream bigger.',
  },
  {
    key: 'basic_needs',
    label: 'Basic Human Needs',
    short: 'Basic needs',
    icon: 'heart-handshake',
    body: 'Clean water, food security and health supplies for families who need them most.',
  },
  {
    key: 'jobs',
    label: 'Job Creation',
    short: 'Jobs',
    icon: 'hammer',
    body: 'Training, tools and cooperatives that turn local skills into lasting livelihoods.',
  },
];

// TODO: Placeholder projects. Replace with approved projects from the database (Page 9)
// once the projects/field_entries migrations exist.
const SAMPLE_PROJECTS = [
  { id: 1, name: 'Auki Clean Water Project', pillar: 'basic_needs', province: 'Malaita', lat: -8.77, lng: 160.7, summary: 'Rain tanks and a filtered tap stand for families in Auki.' },
  { id: 2, name: 'Honiara Homework Club', pillar: 'education', province: 'Guadalcanal', lat: -9.43, lng: 159.95, summary: 'After-school tutoring and reading help for primary students.' },
  { id: 3, name: 'Gizo Fishing Cooperative', pillar: 'jobs', province: 'Western', lat: -8.1, lng: 156.84, summary: 'Boats, nets and bookkeeping training for a local fishing co-op.' },
  { id: 4, name: 'Buala School Supplies', pillar: 'education', province: 'Isabel', lat: -8.14, lng: 159.59, summary: 'Books, uniforms and classroom materials for village schools.' },
  { id: 5, name: 'Kirakira Family Gardens', pillar: 'basic_needs', province: 'Makira-Ulawa', lat: -10.45, lng: 161.92, summary: 'Seeds, tools and training for household food gardens.' },
  { id: 6, name: 'Tulagi Sewing Collective', pillar: 'jobs', province: 'Central', lat: -9.1, lng: 160.15, summary: 'Sewing machines and small-business training for local women.' },
];

function showHome(req, res) {
  res.render('public/home/index', {
    title: 'Solomon Rise & Care Association: Lifting the Solomon Islands',
    description: 'SRCA supports communities across the Solomon Islands through education, basic human needs and job creation. Explore our projects.',
    pillars: PILLARS,
    projects: SAMPLE_PROJECTS,
  });
}

module.exports = { showHome };
