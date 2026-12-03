/**
 * FILE: services/reportReview.service.js — Approve / reject / reopen a field report
 *
 * PURPOSE: One set of review rules for both places an admin can decide on a report:
 *          the review queue (controllers/review.controller.js) and the project page
 *          (controllers/projects.controller.js). Each returns { ok, message } for a flash message.
 *   approve  only from 'pending_review'
 *   reject   only from 'pending_review', with a reason (1–500 characters)
 *   reopen   only from 'approved' or 'rejected' → back to 'pending_review'
 *   A report with a sync conflict must have the conflict resolved first (review queue).
 *
 * After each decision the headline results (Page 10) are recalculated from approved reports. A failed
 * recalculation is logged and doesn't undo the decision; it can be rerun from /staff/results.
 */

const FieldEntry = require('../models/fieldEntry.model');
const Results = require('./resultsCalculator.service');

const CONFLICT = 'This report has a sync conflict. Resolve it first, then review the report.';
const ALREADY = 'This report was already reviewed. Reopen it first to change the decision.';

async function approve(entry, reviewer) {
  if (entry.status === 'conflict') return { ok: false, message: CONFLICT };
  if (entry.status !== 'pending_review') return { ok: false, message: ALREADY };
  await FieldEntry.setReview(entry.id, { status: 'approved', reviewerId: reviewer.id });
  await Results.recalculateQuietly();
  return { ok: true, message: 'Report approved.' };
}

async function reject(entry, reviewer, rawReason) {
  const reason = typeof rawReason === 'string' ? rawReason.trim() : '';
  if (entry.status === 'conflict') return { ok: false, message: CONFLICT };
  if (entry.status !== 'pending_review') return { ok: false, message: ALREADY };
  if (!reason) return { ok: false, message: 'Give a reason for rejecting the report, so the field staff member knows what to fix.' };
  if (reason.length > 500) return { ok: false, message: 'Keep the reason to 500 characters or fewer.' };
  await FieldEntry.setReview(entry.id, { status: 'rejected', reviewerId: reviewer.id, reason });
  await Results.recalculateQuietly();
  return { ok: true, message: 'Report rejected.' };
}

async function reopen(entry) {
  if (entry.status !== 'approved' && entry.status !== 'rejected') {
    return { ok: false, message: 'Only approved or rejected reports can be reopened.' };
  }
  await FieldEntry.setReview(entry.id, { status: 'pending_review' });
  await Results.recalculateQuietly();
  return { ok: true, message: 'Report moved back to waiting for review.' };
}

module.exports = { approve, reject, reopen };
