/**
 * Photo consent (Page 7): a photo can show several people, so it can have several consents, one per person.
 *
 *   photo_consents   one row per person (consent) in a photo
 *     photo_id    → photos,   CASCADE (deleting a photo removes its links; consents and the audit log stay)
 *     consent_id  → consents, CASCADE
 *     created_by  → users, SET NULL. Who linked the consent to the photo
 *     created_at
 *     UNIQUE (photo_id, consent_id)
 *
 * Every existing photos.consent_id is copied in, so no photo changes status.
 *
 * THE RULE becomes: a photo that shows people needs AT LEAST ONE linked consent, and EVERY linked consent must
 * be usable (models/consent.model.js). photos.consent_id is kept and kept in step (the first person linked,
 * null when none) so a version of the app still running during a deploy reads the same answer for photos
 * with one person. It can be dropped in a later migration once nothing reads it.
 */

exports.up = async function up(knex) {
  await knex.schema.createTable('photo_consents', (t) => {
    t.increments('id');
    t.integer('photo_id').notNullable().references('id').inTable('photos').onDelete('CASCADE');
    t.integer('consent_id').notNullable().references('id').inTable('consents').onDelete('CASCADE');
    t.integer('created_by').references('id').inTable('users').onDelete('SET NULL');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.unique(['photo_id', 'consent_id']);
    t.index('consent_id');
  });
  await knex.raw(`
    INSERT INTO photo_consents (photo_id, consent_id, created_at)
    SELECT id, consent_id, created_at FROM photos WHERE consent_id IS NOT NULL
  `);
};

exports.down = async function down(knex) {
  await knex.schema.dropTable('photo_consents');
};
