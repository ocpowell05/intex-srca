/**
 * Consent and media tables, as designed in db/ERD.md (Page 7).
 *
 *   consents       who gave consent, how, and for what; withdrawing hides everything linked to it
 *   consent_audit  append-only log of every consent change (survives deleting the consent)
 *   photos         CMS and field-app photos, with resumable-upload tracking
 *
 * Also adds the foreign keys the site content migration had to leave out, because these tables
 * didn't exist yet: stories.consent_id, board_members.photo_id, partners.logo_photo_id.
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

  await knex.schema.createTable('consents', (t) => {
    t.increments('id');
    t.string('subject_name', 200).notNullable();
    t.boolean('subject_is_minor').notNullable().defaultTo(false);
    t.string('given_by_name', 200).notNullable();
    t.string('relationship', 20).notNullable();
    t.string('method', 20).notNullable();
    t.string('scope', 20).notNullable();
    t.timestamp('given_at', { useTz: true }).notNullable();
    t.string('guardian_name', 200);                         // required for a minor to be public
    t.timestamp('guardian_consent_at', { useTz: true });    // required for a minor to be public
    t.string('form_file_path', 500);
    t.text('notes');
    userRef(t, 'recorded_by');
    t.timestamp('withdrawn_at', { useTz: true });           // non-null = withdrawn
    userRef(t, 'withdrawn_by');
    t.text('withdrawal_reason');
    t.timestamps(true, true);
  });
  await addCheck(knex, 'consents', 'relationship', ['self', 'parent', 'guardian', 'other']);
  await addCheck(knex, 'consents', 'method', ['written_form', 'verbal', 'digital']);
  await addCheck(knex, 'consents', 'scope', ['website', 'social', 'print', 'all']);

  await knex.schema.createTable('consent_audit', (t) => {
    t.increments('id');
    t.integer('consent_id').references('id').inTable('consents').onDelete('SET NULL');
    t.string('item_type', 10);
    t.integer('item_id');
    t.string('action', 20).notNullable();
    userRef(t, 'changed_by');
    t.timestamp('changed_at', { useTz: true }).notNullable().defaultTo(now);
    t.jsonb('before');
    t.jsonb('after');
    t.text('reason');
    t.index(['consent_id']);
  });
  await addCheck(knex, 'consent_audit', 'item_type', ['photo', 'story']);
  await addCheck(knex, 'consent_audit', 'action', ['created', 'updated', 'withdrawn', 'reinstated', 'deleted']);

  await knex.schema.createTable('photos', (t) => {
    t.increments('id');
    t.string('file_path', 500).notNullable();
    t.string('original_filename', 255);
    t.string('mime_type', 100).notNullable();
    t.integer('size_bytes');
    t.text('caption');
    t.text('alt_text');
    t.boolean('shows_people').notNullable().defaultTo(true); // false for logos/buildings: no consent needed
    t.integer('consent_id').references('id').inTable('consents').onDelete('SET NULL');
    t.integer('field_entry_id').references('id').inTable('field_entries').onDelete('SET NULL');
    t.integer('story_id').references('id').inTable('stories').onDelete('SET NULL');
    t.integer('business_id').references('id').inTable('businesses').onDelete('SET NULL');
    t.integer('project_id').references('id').inTable('projects').onDelete('SET NULL');
    userRef(t, 'uploaded_by');
    t.uuid('upload_id').notNullable().unique(); // key for resumable uploads
    t.integer('bytes_expected');
    t.integer('bytes_received').notNullable().defaultTo(0);
    t.string('upload_status', 20).notNullable().defaultTo('uploading');
    t.timestamp('taken_at', { useTz: true });
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(now);
    t.index(['consent_id']);
    t.index(['field_entry_id']);
    t.index(['story_id']);
    t.index(['business_id']);
    t.index(['project_id']);
  });
  await addCheck(knex, 'photos', 'upload_status', ['uploading', 'complete', 'failed']);

  // Links from the site content tables, now that consents and photos exist.
  await knex.schema.alterTable('stories', (t) => {
    t.foreign('consent_id').references('id').inTable('consents').onDelete('SET NULL');
  });
  await knex.schema.alterTable('board_members', (t) => {
    t.foreign('photo_id').references('id').inTable('photos').onDelete('SET NULL');
  });
  await knex.schema.alterTable('partners', (t) => {
    t.foreign('logo_photo_id').references('id').inTable('photos').onDelete('SET NULL');
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('partners', (t) => {
    t.dropForeign('logo_photo_id');
  });
  await knex.schema.alterTable('board_members', (t) => {
    t.dropForeign('photo_id');
  });
  await knex.schema.alterTable('stories', (t) => {
    t.dropForeign('consent_id');
  });
  await knex.schema.dropTableIfExists('photos');
  await knex.schema.dropTableIfExists('consent_audit');
  await knex.schema.dropTableIfExists('consents');
};
