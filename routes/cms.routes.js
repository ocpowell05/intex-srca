/**
 * FILE: routes/cms.routes.js — PAGE 6: Site Management
 * ACCESS: staff (drafts) | admin (publish — admin acts as editor)
 *
 * ROUTES (staff + admin):
 *   GET  /admin/content                  → list editable items: pages, pillars, results text,
 *                                          business profiles, stories, partners, board, documents
 *   GET  /admin/content/:type/new        → new draft
 *   GET  /admin/content/:type/:id/edit   → edit (always saves as a draft)
 *   POST /admin/content/:type/:id        → save draft (creates new version)
 *   POST /admin/content/:type/:id/submit → mark draft "ready for review"
 *   GET  /admin/content/:type/:id/versions → version history + diff
 *   GET  /admin/content/:type/:id/preview  → preview draft as it will appear publicly
 *
 * ROUTES (admin only):
 *   POST /admin/content/:type/:id/publish        → publish draft to public site
 *   POST /admin/content/:type/:id/restore/:ver   → roll back to a previous version
 *   POST /admin/content/:type/:id/delete
 *
 * HANDLER: controllers/cms.controller.js
 * SERVICES: services/versioning.service.js
 * PUBLISHES TO: Pages 2, 3, 4 | CHECKS: Page 7 (media must have consent before publishing)
 */
