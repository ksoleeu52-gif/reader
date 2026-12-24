/* Reader service worker.
 * 1. Keeps the app shell offline.
 * 2. Adds the two headers GitHub Pages cannot send, which let the speech engine use several CPU threads. */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL = 'reader-shell-' + VERSION;
const EXTRA = 'reader-extra-v1'; // speech runtime, dictionary, PDF helpers

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith('reader-shell-') && k !== SHELL) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

function isolate(res) {
  if (!res || res.status === 0 || res.type === 'opaque') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || req.headers.has('range')) return;
  e.respondWith(
    (async () => {
      const shell = await caches.open(SHELL);
      let hit = await shell.match(req, { ignoreSearch: true });
      if (!hit && req.mode === 'navigate') {
        // Any in-scope page that is not a known file is the app itself.
        const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);
        if (path === '' || path === 'index.html') hit = await shell.match('./');
      }
      if (hit) return isolate(hit);
      const cacheable = /\/(ort|dict|pdfjs)\/|\.woff2$/.test(url.pathname);
      if (cacheable) {
        const extra = await caches.open(EXTRA);
        const old = await extra.match(req);
        if (old) return isolate(old);
        const res = await fetch(req);
        if (res.ok) await extra.put(req, res.clone());
        return isolate(res);
      }
      return isolate(await fetch(req));
    })(),
  );
});
