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

const { PILLARS } = require('../config/constants');

// TODO: Placeholder projects. Replace with published rows from the projects table (db/ERD.md).
// Field names already match the table's columns, so the view won't need to change.
const SAMPLE_PROJECTS = [
  { id: 1, name: 'Auki Clean Water Project', pillar_key: 'basic_needs', province: 'Malaita', lat: -8.77, lng: 160.7, summary: 'Water tanks and washing sinks for families in Auki.' },
  { id: 2, name: 'Honiara Tuition Sponsorships', pillar_key: 'education', province: 'Guadalcanal', lat: -9.43, lng: 159.95, summary: 'School fees, uniforms and books for students from families without a steady income.' },
  { id: 3, name: 'Gizo Home Repair Crew', pillar_key: 'jobs', province: 'Western', lat: -8.1, lng: 156.84, summary: 'Local workers employed to repair homes for widows and elderly families.' },
  { id: 4, name: 'Buala School Supplies', pillar_key: 'education', province: 'Isabel', lat: -8.14, lng: 159.59, summary: 'Books, uniforms and classroom materials for village schools.' },
  { id: 5, name: 'Kirakira Home Repairs', pillar_key: 'basic_needs', province: 'Makira-Ulawa', lat: -10.45, lng: 161.92, summary: 'Structural repairs and storm reinforcement for vulnerable families.' },
  { id: 6, name: 'Tulagi Water Tank Installers', pillar_key: 'jobs', province: 'Central', lat: -9.1, lng: 160.15, summary: 'Paid work installing water tanks and washing sinks in nearby villages.' },
];

function showHome(req, res) {
  res.render('public/home/index', {
    title: 'Solomon Rise & Care Association: Rising Together, Caring Forever',
    description: 'Solomon Rise and Care Association helps families in the Solomon Islands through education support, home repairs, clean water and humanitarian aid.',
    pillars: PILLARS,
    projects: SAMPLE_PROJECTS,
  });
}

module.exports = { showHome };
