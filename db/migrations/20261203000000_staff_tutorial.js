/**
 * Staff tutorial (Getting started guide + CRM tour, /staff/guide).
 *
 *   users.tutorial_done_at  when the person finished or dismissed the tutorial. While it is null, staff
 *                           pages show a "New here?" banner offering the tour and the guide.
 *                           Existing accounts start null too, so everyone sees the banner once.
 */

exports.up = async function up(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.timestamp('tutorial_done_at', { useTz: true });
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.dropColumn('tutorial_done_at');
  });
};
