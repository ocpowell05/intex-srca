/**
 * AI assist (services/ai.service.js): inquiry triage, reply drafts, donor update drafts.
 * Every AI output is a suggestion or a draft that staff accept, change or send; nothing here acts alone.
 *
 *   inquiry_triage    one row per inquiry: the AI's suggested contact type, pillar, likely value, spam flag
 *                     and owner (status 'done'), or the error (status 'failed'). Once staff review it, the
 *                     values they chose are kept beside the suggestions (decided_*).
 *   triage_decisions  the override log: one row per field per review, with the AI value, the value staff
 *                     chose and whether they overrode it. Survives a deleted inquiry (SET NULL + contact_id).
 *   reply_drafts      a first reply to an inquiry (source 'ai', or 'template' while AI is off), the text staff
 *                     actually sent, and when. Kept after sending so drafts can be compared with what went out.
 *   newsletter_drafts a donor update for a period: body with {{F1}} figure placeholders, and the facts (each
 *                     figure with the approved field entries it came from) and stories it was built from.
 *
 * Option lists are written out here (not read from config/constants.js) so this file always builds the same schema.
 */

const VALUES = ['low', 'medium', 'high'];
const FIELDS = ['type', 'pillar', 'value', 'owner', 'spam'];
const SOURCES = ['ai', 'template'];

const list = (values) => values.map((v) => `'${v}'`).join(', ');
const userRef = (t, column) => t.integer(column).references('id').inTable('users').onDelete('SET NULL');

exports.up = async function up(knex) {
  const now = knex.fn.now();

  await knex.schema.createTable('inquiry_triage', (t) => {
    t.increments('id');
    t.integer('inquiry_id').notNullable().unique().references('id').inTable('inquiries').onDelete('CASCADE');
    t.string('status', 10).notNullable(); // 'done' | 'failed'
    t.text('error');
    t.string('suggested_type', 30);
    t.string('suggested_pillar', 30);
    t.string('likely_value', 10);
    t.boolean('is_spam');
    t.text('spam_reason');
    userRef(t, 'suggested_owner_id');
    t.text('rationale');
    t.string('model', 60);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(now);
    t.string('decided_type', 30);
    t.string('decided_pillar', 30);
    t.string('decided_value', 10);
    userRef(t, 'decided_owner_id');
    t.boolean('decided_spam');
    userRef(t, 'decided_by');
    t.timestamp('decided_at', { useTz: true });
  });
  await knex.raw("ALTER TABLE inquiry_triage ADD CONSTRAINT inquiry_triage_status_check CHECK (status IN ('done', 'failed'))");
  await knex.raw(`ALTER TABLE inquiry_triage ADD CONSTRAINT inquiry_triage_likely_value_check CHECK (likely_value IN (${list(VALUES)}))`);
  await knex.raw(`ALTER TABLE inquiry_triage ADD CONSTRAINT inquiry_triage_decided_value_check CHECK (decided_value IN (${list(VALUES)}))`);

  await knex.schema.createTable('triage_decisions', (t) => {
    t.increments('id');
    t.integer('inquiry_id').references('id').inTable('inquiries').onDelete('SET NULL');
    t.integer('contact_id').references('id').inTable('contacts').onDelete('SET NULL');
    t.string('field', 10).notNullable();
    t.string('ai_value', 100);
    t.string('final_value', 100);
    t.boolean('overridden').notNullable();
    userRef(t, 'decided_by');
    t.timestamp('decided_at', { useTz: true }).notNullable().defaultTo(now);
    t.index(['inquiry_id']);
    t.index(['decided_at']);
  });
  await knex.raw(`ALTER TABLE triage_decisions ADD CONSTRAINT triage_decisions_field_check CHECK (field IN (${list(FIELDS)}))`);

  await knex.schema.createTable('reply_drafts', (t) => {
    t.increments('id');
    t.integer('contact_id').notNullable().references('id').inTable('contacts').onDelete('CASCADE');
    t.integer('inquiry_id').references('id').inTable('inquiries').onDelete('SET NULL');
    t.string('source', 10).notNullable();
    t.string('model', 60);
    t.string('draft_subject', 200).notNullable();
    t.text('draft_body').notNullable();
    userRef(t, 'created_by');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(now);
    t.string('sent_to', 254);
    t.string('sent_subject', 200);
    t.text('sent_body');
    userRef(t, 'sent_by');
    t.timestamp('sent_at', { useTz: true });
    t.timestamp('discarded_at', { useTz: true });
    t.index(['inquiry_id']);
  });
  await knex.raw(`ALTER TABLE reply_drafts ADD CONSTRAINT reply_drafts_source_check CHECK (source IN (${list(SOURCES)}))`);

  await knex.schema.createTable('newsletter_drafts', (t) => {
    t.increments('id');
    t.date('period_start').notNullable();
    t.date('period_end').notNullable();
    t.string('title', 200).notNullable();
    t.text('body').notNullable();
    t.jsonb('facts').notNullable();   // [{ id: 'F1', label, value, unit, display, entry_ids: [..] }]
    t.jsonb('stories').notNullable(); // [{ id: 'S1', story_id, title, slug }]
    t.string('source', 10).notNullable();
    t.string('model', 60);
    userRef(t, 'created_by');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(now);
    userRef(t, 'updated_by');
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(now);
  });
  await knex.raw(`ALTER TABLE newsletter_drafts ADD CONSTRAINT newsletter_drafts_source_check CHECK (source IN (${list(SOURCES)}))`);
  await knex.raw('ALTER TABLE newsletter_drafts ADD CONSTRAINT newsletter_drafts_period_check CHECK (period_end >= period_start)');
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('newsletter_drafts');
  await knex.schema.dropTableIfExists('reply_drafts');
  await knex.schema.dropTableIfExists('triage_decisions');
  await knex.schema.dropTableIfExists('inquiry_triage');
};
