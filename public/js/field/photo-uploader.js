/**
 * FILE: public/js/field/photo-uploader.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 8 — photos for field entries.
 *   shrinkPhoto(file): resizes on the phone to at most 1280 px and JPEG quality 0.7, usually
 *     150–300 KB instead of 3–5 MB, before it is saved. This is the biggest data saving in the app.
 *   uploadPhoto(photo): sends a saved photo in 256 KB pieces so a dropped connection only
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

export async function shrinkPhoto(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
  return blob || file; // toBlob can fail on very old browsers; keep the original then
}

export class ServerNotReady extends Error {}

// onProgress(bytesSent, total) is called after each piece.
export async function uploadPhoto(photo, onProgress = () => {}) {
  const url = `/api/sync/photos/${encodeURIComponent(photo.upload_id)}`;
  const total = photo.blob.size;

  let offset = 0;
  const head = await fetch(url, { method: 'HEAD', credentials: 'same-origin' });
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
    const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers, body: photo.blob.slice(offset, end) });
    if (res.status === 404 || res.status === 405) throw new ServerNotReady('Photo upload is not available yet');
    if (!res.ok) throw new Error(`Photo upload failed (${res.status})`);
    const body = await res.json().catch(() => ({}));
    offset = Number.isFinite(body.received) ? body.received : end;
    onProgress(offset, total);
  }
  return true;
}
