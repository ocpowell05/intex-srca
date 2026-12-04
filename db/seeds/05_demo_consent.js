/**
 * Demo consents for LOCAL DEVELOPMENT, so the Photos & consent page shows a mix of statuses:
 *   - the students photo: consent on file (signed form, everywhere)
 *   - the water tank photo: a child whose consent came from an older cousin, so a parent's consent is still needed
 * Other demo photos keep whatever they have (missing consent, or "no people").
 *
 * Runs only against a database on this computer (DB_HOST localhost) and never with NODE_ENV=production.
 * Skips if any consent already exists. Names are made up.
 */

exports.seed = async function seed(knex) {
  const host = process.env.DB_HOST || 'localhost';
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1'].includes(host)) {
    console.log('Skipping demo consent seed: only runs against a local development database.');
    return;
  }
  const [{ count }] = await knex('consents').count({ count: '*' });
  if (Number(count) > 0) {
    console.log('Skipping demo consents: consents already exist.');
    return;
  }
  const admin = await knex('users').where({ email: 'demo-admin@srca.test' }).first();
  const photo = (name) => knex('photos').where('file_path', `demo/${name}`).first();
  const days = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);
  const made = [];

  const students = await photo('work-education.jpg');
  if (students) {
    const [c] = await knex('consents').insert({
      subject_name: 'Grade 4 class, Honiara', subject_is_minor: true, given_by_name: 'Martha Pitakaka',
      relationship: 'guardian', method: 'written_form', scope: 'all', given_at: days(30),
      guardian_name: 'Martha Pitakaka (head teacher, for the parents)', guardian_consent_at: days(30),
      notes: 'Parents signed the school media form; copies kept at the school office.', recorded_by: admin && admin.id,
    }).returning('*');
    await knex('photos').where({ id: students.id }).update({ consent_id: c.id });
    await knex('photo_consents').insert({ photo_id: students.id, consent_id: c.id, created_by: admin && admin.id });
    await knex('consent_audit').insert({ consent_id: c.id, item_type: 'photo', item_id: students.id, action: 'created', changed_by: admin && admin.id });
    made.push(c.id);
  }

  const tank = await photo('work-water.jpg');
  if (tank) {
    const [c] = await knex('consents').insert({
      subject_name: 'Tome family children', subject_is_minor: true, given_by_name: 'Peter Tome (cousin, 19)',
      relationship: 'other', method: 'verbal', scope: 'website', given_at: days(2), recorded_by: admin && admin.id,
      notes: 'Parents were away at the garden. Ask them to agree at the next visit.',
    }).returning('*');
    await knex('photos').where({ id: tank.id }).update({ consent_id: c.id });
    await knex('photo_consents').insert({ photo_id: tank.id, consent_id: c.id, created_by: admin && admin.id });
    await knex('consent_audit').insert({ consent_id: c.id, item_type: 'photo', item_id: tank.id, action: 'created', changed_by: admin && admin.id });
    made.push(c.id);
  }
  console.log(`Demo consents ready: ${made.length} recorded.`);
};
