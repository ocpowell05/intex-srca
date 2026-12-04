/**
 * FILE: public/js/field/auth-state.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 8 — know whether the person using the field app is signed in, even with no signal.
 *   - Online: asks the server (GET /field/session.json) and remembers the answer on the phone.
 *   - Offline: uses the last answer, but only trusts "signed in" for 8 hours after it was checked
 *     (the session cookie expires after 8 hours without use: config/session.js).
 *   - The app keeps working when signed out: entries are saved on the phone and marked
 *     `recorded_signed_out`. They are only sent after the person signs in and chooses to send them.
 * USED BY: public/js/field/app.js, public/js/field/sync.js
 */

import { getMeta, setMeta } from './offline-db.js';

const SESSION_MS = 8 * 60 * 60 * 1000;

// Goes through the server's sign-in (and MFA), then back to /field. The service worker never
// answers this address from the phone, so it always reaches the server.
export const SIGN_IN_URL = '/field/sign-in';

// → { signedIn, name, online } — `online` says whether the server answered just now.
export async function checkSession() {
  if (navigator.onLine) {
    try {
      const res = await fetch('/field/session.json', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
      if (res.ok && !res.redirected) {
        const s = await res.json();
        const state = { signedIn: Boolean(s.canRecord), name: s.name || null, checkedAt: Date.now() };
        await setMeta('auth', state);
        return { ...state, online: true };
      }
    } catch { /* no answer: fall back to what the phone remembers */ }
  }
  const saved = await getMeta('auth');
  const fresh = Boolean(saved?.signedIn) && Date.now() - (saved.checkedAt || 0) < SESSION_MS;
  return { signedIn: fresh, name: saved?.name || null, checkedAt: saved?.checkedAt || 0, online: false };
}

// The server said the session ended (401/403 while sending).
export async function markSignedOut() {
  const saved = (await getMeta('auth')) || {};
  await setMeta('auth', { ...saved, signedIn: false, checkedAt: Date.now() });
}
