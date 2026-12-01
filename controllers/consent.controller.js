/**
 * FILE: controllers/consent.controller.js — PAGE 7: Story & Photo Consent
 *
 * FUNCTIONS TO BUILD: list, show, recordConsent, withdraw, reinstate (admin), remove (admin)
 *   - Every story/photo records: who gave consent, date, method, scope, and (if a child)
 *     the guardian's name + consent date — children without guardian consent cannot be public
 *   - withdraw: mark item withdrawn → excluded by every public query on Pages 2/3 immediately
 *   - Log every consent change (audit trail)
 *
 * MODELS: consent, story, photo
 * VIEWS: views/admin/consent/*
 * AFFECTS: Pages 2, 3, 6, 8, 9
 */
