// Imports a novel, reads it page by page, and proves that no text is lost, repeated or cut off.
import { openApp, checks } from './app.mjs';
const name = process.argv[2] ?? 'time-machine';
const port = +(process.argv[3] ?? 4190);
const a = await openApp({ port, profile: 'read-' + name });
const c = checks();
const { p } = a;
if (name === 'time-machine') await a.shot('01-empty');
const ms = await a.add(name);
c.ok('import', true, ms + 'ms');
await a.read();
await a.shot(`02-${name}-first`);
const book = await p.evaluate(() => new Promise((ok) => { const q = indexedDB.open('reader'); q.onsuccess = () => { const t = q.result.transaction(['content', 'books']); const x = t.objectStore('content').getAll(); const y = t.objectStore('books').getAll(); t.oncomplete = () => ok({ text: x.result[0].blocks.map((b) => b.t).join(''), chapters: y.result[0].chapters }); }; }));
// Walk every page with the keyboard and animation off.
await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
const walk = await p.evaluate(async () => {
  const pages = [];
  const over = [];
  const cur = () => [...document.querySelectorAll('.slot')].find((s) => s.getAttribute('aria-hidden') === 'false');
  for (let n = 0; n < 1500; n++) {
    const s = cur();
    const pg = s.querySelector('[data-page]');
    pages.push([...pg.querySelectorAll('[data-b]')].map((e) => e.textContent).join(''));
    const box = pg.getBoundingClientRect();
    const last = pg.lastElementChild?.getBoundingClientRect();
    if (last && last.bottom > box.bottom + 2) over.push([n, Math.round(last.bottom - box.bottom)]);
    const f = s.querySelector(':scope > div > p:last-child').innerText;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await new Promise((r) => setTimeout(r));
    if (cur() === s) return { pages, over, last: f };
  }
  return { pages, over, last: 'never ended' };
});
const joined = walk.pages.join('');
let i = 0;
while (i < joined.length && joined[i] === book.text[i]) i++;
c.ok('every character shown once', joined === book.text, `${walk.pages.length} pages` + (joined === book.text ? '' : ` differs at ${i}: "${book.text.slice(i - 30, i + 30)}" vs "${joined.slice(i - 30, i + 30)}"`));
c.ok('nothing cut off', !walk.over.length, JSON.stringify(walk.over.slice(0, 5)));
const words = walk.pages.map((x) => x.split(/\s+/).length).sort((x, y) => x - y);
c.ok('last footer', /100%/.test(walk.last), walk.last.replace(/\s+/g, ' ') + ` median words/page ${words[words.length >> 1]}`);
await p.emulateMediaFeatures([]);

// Text size changes keep the place.
await p.keyboard.press('Escape'); await a.sleep(300);
await p.evaluate(() => { const r = document.querySelector('nav input[type=range]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(r, Math.round(+r.max * 0.4)); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); });
await a.sleep(500);
await p.keyboard.press('Escape'); await a.sleep(300);
const before = (await a.text()).page.slice(0, 60);
const key = before.replace(/\s+/g, ' ').slice(0, 25);
await a.tap(0.5, 0.3); await a.sleep(300);
await a.shot(`03-${name}-controls`);
await a.click('Text');
await a.shot(`04-${name}-text-panel`);
let kept = true;
for (const [label, times] of [['Larger text', 6], ['Smaller text', 9], ['Larger text', 3]]) {
  for (let k = 0; k < times; k++) await p.evaluate((l) => document.querySelector(`[aria-label="${l}"]`).click(), label);
  await a.sleep(900);
  const t = (await a.text()).page.replace(/\s+/g, ' ');
  if (!t.includes(key)) (kept = false), console.log('lost', key, 'in', t.slice(0, 80));
}
c.ok('place kept through text sizes', kept, `"${key}"`);
c.ok('same page at the original size', (await a.text()).page.slice(0, 60) === before);
await a.click('Close');

// Place survives a reload.
await a.sleep(500);
await p.reload(); await p.waitForSelector('[data-ready="1"]'); await a.sleep(500);
c.ok('place kept after reload', (await a.text()).page.slice(0, 60) === before);
c.done(a.errors);
await a.close();
