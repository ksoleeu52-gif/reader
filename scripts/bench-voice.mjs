// Compares engine settings on one sentence. Usage: node scripts/bench-voice.mjs engine dtype threads
import { serve } from './serve.mjs';
import { launch } from './browser.mjs';
const [engine, dtype, threads] = process.argv.slice(2);
const s = await serve(4183);
const b = await launch('voice-' + engine, engine === 'webgpu' ? ['--enable-unsafe-webgpu', '--use-angle=d3d11'] : []);
const p = await b.newPage();
await p.goto('http://localhost:4183/reader/voice-test.html');
await new Promise((r) => setTimeout(r, 1500));
const src = await p.evaluate(async () => { const js = await (await fetch(document.querySelector('script[type=module]').src)).text(); return js.match(/kokoro\.worker-[\w-]+\.js/)[0]; });
await p.evaluate((src, engine, dtype, threads) => {
  window.log = [];
  const w = new Worker('./assets/' + src, { type: 'module' });
  w.onmessage = (e) => e.data.type !== 'progress' && window.log.push({ ...e.data, wav: undefined });
  w.postMessage({ type: 'load', engine, dtype, threads: +threads, runtimeBase: new URL('./ort/', location.href).href });
  for (let i = 0; i < 3; i++) w.postMessage({ type: 'speak', id: i, voice: 'bm_lewis', tail: 0.2, text: 'The latch was cold, and lighter than he expected.' });
}, src, engine, dtype, threads);
if (engine === 'webgpu') console.log(await p.evaluate(async () => { const a = await navigator.gpu.requestAdapter(); const i = a.info; return `${i.vendor} ${i.architecture} ${i.description} f16:${a.features.has('shader-f16')}`; }));
const t = Date.now();
while (Date.now() - t < (+process.env.CAP || 60) * 1000 && !(await p.evaluate(() => log.length >= 4 || log.some((l) => l.type === 'error')))) await new Promise((r) => setTimeout(r, 300));
for (const l of await p.evaluate(() => log)) console.log(engine, dtype, threads, l.type, l.type === 'audio' ? `${(l.genMs / 1000).toFixed(2)}s for ${l.rawSeconds}s broken:${l.broken}` : JSON.stringify(l));
await b.close(); s.close();
