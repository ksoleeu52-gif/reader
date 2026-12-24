// Listens to a book with the real Natural voice. Usage: node scripts/check-listen.mjs wasm|broken-gpu|basic
import { openApp, checks, sleep } from './app.mjs';
const mode = process.argv[2];
const a = await openApp({ port: 4183, profile: mode === 'broken-gpu' ? 'voice-webgpu' : 'voice-wasm', args: mode === 'broken-gpu' ? ['--enable-unsafe-webgpu', '--use-angle=d3d11'] : [] });
const c = checks();
const { p } = a;
const T = Date.now();
const at = () => ((Date.now() - T) / 1000).toFixed(0) + 's';
const st = () => p.evaluate(() => { const { status, from, to, waiting, slow, error, progress } = readerPlayer.state; return { status, from, to, waiting, slow, error, label: progress?.label, engine: readerPlayer.natural.engineName, speed: +readerPlayer.natural.speed.toFixed(2), rate: readerPlayer.natural.audio.playbackRate, pitch: readerPlayer.natural.audio.preservesPitch, playing: !readerPlayer.natural.audio.paused, said: [...(CSS.highlights.get('speak') ?? [])].map(String).join('') }; });
const until = async (f, ms) => { const t = Date.now(); let s; do { s = await st(); if (f(s)) return s; await sleep(200); } while (Date.now() - t < ms); return { ...s, timeout: true }; };
if (mode !== 'broken-gpu') { await p.evaluate((mode) => new Promise((ok) => { const q = indexedDB.open('reader'); q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); t.objectStore('kv').put({ engine: mode === 'basic' ? 'auto' : 'wasm', provider: mode === 'basic' ? 'basic' : 'natural' }, 'settings'); t.oncomplete = ok; }; }), mode); await p.reload(); await sleep(800); }
await a.add('lantern'); await a.read();
await a.tap(0.92); await sleep(400); await a.tap(0.92); await sleep(400);
const page0 = (await a.text()).page;
await a.tap(0.5); await sleep(300); await a.click('Listen'); await sleep(300);
if (mode === 'basic') {
  const v = await p.evaluate(() => speechSynthesis.getVoices().length);
  const s = await until((s) => s.status === 'playing' || s.error, 5000);
  c.ok('Basic starts at once', s.status === 'playing', JSON.stringify(s).slice(0, 200) + ' voices ' + v);
  await a.shot('55-basic'); await sleep(200);
  if (await p.$('[aria-label^="Speed"]')) { await p.click('[aria-label^="Speed"]'); await sleep(500); await a.shot('56-listen-panel'); await a.click('Close'); }
  await p.evaluate(() => readerPlayer.setRate(3));
  let turned = false; for (let t = Date.now(); Date.now() - t < 50000 && !turned; await sleep(300)) turned = (await a.text()).page !== page0;
  const now = await st(); c.ok('pages turn by themselves', turned && now.said.length > 0, `${at()} "${now.said.slice(0, 40)}"`);
  await a.tap(0.08); await sleep(500); await a.shot('57-back-to-voice');
  await p.evaluate(() => readerPlayer.setSleep({ kind: 'minutes', at: Date.now() + 1500 })); await sleep(2000); c.ok('sleep timer pauses', (await st()).status === 'paused');
} else {
  await a.shot('50-setup-' + mode);
  c.ok('size and Wi-Fi shown first', await p.evaluate(() => /\d+ MB/.test(document.querySelector('[role=dialog]').innerText) && /Wi-Fi/.test(document.querySelector('[role=dialog]').innerText)));
  await p.evaluate(() => [...document.querySelectorAll('[role=dialog] button')].find((b) => /^Download/.test(b.textContent)).click());
  let s = await until((s) => s.status === 'playing' && s.playing && s.said, 60000);
  c.ok('starts speaking', !s.timeout, `${at()} engine ${s.engine} "${s.said.slice(0, 50)}"`);
  if (mode === 'broken-gpu') c.ok('fell back to the processor', s.engine === 'wasm');
  await a.shot('51-listening-' + mode);
  if (mode === 'wasm') {
    const first = s.from;
    await p.evaluate(() => readerPlayer.setRate(1.5)); s = await st();
    c.ok('speed changes, pitch kept', s.rate === 1.5 && s.pitch);
    s = await until((x) => x.from > first && x.playing, 25000); c.ok('moves to the next sentence', !s.timeout, `${at()} "${s.said.slice(0, 40)}"`);
    await a.click('Pause'); await sleep(300); const q = await st(); await sleep(600); const r = await st();
    c.ok('pause holds the place', q.status === 'paused' && !r.playing && r.from === q.from);
    await a.click('Play'); await sleep(400); c.ok('resumes', (await st()).status === 'playing');
    await a.click('Previous sentence'); s = await until((x) => x.playing && x.from === first, 5000); c.ok('previous sentence', !s.timeout);
    s = await until((x) => x.slow, 25000); c.ok('slow device noticed', s.slow, `${at()} makes ${s.speed}s per second`); await a.shot('52-slow');
  }
}
c.done(a.errors);
await a.close();
