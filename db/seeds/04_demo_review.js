/**
 * Demo sync conflicts for LOCAL DEVELOPMENT, so the review queue's compare page has something to show.
 * For every report marked 'conflict' without an open entry_conflicts row (03_demo_projects.js makes one),
 * this records the two copies the way the sync API does (services/fieldSync.service.js): version A = the server's copy,
 * version B = an edited copy "sent from a phone" that started from the previous version.
 *
 * Runs only against a database on this computer (DB_HOST localhost) and never with NODE_ENV=production.
 * Safe to re-run: reports that already have an open conflict are skipped.
 */

const { snapshot } = require('../../services/conflict.service');

exports.seed = async function seed(knex) {
  const host = process.env.DB_HOST || 'localhost';
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1'].includes(host)) {
    console.log('Skipping demo review seed: only runs against a local development database.');
    return;
  }
  const entries = await knex('field_entries as e')
    .select('e.*')
    .where('e.status', 'conflict')
    .whereNotExists(knex('entry_conflicts as c').whereRaw('c.entry_id = e.id').whereNull('c.resolved_at'));

  for (const entry of entries) {
    // The office saved version 2; a phone that still had version 1 sent its own edit afterwards.
    const [current] = await knex('field_entries').where({ id: entry.id })
      .update({ version: Math.max(entry.version, 2), updated_at: knex.fn.now() }).returning('*');
    const a = snapshot(current);
    const b = {
      ...a,
      people_served: (a.people_served ?? 0) + 3,
      note: `${a.note || ''} Two more families joined after the meeting.`.trim(),
      recorded_at: new Date(new Date(a.recorded_at).getTime() + 2 * 60 * 60 * 1000).toISOString(),
    };
    await knex('entry_conflicts').insert({
      entry_id: entry.id,
      base_version: current.version - 1,
      version_a: a,
      version_b: b,
      detected_at: knex.fn.now(),
    });
  }
  console.log(`Demo review ready: ${entries.length} open ${entries.length === 1 ? 'conflict' : 'conflicts'} recorded.`);
};
