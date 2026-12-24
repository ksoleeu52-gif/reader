// Serves dist/ the way GitHub Pages does: under /reader/, with no special headers.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const dist = path.join(import.meta.dirname, '../dist');
const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', wasm: 'application/wasm', json: 'application/json', webmanifest: 'application/manifest+json', woff2: 'font/woff2', png: 'image/png', svg: 'image/svg+xml' };
export const serve = (port = 4180) =>
  new Promise((ok) => {
    const s = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let f = path.join(dist, p.replace(/^\/reader\//, '/'));
      if (!p.startsWith('/reader/') || !f.startsWith(dist)) return res.writeHead(404).end();
      if (p.endsWith('/')) f = path.join(f, 'index.html');
      if (!fs.existsSync(f)) return res.writeHead(404).end();
      res.writeHead(200, { 'content-type': types[f.split('.').pop()] ?? 'application/octet-stream', 'cache-control': 'max-age=0' });
      fs.createReadStream(f).pipe(res);
    });
    s.listen(port, () => ok(s));
  });
if (process.argv[1] === import.meta.filename) serve().then(() => console.log('http://localhost:4180/reader/'));
