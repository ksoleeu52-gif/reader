/// <reference lib="webworker" />
// Runs the Kokoro voice model off the main thread, one sentence at a time.
import { KokoroTTS, env as kokoroEnv } from 'kokoro-js';
import { env as hf } from '@huggingface/transformers';
import { audioLooksBroken, toWav, trimSilence } from './audio.ts';
import { MODEL_ID, type WorkerRequest, type WorkerReply } from './protocol.ts';

declare const self: DedicatedWorkerGlobalScope;
const post = (m: WorkerReply, transfer: Transferable[] = []) => self.postMessage(m, transfer);

let tts: KokoroTTS | null = null;
let loading: Promise<void> | null = null;

async function load({ engine, runtimeBase, threads, dtype }: Extract<WorkerRequest, { type: 'load' }>) {
  // The runtime is served by the app itself so that it works offline.
  kokoroEnv.wasmPaths = runtimeBase;
  hf.allowLocalModels = false;
  const wasm = hf.backends.onnx.wasm;
  if (wasm) {
    const cores = navigator.hardwareConcurrency || 4;
    wasm.numThreads = threads ?? (self.crossOriginIsolated ? Math.max(1, Math.min(6, cores - 2)) : 1);
  }
  const files = new Map<string, { loaded: number; total: number }>();
  let last = 0;
  const t0 = performance.now();
  tts = await KokoroTTS.from_pretrained(MODEL_ID, {
    dtype: dtype ?? (engine === 'compact' ? 'q8' : 'fp32'),
    device: engine === 'webgpu' ? 'webgpu' : 'wasm',
    progress_callback: (p: any) => {
      if (p.status !== 'progress') return;
      files.set(p.file, { loaded: p.loaded, total: p.total });
      const now = performance.now();
      if (now - last < 120 && p.loaded < p.total) return;
      last = now;
      let loaded = 0;
      let total = 0;
      for (const f of files.values()) (loaded += f.loaded), (total += f.total);
      post({ type: 'progress', loaded, total });
    },
  });
  let bytes = 0;
  for (const f of files.values()) bytes += f.total;
  post({
    type: 'ready',
    engine,
    loadMs: performance.now() - t0,
    bytes,
    threads: engine !== 'webgpu' ? (wasm?.numThreads ?? 1) : 0,
  });
}

// One job at a time: overlapping runs slow each other down.
let queue: Promise<void> = Promise.resolve();
self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  queue = queue.then(() => handle(e.data));
};

async function handle(m: WorkerRequest) {
  try {
    if (m.type === 'load') {
      loading ??= load(m);
      await loading;
    } else {
      await loading;
      if (!tts) throw new Error('The voice is not loaded');
      const t0 = performance.now();
      const raw = await tts.generate(m.text, { voice: m.voice as any });
      const genMs = performance.now() - t0;
      const pcm = raw.audio as Float32Array;
      const broken = audioLooksBroken(pcm);
      const trimmed = trimSilence(pcm, raw.sampling_rate, m.tail);
      const wav = toWav(trimmed, raw.sampling_rate);
      post(
        { type: 'audio', id: m.id, wav, seconds: trimmed.length / raw.sampling_rate, rawSeconds: pcm.length / raw.sampling_rate, genMs, broken },
        [wav],
      );
    }
  } catch (err) {
    if (m.type === 'load') loading = null;
    post({ type: 'error', id: m.type === 'speak' ? m.id : undefined, message: err instanceof Error ? err.message : String(err) });
  }
}
