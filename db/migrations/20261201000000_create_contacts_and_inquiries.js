/**
 * pillars: the three pillars of focus, keyed by text ('education', 'basic_needs', 'jobs').
 *   Seeded here from config/constants.js PILLARS so the rows exist in every environment
 *   (contacts and inquiries point at them).
 * contacts: one CRM record per person/organization. Repeat submitters are matched by email
 *   (stored lowercased), so email is unique when present.
 * inquiries: every Get Involved form submission, attached to a contact.
 *
 * Matches db/ERD.md. The owner_id / responded_by foreign keys to users are added in the next
 * migration, once the users table exists.
 */

const { PILLARS, CONTACT_TYPES, CONTACT_STATUSES, INTERESTS } = require('../../config/constants');

// CHECK (col IN ('a', 'b')) built from a constants list, so the database and the forms agree.
function checkIn(knex, table, column, list) {
  const values = list.map((o) => `'${o.value}'`).join(', ');
  return knex.raw(`ALTER TABLE ${table} ADD CONSTRAINT ${table}_${column}_check CHECK (${column} IN (${values}))`);
}

exports.up = async function up(knex) {
  await knex.schema.createTable('pillars', (t) => {
    t.string('key', 30).primary();
    t.string('label', 100).notNullable();
    t.string('short_label', 50).notNullable();
    t.string('icon', 50).notNullable();
    t.text('body').notNullable();
    t.integer('sort_order').notNullable().defaultTo(0);
    t.timestamp('published_at', { useTz: true });
    t.timestamps(true, true);
  });
  await knex('pillars').insert(PILLARS.map((p, i) => ({
    key: p.key,
    label: p.label,
    short_label: p.short,
    icon: p.icon,
    body: p.body,
    sort_order: i,
    published_at: knex.fn.now(),
  })));

  await knex.schema.createTable('contacts', (t) => {
    t.increments('id');
    t.string('first_name', 100).notNullable();
    t.string('last_name', 100).notNullable();
    t.string('email', 254).unique();                 // lowercased by models/contact.model.js
    t.string('phone', 30);
    t.string('organization_name', 200);
    t.string('type', 30).notNullable();
    t.string('status', 30).notNullable().defaultTo('new');
    t.string('pillar_key', 30).references('key').inTable('pillars').onDelete('SET NULL');
    t.integer('owner_id');                           // FK to users added in the next migration
    t.timestamp('last_contacted_at', { useTz: true });
    t.timestamps(true, true);
    t.index(['status']);
    t.index(['type']);
    t.index(['owner_id']);
  });
  await knex.raw('ALTER TABLE contacts ADD CONSTRAINT contacts_email_or_phone CHECK (email IS NOT NULL OR phone IS NOT NULL)');
  await knex.raw('CREATE UNIQUE INDEX contacts_lower_email_unique ON contacts (lower(email))');
  await checkIn(knex, 'contacts', 'type', CONTACT_TYPES);
  await checkIn(knex, 'contacts', 'status', CONTACT_STATUSES);

  await knex.schema.createTable('inquiries', (t) => {
    t.increments('id');
    t.integer('contact_id').notNullable().references('id').inTable('contacts').onDelete('CASCADE');
    t.string('type', 30).notNullable();              // submitter type at the time of the inquiry
    t.string('interest', 30).notNullable();
    t.string('pillar_key', 30).references('key').inTable('pillars').onDelete('SET NULL'); // null = no preference
    t.text('message');
    t.timestamp('submitted_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('first_response_at', { useTz: true });
    t.integer('responded_by');                       // FK to users added in the next migration
    t.boolean('stale_flag').notNullable().defaultTo(false);
    t.timestamp('stale_flagged_at', { useTz: true });
    t.timestamp('stale_notified_at', { useTz: true });
    t.index(['contact_id']);
    t.index(['submitted_at']);
  });
  await checkIn(knex, 'inquiries', 'type', CONTACT_TYPES);
  await checkIn(knex, 'inquiries', 'interest', INTERESTS);
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('inquiries');
  await knex.schema.dropTableIfExists('contacts');
  await knex.schema.dropTableIfExists('pillars');
};
