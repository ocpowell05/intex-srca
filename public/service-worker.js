/**
 * FILE: public/service-worker.js  (runs in the BROWSER, in the background)
 *
 * PURPOSE: Page 8 — keep the /field app working with no connection.
 *   - On install, saves the app shell (3 pages, CSS, JS, icon) on the phone.
 *   - Pages and files: served from the phone first (instant, works offline), then refreshed from
 *     the server in the background when there is a signal.
 *   - /field/lookups.json: network first (fresh project list), falls back to the saved copy. It is not
 *     pre-cached on install, so a database hiccup can never stop the app from installing; app.js also
 *     keeps a copy in IndexedDB.
 *   - Never touches POST requests or /api/* — syncing is done by public/js/field/sync.js.
 *   - Never answers /field/session.json or /field/sign-in from the phone (public/js/field/auth-state.js).
 *   - Works signed out: pages come from the phone. A new version installs only while signed in.
 *
 * UPDATING: change CACHE_VERSION whenever any file in SHELL changes. Phones pick up the new
 *           version the next time they open the app with a signal.
 * REGISTERED BY: public/js/field/app.js (scope /field)
 */

const CACHE_VERSION = 'srca-field-v11';
const SHELL = [
  '/field',
  '/field/new',
  '/field/queue',
  '/css/styles.css',
  '/css/field.css',
  '/js/field/app.js',
  '/js/field/offline-db.js',
  '/js/field/sync.js',
  '/js/field/auth-state.js',
  '/js/field/gps.js',
  '/js/field/photo-uploader.js',
  '/images/icons/field-192.png',
  '/manifest.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // Fetch every file before saving any. If the phone is signed out, /field redirects to the login
      // page, and saving that would break the app: instead this install fails, the previous version
      // keeps working, and the browser tries again the next time the app opens.
      // cache: 'reload' skips the browser's HTTP cache so a new version gets fresh files.
      const responses = await Promise.all(SHELL.map(async (url) => {
        const res = await fetch(new Request(url, { cache: 'reload', credentials: 'same-origin' }));
        if (!res.ok || res.redirected) throw new Error(`Could not save ${url} for offline use (${res.status})`);
        // Read the body now: unread responses hold their connection open, and the browser only
        // opens a few per site, so the remaining downloads would wait forever.
        const body = await res.blob();
        return [url, new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers })];
      }));
      const cache = await caches.open(CACHE_VERSION);
      await Promise.all(responses.map(([url, res]) => cache.put(url, res)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('srca-field-') && k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Only cache real, successful same-site responses (not a redirect to /login after a session ends).
function cacheable(response) {
  return response && response.ok && !response.redirected && response.type === 'basic';
}

async function fromCacheThenRefresh(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request)
    .then((response) => {
      if (cacheable(response)) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  return cached || (await network) || Response.error();
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const response = await fetch(request);
    if (cacheable(response)) cache.put(request, response.clone());
    return response;
  } catch {
    return (await cache.match(request)) || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  // Always ask the server: whether this phone is signed in, and the sign-in link itself.
  if (url.pathname === '/field/session.json' || url.pathname === '/field/sign-in') return;

  if (url.pathname === '/field/lookups.json') {
    event.respondWith(networkFirst(request));
  } else if (SHELL.includes(url.pathname) || request.mode === 'navigate') {
    event.respondWith(fromCacheThenRefresh(request));
  }
});
