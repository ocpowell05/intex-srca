/**
 * FILE: controllers/sync.controller.js — Sync API (Page 8 → Page 9)
 *
 * FUNCTIONS:
 *   receiveEntries     POST /api/sync/entries  { entries: [...] } → { results: [{ client_uuid, status, id, version, error }] }
 *                      status: 'received' | 'duplicate' | 'conflict' | 'rejected' (with a plain-language error the
 *                      field app shows as "Needs fixing"). One bad entry never blocks the rest of the batch.
 *   photoUploadStatus  HEAD /api/sync/photos/:uploadId → Upload-Offset header (bytes the server has), 404 if new
 *   receivePhotoChunk  POST /api/sync/photos/:uploadId  raw bytes + Content-Range → { received, complete }
 *
 * The phone side and the exact request formats: public/js/field/sync.js and photo-uploader.js.
 * SERVICE: services/fieldSync.service.js (all database and file work)
 */

const { saveEntry, photoStatus, appendPhotoChunk, SyncError } = require('../services/fieldSync.service');

const MAX_BATCH = 50;

function sendError(res, err) {
  if (err instanceof SyncError) return res.status(err.status).json({ error: err.message });
  throw err; // a real bug: index.js logs it and answers 500
}

async function receiveEntries(req, res) {
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : null;
  if (!entries) return res.status(400).json({ error: 'Send { entries: [...] }' });
  if (entries.length > MAX_BATCH) return res.status(413).json({ error: `Send at most ${MAX_BATCH} entries at a time` });

  const results = [];
  for (const e of entries) {
    try {
      results.push({ client_uuid: e?.client_uuid, ...(await saveEntry(e, req.session.user)) });
    } catch (err) {
      if (!(err instanceof SyncError)) throw err;
      results.push({ client_uuid: e?.client_uuid, status: 'rejected', error: err.message });
    }
  }
  res.json({ results });
}

async function photoUploadStatus(req, res) {
  try {
    const status = await photoStatus(req.params.uploadId, req.session.user);
    if (!status) return res.status(404).end();
    res.set('Upload-Offset', String(status.received)).status(200).end();
  } catch (err) {
    if (err instanceof SyncError) return res.status(err.status).end();
    throw err;
  }
}

async function receivePhotoChunk(req, res) {
  const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(req.get('content-range') || '');
  if (!range) return res.status(400).json({ error: 'Content-Range header is missing' });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'No photo data was sent' });

  let meta = null;
  const rawMeta = req.get('x-photo-meta');
  if (rawMeta) {
    try {
      meta = JSON.parse(decodeURIComponent(rawMeta));
    } catch {
      return res.status(400).json({ error: 'X-Photo-Meta is not valid' });
    }
  }
  try {
    const result = await appendPhotoChunk({
      uploadId: req.params.uploadId,
      entryUuid: req.get('x-entry-uuid'),
      start: Number(range[1]),
      end: Number(range[2]),
      total: Number(range[3]),
      bytes: req.body,
      meta,
    }, req.session.user);
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
}

module.exports = { receiveEntries, photoUploadStatus, receivePhotoChunk };
