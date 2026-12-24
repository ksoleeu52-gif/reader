// Checks the published site at phone size. Usage: node scripts/check-live.mjs app|voice [engine]
import path from 'node:path';
import { launch, PHONE } from './browser.mjs';
import { checks, sleep } from './app.mjs';
const base = 'https://ksoleeu52-gif.github.io/reader/';
const [mode = 'app', engine = 'compact'] = process.argv.slice(2);
const c = checks(), errors = [];
const b = await launch('live-' + mode);
const p = await b.newPage();
await p.setViewport(PHONE);
p.on('pageerror', (e) => errors.push(e.message));
if (mode === 'app') {
  await p.goto(base); await sleep(5000);
  c.ok('isolated, so speech can use every core', await p.evaluate(() => crossOriginIsolated));
  const cdp = await p.createCDPSession();
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  c.ok('installable', !installabilityErrors.length, JSON.stringify(installabilityErrors));
  await (await p.waitForSelector('input[type=file]')).uploadFile(path.resolve('samples/lantern.pdf'));
  await p.waitForFunction(() => /Added “|already in/.test(document.body.innerText), { timeout: 40000 });
  c.ok('adds a book', true);
  await p.setOfflineMode(true); await p.reload(); await sleep(2500);
  c.ok('library opens offline', /lantern/i.test(await p.evaluate(() => document.body.innerText)));
  await p.evaluate(() => document.querySelector('[aria-label="Open Lantern"]').click());
  c.ok('book opens offline', !!(await p.waitForSelector('[data-ready="1"]', { timeout: 10000 }).catch(() => null)));
  await sleep(500); await p.screenshot({ path: 'shots/70-live.png' });
} else {
  await p.goto(base + 'voice-test.html'); await sleep(5000);
  c.ok('isolated', await p.evaluate(() => crossOriginIsolated));
  await p.screenshot({ path: 'shots/71-live-voice.png' });
  await p.evaluate((e) => { document.querySelector(`[value=${e}]`).click(); document.querySelector('[value=bm_lewis]').click(); window.__result = null; document.getElementById('go').click(); }, engine);
  const t = Date.now(); let r = null;
  while (Date.now() - t < 130000 && !r) { await sleep(500); r = await p.evaluate(() => (!document.getElementById('go').disabled && window.__result) || null); }
  c.ok('Lewis reads the paragraph', !!r, r ? JSON.stringify(r) : 'stopped at: ' + (await p.evaluate(() => document.getElementById('status').textContent)));
  await p.screenshot({ path: 'shots/72-live-voice-done.png', fullPage: true });
}
c.done(errors); await b.close();
