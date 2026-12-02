/**
 * users: login accounts for SRCA staff and admins only (role: staff | admin). The public never logs
 *   in; donors, partners and university teams are contacts. Email is stored lowercased and unique.
 *   MFA (TOTP authenticator app): mfa_secret holds the base32 secret ENCRYPTED with
 *   services/secretBox.service.js (never store it in plain text). mfa_enabled only flips to true
 *   after the user proves enrollment by entering a valid code. MFA is required for every account.
 * mfa_recovery_codes: one-time backup codes (bcrypt-hashed) for when a user loses their phone.
 * user_sessions: express-session store (connect-pg-simple schema; see config/session.js).
 * Also links contacts.owner_id and inquiries.responded_by to users now that the table exists.
 */

exports.up = async function up(knex) {
  await knex.schema.createTable('users', (t) => {
    t.increments('id');
    t.string('name', 200).notNullable();
    t.string('email', 254).notNullable().unique();
    t.string('password_hash', 100).notNullable();
    t.string('role', 20).notNullable().defaultTo('staff');
    t.boolean('active').notNullable().defaultTo(true);
    t.boolean('mfa_enabled').notNullable().defaultTo(false);
    t.text('mfa_secret');                                // encrypted; null until enrollment starts
    t.timestamp('mfa_enrolled_at', { useTz: true });
    t.timestamp('last_login_at', { useTz: true });
    t.timestamps(true, true);
  });
  await knex.raw("ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('staff', 'admin'))");

  await knex.schema.createTable('mfa_recovery_codes', (t) => {
    t.increments('id');
    t.integer('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.string('code_hash', 100).notNullable();
    t.timestamp('used_at', { useTz: true });
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['user_id']);
  });

  await knex.schema.createTable('user_sessions', (t) => {
    t.string('sid').primary();
    t.json('sess').notNullable();
    t.timestamp('expire', { precision: 6 }).notNullable();
    t.index(['expire'], 'IDX_user_sessions_expire');
  });

  await knex.schema.alterTable('contacts', (t) => {
    t.foreign('owner_id').references('id').inTable('users').onDelete('SET NULL');
  });
  await knex.schema.alterTable('inquiries', (t) => {
    t.foreign('responded_by').references('id').inTable('users').onDelete('SET NULL');
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('inquiries', (t) => {
    t.dropForeign('responded_by');
  });
  await knex.schema.alterTable('contacts', (t) => {
    t.dropForeign('owner_id');
  });
  await knex.schema.dropTableIfExists('user_sessions');
  await knex.schema.dropTableIfExists('mfa_recovery_codes');
  await knex.schema.dropTableIfExists('users');
};
