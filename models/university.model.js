/**
 * FILE: models/university.model.js
 *
 * TABLES: university_problems, university_applications, rubric_criteria, application_scores, milestones, progress_reports
 * PURPOSE: University project board: open problems, team applications, rubric scoring, approval, milestone-based funding release, progress reports.
 *          Teams don't log in: an application is tied to its CRM contact (contact_id + contact_email), and
 *          progress reports are emailed in and recorded by staff (progress_reports.recorded_by).
 * USED BY: Page 4 (board + public application form), Page 5 (scoring, approval, funding, progress reports)
 *
 * NOT BUILT: this file has no functions yet and nothing requires it. It describes the planned model.
 *   When it is built, its queries use the shared Knex instance from config/db.js, each taking trx = db last.
 */
