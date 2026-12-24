import { describe, expect, it } from 'vitest';
import { authorFromText, guessTitle } from '../src/import/extract.ts';
import { headingKind, reflow, romanValue, type RawItem, type RawPage } from '../src/import/reflow.ts';
import { candidates } from '../src/lib/stem.ts';
import type { Block } from '../src/lib/types.ts';
import { curl } from '../src/reader/curl.ts';
import { BookText } from '../src/reader/text.ts';
import { audioLooksBroken, toWav, trimSilence } from '../src/speech/audio.ts';
import { chunkBlock, sayHeading } from '../src/speech/sentences.ts';

/** Builds a page from lines of [text, x offset, options]. */
type L = [string, number?, Partial<RawItem & { gap: number; right: number }>?];
const page = (lines: L[], furniture: { top?: string; bottom?: string } = {}): RawPage => {
  const items: RawItem[] = [];
  if (furniture.top) items.push({ s: furniture.top, x: 150, y: 40, w: 100, h: 9 });
  let y = 80;
  for (const [s, dx = 0, o = {}] of lines) {
    y += o.gap ?? 0;
    items.push({ s, x: 60 + dx, y, w: o.w ?? 300 - dx, h: o.h ?? 11, it: o.it, b: o.b });
    y += 15;
  }
  if (furniture.bottom) items.push({ s: furniture.bottom, x: 205, y: 570, w: 12, h: 9 });
  return { w: 420, h: 595, items };
};
const filler = (n: number): L[] => Array.from({ length: n }, (_, i) => [`the line numbered ${'abcdefghijklmnopqrstuvwxyz'[i % 26]} runs on to the edge of the page and`] as L);

describe('reflow', () => {
  it('removes headers, footers and page numbers but keeps the text joined across pages', () => {
    const pages = [1, 2, 3, 4, 5].map((n) => page(filler(20).map(([s]) => [`on sheet ${'vwxyz'[n - 1].repeat(3)} ${s}`] as L), { top: n % 2 ? 'THE LONG ROAD' : 'Jane Smith', bottom: String(n + 6) }));
    const all = reflow(pages).blocks;
    expect(all).toHaveLength(1);
    expect(all[0].t).not.toMatch(/LONG ROAD|Jane|\d/);
  });
  it('rejoins hyphenated words but keeps real hyphens', () => {
    const r = reflow([page([['He remem-', 0], ['bered the well-', 0], ['known house and the ill-', 0], ['suited chairs there.', 0, { w: 120 }], ...filler(6)])], [], new Set(['remember', 'well', 'known', 'ill', 'suited']));
    expect(r.blocks[0].t).toContain('He remembered the well-known house and the ill-suited chairs there.');
  });
  it('splits paragraphs on indents and keeps italics', () => {
    const r = reflow([page([...filler(3), ['“Stop,” she said.', 16, { w: 90 }], ['He read ', 16, { w: 50 }], ...filler(4), ['Emma', 16, { it: true, w: 40 }], ...filler(3)])]);
    const p = r.blocks.map((b) => b.t);
    expect(p).toContain('“Stop,” she said.');
    const em = r.blocks.find((b) => b.t.startsWith('Emma'))!;
    expect(em.i).toEqual([[0, 4]]);
  });
  it('finds scene breaks from ornaments and from blank space', () => {
    const r = reflow([page([...filler(6), ['* * *', 130, { w: 40 }], ...filler(6), ['After a while she woke and looked across the room at the', 0, { gap: 24 }], ...filler(5)])]);
    expect(r.blocks.filter((b) => b.k === 's')).toHaveLength(2);
  });
  it('detects chapters without an outline and joins a number with its title', () => {
    const chapter = (n: string, t: string) => page([[n, 110, { gap: 70, h: 16, w: 80 }], [t, 100, { gap: 12, h: 14, w: 100 }], ['', 0, { gap: 20 }], ...filler(18)]);
    const r = reflow([chapter('Chapter One', 'The Gate'), page(filler(25)), chapter('Chapter Two', 'The Well'), page(filler(25))]);
    expect(r.chapters.map((c) => c.title)).toEqual(['Chapter One: The Gate', 'Chapter Two: The Well']);
  });
  it('does not take contents entries as chapters', () => {
    const contents = page([['Contents', 120, { h: 16, w: 60 }], ...['One', 'Two', 'Three', 'Four'].map((n, i) => [`Chapter ${n} ........ ${i * 9 + 3}`, 20, { w: 200 }] as L)]);
    const ch = (n: string) => page([[`Chapter ${n}`, 110, { gap: 70, h: 16, w: 80 }], ...filler(18)]);
    expect(reflow([contents, ch('One'), ch('Two')]).chapters.map((c) => c.title)).toEqual(['Opening pages', 'Chapter One', 'Chapter Two']);
  });
  it('reads text stored one letter at a time', () => {
    const letters = [...'The old gate'].map((s, i) => ({ s, x: 60 + i * 6, y: 80, w: s === ' ' ? 0 : 6, h: 11 })).filter((i) => i.s !== ' ');
    expect(reflow([{ w: 420, h: 595, items: letters }]).blocks[0].t).toBe('The old gate');
  });
  it('survives an empty book', () => {
    expect(reflow([{ w: 420, h: 595, items: [] }]).chapters).toHaveLength(1);
  });
});

