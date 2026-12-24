// Exercises gestures, chapters, notes, search, dictionary, themes, library, scans and offline use at phone size.
import { openApp, checks, sleep } from './app.mjs';
const part = process.argv[2];
const a = await openApp({ port: { gestures: 4200, extras: 4201, library: 4202 }[part], profile: 'feat-' + part });
const c = checks();
const { p } = a;
const touch = async (from, to, steps = 12, release = true, y = 0.6) => {
  const v = p.viewport();
  const t = await p.touchscreen.touchStart(v.width * from, v.height * y);
  for (let i = 1; i <= steps; i++) { await t.move(v.width * (from + ((to - from) * i) / steps), v.height * y); await sleep(16); }
  if (release) await t.end();
  return t;
};
const setTheme = (t) => p.evaluate((t) => { document.documentElement.dataset.theme = t; }, t);
const jumpTo = (f) => p.evaluate((f) => { const r = document.querySelector('nav input[type=range]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(r, Math.round(+r.max * f)); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); }, f);
const hold = async (word) => {
  const at = await p.evaluate((w) => { const pg = [...document.querySelectorAll('.slot')].find((s) => s.getAttribute('aria-hidden') === 'false').querySelector('[data-page]'); const tw = document.createTreeWalker(pg, NodeFilter.SHOW_TEXT); for (let n = tw.nextNode(); n; n = tw.nextNode()) { const i = w ? n.data.indexOf(w) : n.data.search(/\b[a-z]{6,}\b/); if (i >= 0) { const r = document.createRange(); r.setStart(n, i + 1); r.setEnd(n, i + 3); const b = r.getBoundingClientRect(); if (b.top > 40 && b.bottom < innerHeight - 90 && b.left > 0 && b.right < innerWidth) return [b.x, b.y + b.height / 2]; } } }, word);
  const t = await p.touchscreen.touchStart(...at); await sleep(480); await t.end(); await sleep(250);
  return p.evaluate(() => [...(CSS.highlights.get('pick') ?? [])].map(String).join(''));
};

if (part === 'gestures') {
  await a.add('time-machine'); await a.read();
  await a.tap(0.5); await sleep(300); await jumpTo(0.3); await sleep(400); await a.tap(0.5); await sleep(300);
  const t0 = (await a.text()).page;
  let t = await touch(0.8, 0.4, 14, false); await a.shot('10-slide-drag'); await t.end(); await sleep(350);
  const t1 = (await a.text()).page;
  c.ok('swipe left turns forward', t1 !== t0);
  await touch(0.3, 0.85); await sleep(350);
  c.ok('swipe right turns back', (await a.text()).page === t0);
  await touch(0.8, 0.72, 10); await sleep(350);
  c.ok('a small, slow drag springs back', (await a.text()).page === t0);
  await a.tap(0.92); await sleep(350); c.ok('right edge tap', (await a.text()).page === t1);
  await a.tap(0.08); await sleep(350); c.ok('left edge tap', (await a.text()).page === t0);
  for (const mode of ['Slide', 'Page curl', 'None']) {
    await a.tap(0.5); await sleep(300); await a.click('Text'); await a.click(mode); await a.click('Close'); await sleep(200);
    const r = await p.evaluate(() => new Promise((ok) => {
      const cur = () => [...document.querySelectorAll('.slot')].find((s) => s.getAttribute('aria-hidden') === 'false');
      const start = cur(); const t = performance.now(); let n = 0; let worst = 0; let last = t;
      const tick = () => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; n++; cur() === start && now - t < 2000 ? requestAnimationFrame(tick) : ok({ ms: Math.round(now - t), frames: n, worst: Math.round(worst) }); };
      dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })); requestAnimationFrame(tick);
    }));
    c.ok(`${mode} turn under 300ms + a frame`, r.ms <= 335, JSON.stringify(r));
    if (mode === 'Page curl') {
      for (const [theme, y, name] of [['light', 0.85, '11-curl-light'], ['dark', 0.6, '12-curl-dark'], ['sepia', 0.2, '13-curl-sepia']]) { await setTheme(theme); t = await touch(0.9, 0.42, 12, false, y); await a.shot(name); await t.end(); await sleep(450); }
      t = await touch(0.2, 0.6, 12, false, 0.8); await a.shot('14-curl-back'); await t.end(); await sleep(450);
    }
  }
  await p.setViewport({ width: 780, height: 380, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await sleep(900); await a.shot('15-landscape');
}
if (part === 'extras') {
  await a.add('time-machine'); await a.read();
  await a.tap(0.5); await sleep(300); await a.click('Chapters'); await sleep(300); await a.shot('20-chapters');
  await a.click('Chapter V: In the Golden Age8'.slice(0, 0) || 'Edit').catch(() => {});
  await a.shot('21-chapters-edit');
  await p.evaluate(() => { const i = document.querySelectorAll('[role=dialog] li input')[2]; i.focus(); i.select(); }); await p.keyboard.type('The Machine Itself'); await p.keyboard.press('Enter'); await sleep(200);
  await a.click('Remove Chapter III: The Time Traveller Returns');
  await a.click('Done');
  const names = await p.$$eval('[role=dialog] li', (l) => l.map((x) => x.innerText.split('\n')[0]));
  c.ok('rename and remove chapters', names[2] === 'The Machine Itself' && !names.some((n) => /Returns/.test(n)), names.slice(0, 5).join(' | '));
  await p.evaluate(() => [...document.querySelectorAll('[role=dialog] li button')].find((b) => /Golden Age/.test(b.textContent)).click()); await sleep(500);
  c.ok('jump to a chapter', /Golden Age/.test((await a.text()).page));
  await a.shot('22-chapter-open');
  await a.tap(0.92); await sleep(400);
  await a.tap(0.5, 0.95); await sleep(300); await a.click('Chapters'); await a.click('Edit'); await a.click('Add a chapter on this page'); await p.keyboard.type('My chapter'); await p.keyboard.press('Enter'); await sleep(400); await a.click('Close'); await sleep(500);
  c.ok('added chapter starts a page', await p.evaluate(() => new Promise((ok) => { const q = indexedDB.open('reader'); q.onsuccess = () => { const r = q.result.transaction('books').objectStore('books').getAll(); r.onsuccess = () => ok(r.result[0].chapters.some((c) => c.title === 'My chapter')); }; })));
  if (await p.evaluate(() => !document.querySelector('nav.bar').dataset.hide)) { await a.tap(0.5, 0.4); await sleep(300); }

  const w = await hold();
  c.ok('hold selects a word', /^[\p{L}’'-]+$/u.test(w), w);
  await a.shot('23-selection');
  await a.click('Define'); await a.shot('24-dictionary-offer'); await a.click('Download dictionary');
  await p.waitForFunction(() => !/one-time download/.test(document.querySelector('[role=dialog]').innerText), { timeout: 40000 }); await sleep(200);
  c.ok('definition', await p.evaluate(() => /noun|verb|adjective|adverb|No definition/.test(document.querySelector('[role=dialog]').innerText)), await p.evaluate(() => document.querySelector('[role=dialog]').innerText.replace(/\s+/g, ' ').slice(0, 120)));
  await a.shot('25-definition'); await a.click('Close');
  await hold(); await a.click('Whole sentence'); await a.click('Note'); await sleep(300); await p.type('textarea', 'Remember this.'); await a.shot('26-note'); await a.click('Save note');
  await a.shot('27-highlighted');
  c.ok('highlight painted', await p.evaluate(() => CSS.highlights.get('mark')?.size > 0));
  await a.tap(0.5, 0.95); await sleep(300); await a.click('Bookmark this page'); await a.click('Notes'); await a.shot('28-notes');
  c.ok('bookmark listed', await p.evaluate(() => document.querySelectorAll('[role=dialog] li').length === 1));
  await a.click('Close'); await a.click('Search'); await p.type('[role=dialog] input', "traveller's"); await sleep(500); await a.shot('29-search');
  const n = await p.$$eval('[role=dialog] li', (l) => l.length); c.ok('search ignores quote style', n > 0, n + ' hits');
  await p.evaluate(() => document.querySelectorAll('[role=dialog] li button')[2].click()); await sleep(500); await a.shot('30-found');
  c.ok('search hit shown on the page', await p.evaluate(() => { const r = [...(CSS.highlights.get('found') ?? [])][0]; if (!r) return false; const b = r.getBoundingClientRect(); return b.width > 0 && b.top > 0 && b.bottom < innerHeight; }));
  // The back gesture closes a panel, then the controls, then the book.
  await a.tap(0.5, 0.95); await sleep(300); await a.click('Notes'); await p.goBack().catch(() => {}); await sleep(300);
  c.ok('back closes the panel first', await p.evaluate(() => !document.querySelector('[role=dialog]') && !!document.querySelector('[data-ready]')));
  await p.evaluate(() => history.back()); await sleep(400); await p.evaluate(() => history.back()); await sleep(500);
  c.ok('back returns to the library', await p.evaluate(() => /Continue reading/.test(document.body.innerText)));
}
if (part === 'library') {
  for (const n of ['time-machine', 'lantern', 'blocks', 'scanned']) c.ok('add ' + n, true, (await a.add(n)) + 'ms');
  c.ok('duplicate noticed', await (async () => { await a.add('lantern'); return p.evaluate(() => /already in/.test(document.querySelector('[role=status]').textContent)); })());
  await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Open scanned').click()); await p.waitForSelector('[data-ready="1"]'); await sleep(900); await a.shot('40-scanned');
  await a.tap(0.92, 0.4); await sleep(600); await a.tap(0.92, 0.4); await sleep(900); await a.shot('41-scanned-page');
  await p.evaluate(() => history.back()); await sleep(700);
  c.ok('back shows the library with its books', await p.evaluate(() => document.querySelectorAll('main li').length === 4));
  await a.shot('42-library');
  await setTheme('sepia'); await a.shot('43-library-sepia'); await setTheme('light'); await a.shot('44-library-light');
  await p.type('input[type=search]', 'wells'); await sleep(200);
  c.ok('search books', (await p.$$eval('main li', (l) => l.length)) === 1);
  await p.evaluate(() => { const i = document.querySelector('input[type=search]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.select('select', 'title'); await sleep(200);
  const order = await p.$$eval('main li .font-title.line-clamp-2', (l) => l.map((x) => x.textContent)); c.ok('sort by title', order.join() === 'Blocks,Lantern,scanned,The Time Machine', order.join());
  await a.click('Options for Blocks'); await a.shot('45-details');
  await p.evaluate(() => document.querySelector('[role=dialog] input').select()); await p.keyboard.type('Renamed'); await a.click('Save'); await sleep(300);
  c.ok('rename', await p.evaluate(() => /Renamed/.test(document.body.innerText)));
  await a.click('Options for Renamed'); await a.click('Delete book'); await a.click('Delete book'); await sleep(400);
  c.ok('delete', await p.evaluate(() => !document.querySelector('[aria-label="Open Renamed"]')));
  // Offline: the network is cut and the page reloaded.
  await p.reload(); await sleep(1200);
  c.ok('cross-origin isolated', await p.evaluate(() => crossOriginIsolated));
  const cdp = await p.createCDPSession();
  for (const target of [cdp]) { await target.send('Network.enable'); await target.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 }); }
  await p.reload(); await sleep(1500); c.ok('opens offline', await p.evaluate(() => /Reader/.test(document.querySelector('h1')?.textContent ?? '')));
  await p.evaluate(() => document.querySelector('[aria-label="Open Lantern"]').click()); await p.waitForSelector('[data-ready="1"]', { timeout: 5000 }); c.ok('reads offline', (await a.text()).page.length > 3);
}
c.done(a.errors);
await a.close();
