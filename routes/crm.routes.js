/**
 * FILE: routes/crm.routes.js — PAGE 5: Lite CRM
 * ACCESS: staff (limited) | admin (full)
 *
 * ROUTES (staff + admin):
 *   GET  /admin/crm                       → contact list; filter by type, status, pillar, owner;
 *                                           highlights inquiries flagged as stale (5 business days)
 *   GET  /admin/crm/new | POST /admin/crm → create contact/organization manually
 *   GET  /admin/crm/:id                   → contact detail: inquiries, notes, extra contacts, history
 *   POST /admin/crm/:id                   → edit contact
 *   POST /admin/crm/:id/notes             → add note
 *   POST /admin/crm/:id/contacts          → add additional contact person
 *   POST /admin/crm/:id/owner             → assign owner (emails assigned staff member)
 *   POST /admin/crm/:id/status            → New → Contacted → In conversation → Partner/Donor → Closed
 *   GET  /admin/crm/applications          → university applications; score against rubric
 *   POST /admin/crm/applications/:id/score
 *   POST /admin/crm/milestones/:id/report → record a progress report the team emailed (+ attachment)
 *   POST /admin/crm/milestones/:id/review → accept progress report
 *   GET  /admin/crm/dashboard             → pipeline counts, stale inquiries, my assigned contacts
 *
 * ROUTES (admin only):
 *   POST /admin/crm/:id/delete            → delete records (CRUD on all tables)
 *   GET  /admin/crm/export.csv            → CSV export of current filter
 *   POST /admin/crm/applications/:id/approve       → approve team, set funding + milestones
 *   POST /admin/crm/milestones/:id/release-funding → release milestone funding
 *   GET/POST /admin/crm/rubric            → manage rubric criteria
 *
 * HANDLER: controllers/crm.controller.js
 * DATA FROM: Page 4 (inquiries + university applications: contacts, inquiries, university_applications)
 * MIDDLEWARE: middleware/auth.js requireRole('staff', 'admin') on the router; requireRole('admin') on admin-only routes
 */
