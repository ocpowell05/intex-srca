/**
 * FILE: public/js/field/offline-db.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 8 — everything the field app saves lives here, on the phone (IndexedDB), so a
 *          save never depends on the network. Nothing is deleted until the server confirms it.
 *
 * STORES:
 *   entries  key client_uuid  { client_uuid, entry_type, project_id, business_id, period_month,
 *                               people_served, employees, hours, monthly_revenue, lat, lng,
 *                               gps_accuracy_m, gps_source, note, recorded_at, base_version,
 *                               photo_ids: [upload_id], sync: 'waiting'|'sent'|'conflict',
 *                               sending (sent but not yet confirmed: locked from editing),
 *                               server_id, server_version, last_error, saved_at, label }
 *   photos   key upload_id    { upload_id, entry_uuid, data (ArrayBuffer), size, mime_type, taken_at,
 *                               shows_people, consent: {...} | null,
 *                               upload: 'waiting'|'uploading'|'done'|'unreadable', bytes_sent }
 *            Photos are stored as plain bytes (ArrayBuffer), not as a Blob: iPhone Safari can lose
 *            the file behind a Blob kept in IndexedDB, and the upload then fails with "Load failed"
 *            before anything is sent. Records saved by older versions may still hold `blob`;
 *            photoBlob() and photoBytes() read either kind.
 *   meta     key key          { key, value }  lookups, last sync time and message
 *
 * USED BY: public/js/field/app.js, public/js/field/sync.js
 */

const DB_NAME = 'srca-field';
const DB_VERSION = 1;
let dbPromise;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('entries')) {
          db.createObjectStore('entries', { keyPath: 'client_uuid' }).createIndex('saved_at', 'saved_at');
        }
        if (!db.objectStoreNames.contains('photos')) {
          db.createObjectStore('photos', { keyPath: 'upload_id' }).createIndex('entry_uuid', 'entry_uuid');
        }
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

// Runs fn(stores...) inside one transaction and resolves when it commits.
async function tx(storeNames, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeNames, mode);
    const stores = storeNames.map((n) => t.objectStore(n));
    let result;
    Promise.resolve(fn(...stores)).then((r) => { result = r; }, reject);
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Save was cancelled'));
  });
}

const req2p = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export const SENDING_MESSAGE = 'This entry may already have reached the server. Wait until it shows as sent, then ask a reviewer for any change';

// Turn each photo's Blob into plain bytes BEFORE opening the transaction: an IndexedDB
// transaction closes as soon as it waits on anything else (like reading a Blob).
async function toStoredPhotos(photos, entryUuid) {
  return Promise.all(photos.map(async ({ blob, data, ...p }) => {
    const bytes = data || (blob ? await blob.arrayBuffer() : null);
    if (!bytes) throw new Error('A photo could not be read. Remove it and add it again');
    return { ...p, data: bytes, size: bytes.byteLength, entry_uuid: entryUuid, upload: 'waiting', bytes_sent: 0 };
  }));
}

/** The photo as a Blob, for showing it on screen. */
export function photoBlob(photo) {
  if (photo.data) return new Blob([photo.data], { type: photo.mime_type || 'image/jpeg' });
  return photo.blob || null;
}

/** The photo's bytes for uploading. Throws PhotoUnreadable if the phone can no longer read it. */
export class PhotoUnreadable extends Error {}
export async function photoBytes(photo) {
  try {
    if (photo.data) return new Uint8Array(photo.data);
    if (photo.blob) return new Uint8Array(await photo.blob.arrayBuffer());
  } catch { /* fall through */ }
  throw new PhotoUnreadable('A photo saved on this phone can no longer be read');
}

// Saves an entry and its photos together: either all of it is saved or none of it.
export async function saveEntry(entry, photos = []) {
  const rows = await toStoredPhotos(photos, entry.client_uuid);
  return tx(['entries', 'photos'], 'readwrite', (entries, photoStore) => {
    entries.put({ ...entry, photo_ids: rows.map((p) => p.upload_id), sync: 'waiting', saved_at: new Date().toISOString() });
    rows.forEach((p) => photoStore.put(p));
  });
}

