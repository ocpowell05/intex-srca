/**
 * Site content, CMS versioning and accountability tables, as designed in db/ERD.md.
 *
 *   organization_info          single row (id = 1): mission, history, footer contact details
 *   projects                   SRCA projects: map pins and the field app's dropdown
 *   businesses                 SRCA business profiles (Page 3)
 *   board_members, partners    About section
 *   stories                    success stories
 *   documents                  annual reports, governance and financial documents
 *   spending_breakdowns(+lines) "where the money goes", one row per reporting period
 *   content_items, content_versions   CMS drafts, review and publishing (Page 6)
 *
 * Three columns point at tables created later, in 20261202000004_create_consent_and_media_tables.js,
 * which adds their foreign keys: stories.consent_id, board_members.photo_id, partners.logo_photo_id.
 *
 * Option lists are written out here so this file always builds the same schema.
 */

function addCheck(knex, table, column, values) {
  const list = values.map((v) => `'${v}'`).join(', ');
  return knex.raw(`ALTER TABLE ${table} ADD CONSTRAINT ${table}_${column}_check CHECK (${column} IN (${list}))`);
}

const userRef = (t, column) => t.integer(column).references('id').inTable('users').onDelete('SET NULL');

// Solomon Islands provinces plus Honiara (Capital Territory).
const PROVINCES = [
  'Central', 'Choiseul', 'Guadalcanal', 'Isabel', 'Makira-Ulawa', 'Malaita',
  'Rennell and Bellona', 'Temotu', 'Western', 'Honiara',
];

