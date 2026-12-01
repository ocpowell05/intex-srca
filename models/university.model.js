/**
 * FILE: models/university.model.js
 *
 * TABLES: university_problems, university_applications, rubric_criteria, application_scores, milestones, progress_reports
 * PURPOSE: University project board: open problems, team applications, rubric scoring, approval, milestone-based funding release, progress reports.
 * USED BY: Page 4 (board + apply), /my-applications (progress reports), Page 5 (scoring, approval, funding)
 *
 * All queries use the shared Knex instance from config/db.js.
 * Provide CRUD functions (getAll/filter, getById, create, update, remove) for each table.
 */
