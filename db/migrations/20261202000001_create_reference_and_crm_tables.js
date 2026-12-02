/**
 * Reference data and the rest of the CRM, as designed in db/ERD.md.
 *
 *   pillar_goals       goals shown on each pillar page (→ pillars)
 *   public_holidays    Solomon Islands holidays the stale-inquiry job skips
 *   contact_people     additional people at an organization contact
 *   contact_notes      staff notes on a contact
 *   contact_activity   append-only timeline per contact
 *   contact_donations  pledges and gifts on donor records
 *
 * Option lists are written out here (not read from config/constants.js) so this file always
 * builds the same schema. Changing a list later means a new migration that replaces the CHECK.
 */

// CHECK (col IN ('a', 'b')), named <table>_<column>_check like the existing constraints.
function addCheck(knex, table, column, values) {
  const list = values.map((v) => `'${v}'`).join(', ');
  return knex.raw(`ALTER TABLE ${table} ADD CONSTRAINT ${table}_${column}_check CHECK (${column} IN (${list}))`);
}

// "Who did it" columns point at users and survive a deleted account (ERD conventions).
const userRef = (t, column) => t.integer(column).references('id').inTable('users').onDelete('SET NULL');

exports.up = async function up(knex) {
  const createdAt = (t) => t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

  await knex.schema.createTable('pillar_goals', (t) => {
    t.increments('id');
    t.string('pillar_key', 30).notNullable().references('key').inTable('pillars').onDelete('CASCADE');
    t.string('title', 200).notNullable();
    t.text('description');
    t.decimal('target_value', null); // plain numeric, e.g. 200
    t.string('unit', 50);            // e.g. "students sponsored"
    t.integer('sort_order').notNullable().defaultTo(0);
    t.index(['pillar_key']);
  });

  await knex.schema.createTable('public_holidays', (t) => {
    t.date('holiday_date').primary();
    t.string('name', 100).notNullable();
  });

  await knex.schema.createTable('contact_people', (t) => {
    t.increments('id');
    t.integer('contact_id').notNullable().references('id').inTable('contacts').onDelete('CASCADE');
    t.string('name', 200).notNullable();
    t.string('title', 100);
    t.string('email', 254);
    t.string('phone', 30);
    t.boolean('is_primary').notNullable().defaultTo(false);
    createdAt(t);
    t.index(['contact_id']);
  });

  await knex.schema.createTable('contact_notes', (t) => {
    t.increments('id');
    t.integer('contact_id').notNullable().references('id').inTable('contacts').onDelete('CASCADE');
    userRef(t, 'author_id');
    t.text('body').notNullable();
    t.timestamps(true, true);
    t.index(['contact_id']);
  });

  await knex.schema.createTable('contact_activity', (t) => {
    t.increments('id');
    t.integer('contact_id').notNullable().references('id').inTable('contacts').onDelete('CASCADE');
    userRef(t, 'actor_id'); // null = the system (form submission, stale job)
    t.string('activity_type', 30).notNullable();
    t.string('from_value', 200);
    t.string('to_value', 200);
    t.jsonb('details');
    createdAt(t);
    t.index(['contact_id', 'created_at']);
  });
  await addCheck(knex, 'contact_activity', 'activity_type', [
    'created', 'updated', 'status_changed', 'owner_assigned', 'note_added', 'email_sent', 'inquiry_received', 'merged',
  ]);

  await knex.schema.createTable('contact_donations', (t) => {
    t.increments('id');
    t.integer('contact_id').notNullable().references('id').inTable('contacts').onDelete('CASCADE');
    t.string('kind', 10).notNullable();
    t.decimal('amount', 12, 2).notNullable();
    t.specificType('currency', 'char(3)').notNullable().defaultTo('SBD');
    t.date('occurred_on').notNullable();
    t.text('note');
    userRef(t, 'recorded_by');
    createdAt(t);
    t.index(['contact_id']);
  });
  await addCheck(knex, 'contact_donations', 'kind', ['pledge', 'gift']);
  await knex.raw('ALTER TABLE contact_donations ADD CONSTRAINT contact_donations_amount_check CHECK (amount > 0)');
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('contact_donations');
  await knex.schema.dropTableIfExists('contact_activity');
  await knex.schema.dropTableIfExists('contact_notes');
  await knex.schema.dropTableIfExists('contact_people');
  await knex.schema.dropTableIfExists('public_holidays');
  await knex.schema.dropTableIfExists('pillar_goals');
};
