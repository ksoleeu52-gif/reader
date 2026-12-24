// Draws the app icons and records the short voice samples. Usage: node scripts/make-assets.mjs icons|voices
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './browser.mjs';
import { serve } from './serve.mjs';
const pub = path.join(import.meta.dirname, '../public');
if (process.argv[2] === 'icons') {
  const svg = fs.readFileSync(path.join(pub, 'icons/icon.svg'), 'utf8');
  const b = await launch('assets');
  const p = await b.newPage();
  for (const [name, size, art] of [['icon-192', 192, svg], ['icon-512', 512, svg], ['maskable-512', 512, svg.replace('rx="112" ', '').replace(/<path/, '<g transform="translate(51 51) scale(.8)"><path').replace('</svg>', '</g></svg>')]]) {
    await p.setViewport({ width: size, height: size });
    await p.setContent(`<style>body{margin:0}svg{display:block;width:100vw}</style>${art}`);
    await p.screenshot({ path: path.join(pub, `icons/${name}.png`), omitBackground: true });
  }
  await b.close();
} else {
  // Speaks one line per voice with the real model, then records it as compact Opus audio.
  const s = await serve(4183);
  const b = await launch('voice-wasm');
  const p = await b.newPage();
  await p.goto('http://localhost:4183/reader/voice-test.html');
  await new Promise((r) => setTimeout(r, 1500));
  const only = process.argv.slice(3);
  const out = await p.evaluate(async (voices) => {
    const js = await (await fetch(document.querySelector('script[type=module]').src)).text();
    const w = new Worker('./assets/' + js.match(/kokoro\.worker-[\w-]+\.js/)[0], { type: 'module' });
    const wait = (f) => new Promise((ok, no) => { w.onmessage = (e) => (e.data.type === 'error' ? no(new Error(e.data.message)) : f(e.data) && ok(e.data)); });
    w.postMessage({ type: 'load', engine: 'wasm', runtimeBase: new URL('./ort/', location.href).href });
    await wait((m) => m.type === 'ready');
    const clips = {};
    const made = [];
    for (const [i, voice] of voices.entries()) {
      w.postMessage({ type: 'speak', id: i, voice, tail: 0.15, text: 'The lamp was lit, the rain had settled in, and there was one chapter left to read.' });
      const m = await wait((m) => m.type === 'audio');
      if (m.broken) throw new Error(voice + ' is distorted');
      made.push([voice, m.wav]);
    }
    await Promise.all(made.map(async ([voice, wav]) => {
      const ctx = new AudioContext({ sampleRate: 48000 });
      const buf = await ctx.decodeAudioData(wav);
      const src = new AudioBufferSourceNode(ctx, { buffer: buf });
      const dest = ctx.createMediaStreamDestination();
      src.connect(dest);
      const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 48000 });
      const parts = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      const end = new Promise((r) => (rec.onstop = r));
      rec.start();
      src.start();
      await new Promise((r) => (src.onended = r));
      rec.stop();
      await end;
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
      clips[voice] = [bytes.toBase64 ? bytes.toBase64() : btoa(String.fromCharCode(...bytes)), buf.duration];
    }));
    return clips;
  }, only);
  for (const [v, [data, sec]] of Object.entries(out)) {
    fs.writeFileSync(path.join(pub, `voices/${v}.webm`), Buffer.from(data, 'base64'));
    console.log(v, sec.toFixed(1) + 's', fs.statSync(path.join(pub, `voices/${v}.webm`)).size);
  }
  await b.close();
  s.close();
}
