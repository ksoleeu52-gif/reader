/** Cuts the long silences Kokoro leaves around a sentence, keeping `tail` seconds as a natural pause. */
export function trimSilence(pcm: Float32Array, rate: number, tail: number): Float32Array {
  const quiet = 0.008;
  let a = 0;
  while (a < pcm.length && Math.abs(pcm[a]) < quiet) a++;
  if (a === pcm.length) return pcm.slice(0, Math.min(pcm.length, Math.round(rate * 0.2)));
  let b = pcm.length - 1;
  while (b > a && Math.abs(pcm[b]) < quiet) b--;
  const from = Math.max(0, a - Math.round(rate * 0.04));
  // Keep the soft end of the last sound, then pad with true silence.
  const soundEnd = Math.min(pcm.length, b + Math.round(rate * 0.06));
  const out = new Float32Array(soundEnd - from + Math.round(rate * tail));
  out.set(pcm.subarray(from, soundEnd));
  const fade = Math.min(Math.round(rate * 0.02), soundEnd - from);
  for (let i = 0; i < fade; i++) out[soundEnd - from - 1 - i] *= i / fade;
  return out;
}

/**
 * Some graphics chips return noise or near-silence with loud clicks instead of speech, without reporting an error.
 * Measured on a full sentence, every Kokoro voice has a loudness (RMS) of 0.07 to 0.13, peaks 4 to 9 times that, and
 * a sample-to-sample difference holding 5 to 21% of the energy. A faulty chip gave 0.003 to 0.023, 10 to 50 times, and
 * up to 217%. The limits sit between the two.
 */
export function audioLooksBroken(pcm: Float32Array): boolean {
  let energy = 0;
  let diff = 0;
  let clipped = 0;
  let peak = 0;
  for (let i = 1; i < pcm.length; i++) {
    const x = pcm[i];
    if (!Number.isFinite(x)) return true;
    energy += x * x;
    diff += (x - pcm[i - 1]) ** 2;
    peak = Math.max(peak, Math.abs(x));
    if (Math.abs(x) > 0.999) clipped++;
  }
  const rms = Math.sqrt(energy / pcm.length);
  return !(rms > 0.035) || diff / energy > 0.4 || peak / rms > 16 || clipped / pcm.length > 0.05;
}

export function toWav(pcm: Float32Array, rate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length * 2, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, pcm.length * 2, true);
  const out = new Int16Array(buf, 44);
  for (let i = 0; i < pcm.length; i++) out[i] = Math.max(-1, Math.min(1, pcm[i])) * 32767;
  return buf;
}
