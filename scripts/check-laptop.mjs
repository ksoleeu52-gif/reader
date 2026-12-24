// Checks the laptop layout, mouse, paste and drop, and responsiveness while a long book is added.
import fs from 'node:fs';
import { openApp, checks, sleep } from './app.mjs';
const a = await openApp({ port: 4210, profile: 'laptop', view: { width: 1366, height: 768, deviceScaleFactor: 1 } });
const c = checks();
const { p } = a;
const data = fs.readFileSync('samples/frankenstein.pdf').toString('base64');
// Paste a long book and watch for frozen frames while it is processed.
const r = await p.evaluate(async (b64) => {
  const file = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'Frankenstein - Mary Shelley.pdf', { type: 'application/pdf' });
  const dt = new DataTransfer(); dt.items.add(file);
  const long = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push(Math.round(e.duration)))).observe({ type: 'longtask' });
  const t = performance.now(); let bar = 0;
  dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }));
  while (!/Added “/.test(document.querySelector('.toast')?.textContent ?? '') && performance.now() - t < 40000) { await new Promise((r) => setTimeout(r, 50)); if (document.querySelector('[role=progressbar]')) bar++; }
  return { ms: Math.round(performance.now() - t), long: long.sort((a, b) => b - a).slice(0, 5), bar };
}, data);
c.ok('paste a 241-page novel', r.bar > 0, JSON.stringify(r));
c.ok('no long freeze while adding', (r.long[0] ?? 0) < 400, 'longest ' + (r.long[0] ?? 0) + 'ms');
await a.read(); await p.keyboard.press('ArrowRight'); await sleep(400);
const t = await p.evaluate(() => new Promise((ok) => { const t = performance.now(); const f = () => (/of \d/.test(document.body.innerText) && !/of ~/.test(document.body.innerText) ? ok(Math.round(performance.now() - t)) : performance.now() - t > 30000 ? ok(-1) : setTimeout(f, 50)); f(); }));
c.ok('whole book paginated', t >= 0, t + 'ms after opening');
await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
await p.keyboard.press('ArrowRight'); await sleep(400); await a.shot('60-laptop');
const b0 = (await a.text()).page;
await p.mouse.wheel({ deltaY: 120 }); await sleep(500); c.ok('wheel turns the page', (await a.text()).page !== b0);
await p.mouse.move(560, 300); await p.mouse.down(); await p.mouse.move(700, 330, { steps: 6 }); await p.mouse.up(); await sleep(300);
c.ok('mouse drag selects text', (await p.evaluate(() => [...(CSS.highlights.get('pick') ?? [])].map(String).join(' '))).length > 5); await a.shot('61-laptop-select');
await p.keyboard.press('Escape'); await sleep(300); await p.keyboard.press('Escape'); await sleep(300); await a.shot('62-laptop-controls');
c.done(a.errors); await a.close();
