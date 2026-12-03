/**
 * users.must_change_password: true for accounts an admin created with a temporary password
 * (Team accounts page, /admin/users). After the password and MFA steps, those users must choose
 * their own password before they can open any staff or admin page. Existing accounts keep false.
 */

exports.up = async function up(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.boolean('must_change_password').notNullable().defaultTo(false);
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.dropColumn('must_change_password');
  });
};
