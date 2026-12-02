/**
 * Brings the tables from the first two migrations in line with db/ERD.md.
 * Those two files already ran in production, so they are never edited; every change goes here.
 *
 *   pillars    new table, seeded from config/constants.js PILLARS (contacts/inquiries point at it)
 *   contacts   pillar → pillar_key (FK), CHECKs on type/status, lower(email) unique index,
 *              indexes for the CRM filters, last_contacted_at
 *   inquiries  pillar → pillar_key (FK), CHECKs on type/interest, responded_by (FK users),
 *              stale_flagged_at, stale_notified_at
 *   users      staff/admin only: role CHECK ('staff', 'admin'), default 'staff'
 *
 * Safe on the live database: existing rows are kept. Stored pillar values that aren't a real
 * pillar become NULL (the form only ever allowed real ones). If any account still has the old
 * public 'user' role, the migration stops with a clear message instead of guessing what to do
 * with it, and the deploy keeps the previous version running.
 */

const { PILLARS, CONTACT_TYPES, CONTACT_STATUSES, INTERESTS } = require('../../config/constants');

// CHECK (col IN ('a', 'b')) built from a constants list, so the database and the forms agree.
function addCheck(knex, table, column, list) {
  const values = list.map((o) => `'${o.value}'`).join(', ');
  return knex.raw(`ALTER TABLE ${table} ADD CONSTRAINT ${table}_${column}_check CHECK (${column} IN (${values}))`);
}

exports.up = async function up(knex) {
  // --- pillars ---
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
  const pillarKeys = PILLARS.map((p) => p.key);

  // --- contacts ---
  await knex.schema.alterTable('contacts', (t) => {
    t.renameColumn('pillar', 'pillar_key');
  });
  await knex('contacts').whereNotNull('pillar_key').whereNotIn('pillar_key', pillarKeys).update({ pillar_key: null });
  await knex.schema.alterTable('contacts', (t) => {
    t.foreign('pillar_key').references('key').inTable('pillars').onDelete('SET NULL');
    t.timestamp('last_contacted_at', { useTz: true });
    t.index(['status']);
    t.index(['type']);
    t.index(['owner_id']);
  });
  await knex.raw('CREATE UNIQUE INDEX contacts_lower_email_unique ON contacts (lower(email))');
  await addCheck(knex, 'contacts', 'type', CONTACT_TYPES);
  await addCheck(knex, 'contacts', 'status', CONTACT_STATUSES);

  // --- inquiries ---
  await knex.schema.alterTable('inquiries', (t) => {
    t.renameColumn('pillar', 'pillar_key');
  });
  await knex('inquiries').whereNotNull('pillar_key').whereNotIn('pillar_key', pillarKeys).update({ pillar_key: null });
  await knex.schema.alterTable('inquiries', (t) => {
    t.foreign('pillar_key').references('key').inTable('pillars').onDelete('SET NULL');
    t.integer('responded_by').references('id').inTable('users').onDelete('SET NULL');
    t.timestamp('stale_flagged_at', { useTz: true });
    t.timestamp('stale_notified_at', { useTz: true });
  });
  await addCheck(knex, 'inquiries', 'type', CONTACT_TYPES);
  await addCheck(knex, 'inquiries', 'interest', INTERESTS);

  // --- users: staff and admin accounts only ---
  const [{ count }] = await knex('users').where({ role: 'user' }).count({ count: '*' });
  if (Number(count) > 0) {
    throw new Error(`${count} account(s) still have role 'user'. Public accounts are no longer allowed: `
      + "change them to 'staff' or delete them, then deploy again.");
  }
  await knex.raw('ALTER TABLE users DROP CONSTRAINT users_role_check');
  await knex.raw("ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('staff', 'admin'))");
  await knex.raw("ALTER TABLE users ALTER COLUMN role SET DEFAULT 'staff'");
};

exports.down = async function down(knex) {
  await knex.raw("ALTER TABLE users ALTER COLUMN role SET DEFAULT 'user'");
  await knex.raw('ALTER TABLE users DROP CONSTRAINT users_role_check');
  await knex.raw("ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'staff', 'admin'))");

  await knex.raw('ALTER TABLE inquiries DROP CONSTRAINT inquiries_type_check');
  await knex.raw('ALTER TABLE inquiries DROP CONSTRAINT inquiries_interest_check');
  await knex.schema.alterTable('inquiries', (t) => {
    t.dropForeign('pillar_key');
    t.dropColumn('responded_by');
    t.dropColumn('stale_flagged_at');
    t.dropColumn('stale_notified_at');
  });
  await knex.schema.alterTable('inquiries', (t) => {
    t.renameColumn('pillar_key', 'pillar');
  });

  await knex.raw('ALTER TABLE contacts DROP CONSTRAINT contacts_type_check');
  await knex.raw('ALTER TABLE contacts DROP CONSTRAINT contacts_status_check');
  await knex.raw('DROP INDEX contacts_lower_email_unique');
  await knex.schema.alterTable('contacts', (t) => {
    t.dropForeign('pillar_key');
    t.dropIndex(['status']);
    t.dropIndex(['type']);
    t.dropIndex(['owner_id']);
    t.dropColumn('last_contacted_at');
  });
  await knex.schema.alterTable('contacts', (t) => {
    t.renameColumn('pillar_key', 'pillar');
  });

  await knex.schema.dropTable('pillars');
};
