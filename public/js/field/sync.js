/**
 * FILE: public/js/field/sync.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 8 → 9 — send entries saved on the phone to the server when there is a signal.
 *   - Runs when the app opens, when it comes back on screen, when the phone comes back online,
 *     every 30 s while online, and when staff tap "Sync now". Only one sync runs at a time.
 *   - If the connection drops mid-sync, it tries again after 3, 10 and 30 s: often the server
 *     already saved the entry and only the reply was lost, and the retry confirms it.
 *   - An entry is marked `sending` just before it goes out. Until the server confirms it, the
 *     phone can't edit or delete it: the server may already have it, and a re-send of an entry
 *     the server has is ignored, so an edit made in between would be lost.
 *   - Entries are sent first (small), then their photos in pieces (photo-uploader.js).
 *   - Each entry carries its client_uuid, so re-sending after a dropped connection is harmless:
 *     the server ignores a client_uuid it already has. Nothing is ever lost or duplicated.
 *   - If the server reports a conflict (someone else changed the record), the entry is marked
 *     'conflict' and kept; staff choose between versions on the review screen (Page 9).
 *   - Until the sync API exists, the server answers 404: entries simply stay "waiting".
 *
 * SERVER CONTRACT (routes/api/sync.routes.js — to be built):
 *   POST /api/sync/entries   body { entries: [ {client_uuid, entry_type, project_id, business_id,
 *        period_month, people_served, employees, hours, monthly_revenue, lat, lng, gps_accuracy_m,
 *        gps_source, note, recorded_at, base_version, photo_ids,
 *        story_title, story_body, story_consent} ] }
 *     entry_type 'story' (brief: "visit, people served, business metrics, story") carries
 *     story_title, story_body and story_consent {subject_name, subject_is_minor, given_by_name,
 *     relationship, method, scope, given_at, guardian_name, guardian_consent_at}. NOTE for the
 *     sync API / migrations: db/ERD.md's field_entries CHECK lists only visit, people_served,
 *     business_metrics — the server should save a story into `stories` + `consents`, or the
 *     CHECK needs 'story' added.
 *   → 200 { results: [ {client_uuid, status: 'received'|'duplicate'|'conflict', id, version} ] }
 *
 * SIGNED OUT: nothing is sent while the phone is signed out (auth-state.js); entries wait on the
 *   phone. Entries recorded while signed out (`recorded_signed_out`) are also skipped after sign-in
 *   until the person chooses "Send" for them on the home or Sync screen (app.js).
 *
 * EMITS: window event 'srca:sync' with { state: 'idle'|'syncing'|'done'|'offline'|'signed-out'|'not-ready'|'error', message }
 */

import { listEntries, listPhotos, updateEntry, updatePhoto, setMeta, pendingSummary, photoBytes, PhotoUnreadable } from './offline-db.js';
import { uploadPhoto, ServerNotReady, SignInNeeded } from './photo-uploader.js';
import { checkSession, markSignedOut } from './auth-state.js';

const SIGNED_OUT_MESSAGE = 'Signed out. Everything is saved on this phone. Sign in to send it.';

const BATCH = 10;
const BACKOFF_MS = 10 * 60 * 1000; // after the server says "not ready", wait before automatic retries
const RETRY_AFTER_DROP_MS = [3000, 10000, 30000];
let running = null;
let nextAutoSyncAt = 0;
let dropRetries = 0;
let retryTimer = null;

// After a dropped connection, try again soon instead of waiting for the 30-second check.
function retrySoon() {
  clearTimeout(retryTimer);
  if (dropRetries >= RETRY_AFTER_DROP_MS.length) return; // then the regular 30 s check carries on
  retryTimer = setTimeout(() => syncNow(), RETRY_AFTER_DROP_MS[dropRetries++]);
}

function emit(state, message) {
  nextAutoSyncAt = state === 'not-ready' || state === 'error' ? Date.now() + BACKOFF_MS : 0;
  window.dispatchEvent(new CustomEvent('srca:sync', { detail: { state, message } }));
  if (state !== 'syncing') setMeta('last_sync', { state, message, at: new Date().toISOString() }).catch(() => {});
}

const PAYLOAD_FIELDS = ['client_uuid', 'entry_type', 'project_id', 'business_id', 'period_month', 'people_served',
  'employees', 'hours', 'monthly_revenue', 'lat', 'lng', 'gps_accuracy_m', 'gps_source', 'note', 'recorded_at',
  'base_version', 'photo_ids', 'story_title', 'story_body', 'story_consent'];
const toPayload = (e) => Object.fromEntries(PAYLOAD_FIELDS.map((k) => [k, e[k] ?? null]));

