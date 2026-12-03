/**
 * Site content (Page 6): "Discard changes" puts an item back to its live version without publishing.
 * The discarded draft versions are kept (nothing is ever deleted) and marked with who discarded them and when.
 *
 *   content_versions.discarded_at  when the version was discarded (null = never)
 *   content_versions.discarded_by  → users, SET NULL. Who discarded it
 *
 * Only adds two nullable columns, so existing rows and running code are unaffected.
 */

exports.up = async function up(knex) {
  await knex.schema.alterTable('content_versions', (t) => {
    t.timestamp('discarded_at', { useTz: true });
    t.integer('discarded_by').references('id').inTable('users').onDelete('SET NULL');
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('content_versions', (t) => {
    t.dropColumn('discarded_by');
    t.dropColumn('discarded_at');
  });
};
