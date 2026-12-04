/**
 * Demo success story for LOCAL DEVELOPMENT, so the home page Stories section has something to show
 * without writing one in Site content (Page 6) first. It uses the students photo and its consent from 05_demo_consent.js
 * (consent on file, website scope, guardian consent for the children).
 *
 * Runs only against a database on this computer (DB_HOST localhost) and never with NODE_ENV=production.
 * Skips if any story already exists, or if the demo photo or its consent is missing. Names are made up.
 */

exports.seed = async function seed(knex) {
  const host = process.env.DB_HOST || 'localhost';
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1'].includes(host)) {
    console.log('Skipping demo stories seed: only runs against a local development database.');
    return;
  }
  const [{ count }] = await knex('stories').count({ count: '*' });
  if (Number(count) > 0) {
    console.log('Skipping demo stories: stories already exist.');
    return;
  }
  const photo = await knex('photos').where('file_path', 'demo/work-education.jpg').whereNotNull('consent_id').first();
  if (!photo) {
    console.log('Skipping demo stories: run 03_demo_projects.js and 05_demo_consent.js first.');
    return;
  }
  const project = await knex('projects').where({ slug: 'honiara-tuition-sponsorships' }).first();

  const [story] = await knex('stories').insert({
    title: 'Back in class after two years away',
    slug: 'back-in-class-after-two-years-away',
    body: [
      'When school fees went up, Grace had to stay home and help at the family garden. Her mother sold vegetables at the Honiara market, but it was never enough for fees, uniforms and books for all four children.',
      'Through the tuition sponsorship, Grace returned to Grade 4 this year with a new uniform and her own books. Her head teacher says she has caught up in reading and now helps younger students after class.',
      '"I want to be a nurse," Grace says. "Now I can keep going to school."',
    ].join('\n\n'),
    pillar_key: 'education',
    project_id: project ? project.id : null,
    person_name: 'Grace',
    consent_id: photo.consent_id,
    published_at: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
  }).returning('*');
  await knex('photos').where({ id: photo.id }).update({ story_id: story.id });
  console.log('Demo story ready: 1 published.');
};