describe('headings', () => {
  it.each(['Chapter 1', 'CHAPTER XII', 'Prologue', 'Epilogue', 'One', 'Twenty-One', 'Part Two', '14', 'IV'])('accepts %s', (t) => expect(headingKind(t)).not.toBeNull());
  it.each(['Part of me wanted to go.', 'Chapter one was the hardest to write.', 'One of them laughed', 'I went home', 'Prologue to the war, he said, was long.'])('rejects %s', (t) => expect(headingKind(t)).toBeNull());
  it('reads roman numerals', () => expect(['IV', 'IX', 'XL', 'xii'].map(romanValue)).toEqual([4, 9, 40, 12]));
});

describe('titles', () => {
  it('prefers real metadata and ignores junk', () => {
    expect(guessTitle({ Title: 'Emma', Author: 'Jane Austen' }, 'x.pdf')).toEqual({ title: 'Emma', author: 'Jane Austen' });
    expect(guessTitle({ Title: 'Microsoft Word - draft.doc', Author: 'User' }, 'Emma - Jane Austen.pdf')).toEqual({ title: 'Emma', author: 'Jane Austen' });
    expect(guessTitle({}, 'the_long_road.pdf').title).toBe('the long road');
  });
  it('reads the author from the title page', () => {
    expect(authorFromText(['EMMA', 'JANE AUSTEN'], 'Emma')).toBe('Jane Austen');
    expect(authorFromText(['Emma', 'A Novel', 'by Jane Austen'], 'Emma')).toBe('Jane Austen');
    expect(authorFromText(['Emma', 'For my father'], 'Emma')).toBe('');
  });
});

describe('speech', () => {
  const p = (t: string): Block => ({ k: 'p', t, pg: 0 });
  it('covers the whole paragraph in order', () => {
    const t = '“Go!” he said. Mr. Finch, who was old, did not move. ' + 'It went on and on, '.repeat(30) + 'and then it stopped.';
    const c = chunkBlock(p(t));
    expect(c[0].a).toBe(0);
    expect(c.at(-1)!.z).toBe(t.length);
    c.slice(1).forEach((x, i) => expect(x.a).toBe(c[i].z));
    expect(Math.max(...c.map((x) => x.z - x.a))).toBeLessThanOrEqual(260);
    expect(c.some((x) => x.say.startsWith('Mr. Finch'))).toBe(true);
    expect(c[0].say).toBe('“Go!” he said.');
  });
  it('speaks chapter numbers', () => {
    expect(sayHeading('CHAPTER IV: The Storm')).toBe('Chapter 4. The Storm.');
    expect(sayHeading('XII')).toBe('12.');
  });
  it('skips text with nothing to say', () => expect(chunkBlock(p('***'))).toEqual([]));
});

describe('audio', () => {
  const rate = 24000;
  const voice = Float32Array.from({ length: rate }, (_, i) => (i < 4800 || i > 19200 ? 0 : Math.sin(i / 12) * 0.25 * Math.sin(i / 900) ** 2));
  it('accepts speech-like sound and rejects noise, silence and clicks', () => {
    expect(audioLooksBroken(voice)).toBe(false);
    expect(audioLooksBroken(Float32Array.from({ length: rate }, (_, i) => Math.sin(i * i) * 0.3))).toBe(true);
    expect(audioLooksBroken(new Float32Array(rate))).toBe(true);
    expect(audioLooksBroken(voice.map((x) => x * 0.03))).toBe(true);
    const clicks = new Float32Array(rate);
    for (let i = 0; i < rate; i += 6000) clicks[i] = 1;
    expect(audioLooksBroken(clicks)).toBe(true);
    expect(audioLooksBroken(new Float32Array(rate).fill(NaN))).toBe(true);
  });
  it('trims silence and writes a valid WAV', () => {
    const t = trimSilence(voice, rate, 0.2);
    expect(t.length).toBeLessThan(voice.length);
    const w = new DataView(toWav(t, rate));
    expect(w.byteLength).toBe(44 + t.length * 2);
    expect(w.getUint32(24, true)).toBe(rate);
  });
});

describe('small parts', () => {
  it('finds blocks by offset, skipping empty scene breaks', () => {
    const t = new BookText([{ k: 'p', t: 'abc', pg: 0 }, { k: 's', t: '', pg: 0 }, { k: 'p', t: 'defg', pg: 0 }]);
    expect([0, 2, 3, 6].map((o) => t.blockAt(o))).toEqual([0, 0, 2, 2]);
    expect(t.slice(1, 5)).toBe('bc de');
  });
  it('tries sensible word forms', () => {
    expect(candidates('hurried')).toContain('hurry');
    expect(candidates('running')).toContain('run');
    expect(candidates('Wolves')[0]).toBe('wolf');
    expect(candidates('Traveller’s')[0]).toBe('traveller');
  });
  it('curl is flat at 0 and folds along the page middle at a half', () => {
    expect(curl(400, 800, 0.5, 0).stay).toContain('200.0px');
    expect(curl(400, 800, 0, 0).stay).toContain('400.0px 800.0px');
  });
});
