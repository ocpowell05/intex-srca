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
 *   photos   key upload_id    { upload_id, entry_uuid, blob, size, mime_type, taken_at,
 *                               shows_people, consent: {...} | null,
 *                               upload: 'waiting'|'uploading'|'done', bytes_sent }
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

// Saves an entry and its photos together: either all of it is saved or none of it.
export function saveEntry(entry, photos = []) {
  return tx(['entries', 'photos'], 'readwrite', (entries, photoStore) => {
    entries.put({ ...entry, photo_ids: photos.map((p) => p.upload_id), sync: 'waiting', saved_at: new Date().toISOString() });
    photos.forEach((p) => photoStore.put({ ...p, entry_uuid: entry.client_uuid, upload: 'waiting', bytes_sent: 0 }));
  });
}

export function getEntry(clientUuid) {
  return tx(['entries'], 'readonly', (s) => req2p(s.get(clientUuid)));
}

// Edit an entry that has not been sent yet: replaces its fields and its photo list together.
// Refuses if sync already sent it in the meantime (then the change would be lost silently).
export function replaceEntry(entry, photos = []) {
  return tx(['entries', 'photos'], 'readwrite', async (entries, photoStore) => {
    const current = await req2p(entries.get(entry.client_uuid));
    if (!current) throw new Error('This entry is no longer on the phone');
    if (current.sync !== 'waiting') throw new Error('This entry was already sent, so it can no longer be changed here');
    if (current.sending) throw new Error(SENDING_MESSAGE);
    entries.put({ ...current, ...entry, photo_ids: photos.map((p) => p.upload_id), sync: 'waiting', needs_fix: false, last_error: null, edited_at: new Date().toISOString() });
    const keep = new Set(photos.map((p) => p.upload_id));
    const old = await req2p(photoStore.index('entry_uuid').getAllKeys(entry.client_uuid));
    old.filter((id) => !keep.has(id)).forEach((id) => photoStore.delete(id));
    photos.forEach((p) => photoStore.put({ ...p, entry_uuid: entry.client_uuid, upload: 'waiting', bytes_sent: 0 }));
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
  const photosLeft = photos.filter((p) => p.upload !== 'done');
  const entriesLeft = entries.filter((e) => e.sync !== 'sent' || photosLeft.some((p) => p.entry_uuid === e.client_uuid));
  return { entries: entriesLeft.length, photos: photosLeft.length, conflicts: entries.filter((e) => e.sync === 'conflict').length };
}

export async function getMeta(key) {
  const row = await tx(['meta'], 'readonly', (s) => req2p(s.get(key)));
  return row ? row.value : undefined;
}

export function setMeta(key, value) {
  return tx(['meta'], 'readwrite', (s) => { s.put({ key, value }); });
}

// Ask Android not to clear this app's storage when the phone runs low on space.
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* not supported: storage is still kept unless the phone is very low on space */ }
}
