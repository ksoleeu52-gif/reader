// Prints sound measurements per voice, to tune the distortion check. Usage: node scripts/voice-metrics.mjs dtype voice...
import { serve } from './serve.mjs';
import { launch } from './browser.mjs';
const [engine, dtype, ...voices] = process.argv.slice(2);
const s = await serve(4183);
const b = await launch('voice-' + engine, engine === 'webgpu' ? ['--enable-unsafe-webgpu', '--use-angle=d3d11'] : []);
const p = await b.newPage();
p.on('console', (m) => m.text().startsWith('#') && console.log(m.text()));
await p.goto('http://localhost:4183/reader/voice-test.html');
await new Promise((r) => setTimeout(r, 1200));
await p.evaluate(async (voices, dtype, engine) => {
  const js = await (await fetch(document.querySelector('script[type=module]').src)).text();
  const w = new Worker('./assets/' + js.match(/kokoro\.worker-[\w-]+\.js/)[0], { type: 'module' });
  const wait = (t) => new Promise((ok, no) => { w.onmessage = (e) => (e.data.type === 'error' ? no(new Error(e.data.message)) : e.data.type === t && ok(e.data)); });
  w.postMessage({ type: 'load', engine, dtype, runtimeBase: new URL('./ort/', location.href).href });
  await wait('ready');
  for (const voice of voices) {
    w.postMessage({ type: 'speak', id: 1, voice, tail: 0, text: 'The lamp was lit, and the old house grew quiet.' });
    const m = await wait('audio');
    const x = Float32Array.from(new Int16Array(m.wav, 44), (v) => v / 32768);
    let e = 0, d = 0, clip = 0, peak = 0;
    for (let i = 1; i < x.length; i++) { e += x[i] ** 2; d += (x[i] - x[i - 1]) ** 2; if (Math.abs(x[i]) > 0.999) clip++; peak = Math.max(peak, Math.abs(x[i])); }
    // Loudness envelope: speech has pauses and syllables, noise is flat.
    const env = []; for (let i = 0; i + 480 < x.length; i += 480) { let s = 0; for (let k = 0; k < 480; k++) s += x[i + k] ** 2; env.push(Math.sqrt(s / 480)); }
    const mean = env.reduce((a, b) => a + b) / env.length; const sd = Math.sqrt(env.reduce((a, b) => a + (b - mean) ** 2, 0) / env.length);
    console.log(`# ${engine} ${dtype} ${voice} broken=${m.broken} rms=${Math.sqrt(e / x.length).toFixed(3)} diff=${(d / e).toFixed(3)} clip=${(clip / x.length).toFixed(3)} peak=${peak.toFixed(2)} envVar=${(sd / mean).toFixed(2)} sec=${m.rawSeconds.toFixed(2)}`);
  }
}, voices, dtype, engine);
await b.close(); s.close();
