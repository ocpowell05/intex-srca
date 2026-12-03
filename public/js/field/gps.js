/**
 * FILE: public/js/field/gps.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 8 — capture the phone's location for a field entry. GPS works without a data
 *          connection. Resolves null (never throws) if the staff member blocks location or the
 *          phone can't get a fix, so saving an entry is never blocked by GPS.
 * USED BY: public/js/field/app.js
 */

export function getPosition({ timeoutMs = 20000 } = {}) {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        accuracy: Math.round(pos.coords.accuracy),
      }),
      (err) => resolve({ error: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable' }),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 },
    );
  });
}
