/**
 * University project board tables, as designed in db/ERD.md (Pages 4, 5).
 * Teams never log in: they apply through the public form, and staff record everything after that.
 *
 *   university_problems       open problems posted for student teams
 *   university_applications   one team's application to a problem (team = its CRM contact)
 *   application_team_members  people on the applying team
 *   rubric_criteria           scoring rubric, managed by admins (deactivate, don't delete)
 *   application_scores        one row per application × criterion × scorer
 *   milestones                set on approval; funding is released one milestone at a time
 *   progress_reports          team reports, entered by staff from email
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
  const review = (t) => {
    userRef(t, 'reviewed_by');
    t.timestamp('reviewed_at', { useTz: true });
    t.text('review_note');
  };

  await knex.schema.createTable('university_problems', (t) => {
    t.increments('id');
    t.string('title', 200).notNullable();
    t.string('slug', 200).notNullable().unique();
    t.text('summary').notNullable();
    t.text('description').notNullable();
    t.string('pillar_key', 30).references('key').inTable('pillars').onDelete('SET NULL');
    t.integer('project_id').references('id').inTable('projects').onDelete('SET NULL');
    t.text('skills_needed');
    t.decimal('max_funding', 12, 2);
    t.date('application_deadline');
    t.string('status', 20).notNullable().defaultTo('draft'); // only 'open' shows on the public board
    userRef(t, 'created_by');
    t.timestamps(true, true);
    t.index(['status']);
  });
  await addCheck(knex, 'university_problems', 'status', ['draft', 'open', 'closed', 'filled']);

  await knex.schema.createTable('university_applications', (t) => {
    t.increments('id');
    t.integer('problem_id').notNullable().references('id').inTable('university_problems').onDelete('RESTRICT');
    t.integer('contact_id').notNullable().references('id').inTable('contacts').onDelete('RESTRICT');
    t.string('contact_email', 254).notNullable();
    t.string('university_name', 200).notNullable();
    t.string('team_name', 200);
    t.string('faculty_advisor_name', 200);
    t.string('faculty_advisor_email', 254);
    t.text('proposal').notNullable();
    t.text('timeline');
    t.decimal('requested_amount', 12, 2);
    t.string('status', 20).notNullable().defaultTo('submitted');
    t.decimal('total_score', 6, 2); // cached weighted total, so the list can sort by it
    t.decimal('approved_amount', 12, 2);
    userRef(t, 'approved_by');
    t.timestamp('approved_at', { useTz: true });
    t.text('decision_note');
    t.timestamp('submitted_at', { useTz: true }).notNullable().defaultTo(now);
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(now);
    t.unique(['problem_id', 'contact_id']); // a team applies once per problem
    t.index(['contact_id']);
    t.index(['status']);
  });
  await addCheck(knex, 'university_applications', 'status', [
    'submitted', 'under_review', 'approved', 'rejected', 'withdrawn', 'completed',
  ]);

  await knex.schema.createTable('application_team_members', (t) => {
    t.increments('id');
    t.integer('application_id').notNullable().references('id').inTable('university_applications').onDelete('CASCADE');
    t.string('name', 200).notNullable();
    t.string('email', 254);
    t.string('role', 100);
    t.string('major', 100);
    t.index(['application_id']);
  });

  await knex.schema.createTable('rubric_criteria', (t) => {
    t.increments('id');
    t.string('name', 100).notNullable();
    t.text('description');
    t.decimal('weight', 5, 2).notNullable().defaultTo(1);
    t.integer('max_points').notNullable().defaultTo(5);
    t.integer('sort_order').notNullable().defaultTo(0);
    t.boolean('active').notNullable().defaultTo(true);
  });

  await knex.schema.createTable('application_scores', (t) => {
    t.increments('id');
    t.integer('application_id').notNullable().references('id').inTable('university_applications').onDelete('CASCADE');
    t.integer('criterion_id').notNullable().references('id').inTable('rubric_criteria').onDelete('RESTRICT');
    userRef(t, 'scorer_id');
    t.decimal('points', 5, 2).notNullable(); // 0 to max_points, checked by the app
    t.text('comment');
    t.timestamp('scored_at', { useTz: true }).notNullable().defaultTo(now);
    t.unique(['application_id', 'criterion_id', 'scorer_id']);
  });

  await knex.schema.createTable('milestones', (t) => {
    t.increments('id');
    t.integer('application_id').notNullable().references('id').inTable('university_applications').onDelete('CASCADE');
    t.string('title', 200).notNullable();
    t.text('description');
    t.date('due_date');
    t.decimal('funding_amount', 12, 2).notNullable().defaultTo(0);
    t.integer('sort_order').notNullable();
    t.string('status', 20).notNullable().defaultTo('pending');
    review(t);
    t.timestamp('funding_released_at', { useTz: true });
    userRef(t, 'funding_released_by');
    t.index(['application_id']);
  });
  await addCheck(knex, 'milestones', 'status', ['pending', 'report_submitted', 'accepted', 'needs_changes', 'funded']);

  await knex.schema.createTable('progress_reports', (t) => {
    t.increments('id');
    t.integer('milestone_id').notNullable().references('id').inTable('milestones').onDelete('CASCADE');
    userRef(t, 'recorded_by');
    t.timestamp('received_at', { useTz: true });
    t.text('body').notNullable();
    t.string('attachment_path', 500);
    t.string('status', 20).notNullable().defaultTo('submitted');
    review(t);
    t.timestamp('submitted_at', { useTz: true }).notNullable().defaultTo(now);
    t.index(['milestone_id']);
  });
  await addCheck(knex, 'progress_reports', 'status', ['submitted', 'accepted', 'needs_changes']);
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('progress_reports');
  await knex.schema.dropTableIfExists('milestones');
  await knex.schema.dropTableIfExists('application_scores');
  await knex.schema.dropTableIfExists('rubric_criteria');
  await knex.schema.dropTableIfExists('application_team_members');
  await knex.schema.dropTableIfExists('university_applications');
  await knex.schema.dropTableIfExists('university_problems');
};
