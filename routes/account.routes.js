/**
 * FILE: routes/account.routes.js — PAGE 4 (extension): University team account area
 * ACCESS: user (also viewable by staff/admin)
 *
 * ROUTES:
 *   GET  /my-applications                          → team's applications + statuses
 *   GET  /my-applications/:id                      → application detail, milestones, funding released
 *   POST /my-applications/:id/milestones/:mid/report → submit progress report for a milestone
 *
 * HANDLER: controllers/account.controller.js
 * MIDDLEWARE: middleware/auth.js (requireRole('user','staff','admin')), middleware/upload.js
 * COMMUNICATES WITH: Page 4 (applications originate there), Page 5 (staff/admin review
 *                    applications, score rubric, approve milestones and release funding)
 */
