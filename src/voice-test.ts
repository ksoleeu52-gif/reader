import { registerServiceWorker } from './lib/sw.ts';
import { MODEL_BYTES, RUNTIME_BYTES, type Engine, type WorkerReply, type WorkerRequest } from './speech/protocol.ts';

registerServiceWorker();
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const SENTENCES = [
  'The house stood at the end of the lane, where the hedges grew tall and nobody troubled to cut them.',
  'In the evenings a single lamp burned in the upper window, and the village children dared each other to touch the gate.',
  '“You go first,” said Thomas, although he had never been first at anything in his life.',
  'The latch was cold, and lighter than he expected.',
  'Somewhere inside, a clock began to strike the hour.',
];
const VOICES = [
  ['bm_lewis', 'Lewis', 'British, male'],
  ['am_adam', 'Adam', 'American, male'],
  ['bm_george', 'George', 'British, male'],
  ['am_michael', 'Michael', 'American, male'],
];
const mb = (n: number) => `${Math.round(n / 1e6)} MB`;
$('passage').textContent = SENTENCES.join(' ');
const option = (name: string, value: string, title: string, sub: string, on: boolean) =>
  `<label class="opt"><input type="radio" name="${name}" value="${value}" ${on ? 'checked' : ''}><span>${title}<small>${sub}</small></span></label>`;
$('voices').insertAdjacentHTML('beforeend', VOICES.map((v, i) => option('voice', v[0], v[1], v[2], !i)).join(''));

const gpu = await (async () => {
  try {
    return !!(await (navigator as any).gpu?.requestAdapter());
  } catch {
    return false;
  }
})();
$('engines').insertAdjacentHTML(
  'beforeend',
  option('engine', 'webgpu', 'Full, graphics chip', gpu ? `${mb(MODEL_BYTES.webgpu + RUNTIME_BYTES)}. Usually fastest` : 'Not supported here', gpu) +
    option('engine', 'wasm', 'Full, processor', 'Same download as the first', !gpu) +
    option('engine', 'compact', 'Compact', `${mb(MODEL_BYTES.compact + RUNTIME_BYTES)}, runs on the processor`, false),
);
if (!gpu) document.querySelector<HTMLInputElement>('[value=webgpu]')!.disabled = true;

const picked = (n: string) => document.querySelector<HTMLInputElement>(`[name=${n}]:checked`)!.value;
let worker: Worker | null = null;
let loaded: { engine: Engine; loadMs: number; bytes: number; threads: number } | null = null;
let handle: (m: WorkerReply) => void = () => {};
const send = (m: WorkerRequest) => worker!.postMessage(m);
const audio = new Audio();

async function load(engine: Engine) {
  if (loaded?.engine === engine) return;
  worker?.terminate();
  loaded = null;
  worker = new Worker(new URL('./speech/kokoro.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => handle(e.data);
  await new Promise<void>((ok, fail) => {
    worker!.onerror = (e) => fail(new Error(e.message || 'The voice engine could not start'));
    handle = (m) => {
      if (m.type === 'progress') $('status').textContent = m.loaded < m.total ? `Loading voice: ${mb(m.loaded)} of ${mb(m.total)}` : 'Starting the voice engine…';
      if (m.type === 'ready') (loaded = m), ok();
      if (m.type === 'error') fail(new Error(m.message));
    };
    send({ type: 'load', engine, runtimeBase: new URL('./ort/', location.href).href });
  });
}

$('go').onclick = async () => {
  const go = $<HTMLButtonElement>('go');
  go.disabled = true;
  $('results').innerHTML = $('verdict').textContent = '';
  $('copy').hidden = true;
  audio.play().catch(() => {}); // unlocks sound while we still have the tap
  try {
    const engine = picked('engine') as Engine;
    const voice = picked('voice');
    const netBefore = performance.now();
    await load(engine);
    const t0 = performance.now();
    let first = 0;
    let gen = 0;
    let secs = 0;
    let broken = false;
    let gaps = 0;
    const queue: string[] = [];
    let playing = false;
    let made = 0;
    let done!: () => void;
    const finished = new Promise<void>((r) => (done = r));
    const next = () => {
      const url = queue.shift();
      if (!url) {
        playing = false;
        if (made === SENTENCES.length) done();
        else gaps++;
        return;
      }
      playing = true;
      audio.src = url;
      audio.play().catch(() => done());
    };
    audio.onended = next;
    $('status').textContent = 'Making the first sentence…';
    await new Promise<void>((ok, fail) => {
      handle = (m) => {
        if (m.type === 'error') return fail(new Error(m.message));
        if (m.type !== 'audio') return;
        first ||= performance.now() - t0;
        gen += m.genMs;
        secs += m.rawSeconds;
        broken ||= m.broken;
        made++;
        queue.push(URL.createObjectURL(new Blob([m.wav], { type: 'audio/wav' })));
        if (!playing) next();
        $('status').textContent = `Reading. ${made} of ${SENTENCES.length} sentences made.`;
        if (made === SENTENCES.length) ok();
      };
      SENTENCES.forEach((text, id) => send({ type: 'speak', id, text, voice, tail: 0.25 }));
    });
    const speed = (secs * 1000) / gen;
    const rows: [string, string][] = [
      ['Voice', voice],
      ['Engine', { webgpu: 'Full, WebGPU', wasm: `Full, WASM, ${loaded!.threads} threads`, compact: `Compact, WASM, ${loaded!.threads} threads` }[engine]],
      ['Model download', mb(loaded!.bytes)],
      ['Load time', `${((t0 - netBefore) / 1000).toFixed(1)} s`],
      ['Tap to first sound, once loaded', `${(first / 1000).toFixed(1)} s`],
      ['Speech made per second', `${speed.toFixed(2)} s`],
      ['Gaps while playing', String(gaps)],
      ['Sound check', broken ? 'Looks distorted' : 'Looks normal'],
    ];
    $('results').innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
    $('verdict').textContent = broken
      ? 'The sound looks distorted. Try the other engine.'
      : speed >= 1.3
        ? `Fast enough: up to about ${Math.min(3, Math.floor(speed * 0.85 * 10) / 10)}x reading speed.`
        : speed >= 1
          ? 'Only just fast enough at normal speed. Try the other engine too.'
          : 'Slower than it plays. Try the other engine, or use the Basic voice.';
    $('copy').hidden = false;
    $('copy').onclick = () =>
      navigator.clipboard.writeText([...rows.map((r) => r.join(': ')), navigator.userAgent].join('\n')).then(() => ($('copy').textContent = 'Copied'));
    (window as any).__result = { rows, speed, broken, first };
    await finished;
    $('status').textContent = 'Finished. If it sounded wrong, switch engine and try again.';
  } catch (e) {
    $('status').textContent = `That did not work: ${e instanceof Error ? e.message : e}`;
    (window as any).__result = { error: String(e) };
  }
  go.disabled = false;
  go.textContent = 'Play again';
};
