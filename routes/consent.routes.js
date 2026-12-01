/**
 * FILE: routes/consent.routes.js — PAGE 7: Story & Photo Consent
 * ACCESS: staff (limited) | admin (full)
 *
 * ROUTES (staff + admin):
 *   GET  /admin/consent                 → all stories/photos with consent status
 *                                         (filter: missing consent, child w/o guardian, withdrawn)
 *   GET  /admin/consent/:itemType/:id   → consent detail: who gave consent, when, guardian (if minor)
 *   POST /admin/consent/:itemType/:id   → record/update consent (upload signed form)
 *   POST /admin/consent/:itemType/:id/withdraw → withdraw item → immediately hidden from public site
 *
 * ROUTES (admin only):
 *   POST /admin/consent/:itemType/:id/delete
 *   POST /admin/consent/:itemType/:id/reinstate
 *
 * HANDLER: controllers/consent.controller.js
 * AFFECTS: Pages 2, 3 (public display), Page 6 (publish check), Page 8 (field photos arrive
 *          with consent info), Page 9 (review shows consent status)
 */
