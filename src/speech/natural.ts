import { kvGet, kvSet } from '../lib/db.ts';
import { getSettings } from '../lib/settings.ts';
import { MODEL_BYTES, RUNTIME_BYTES, VOICE_BYTES, type Engine, type WorkerReply, type WorkerRequest } from './protocol.ts';
import { aborted, type PrepareProgress, type Utterance, type VoiceInfo, type VoiceProvider } from './provider.ts';

const TEST_SENTENCE = 'The lamp was lit, and the old house grew quiet.';
const sample = (id: string) => `./voices/${id}.webm`;
export const NATURAL_VOICES: VoiceInfo[] = [
  { id: 'bm_lewis', name: 'Lewis', detail: 'British, male', preview: sample('bm_lewis') },
  { id: 'am_adam', name: 'Adam', detail: 'American, male', preview: sample('am_adam') },
  { id: 'bm_george', name: 'George', detail: 'British, male', preview: sample('bm_george') },
  { id: 'am_michael', name: 'Michael', detail: 'American, male', preview: sample('am_michael') },
  { id: 'bf_emma', name: 'Emma', detail: 'British, female', preview: sample('bf_emma') },
  { id: 'af_heart', name: 'Heart', detail: 'American, female', preview: sample('af_heart') },
  { id: 'af_bella', name: 'Bella', detail: 'American, female', preview: sample('af_bella') },
];

interface Clip {
  url: string;
  seconds: number;
}
interface Job {
  key: string;
  u: Utterance;
  voice: string;
  waiters: { ok(c: Clip): void; fail(e: Error): void }[];
}

/** What is stored once a voice engine has been downloaded and proven to work on this device. */
interface Installed {
  engine: Engine;
}

let gpuCheck: Promise<boolean> | null = null;
export const hasWebGpu = () =>
  (gpuCheck ??= (async () => {
    try {
      return !!(await (navigator as any).gpu?.requestAdapter());
    } catch {
      return false;
    }
  })());

export async function chooseEngine(): Promise<Engine> {
  const set = getSettings().engine;
  if (set !== 'auto') return set;
  const done = await kvGet<Installed>('natural');
  if (done) return done.engine;
  return (await hasWebGpu()) ? 'webgpu' : 'compact';
}
export const downloadBytes = (e: Engine) => MODEL_BYTES[e] + RUNTIME_BYTES + VOICE_BYTES;

/** Seconds of speech to keep ready. More when the screen is off, where the phone may slow the engine down. */
const AHEAD = { visible: 90, hidden: 300 };

/** Kokoro running on this device in a worker. */
export class NaturalProvider implements VoiceProvider {
  readonly id = 'natural';
  onSlow?: () => void;
  onWaiting?: (w: boolean) => void;
  onInterrupted?: (paused: boolean) => void;
  readonly audio = new Audio();

  private worker: Worker | null = null;
  private loading: Promise<void> | null = null;
  private engine: Engine = 'webgpu';
  private voice = 'bm_lewis';
  private rate = 1;
  private clips = new Map<string, Clip>();
  private queue: Job[] = [];
  private busy: Job | null = null;
  private replies = new Map<number, (m: WorkerReply) => void>();
  private nextId = 1;
  private speaking: { fail(e: Error): void } | null = null;
  private wantPlaying = false;
  /** True while the audio element holds the sentence being spoken. */
  private cued = false;
  private speeds: number[] = [];
  private warned = false;
  private warm = false;

  constructor() {
    this.audio.preservesPitch = true;
    this.audio.preload = 'auto';
    this.audio.addEventListener('pause', () => {
      if (this.wantPlaying && this.cued && this.audio.paused && !this.audio.ended) (this.wantPlaying = false), this.onInterrupted?.(true);
    });
  }

  async voices() {
    return NATURAL_VOICES;
  }
  async ready() {
    const done = await kvGet<Installed>('natural');
    if (!done) return false;
    const set = getSettings().engine;
    if (set === 'auto' || set === done.engine) return true;
    return MODEL_BYTES[set] === MODEL_BYTES[done.engine]; // same files, different processor
  }
  /** Lets the audio element play later without a tap. Call from a tap. */
  unlock() {
    if (this.audio.src) return;
    this.audio.src = URL.createObjectURL(new Blob([silence()], { type: 'audio/wav' }));
    this.audio.play().catch(() => {});
  }

  prepare(report?: (p: PrepareProgress) => void) {
    if (report) this.report = report;
    return (this.loading ??= this.load().catch((e) => {
      this.loading = null;
      this.worker?.terminate();
      this.worker = null;
      throw e;
    }));
  }
  private report: (p: PrepareProgress) => void = () => {};

