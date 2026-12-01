/**
 * FILE: controllers/review.controller.js — PAGE 9: Record Conflict Handler + Review
 *
 * FUNCTIONS TO BUILD: queue, show, approve, reject, edit, showConflict, resolveConflict
 *   - Only approved entries feed public results, pillar pages, and the impact map
 *   - approve → resultsCalculator.service recalculates affected headline results (Page 10)
 *   - resolveConflict: staff choose version A, B, or field-by-field merge; losing version is
 *     archived (never deleted) for audit
 *   - Show consent status of attached photos (Page 7); block approval of unconsented media
 *
 * MODELS: fieldEntry, photo, consent, result
 * SERVICES: conflict, resultsCalculator
 * VIEWS: views/staff/review/*
 */
