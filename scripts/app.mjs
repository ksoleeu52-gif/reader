// Helpers for driving the built app in Chrome.
import path from 'node:path';
import fs from 'node:fs';
import { serve } from './serve.mjs';
import { launch, PHONE } from './browser.mjs';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function openApp({ port, profile, view = PHONE, fresh = true, args = [] }) {
  const s = await serve(port);
  const b = await launch(profile, args);
  const p = await b.newPage();
  await p.setViewport(view);
  const errors = [];
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => m.type() === 'error' && !/favicon|404|onnxruntime/.test(m.text()) && errors.push('console: ' + m.text().slice(0, 300)));
  const url = `http://localhost:${port}/reader/`;
  await p.goto(url);
  if (fresh) {
    // Start from an empty library without touching downloaded voice files.
    await p.evaluate(async () => { sessionStorage.clear(); localStorage.clear(); for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) if (k.startsWith('reader-shell')) await caches.delete(k); await new Promise((r) => { const q = indexedDB.deleteDatabase('reader'); q.onsuccess = q.onerror = q.onblocked = r; }); });
    await p.goto(url);
  }
  await sleep(1500);
  const api = {
    p, b, errors, sleep,
    async close() { await b.close(); s.close(); },
    shot: (name) => p.screenshot({ path: `shots/${name}.png` }),
    async add(name) {
      const input = await p.waitForSelector('input[type=file]');
      await p.evaluate(() => document.querySelector('[role=status] [aria-label=Dismiss]')?.click()); await sleep(100);
      const t = Date.now();
      await input.uploadFile(path.resolve(`samples/${name}.pdf`));
      await p.waitForFunction(() => /Added “|already in/.test(document.querySelector('[role=status]')?.textContent ?? ''), { timeout: 60000 });
      return Date.now() - t;
    },
    async read() { await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Read').click()); await p.waitForSelector('[data-ready="1"]'); await sleep(400); },
    async tap(fx, fy = 0.5) { const v = p.viewport(); await p.touchscreen.tap(v.width * fx, v.height * fy); },
    async click(label) { const ok = await p.evaluate((l) => { const vis = (e) => e.offsetParent !== null && getComputedStyle(e).visibility === 'visible'; const e = [...document.querySelectorAll('button,[role=switch]')].filter(vis).find((e) => (e.getAttribute('aria-label') ?? e.textContent).trim() === l || e.textContent.trim() === l); e?.click(); return !!e; }, label); if (!ok) throw new Error('no button ' + label); await sleep(350); },
    text: () => p.evaluate(() => { const s = [...document.querySelectorAll('.slot')].find((s) => s.getAttribute('aria-hidden') === 'false'); return { page: s?.querySelector('[data-page]')?.innerText ?? '', footer: s?.querySelector(':scope > div > p:last-child')?.innerText ?? '' }; }),
  };
  return api;
}
export function checks() {
  let bad = 0;
  return { ok(name, pass, info = '') { if (!pass) bad++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${info}`); }, done(errors = []) { errors.forEach((e) => console.log('ERR ', e)); process.exitCode = bad || errors.length ? 1 : 0; } };
}
fs.mkdirSync('shots', { recursive: true });
