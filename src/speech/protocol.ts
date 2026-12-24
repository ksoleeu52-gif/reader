export const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
/**
 * webgpu: full model on the graphics chip. wasm: the same download on the processor.
 * compact: a smaller 8-bit download on the processor, which is usually slower despite its size.
 */
export type Engine = 'webgpu' | 'wasm' | 'compact';

/** Download sizes in bytes, from the model's file listing. Shown before downloading. */
export const MODEL_BYTES: Record<Engine, number> = { webgpu: 325_532_232, wasm: 325_532_232, compact: 92_361_116 };
export const RUNTIME_BYTES = 21_640_000;
export const VOICE_BYTES = 522_240;

export type WorkerRequest =
  | { type: 'load'; engine: Engine; runtimeBase: string; threads?: number; dtype?: 'fp32' | 'fp16' | 'q8' | 'q4' | 'q4f16' }
  | { type: 'speak'; id: number; text: string; voice: string; tail: number };

export type WorkerReply =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; engine: Engine; loadMs: number; bytes: number; threads: number }
  | { type: 'audio'; id: number; wav: ArrayBuffer; seconds: number; rawSeconds: number; genMs: number; broken: boolean }
  | { type: 'error'; id?: number; message: string };
