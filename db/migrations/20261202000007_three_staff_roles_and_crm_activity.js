/**
 * Three staff roles, and more CRM timeline event types.
 *
 *   users             role: 'staff' | 'admin'  →  'admin' | 'editor' | 'viewer'
 *                     (the project brief asks for these three). Existing 'staff' accounts become
 *                     'editor', so nobody loses the access they had. New accounts default to 'viewer'.
 *   contact_activity  activity_type gains: inquiry_responded, person_added, person_removed,
 *                     donation_recorded, stale_flagged, reopened, note_deleted
 *
 * Option lists are written out here (not read from config/constants.js) so this file always
 * builds the same schema.
 */

const OLD_ACTIVITY = ['created', 'updated', 'status_changed', 'owner_assigned', 'note_added', 'email_sent', 'inquiry_received', 'merged'];
const NEW_ACTIVITY = [...OLD_ACTIVITY, 'inquiry_responded', 'person_added', 'person_removed', 'donation_recorded', 'stale_flagged', 'reopened', 'note_deleted'];

const list = (values) => values.map((v) => `'${v}'`).join(', ');

exports.up = async function up(knex) {
  await knex.raw('ALTER TABLE users DROP CONSTRAINT users_role_check');
  await knex('users').where({ role: 'staff' }).update({ role: 'editor' });
  await knex.raw("ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'editor', 'viewer'))");
  await knex.raw("ALTER TABLE users ALTER COLUMN role SET DEFAULT 'viewer'");

  await knex.raw('ALTER TABLE contact_activity DROP CONSTRAINT contact_activity_activity_type_check');
  await knex.raw(`ALTER TABLE contact_activity ADD CONSTRAINT contact_activity_activity_type_check CHECK (activity_type IN (${list(NEW_ACTIVITY)}))`);
};

exports.down = async function down(knex) {
  await knex('contact_activity').whereNotIn('activity_type', OLD_ACTIVITY).update({ activity_type: 'updated' });
  await knex.raw('ALTER TABLE contact_activity DROP CONSTRAINT contact_activity_activity_type_check');
  await knex.raw(`ALTER TABLE contact_activity ADD CONSTRAINT contact_activity_activity_type_check CHECK (activity_type IN (${list(OLD_ACTIVITY)}))`);

  // Viewers had no equivalent before; they become staff (the lowest old role).
  await knex.raw('ALTER TABLE users DROP CONSTRAINT users_role_check');
  await knex('users').whereIn('role', ['editor', 'viewer']).update({ role: 'staff' });
  await knex.raw("ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('staff', 'admin'))");
  await knex.raw("ALTER TABLE users ALTER COLUMN role SET DEFAULT 'staff'");
};
