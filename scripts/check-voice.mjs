// Runs the voice test page and prints its measurements. Usage: node scripts/check-voice.mjs wasm|webgpu [voice...]
import { serve } from './serve.mjs';
import { launch, PHONE } from './browser.mjs';
const [engine = 'wasm', ...voices] = process.argv.slice(2);
const port = engine === 'wasm' ? 4181 : 4182;
const s = await serve(port);
const b = await launch('voice-' + engine, engine === 'webgpu' ? ['--enable-unsafe-webgpu', '--use-angle=d3d11'] : []);
const p = await b.newPage();
await p.setViewport(PHONE);
p.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.log('[page]', m.text().slice(0, 200)));
await p.goto(`http://localhost:${port}/reader/voice-test.html`);
await new Promise((r) => setTimeout(r, 2500));
console.log(engine, 'isolated:', await p.evaluate(() => crossOriginIsolated), 'cores:', await p.evaluate(() => navigator.hardwareConcurrency));
for (const v of voices.length ? voices : ['bm_lewis']) {
  const ok = await p.evaluate((e, v) => { const r = document.querySelector(`[value=${e}]`); if (r.disabled) return false; r.click(); document.querySelector(`[value=${v}]`).click(); window.__result = null; document.getElementById('go').click(); return true; }, engine, v);
  if (!ok) { console.log('engine not available'); break; }
  let last = '';
  const t0 = Date.now();
  while (Date.now() - t0 < 75_000) {
    const [st, res, idle] = await p.evaluate(() => [document.getElementById('status').textContent, window.__result, !document.getElementById('go').disabled]);
    if (st !== last) console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', (last = st));
    if (idle && res) { console.log(v, JSON.stringify(res)); break; }
    await new Promise((r) => setTimeout(r, 250));
  }
}
await p.screenshot({ path: `shots/voice-${engine}.png` });
await b.close(); s.close();
