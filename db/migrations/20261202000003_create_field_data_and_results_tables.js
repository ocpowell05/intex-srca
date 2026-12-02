/**
 * Field data and results tables, as designed in db/ERD.md (Pages 8 → 9 → 10).
 *
 *   field_entries          records synced from the offline field app; only approved ones feed results
 *   field_entry_revisions  every earlier version of an entry (nothing is deleted)
 *   entry_conflicts        both copies when a synced edit started from an old version
 *   headline_results       calculated numbers (people served, jobs created, ...)
 *   result_sources         which approved entries make up each number
 *
 * Option lists are written out here so this file always builds the same schema.
 */

function addCheck(knex, table, column, values) {
  const list = values.map((v) => `'${v}'`).join(', ');
  return knex.raw(`ALTER TABLE ${table} ADD CONSTRAINT ${table}_${column}_check CHECK (${column} IN (${list}))`);
}

const userRef = (t, column) => t.integer(column).references('id').inTable('users').onDelete('SET NULL');

exports.up = async function up(knex) {
  const now = knex.fn.now();

  await knex.schema.createTable('field_entries', (t) => {
    t.increments('id');
    t.uuid('client_uuid').notNullable().unique(); // made on the phone, so a resend is harmless
    t.string('entry_type', 20).notNullable();
    t.integer('project_id').references('id').inTable('projects').onDelete('RESTRICT');
    t.integer('business_id').references('id').inTable('businesses').onDelete('RESTRICT');
    t.date('period_month'); // first of the month the metrics cover
    t.integer('people_served');
    t.integer('employees');
    t.decimal('hours', 8, 2);
    t.decimal('monthly_revenue', 12, 2);
    t.decimal('lat', 9, 6);
    t.decimal('lng', 9, 6);
    t.decimal('gps_accuracy_m', 8, 2);
    t.string('gps_source', 10);
    t.text('note');
    userRef(t, 'recorded_by');
    t.timestamp('recorded_at', { useTz: true }).notNullable(); // the phone's time
    t.timestamp('received_at', { useTz: true }).notNullable().defaultTo(now);
    t.integer('version').notNullable().defaultTo(1);
    t.string('status', 20).notNullable().defaultTo('pending_review');
    userRef(t, 'reviewed_by');
    t.timestamp('reviewed_at', { useTz: true });
    t.text('rejection_reason');
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(now);
    t.index(['status']);
    t.index(['business_id', 'period_month']);
    t.index(['project_id']);
  });
  await addCheck(knex, 'field_entries', 'entry_type', ['visit', 'people_served', 'business_metrics']);
  await addCheck(knex, 'field_entries', 'gps_source', ['device', 'manual']);
  await addCheck(knex, 'field_entries', 'status', ['pending_review', 'approved', 'rejected', 'conflict']);
  await knex.raw(`ALTER TABLE field_entries
    ADD CONSTRAINT field_entries_people_served_check CHECK (people_served >= 0),
    ADD CONSTRAINT field_entries_employees_check CHECK (employees >= 0),
    ADD CONSTRAINT field_entries_target_check CHECK (project_id IS NOT NULL OR business_id IS NOT NULL),
    ADD CONSTRAINT field_entries_business_metrics_check CHECK (entry_type <> 'business_metrics' OR business_id IS NOT NULL)`);

  await knex.schema.createTable('field_entry_revisions', (t) => {
    t.increments('id');
    t.integer('entry_id').notNullable().references('id').inTable('field_entries').onDelete('CASCADE');
    t.integer('version').notNullable();
    t.jsonb('data').notNullable();
    t.string('source', 30).notNullable();
    userRef(t, 'changed_by');
    t.timestamp('changed_at', { useTz: true }).notNullable().defaultTo(now);
    t.index(['entry_id']);
  });
  await addCheck(knex, 'field_entry_revisions', 'source', ['sync', 'staff_edit', 'conflict_resolution']);

  await knex.schema.createTable('entry_conflicts', (t) => {
    t.increments('id');
    t.integer('entry_id').notNullable().references('id').inTable('field_entries').onDelete('CASCADE');
    t.integer('base_version').notNullable();
    t.jsonb('version_a').notNullable(); // the server's copy
    t.jsonb('version_b').notNullable(); // the incoming copy
    t.timestamp('detected_at', { useTz: true }).notNullable().defaultTo(now);
    userRef(t, 'resolved_by');
    t.timestamp('resolved_at', { useTz: true }); // null = still open
    t.string('resolution', 10);
    t.jsonb('merged_result');
    t.index(['entry_id']);
  });
  await addCheck(knex, 'entry_conflicts', 'resolution', ['keep_a', 'keep_b', 'merge']);

  await knex.schema.createTable('headline_results', (t) => {
    t.increments('id');
    t.string('metric_key', 50).notNullable();
    t.string('label', 100).notNullable();
    t.decimal('value', 14, 2).notNullable();
    t.string('unit', 30);
    t.string('pillar_key', 30).references('key').inTable('pillars').onDelete('CASCADE'); // null = organization-wide
    t.integer('business_id').references('id').inTable('businesses').onDelete('CASCADE');
    t.date('as_of_date').notNullable();
    t.timestamp('calculated_at', { useTz: true }).notNullable().defaultTo(now);
    userRef(t, 'calculated_by'); // null = automatic recalculation
  });
  // One row per metric/pillar/business, treating null as a value (Postgres 15+).
  await knex.raw(`ALTER TABLE headline_results ADD CONSTRAINT headline_results_metric_unique
    UNIQUE NULLS NOT DISTINCT (metric_key, pillar_key, business_id)`);

  await knex.schema.createTable('result_sources', (t) => {
    t.integer('result_id').notNullable().references('id').inTable('headline_results').onDelete('CASCADE');
    t.integer('field_entry_id').notNullable().references('id').inTable('field_entries').onDelete('CASCADE');
    t.primary(['result_id', 'field_entry_id']);
    t.index(['field_entry_id']);
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('result_sources');
  await knex.schema.dropTableIfExists('headline_results');
  await knex.schema.dropTableIfExists('entry_conflicts');
  await knex.schema.dropTableIfExists('field_entry_revisions');
  await knex.schema.dropTableIfExists('field_entries');
};
