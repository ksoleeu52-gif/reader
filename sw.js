/* Reader service worker.
 * 1. Keeps the app shell offline.
 * 2. Adds the two headers GitHub Pages cannot send, which let the speech engine use several CPU threads. */
const VERSION = '2e4f9bded634';
const PRECACHE = ["./","assets/atkinson-hyperlegible-latin-400-italic-D-qjh7ci.woff2","assets/atkinson-hyperlegible-latin-400-italic-OoEIrRJc.woff","assets/atkinson-hyperlegible-latin-400-normal-BbWidj28.woff","assets/atkinson-hyperlegible-latin-400-normal-BrHNak5F.woff2","assets/atkinson-hyperlegible-latin-700-normal-BK6Glc0m.woff","assets/atkinson-hyperlegible-latin-700-normal-GZI4o3u0.woff2","assets/atkinson-hyperlegible-latin-ext-400-italic-3fJ3SmOv.woff2","assets/atkinson-hyperlegible-latin-ext-400-italic-B-Yabllp.woff","assets/atkinson-hyperlegible-latin-ext-400-normal-Bbz-b3yf.woff","assets/atkinson-hyperlegible-latin-ext-400-normal-DRk46D-x.woff2","assets/atkinson-hyperlegible-latin-ext-700-normal-BoVPHkS0.woff2","assets/atkinson-hyperlegible-latin-ext-700-normal-CKkU2Dpt.woff","assets/db-BohZ_YBC.js","assets/db-Ct3sQJkI.js","assets/kokoro.worker-DQc1dX_Y.js","assets/literata-cyrillic-ext-wght-italic-DrMGjC4f.woff2","assets/literata-cyrillic-ext-wght-normal-CGKlZYBf.woff2","assets/literata-cyrillic-wght-italic-C2hF6zFe.woff2","assets/literata-cyrillic-wght-normal-DLqwHbi6.woff2","assets/literata-greek-ext-wght-italic-f6xT_0ee.woff2","assets/literata-greek-ext-wght-normal-e3e57Shi.woff2","assets/literata-greek-wght-italic-9BAkQpca.woff2","assets/literata-greek-wght-normal-CO1l-giJ.woff2","assets/literata-latin-ext-wght-italic-CC1SwlwQ.woff2","assets/literata-latin-ext-wght-normal-BnEbWgdZ.woff2","assets/literata-latin-wght-italic-Bm_GJfSc.woff2","assets/literata-latin-wght-normal-DLxlUchJ.woff2","assets/literata-vietnamese-wght-italic-LyOFdRXZ.woff2","assets/literata-vietnamese-wght-normal-LcSrhZ7T.woff2","assets/main-DgYqOeq9.css","assets/main-Y9ITw9Bx.js","assets/pdf-C29Kh7HW.js","assets/pdf.worker.min-BPK52Uye.js","assets/pdf.worker.min-CIqJB0yW.mjs","assets/protocol-BdaguITJ.js","assets/reflow.worker-CCFLgwdz.js","assets/source-serif-4-cyrillic-ext-wght-italic-y6hTrs-Y.woff2","assets/source-serif-4-cyrillic-ext-wght-normal-DHTKMUil.woff2","assets/source-serif-4-cyrillic-wght-italic-CRzqOTyj.woff2","assets/source-serif-4-cyrillic-wght-normal-B1g8a0vD.woff2","assets/source-serif-4-greek-wght-italic-CUp-f2uw.woff2","assets/source-serif-4-greek-wght-normal-BpXpdlRW.woff2","assets/source-serif-4-latin-ext-wght-italic-B_cmBfNX.woff2","assets/source-serif-4-latin-ext-wght-normal-BVZ5su8S.woff2","assets/source-serif-4-latin-wght-italic-B-rCj6ir.woff2","assets/source-serif-4-latin-wght-normal-DMe4EKeb.woff2","assets/source-serif-4-vietnamese-wght-italic-D3EGHrWW.woff2","assets/source-serif-4-vietnamese-wght-normal-BsaNuasd.woff2","assets/voice-D_w4GcOn.js","icons/icon-192.png","icons/icon-512.png","icons/icon.svg","icons/maskable-512.png","index.html","manifest.webmanifest","pdfjs/wasm/LICENSE_JBIG2","pdfjs/wasm/LICENSE_OPENJPEG","pdfjs/wasm/LICENSE_PDFJS_JBIG2","pdfjs/wasm/LICENSE_PDFJS_OPENJPEG","pdfjs/wasm/LICENSE_PDFJS_QCMS","pdfjs/wasm/LICENSE_PDFJS_QUICKJS","pdfjs/wasm/LICENSE_QCMS","pdfjs/wasm/LICENSE_QUICKJS","pdfjs/wasm/jbig2_nowasm_fallback.js","pdfjs/wasm/openjpeg_nowasm_fallback.js","pdfjs/wasm/quickjs-eval.js","voice-test.html","voices/af_bella.webm","voices/af_heart.webm","voices/am_adam.webm","voices/am_michael.webm","voices/bf_emma.webm","voices/bm_george.webm","voices/bm_lewis.webm","words.bin"];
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
      const cacheable = /\/(ort|dict|pdfjs)\//.test(url.pathname);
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
