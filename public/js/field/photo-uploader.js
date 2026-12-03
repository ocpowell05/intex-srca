/**
 * FILE: public/js/field/photo-uploader.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 8 — photos for field entries.
 *   shrinkPhoto(file): resizes on the phone to at most 1280 px and JPEG quality 0.7, usually
 *     150–300 KB instead of 3–5 MB, before it is saved. This is the biggest data saving in the app.
 *   uploadPhoto(photo, bytes): sends a saved photo in 256 KB pieces so a dropped connection only
 *     re-sends the piece that failed. Before sending, it asks the server how much it already has.
 *
 * SERVER CONTRACT (routes/api/sync.routes.js — to be built with the sync API):
 *   HEAD /api/sync/photos/:uploadId  → 200 with header `Upload-Offset: <bytes received>`, or 404 if new
 *   POST /api/sync/photos/:uploadId  → body = raw bytes of one piece; headers:
 *        Content-Type: application/octet-stream
 *        Content-Range: bytes <start>-<end>/<total>
 *        X-Entry-UUID: <client_uuid of the entry>
 *        X-Photo-Meta: encodeURIComponent(JSON) (mime_type, taken_at, shows_people, consent) — first piece only
 *      → 200 { received: <bytes so far>, complete: true|false }
 *
 * USED BY: public/js/field/app.js (shrinkPhoto), public/js/field/sync.js (uploadPhoto)
 */

const MAX_SIDE = 1280;
const QUALITY = 0.7;
const CHUNK = 256 * 1024;

// Decode a photo in whichever way this browser supports. Chrome and current Safari take
// createImageBitmap with the EXIF-rotation option; older Safari rejects the option or the call,
// so fall back to an <img>, which every browser rotates by EXIF on its own.
async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* try the next way */ }
    try { return await createImageBitmap(file); } catch { /* try the next way */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function shrinkPhoto(file) {
  let image;
  try {
    image = await decode(file);
  } catch {
    // The browser can't open this file (e.g. a HEIC photo in Chrome). Keep it only if the server accepts its type.
    if (/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    throw new Error('This photo type can’t be opened here. Choose a JPEG or PNG photo');
  }
  const w = image.width || image.naturalWidth;
  const h = image.height || image.naturalHeight;
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
  return blob || file; // toBlob can fail on very old browsers; keep the original then
}

export class ServerNotReady extends Error {}
export class SignInNeeded extends Error {}

const SIGN_IN = 'Sign in again to send your photos';

// onProgress(bytesSent, total) is called after each piece.
// bytes: the whole photo as a Uint8Array (offline-db.js photoBytes). Pieces are sent as plain
// bytes, not Blob slices, which Safari can fail to read ("Load failed") before sending anything.
export async function uploadPhoto(photo, bytes, onProgress = () => {}) {
  const url = `/api/sync/photos/${encodeURIComponent(photo.upload_id)}`;
  const total = bytes.byteLength;

  let offset = 0;
  const head = await fetch(url, { method: 'HEAD', credentials: 'same-origin', cache: 'no-store' });
  if (head.status === 401 || head.status === 403 || head.redirected) throw new SignInNeeded(SIGN_IN);
  if (head.status === 404 && !head.headers.get('Upload-Offset')) offset = 0;
  else if (head.ok) offset = Number(head.headers.get('Upload-Offset')) || 0;
  else if (head.status === 405 || head.status >= 500) throw new ServerNotReady('Photo upload is not available yet');

  while (offset < total) {
    const end = Math.min(offset + CHUNK, total);
    const headers = {
      'Content-Type': 'application/octet-stream',
      'Content-Range': `bytes ${offset}-${end - 1}/${total}`,
      'X-Entry-UUID': photo.entry_uuid,
    };
    if (offset === 0) {
      // URI-encoded: header values must be plain ASCII, and names like "Mārama" are not.
      headers['X-Photo-Meta'] = encodeURIComponent(JSON.stringify({
        mime_type: photo.mime_type, taken_at: photo.taken_at, shows_people: photo.shows_people, consent: photo.consent,
      }));
    }
    const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers, body: bytes.slice(offset, end) });
    if (res.status === 401 || res.status === 403 || res.redirected) throw new SignInNeeded(SIGN_IN);
    if (res.status === 404 || res.status === 405) throw new ServerNotReady('Photo upload is not available yet');
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({}));
      throw new Error(error ? `Photo upload failed: ${error}` : `Photo upload failed (${res.status})`);
    }
    const body = await res.json().catch(() => ({}));
    offset = Number.isFinite(body.received) ? body.received : end;
    onProgress(offset, total);
  }
  return true;
}
