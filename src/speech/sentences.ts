import { headingKind, romanValue } from '../import/reflow.ts';
import type { Block } from '../lib/types.ts';

export interface Chunk {
  /** Offsets within the block. */
  a: number;
  z: number;
  /** What is spoken, which can differ slightly from what is printed. */
  say: string;
  /** Pause after it, in seconds. */
  tail: number;
}

const ABBREVIATION = /(?:^|[\s(“"‘—])(?:Mr|Mrs|Ms|Messrs|Dr|Prof|St|Sr|Jr|Capt|Col|Gen|Lt|Sgt|Rev|Hon|Esq|No|vs|etc|e\.g|i\.e|cf|vol|pp?|\p{Lu})\.\s*$/u;
const MAX = 260;
const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });

/** Splits one block into short spoken pieces, none longer than the voice model can handle. */
export function chunkBlock(block: Block): Chunk[] {
  const t = block.t;
  if (!t.trim()) return [];
  if (block.k === 'h') return [{ a: 0, z: t.length, say: sayHeading(t), tail: 0.7 }];

  const cuts: [number, number][] = [];
  for (const s of segmenter.segment(t)) {
    const a = s.index;
    const z = a + s.segment.length;
    const last = cuts[cuts.length - 1];
    // Join after "Mr." and initials, when the next piece starts in lower case (“Go!” he said), and for tiny fragments.
    const joined = last && (ABBREVIATION.test(t.slice(last[0], last[1])) || /^[a-z]/.test(s.segment) || /^[”’"')\]]+\s*$/.test(s.segment) || last[1] - last[0] < 9);
    if (joined) last[1] = z;
    else cuts.push([a, z]);
  }
  const out: Chunk[] = [];
  for (const [a, z] of cuts) {
    let from = a;
    while (z - from > MAX) {
      const piece = t.slice(from, from + MAX);
      // Prefer to pause at the punctuation nearest the limit.
      let cut = Math.max(...[...piece.matchAll(/[;:,—–)][”’"]?\s/g)].map((m) => m.index + m[0].length), 0);
      if (cut < 80) cut = piece.lastIndexOf(' ') + 1 || MAX;
      out.push({ a: from, z: from + cut, say: '', tail: 0.1 });
      from += cut;
    }
    out.push({ a: from, z, say: '', tail: 0.22 });
  }
  for (const c of out) c.say = speakable(t.slice(c.a, c.z));
  const spoken = out.filter((c) => /[\p{L}\p{N}]/u.test(c.say));
  if (spoken.length) spoken[spoken.length - 1].tail = 0.42;
  return spoken;
}

function speakable(s: string): string {
  return s
    .replace(/\b\p{Lu}{4,}\b/gu, (w) => w[0] + w.slice(1).toLowerCase()) // keep shouted words from being spelled out
    .replace(/\s*(?:—|–|--)\s*/g, ' — ')
    .replace(/[*_#[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sayHeading(t: string): string {
  const spoken = t.replace(/^((?:chapter|part|book|volume|act|section)\s+)([ivxlc]+)\b/i, (_, a, n) => a + romanValue(n));
  const bare = headingKind(t) === 'bare' && /^[ivxlc]+\.?$/i.test(t) ? String(romanValue(t.replace('.', ''))) : spoken;
  const s = speakable(bare.replace(': ', '. '));
  return /[.!?]$/.test(s) ? s : s + '.';
}