  private async load() {
    const first = await chooseEngine();
    const fallback: Engine[] = getSettings().engine === 'auto' && first === 'webgpu' ? ['webgpu', 'wasm'] : [first];
    let problem: unknown;
    for (const engine of fallback) {
      try {
        await this.start(engine);
        this.engine = engine;
        await kvSet('natural', { engine } satisfies Installed);
        navigator.storage?.persist?.();
        return;
      } catch (e) {
        problem = e;
        this.worker?.terminate();
        this.worker = null;
        // A failed download would fail again; only a graphics problem is worth another attempt.
        if (/fetch|network|load failed/i.test(String(e))) break;
      }
    }
    if (!navigator.onLine) throw new Error('Connect to the internet to download the voice.');
    throw new Error('The Natural voice could not start. ' + (problem instanceof Error ? problem.message : ''));
  }

  private async start(engine: Engine) {
    const w = (this.worker = new Worker(new URL('./kokoro.worker.ts', import.meta.url), { type: 'module' }));
    this.warm = false;
    const total = downloadBytes(engine);
    await new Promise<void>((ok, fail) => {
      w.onerror = (e) => fail(new Error(e.message || 'The voice engine could not start.'));
      w.onmessage = (e: MessageEvent<WorkerReply>) => {
        const m = e.data;
        if (m.type === 'progress') this.report({ loaded: m.loaded, total: Math.max(total, m.total), label: m.loaded >= m.total && m.total > 1e7 ? 'Starting the voice' : 'Downloading the voice' });
        else if (m.type === 'ready') ok();
        else if (m.type === 'error' && m.id === undefined) fail(new Error(m.message));
        else if ('id' in m && m.id !== undefined) {
          const r = this.replies.get(m.id);
          this.replies.delete(m.id);
          r?.(m);
        }
      };
      this.post({ type: 'load', engine, runtimeBase: new URL('./ort/', document.baseURI).href });
    });
    this.report({ loaded: total, total, label: 'Testing the voice' });
    // Some graphics chips return noise. Check a sentence before trusting one; the processor is always reliable.
    const test = await this.ask(TEST_SENTENCE, this.voice, 0.1);
    if (test.type === 'error') throw new Error(test.message);
    if (engine === 'webgpu' && test.type === 'audio' && test.broken) throw new Error('This device distorts the voice.');
    this.warm = true;
  }
  private post(m: WorkerRequest) {
    this.worker!.postMessage(m);
  }
  private ask(text: string, voice: string, tail: number) {
    const id = this.nextId++;
    return new Promise<WorkerReply>((ok) => {
      this.replies.set(id, ok);
      this.post({ type: 'speak', id, text, voice, tail });
    });
  }

  private key(u: Utterance, voice = this.voice) {
    return voice + '|' + u.id;
  }
  private enqueue(u: Utterance, urgent: boolean): Job | null {
    const key = this.key(u);
    if (this.clips.has(key)) return null;
    if (this.busy?.key === key) return this.busy;
    let job = this.queue.find((j) => j.key === key);
    if (!job) this.queue.push((job = { key, u, voice: this.voice, waiters: [] }));
    if (urgent) this.queue = [job, ...this.queue.filter((j) => j !== job)];
    return job;
  }
  private async pump() {
    if (this.busy || !this.worker || !this.warm) return;
    const job = this.queue.shift();
    if (!job) return;
    this.busy = job;
    const m = await this.ask(job.u.text, job.voice, job.u.tail);
    this.busy = null;
    if (m.type === 'audio') {
      const clip = { url: URL.createObjectURL(new Blob([m.wav], { type: 'audio/wav' })), seconds: m.seconds };
      this.clips.set(job.key, clip);
      job.waiters.forEach((w) => w.ok(clip));
      this.speeds.push(m.rawSeconds / (m.genMs / 1000));
      if (this.speeds.length > 6) this.speeds.shift();
      this.checkSpeed();
    } else job.waiters.forEach((w) => w.fail(new Error(m.type === 'error' ? m.message : 'No sound was made')));
    this.pump();
  }
  /** Seconds of speech made per second, from recent sentences. */
  get speed() {
    const s = [...this.speeds].sort((a, b) => a - b);
    return s.length ? s[s.length >> 1] : 0;
  }
  private checkSpeed() {
    if (this.warned || this.speeds.length < 3 || this.speed >= this.rate * 1.02) return;
    this.warned = true;
    this.onSlow?.();
  }

