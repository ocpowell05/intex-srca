/**
 * Demo projects for LOCAL DEVELOPMENT: a few projects with field reports and photos, so the
 * project management pages (/admin/projects) and the review queue have something to show without a phone.
 *
 *   - Projects across the three pillars, one completed and one not yet on the website
 *   - Field reports from the demo staff (created by 02_demo_crm.js) in every review status
 *   - Photos: copies of images already in public/images, placed in uploads/demo/
 *
 * Runs only against a database on this computer (DB_HOST localhost) and never with
 * NODE_ENV=production. Skips if the projects table already has rows. Names are made up.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DAY = 24 * 60 * 60 * 1000;
const ago = (days, hours = 0) => new Date(Date.now() - days * DAY - hours * 60 * 60 * 1000);
const dateOnly = (d) => d.toISOString().slice(0, 10);

exports.seed = async function seed(knex) {
  const host = process.env.DB_HOST || 'localhost';
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1'].includes(host)) {
    console.log('Skipping demo projects seed: only runs against a local development database.');
    return;
  }
  const [{ count }] = await knex('projects').count({ count: '*' });
  if (Number(count) > 0) {
    console.log('Skipping demo projects: the projects table already has rows.');
    return;
  }
  const users = Object.fromEntries((await knex('users').whereIn('email', ['demo-admin@srca.test', 'demo-editor@srca.test'])).map((u) => [u.role, u]));
  if (!users.admin || !users.editor) {
    console.log('Skipping demo projects: run 02_demo_crm.js first (it creates the demo staff).');
    return;
  }

  // Copy a few site images into uploads/demo/ so the photo links work like real uploads.
  const uploads = path.join(__dirname, '..', '..', 'uploads', 'demo');
  fs.mkdirSync(uploads, { recursive: true });
  const photoFile = (name) => {
    fs.copyFileSync(path.join(__dirname, '..', '..', 'public', 'images', name), path.join(uploads, name));
    return { file_path: `demo/${name}`, size_bytes: fs.statSync(path.join(uploads, name)).size };
  };

  const projects = [
    {
      project: { pillar_key: 'basic_needs', name: 'Auki Clean Water Project', slug: 'auki-clean-water-project', province: 'Malaita', summary: 'Water tanks and washing sinks for families in Auki, so they have safe water close to home.', lat: -8.77, lng: 160.7, status: 'active', start_date: dateOnly(ago(120)), published_at: ago(100) },
      reports: [
        { by: 'editor', type: 'people_served', people_served: 42, note: 'Second tank installed at the Tome family home. Neighbours from four households now share it.', days: 1, status: 'pending_review', photos: [{ name: 'work-water.jpg', caption: 'New tank with the family and neighbours', shows_people: true }] },
        { by: 'editor', type: 'visit', note: 'Site check before installing the next tank. Ground is level; concrete base poured.', days: 9, status: 'approved', photos: [] },
        { by: 'admin', type: 'people_served', people_served: 18, note: 'First tank and washing sink finished.', days: 30, status: 'approved', photos: [] },
      ],
    },
    {
      project: { pillar_key: 'education', name: 'Honiara Tuition Sponsorships', slug: 'honiara-tuition-sponsorships', province: 'Honiara', summary: 'School fees, uniforms and books for students from families without a steady income.', lat: -9.43, lng: 159.95, status: 'active', start_date: dateOnly(ago(200)), published_at: ago(190) },
      reports: [
        { by: 'admin', type: 'people_served', people_served: 27, note: 'Term 4 fees paid for 27 students across three schools.', days: 3, status: 'approved', photos: [{ name: 'work-education.jpg', caption: 'Students at the term start', shows_people: true }] },
        { by: 'editor', type: 'visit', note: 'Met with the head teacher about two students who stopped attending.', days: 14, status: 'conflict', photos: [] },
      ],
    },
    {
      project: { pillar_key: 'jobs', name: 'Gizo Home Repair Crew', slug: 'gizo-home-repair-crew', province: 'Western', summary: 'Local workers paid to repair homes for widows and elderly families.', lat: -8.1, lng: 156.84, status: 'active', start_date: dateOnly(ago(60)), published_at: null },
      reports: [
        { by: 'editor', type: 'visit', hours: 36, note: 'Crew of six finished walls and porch on the Pitu home.', days: 2, status: 'pending_review', photos: [{ name: 'work-housing.jpg', caption: 'Repaired home, front view', shows_people: false }, { name: 'work-jobs.jpg', caption: 'Crew at the finished bathroom', shows_people: true }] },
        { by: 'editor', type: 'visit', hours: 8, note: 'Duplicate of an earlier visit, sent twice by mistake.', days: 6, status: 'rejected', rejection: 'Duplicate of the report from the same day.', photos: [] },
      ],
    },
    {
      project: { pillar_key: 'basic_needs', name: 'Kirakira Storm Repairs', slug: 'kirakira-storm-repairs', province: 'Makira-Ulawa', summary: 'Emergency roof and wall repairs after the March storms.', lat: -10.45, lng: 161.92, status: 'completed', start_date: dateOnly(ago(260)), end_date: dateOnly(ago(150)), published_at: ago(250) },
      reports: [
        { by: 'admin', type: 'people_served', people_served: 64, note: 'Final report: 11 homes repaired.', days: 150, status: 'approved', photos: [] },
      ],
    },
    {
      project: { pillar_key: 'education', name: 'Buala School Supplies', slug: 'buala-school-supplies', province: 'Isabel', summary: 'Books, uniforms and classroom materials for village schools near Buala.', status: 'active', published_at: null },
      reports: [],
    },
  ];

  for (const { project, reports } of projects) {
    const [row] = await knex('projects').insert(project).returning('*');
    for (const r of reports) {
      const by = users[r.by];
      const recordedAt = ago(r.days, 3);
      const reviewed = r.status === 'approved' || r.status === 'rejected';
      const [entry] = await knex('field_entries').insert({
        client_uuid: crypto.randomUUID(),
        entry_type: r.type,
        project_id: row.id,
        people_served: r.people_served ?? null,
        hours: r.hours ?? null,
        lat: project.lat ?? null,
        lng: project.lng ?? null,
        gps_source: project.lat ? 'device' : null,
        note: r.note,
        recorded_by: by.id,
        recorded_at: recordedAt,
        received_at: ago(r.days), // synced a few hours later, once back online
        status: r.status,
        reviewed_by: reviewed ? users.admin.id : null,
        reviewed_at: reviewed ? ago(Math.max(r.days - 1, 0)) : null,
        rejection_reason: r.rejection || null,
      }).returning('*');
      for (const p of r.photos) {
        await knex('photos').insert({
          ...photoFile(p.name),
          original_filename: p.name,
          mime_type: 'image/jpeg',
          caption: p.caption,
          alt_text: p.caption,
          shows_people: p.shows_people,
          field_entry_id: entry.id,
          project_id: row.id,
          uploaded_by: by.id,
          upload_id: crypto.randomUUID(),
          upload_status: 'complete',
          taken_at: recordedAt,
        });
      }
    }
  }
  console.log(`Demo projects ready: ${projects.length} projects with field reports and photos.`);
};
