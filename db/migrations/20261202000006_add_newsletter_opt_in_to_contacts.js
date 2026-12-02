/**
 * Newsletter opt-in from the Get Involved form (Page 4).
 *
 *   contacts.newsletter_opt_in     true once the person ticks "Send me SRCA newsletters"
 *   contacts.newsletter_opt_in_at  when they first opted in (the consent record)
 *
 * Existing contacts default to false: nobody is subscribed without having asked.
 * Unticking the box on a later inquiry does not unsubscribe anyone; staff handle opt-outs.
 */

exports.up = async function up(knex) {
  await knex.schema.alterTable('contacts', (t) => {
    t.boolean('newsletter_opt_in').notNullable().defaultTo(false);
    t.timestamp('newsletter_opt_in_at', { useTz: true });
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('contacts', (t) => {
    t.dropColumn('newsletter_opt_in_at');
    t.dropColumn('newsletter_opt_in');
  });
};