  prefetch(next: Utterance[]) {
    const goal = (document.hidden ? AHEAD.hidden : AHEAD.visible) * Math.max(1, this.rate);
    const wanted: Utterance[] = [];
    let seconds = 0;
    for (const u of next) {
      if (seconds > goal) break;
      wanted.push(u);
      seconds += this.clips.get(this.key(u))?.seconds ?? u.text.length / 15;
    }
    const keep = new Set(wanted.map((u) => this.key(u)));
    this.queue = this.queue.filter((j) => keep.has(j.key) || j.waiters.length);
    wanted.forEach((u) => this.enqueue(u, false));
    // Free clips that are neither coming up nor just heard.
    const spare = [...this.clips.keys()].filter((k) => !keep.has(k));
    for (const k of spare.slice(0, Math.max(0, spare.length - 12))) {
      URL.revokeObjectURL(this.clips.get(k)!.url);
      this.clips.delete(k);
    }
    this.pump();
  }

  async speak(u: Utterance, onProgress: (f: number) => void) {
    this.stop();
    this.wantPlaying = true;
    let stopped = false;
    const stop = new Promise<never>((_, fail) => {
      this.speaking = {
        fail: (e) => {
          stopped = true;
          fail(e);
        },
      };
    });
    stop.catch(() => {});
    const mine = this.speaking;
    const key = this.key(u);
    let clip = this.clips.get(key);
    if (!clip) {
      this.onWaiting?.(true);
      const job = this.enqueue(u, true);
      const made = job ? new Promise<Clip>((ok, fail) => job.waiters.push({ ok, fail })) : Promise.resolve(this.clips.get(key)!);
      this.pump();
      try {
        clip = await Promise.race([made, stop]);
      } finally {
        if (!stopped) this.onWaiting?.(false);
      }
    }
    const a = this.audio;
    const ended = new Promise<void>((ok, fail) => {
      a.onended = () => ok();
      a.onerror = () => fail(new Error('The sound could not be played.'));
      a.ontimeupdate = () => a.duration && onProgress(a.currentTime / a.duration);
    });
    a.src = clip.url;
    a.playbackRate = a.defaultPlaybackRate = this.rate;
    a.preservesPitch = true;
    this.cued = true;
    // Stay silent if playback was paused while the sentence was being made; resume() starts it.
    if (this.wantPlaying) await Promise.race([a.play(), stop]);
    try {
      await Promise.race([ended, stop]);
    } finally {
      if (this.speaking === mine) (this.speaking = null), (this.cued = false);
    }
  }
  pause() {
    this.wantPlaying = false;
    this.audio.pause();
  }
  resume() {
    this.wantPlaying = true;
    if (this.cued && !this.audio.ended) this.audio.play().catch(() => {});
  }
  stop() {
    const s = this.speaking;
    this.speaking = null;
    this.wantPlaying = this.cued = false;
    s?.fail(aborted());
    this.audio.pause();
  }
  setVoice(id: string) {
    if (id === this.voice) return;
    this.voice = id;
    this.queue = [];
  }
  setRate(rate: number) {
    this.rate = rate;
    this.audio.playbackRate = this.audio.defaultPlaybackRate = rate;
    this.warned = false;
  }
  /** Releases the model's memory. */
  dispose() {
    this.stop();
    this.worker?.terminate();
    this.worker = null;
    this.loading = null;
    this.busy = null;
    this.queue = [];
    this.replies.clear();
    for (const c of this.clips.values()) URL.revokeObjectURL(c.url);
    this.clips.clear();
  }
  get engineName() {
    return this.engine;
  }
}

/** Deletes the downloaded voice from this device. */
export async function removeNaturalVoice() {
  await Promise.all(['transformers-cache', 'kokoro-voices'].map((c) => caches.delete(c)));
  const extra = await caches.open('reader-extra-v1');
  for (const r of await extra.keys()) if (r.url.includes('/ort/')) await extra.delete(r);
  const { kvDelete } = await import('../lib/db.ts');
  await kvDelete('natural');
}

function silence() {
  const b = new ArrayBuffer(44 + 480);
  const v = new DataView(b);
  [0x52494646, 0, 0x57415645, 0x666d7420].forEach((x, i) => v.setUint32(i * 4, x));
  v.setUint32(4, 36 + 480, true);
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 24000, true);
  v.setUint32(28, 48000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  v.setUint32(36, 0x64617461);
  v.setUint32(40, 480, true);
  return b;
}