async function sendEntries(entries) {
  for (let i = 0; i < entries.length; i += BATCH) {
    const batch = entries.slice(i, i + BATCH);
    await Promise.all(batch.map((e) => updateEntry(e.client_uuid, { sending: true })));
    const res = await fetch('/api/sync/entries', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ entries: batch.map(toPayload) }),
    });
    // A clear "no" from the server means nothing in this batch was saved, so it can be edited again.
    const unlock = () => Promise.all(batch.map((e) => updateEntry(e.client_uuid, { sending: false })));
    if (res.status === 404 || res.status === 405) { await unlock(); throw new ServerNotReady('The server is not accepting entries yet'); }
    if (res.status === 401 || res.status === 403 || res.redirected) { await unlock(); throw new SignInNeeded('Sign in again to send your entries'); }
    if (res.status >= 400 && res.status < 500) { await unlock(); throw new Error(`The server could not save entries (${res.status})`); }
    if (!res.ok) throw new Error(`The server could not save entries (${res.status})`); // 5xx: it may have saved some
    const { results = [] } = await res.json();
    for (const r of results) {
      if (r.status === 'conflict') {
        await updateEntry(r.client_uuid, { sync: 'conflict', sending: false, server_id: r.id, server_version: r.version, last_error: null });
      } else if (r.status === 'rejected') {
        // The server refused this one entry (e.g. a project that no longer exists). Keep it on the
        // phone, stop retrying it, and let staff fix it from the list ("Needs fixing").
        await updateEntry(r.client_uuid, { needs_fix: true, sending: false, last_error: r.error || 'The server could not save this entry' });
      } else {
        await updateEntry(r.client_uuid, { sync: 'sent', sending: false, server_id: r.id, server_version: r.version, last_error: null, needs_fix: false });
      }
    }
  }
}

async function sendPhotos(entries) {
  for (const entry of entries.filter((e) => e.sync === 'sent')) {
    for (const photo of await listPhotos(entry.client_uuid)) {
      if (photo.upload === 'done') continue;
      if (photo.upload === 'unreadable') continue;
      let bytes;
      try {
        bytes = await photoBytes(photo);
      } catch (err) {
        if (!(err instanceof PhotoUnreadable)) throw err;
        // Retrying can't help, and it must not hold up the other photos: set it aside and say so.
        await updatePhoto(photo.upload_id, { upload: 'unreadable' });
        continue;
      }
      await updatePhoto(photo.upload_id, { upload: 'uploading' });
      try {
        await uploadPhoto(photo, bytes, (sent) => updatePhoto(photo.upload_id, { bytes_sent: sent }).then(() => emit('syncing', 'Sending photos')));
        // Keep a tiny record but drop the image itself: the server has it now.
        await updatePhoto(photo.upload_id, { upload: 'done', data: null, blob: null });
      } catch (err) {
        await updatePhoto(photo.upload_id, { upload: 'waiting' });
        throw err;
      }
    }
  }
}

async function run() {
  if (!navigator.onLine) return emit('offline', 'No connection. Entries are saved on this phone.');
  const auth = await checkSession();
  if (!auth.signedIn) return emit('signed-out', SIGNED_OUT_MESSAGE);
  emit('syncing', 'Sending entries');
  try {
    const waiting = (await listEntries()).filter((e) => e.sync === 'waiting' && !e.needs_fix && !e.recorded_signed_out);
    if (waiting.length) await sendEntries(waiting);
    await sendPhotos(await listEntries());
    dropRetries = 0;
    const { unreadable, held } = await pendingSummary();
    const notes = [];
    if (held) notes.push(`${held === 1 ? '1 entry' : `${held} entries`} recorded while signed out ${held === 1 ? 'is' : 'are'} waiting for you to send or delete.`);
    if (unreadable) notes.push(`${unreadable === 1 ? '1 photo' : `${unreadable} photos`} could not be read from this phone's storage: add ${unreadable === 1 ? 'it' : 'them'} again in a new entry.`);
    emit('done', notes.length ? `Everything else is sent. ${notes.join(' ')}` : 'Everything is sent.');
  } catch (err) {
    if (err instanceof SignInNeeded) { await markSignedOut().catch(() => {}); emit('signed-out', SIGNED_OUT_MESSAGE); }
    else if (err instanceof ServerNotReady) emit('not-ready', 'Saved on this phone. The SRCA server is not accepting field entries yet, so they will send later.');
    else if (err instanceof TypeError && /fetch|network|load failed/i.test(err.message)) {
      // fetch() reports a lost connection as a TypeError ("Failed to fetch", "network error").
      emit('offline', 'Connection dropped before the server confirmed. Checking again in a few seconds. Entries are safe on this phone.');
      retrySoon();
    } else {
      console.error(err); // a bug, not the network: don't disguise it as a dropped connection
      emit('error', `${err.message}. Entries are safe on this phone.`);
    }
  }
}

// Start a sync, or return the one already running.
export function syncNow() {
  if (!running) running = run().finally(() => { running = null; });
  return running;
}

export function startAutoSync() {
  window.addEventListener('online', () => { dropRetries = 0; syncNow(); });
  // Coming back to the app (e.g. after switching to another app or browser tab): check straight away.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine && Date.now() >= nextAutoSyncAt) syncNow();
  });
  window.addEventListener('offline', () => emit('offline', 'No connection. Entries are saved on this phone.'));
  // Every 30 s while the app is open and online, unless the last attempt said to back off
  // (keeps paid data use low). "Sync now" and coming back online always try immediately.
  setInterval(() => {
    if (navigator.onLine && document.visibilityState === 'visible' && Date.now() >= nextAutoSyncAt) syncNow();
  }, 30000);
  syncNow();
}
