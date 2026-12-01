/**
 * FILE: controllers/sync.controller.js — Sync API (Page 8 → Page 9)
 *
 * FUNCTIONS TO BUILD: receiveEntries, entryStatus, receivePhotoChunk, photoUploadStatus
 *   - receiveEntries: idempotent by client UUID (safe to resend)
 *       • new record → status 'pending_review' (Page 9 queue)
 *       • edit whose base version ≠ current server version → conflict.service creates a
 *         conflict pair (both versions kept, nothing overwritten silently)
 *   - Photo chunks append to uploads/ and finish when all bytes received
 *
 * MODELS: fieldEntry, photo, consent
 * SERVICES: conflict
 */
