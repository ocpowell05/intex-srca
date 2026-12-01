/**
 * contacts: one CRM record per person/organization. Repeat submitters are matched by email
 * (stored lowercased), so email is unique when present.
 * inquiries: every Get Involved form submission, attached to a contact.
 */

exports.up = async function up(knex) {
  await knex.schema.createTable('contacts', (t) => {
    t.increments('id');
    t.string('first_name', 100).notNullable();
    t.string('last_name', 100).notNullable();
    t.string('email', 254).unique();
    t.string('phone', 30);
    t.string('organization_name', 200);
    t.string('type', 30).notNullable();              // config/constants.js CONTACT_TYPES
    t.string('status', 30).notNullable().defaultTo('new'); // new | contacted | in_conversation | partner | closed
    t.string('pillar', 30);
    t.integer('owner_id');                           // FK to users once that table exists
    t.timestamps(true, true);
  });
  await knex.raw('ALTER TABLE contacts ADD CONSTRAINT contacts_email_or_phone CHECK (email IS NOT NULL OR phone IS NOT NULL)');

  await knex.schema.createTable('inquiries', (t) => {
    t.increments('id');
    t.integer('contact_id').notNullable().references('id').inTable('contacts').onDelete('CASCADE');
    t.string('type', 30).notNullable();              // submitter type at the time of the inquiry
    t.string('interest', 30).notNullable();          // config/constants.js INTERESTS
    t.string('pillar', 30);                          // null = no preference
    t.text('message');
    t.timestamp('submitted_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('first_response_at', { useTz: true });
    t.boolean('stale_flag').notNullable().defaultTo(false);
    t.index(['contact_id']);
    t.index(['submitted_at']);
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('inquiries');
  await knex.schema.dropTableIfExists('contacts');
};