exports.up = async function up(knex) {
  const publishedAt = (t) => t.timestamp('published_at', { useTz: true }); // null = not public
  const createdAt = (t) => t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  const latLng = (t) => { t.decimal('lat', 9, 6); t.decimal('lng', 9, 6); };

  await knex.schema.createTable('organization_info', (t) => {
    t.integer('id').primary();
    t.text('mission').notNullable();
    t.text('history');
    t.string('legal_status', 200);
    t.string('registration_number', 100);
    t.integer('founded_year');
    t.text('address');
    t.string('email', 254);
    t.string('phone', 30);
    publishedAt(t);
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
  await knex.raw('ALTER TABLE organization_info ADD CONSTRAINT organization_info_single_row CHECK (id = 1)');

  await knex.schema.createTable('projects', (t) => {
    t.increments('id');
    t.string('pillar_key', 30).notNullable().references('key').inTable('pillars').onDelete('RESTRICT');
    t.string('name', 200).notNullable();
    t.string('slug', 200).notNullable().unique();
    t.string('province', 50).notNullable();
    t.text('summary').notNullable();
    latLng(t);
    t.string('status', 20).notNullable().defaultTo('active');
    t.date('start_date');
    t.date('end_date');
    publishedAt(t);
    t.timestamps(true, true);
    t.index(['pillar_key']);
  });
  await addCheck(knex, 'projects', 'province', PROVINCES);
  await addCheck(knex, 'projects', 'status', ['active', 'completed']);

  await knex.schema.createTable('businesses', (t) => {
    t.increments('id');
    t.string('pillar_key', 30).references('key').inTable('pillars').onDelete('SET NULL');
    t.integer('project_id').references('id').inTable('projects').onDelete('SET NULL');
    t.string('name', 200).notNullable();
    t.string('slug', 200).notNullable().unique();
    t.string('province', 50).notNullable();
    t.text('summary').notNullable();
    t.date('start_date').notNullable();
    t.decimal('self_sustain_target', 12, 2); // monthly revenue at which it covers its own costs
    latLng(t);
    t.boolean('active').notNullable().defaultTo(true);
    publishedAt(t);
    t.timestamps(true, true);
  });
  await addCheck(knex, 'businesses', 'province', PROVINCES);

  await knex.schema.createTable('board_members', (t) => {
    t.increments('id');
    t.string('name', 200).notNullable();
    t.string('role_title', 100).notNullable();
    t.text('bio');
    t.integer('photo_id'); // FK → photos added in the consent & media migration
    t.integer('sort_order').notNullable().defaultTo(0);
    t.boolean('active').notNullable().defaultTo(true);
    publishedAt(t);
    t.timestamps(true, true);
  });

  await knex.schema.createTable('partners', (t) => {
    t.increments('id');
    t.string('name', 200).notNullable();
    t.text('description');
    t.string('website_url', 500);
    t.integer('logo_photo_id'); // FK → photos added in the consent & media migration
    t.integer('contact_id').references('id').inTable('contacts').onDelete('SET NULL');
    t.integer('sort_order').notNullable().defaultTo(0);
    t.boolean('active').notNullable().defaultTo(true);
    publishedAt(t);
    t.timestamps(true, true);
  });

  await knex.schema.createTable('stories', (t) => {
    t.increments('id');
    t.string('title', 200).notNullable();
    t.string('slug', 200).notNullable().unique();
    t.text('body').notNullable();
    t.string('pillar_key', 30).references('key').inTable('pillars').onDelete('SET NULL');
    t.integer('project_id').references('id').inTable('projects').onDelete('SET NULL');
    t.string('person_name', 200);
    t.integer('consent_id'); // FK → consents added in the consent & media migration
    publishedAt(t);
    t.timestamps(true, true);
  });

  await knex.schema.createTable('documents', (t) => {
    t.increments('id');
    t.string('title', 200).notNullable();
    t.string('type', 20).notNullable();
    t.integer('year');
    t.text('description');
    t.string('file_path', 500).notNullable();
    t.string('mime_type', 100).notNullable();
    t.integer('size_bytes').notNullable();
    userRef(t, 'uploaded_by');
    t.integer('sort_order').notNullable().defaultTo(0);
    publishedAt(t);
    t.timestamps(true, true);
  });
  await addCheck(knex, 'documents', 'type', ['annual_report', 'governance', 'financial']);
  await knex.raw("ALTER TABLE documents ADD CONSTRAINT documents_annual_report_year CHECK (type <> 'annual_report' OR year IS NOT NULL)");

  await knex.schema.createTable('spending_breakdowns', (t) => {
    t.increments('id');
    t.date('as_of_date').notNullable();
    t.string('period_label', 100);
    t.decimal('total_amount', 14, 2);
    t.integer('source_document_id').references('id').inTable('documents').onDelete('SET NULL');
    publishedAt(t);
    createdAt(t);
  });

  await knex.schema.createTable('spending_breakdown_lines', (t) => {
    t.increments('id');
    t.integer('breakdown_id').notNullable().references('id').inTable('spending_breakdowns').onDelete('CASCADE');
    t.string('label', 100).notNullable();
    t.decimal('amount', 14, 2);
    t.decimal('pct', 5, 2).notNullable();
    t.integer('sort_order').notNullable();
    t.index(['breakdown_id']);
  });
  await knex.raw('ALTER TABLE spending_breakdown_lines ADD CONSTRAINT spending_breakdown_lines_pct_check CHECK (pct BETWEEN 0 AND 100)');

  // content_items and content_versions point at each other: create both, then add the item → version FKs.
  await knex.schema.createTable('content_items', (t) => {
    t.increments('id');
    t.string('entity_type', 30).notNullable();
    t.integer('entity_id'); // polymorphic: no FK; versioning.service.js checks the row exists
    t.string('slug', 100).unique(); // pages only, e.g. home.hero
    t.string('status', 20).notNullable().defaultTo('draft');
    t.integer('current_version_id');
    t.integer('published_version_id');
    userRef(t, 'created_by');
    t.timestamps(true, true);
    t.unique(['entity_type', 'entity_id']);
  });
  await addCheck(knex, 'content_items', 'entity_type', [
    'page', 'organization_info', 'pillar', 'project', 'business', 'story', 'partner', 'board_member', 'document', 'result_text',
  ]);
  await addCheck(knex, 'content_items', 'status', ['draft', 'ready', 'published']);
  await knex.raw(`ALTER TABLE content_items ADD CONSTRAINT content_items_target_check CHECK (
    (entity_type = 'page' AND slug IS NOT NULL) OR (entity_type <> 'page' AND entity_id IS NOT NULL))`);

  await knex.schema.createTable('content_versions', (t) => {
    t.increments('id');
    t.integer('content_item_id').notNullable().references('id').inTable('content_items').onDelete('CASCADE');
    t.integer('version_number').notNullable();
    t.jsonb('body').notNullable();
    userRef(t, 'author_id');
    createdAt(t);
    t.timestamp('published_at', { useTz: true });
    userRef(t, 'published_by');
    t.integer('restored_from_version_id').references('id').inTable('content_versions').onDelete('SET NULL');
    t.unique(['content_item_id', 'version_number']);
  });

  await knex.schema.alterTable('content_items', (t) => {
    t.foreign('current_version_id').references('id').inTable('content_versions').onDelete('SET NULL');
    t.foreign('published_version_id').references('id').inTable('content_versions').onDelete('SET NULL');
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('content_items', (t) => {
    t.dropForeign('current_version_id');
    t.dropForeign('published_version_id');
  });
  await knex.schema.dropTableIfExists('content_versions');
  await knex.schema.dropTableIfExists('content_items');
  await knex.schema.dropTableIfExists('spending_breakdown_lines');
  await knex.schema.dropTableIfExists('spending_breakdowns');
  await knex.schema.dropTableIfExists('documents');
  await knex.schema.dropTableIfExists('stories');
  await knex.schema.dropTableIfExists('partners');
  await knex.schema.dropTableIfExists('board_members');
  await knex.schema.dropTableIfExists('businesses');
  await knex.schema.dropTableIfExists('projects');
  await knex.schema.dropTableIfExists('organization_info');
};