export function getEntry(clientUuid) {
  return tx(['entries'], 'readonly', (s) => req2p(s.get(clientUuid)));
}

// Edit an entry that has not been sent yet: replaces its fields and its photo list together.
// Refuses if sync already sent it in the meantime (then the change would be lost silently).
export async function replaceEntry(entry, photos = []) {
  const rows = await toStoredPhotos(photos, entry.client_uuid);
  return tx(['entries', 'photos'], 'readwrite', async (entries, photoStore) => {
    const current = await req2p(entries.get(entry.client_uuid));
    if (!current) throw new Error('This entry is no longer on the phone');
    if (current.sync !== 'waiting') throw new Error('This entry was already sent, so it can no longer be changed here');
    if (current.sending) throw new Error(SENDING_MESSAGE);
    entries.put({ ...current, ...entry, photo_ids: rows.map((p) => p.upload_id), sync: 'waiting', needs_fix: false, last_error: null, edited_at: new Date().toISOString() });
    const keep = new Set(rows.map((p) => p.upload_id));
    const old = await req2p(photoStore.index('entry_uuid').getAllKeys(entry.client_uuid));
    old.filter((id) => !keep.has(id)).forEach((id) => photoStore.delete(id));
    rows.forEach((p) => photoStore.put(p));
  });
}

// Delete an entry (and its photos) that has not been sent yet.
export function deleteEntry(clientUuid) {
  return tx(['entries', 'photos'], 'readwrite', async (entries, photoStore) => {
    const current = await req2p(entries.get(clientUuid));
    if (!current) return;
    if (current.sync !== 'waiting') throw new Error('This entry was already sent, so it can no longer be deleted here');
    if (current.sending) throw new Error(SENDING_MESSAGE);
    entries.delete(clientUuid);
    const ids = await req2p(photoStore.index('entry_uuid').getAllKeys(clientUuid));
    ids.forEach((id) => photoStore.delete(id));
  });
}

export async function listEntries() {
  const all = await tx(['entries'], 'readonly', (s) => req2p(s.getAll()));
  return all.sort((a, b) => (b.saved_at || '').localeCompare(a.saved_at || ''));
}

export function updateEntry(clientUuid, changes) {
  return tx(['entries'], 'readwrite', async (s) => {
    const row = await req2p(s.get(clientUuid));
    if (row) s.put({ ...row, ...changes });
  });
}

export function listPhotos(entryUuid) {
  return tx(['photos'], 'readonly', (s) => req2p(s.index('entry_uuid').getAll(entryUuid)));
}

export function updatePhoto(uploadId, changes) {
  return tx(['photos'], 'readwrite', async (s) => {
    const row = await req2p(s.get(uploadId));
    if (row) s.put({ ...row, ...changes });
  });
}

// "Waiting to sync" = the entry itself, or any of its photos, has not reached the server yet.
export async function pendingSummary() {
  const [entries, photos] = await Promise.all([
    listEntries(),
    tx(['photos'], 'readonly', (s) => req2p(s.getAll())),
  ]);
  const photosLeft = photos.filter((p) => p.upload !== 'done' && p.upload !== 'unreadable');
  const entriesLeft = entries.filter((e) => e.sync !== 'sent' || photosLeft.some((p) => p.entry_uuid === e.client_uuid));
  return {
    entries: entriesLeft.length,
    photos: photosLeft.length,
    conflicts: entries.filter((e) => e.sync === 'conflict').length,
    unreadable: photos.filter((p) => p.upload === 'unreadable').length,
    // Recorded while signed out: waits until the person chooses to send or delete it (app.js).
    held: entries.filter((e) => e.sync === 'waiting' && e.recorded_signed_out).length,
  };
}

export async function getMeta(key) {
  const row = await tx(['meta'], 'readonly', (s) => req2p(s.get(key)));
  return row ? row.value : undefined;
}

export function setMeta(key, value) {
  return tx(['meta'], 'readwrite', (s) => { s.put({ key, value }); });
}

// Ask the browser (Chrome or Safari) not to clear this app's storage when the phone runs low on space.
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* not supported: storage is still kept unless the phone is very low on space */ }
}
