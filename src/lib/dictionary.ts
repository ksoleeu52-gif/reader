import { db, kvGet, kvSet } from './db.ts';
import { candidates } from './stem.ts';

export const DICT_BYTES = __DICT_BYTES__;
const VERSION = 1;
export interface Sense {
  pos: string;
  text: string;
  example?: string;
}
const POS: Record<string, string> = { n: 'noun', v: 'verb', a: 'adjective', r: 'adverb' };

export const dictionaryReady = async () => (await kvGet<number>('dict')) === VERSION;

/** Downloads the dictionary once and stores it in small pieces, so looking up a word is instant. */
export async function installDictionary(report: (fraction: number) => void) {
  const res = await fetch('./dict/en.bin');
  if (!res.ok || !res.body) throw new Error('The dictionary could not be downloaded.');
  let got = 0;
  const counted = res.body.pipeThrough(
    new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(chunk, c) {
        got += chunk.length;
        report(Math.min(0.9, (got / DICT_BYTES) * 0.9));
        c.enqueue(chunk);
      },
    }),
  );
  const all = await new Response(counted.pipeThrough(new DecompressionStream('gzip'))).text();
  const parts = new Map<string, string[]>();
  for (const line of all.split('\n')) {
    const k = line.slice(0, 2).trim();
    (parts.get(k) ?? parts.set(k, []).get(k)!).push(line);
  }
  const tx = (await db()).transaction('dict', 'readwrite');
  for (const [k, lines] of parts) tx.store.put('\n' + lines.join('\n') + '\n', k);
  await tx.done;
  await kvSet('dict', VERSION);
  // The stored copy is all we need; drop the one the service worker kept.
  if ('caches' in window) await (await caches.open('reader-extra-v1')).delete(new URL('./dict/en.bin', document.baseURI).href);
  report(1);
}

export async function define(raw: string): Promise<{ word: string; senses: Sense[] } | null> {
  const store = await db();
  for (const word of candidates(raw)) {
    const part = (await store.get('dict', word.slice(0, 2))) as string | undefined;
    const i = part?.indexOf(`\n${word}\t`) ?? -1;
    if (i < 0) continue;
    const line = part!.slice(i + 1, part!.indexOf('\n', i + 1));
    const senses = line
      .split('\t')
      .slice(1)
      .map((s) => {
        const [pos, text, example] = s.split('|');
        return { pos: POS[pos], text, example };
      });
    return { word, senses };
  }
  return null;
}
