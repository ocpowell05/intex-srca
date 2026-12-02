/**
 * Team access (admins manage staff accounts in the browser, /admin/team).
 *
 *   users.must_change_password  true for an account an admin just created or whose password an
 *                               admin reset: after the password + MFA steps, the person must set
 *                               their own password before using the workspace.
 *   user_audit_log              who changed which account, and how (append-only). Accounts are
 *                               never deleted, only deactivated, so this history stays complete.
 *
 * Option lists are written out here (not read from config/constants.js) so this file always
 * builds the same schema.
 */

const ACTIONS = ['created', 'role_changed', 'deactivated', 'reactivated', 'password_reset', 'mfa_reset', 'password_changed'];

exports.up = async function up(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.boolean('must_change_password').notNullable().defaultTo(false);
  });

  await knex.schema.createTable('user_audit_log', (t) => {
    t.increments('id');
    t.integer('user_id').references('id').inTable('users').onDelete('SET NULL');  // the account changed
    t.integer('actor_id').references('id').inTable('users').onDelete('SET NULL'); // who changed it
    t.string('action', 30).notNullable();
    t.string('from_value', 50);
    t.string('to_value', 50);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['created_at']);
    t.index(['user_id']);
  });
  await knex.raw(`ALTER TABLE user_audit_log ADD CONSTRAINT user_audit_log_action_check
    CHECK (action IN (${ACTIONS.map((a) => `'${a}'`).join(', ')}))`);
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('user_audit_log');
  await knex.schema.alterTable('users', (t) => {
    t.dropColumn('must_change_password');
  });
};
