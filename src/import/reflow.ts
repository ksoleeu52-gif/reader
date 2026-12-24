// Turns positioned PDF text into clean paragraphs, headings and scene breaks. Pure code: runs in a worker and in tests.
import { candidates } from '../lib/stem.ts';
import type { Block, Chapter } from '../lib/types.ts';

export interface RawItem {
  s: string;
  x: number;
  /** Baseline, measured down from the top of the page. */
  y: number;
  w: number;
  /** Font size. */
  h: number;
  it?: boolean;
  b?: boolean;
}
export interface RawPage {
  w: number;
  h: number;
  items: RawItem[];
}
export interface OutlineEntry {
  title: string;
  page: number;
  y?: number;
  depth: number;
}

interface Line {
  text: string;
  /** Italic flag per character of `text`. */
  ital: boolean[];
  x: number;
  right: number;
  y: number;
  size: number;
  bold: boolean;
  page: number;
  /** Set when a large opening initial was joined on, so the inset is not mistaken for an indent. */
  drop?: boolean;
  /** Length of the joined initial, until we know whether it is a word by itself ("I think"). */
  initial?: number;
}

const median = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);
function mode(values: number[], step: number, weight?: number[]): number {
  const n = new Map<number, number>();
  values.forEach((v, i) => {
    const k = Math.round(v / step);
    n.set(k, (n.get(k) ?? 0) + (weight?.[i] ?? 1));
  });
  let best = 0;
  let top = -1;
  for (const [k, c] of n) if (c > top) (top = c), (best = k);
  return best * step;
}

const LIGATURES: Record<string, string> = { ﬀ: 'ff', ﬁ: 'fi', ﬂ: 'fl', ﬃ: 'ffi', ﬄ: 'ffl', ﬅ: 'st', ﬆ: 'st' };
const clean = (s: string) =>
  s
    .replace(/[ﬀ-ﬆ]/g, (c) => LIGATURES[c] ?? c)
    .replace(/[\u00a0\u2000-\u200a\u202f\t]/g, ' ')
    .replace(/[\u200b\u200c\u2060\ufeff\u0000-\u0008]/g, '');

// ---------------------------------------------------------------- lines

function toLines(page: RawPage, pageNo: number): Line[] {
  const items = page.items.map((i) => ({ ...i, s: clean(i.s) })).filter((i) => i.s.trim() && i.h > 0);
  if (!items.length) return [];
  const body = mode(items.map((i) => i.h), 0.5, items.map((i) => i.s.length));

  // Large opening initials sit across two or three lines; set them aside and rejoin them below.
  const drops = items.filter((i) => i.h > body * 1.8 && /^["'“‘]?\p{Lu}$/u.test(i.s.trim()));
  const rest = items.filter((i) => !drops.includes(i));

  const rows: RawItem[][] = [];
  for (const it of [...rest].sort((a, b) => a.y - b.y || a.x - b.x)) {
    // Compare with recent rows so raised footnote marks and small caps stay on their line.
    const row = rows.slice(-3).find((r) => Math.abs(r[0].y - it.y) < Math.max(r[0].h, it.h) * 0.45);
    if (row) row.push(it);
    else rows.push([it]);
  }

  const lines = rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    let text = '';
    const ital: boolean[] = [];
    let end = row[0].x;
    for (const it of row) {
      const gap = it.x - end;
      if (text && gap > it.h * 0.14 && !text.endsWith(' ') && !it.s.startsWith(' ')) {
        text += ' ';
        ital.push(!!it.it && ital[ital.length - 1]);
      }
      text += it.s;
      for (let k = 0; k < it.s.length; k++) ital.push(!!it.it);
      end = Math.max(end, it.x + it.w);
    }
    const chars = row.reduce((n, i) => n + i.s.trim().length, 0);
    const line: Line = {
      text,
      ital,
      x: row[0].x,
      right: end,
      y: median(row.map((i) => i.y)),
      size: mode(row.map((i) => i.h), 0.25, row.map((i) => i.s.length)),
      bold: row.filter((i) => i.b).reduce((n, i) => n + i.s.trim().length, 0) > chars * 0.6,
      page: pageNo,
    };
    return tidy(line);
  });

  for (const d of drops) {
    const top = d.y - d.h * 0.95;
    const beside = lines.filter((l) => l.y > top && l.y <= d.y + body * 0.4 && l.x >= d.x + d.w * 0.5);
    if (!beside.length) {
      lines.push({ text: d.s.trim(), ital: [false], x: d.x, right: d.x + d.w, y: d.y, size: d.h, bold: !!d.b, page: pageNo });
      continue;
    }
    beside.forEach((l, i) => {
      if (i === 0) {
        const cap = d.s.trim();
        l.text = cap + l.text;
        l.ital = [...[...cap].map(() => false), ...l.ital];
        l.initial = cap.length;
      }
      l.x = d.x;
      l.drop = true;
    });
  }
  return lines.filter((l) => l.text).sort((a, b) => a.y - b.y);
}

// Accents that some PDFs store as a separate character before the letter.
const LOOSE: Record<string, string> = { '¨': '\u0308', '´': '\u0301', 'ˆ': '\u0302', '˜': '\u0303', '¸': '\u0327' };

/** Collapses spaces and joins loose accents while keeping the italic flags aligned. */
function tidy(l: Line): Line {
  let t = '';
  const it: boolean[] = [];
  for (let i = 0; i < l.text.length; i++) {
    const c = l.text[i];
    if (c === ' ' && (!t || t.endsWith(' '))) continue;
    const mark = /\p{M}/u.test(c) ? c : LOOSE[t.at(-1) ?? ''] && /\p{L}/u.test(c) ? LOOSE[t.at(-1)!] : '';
    if (mark && t) {
      const joined = ((mark === c ? t.at(-1)! : c) + mark).normalize('NFC');
      if (joined.length === 1) {
        t = t.slice(0, -1) + joined;
        continue;
      }
    }
    t += c;
    it.push(l.ital[i]);
  }
  if (t.endsWith(' ')) (t = t.slice(0, -1)), it.pop();
  return { ...l, text: t, ital: it };
}

/** Splits landscape scans of two facing pages into separate pages. */
function splitSpreads(pages: RawPage[]): { page: RawPage; no: number }[] {
  const out: { page: RawPage; no: number }[] = [];
  pages.forEach((p, no) => {
    const mid = p.w / 2;
    const text = p.items.filter((i) => i.s.trim());
    const crossing = text.filter((i) => i.x < mid - 4 && i.x + i.w > mid + 4).length;
    const left = text.filter((i) => i.x + i.w <= mid + 4).length;
    if (p.w > p.h * 1.15 && text.length > 20 && crossing < text.length * 0.04 && left > text.length * 0.2 && left < text.length * 0.8) {
      out.push({ no, page: { w: mid, h: p.h, items: text.filter((i) => i.x < mid) } });
      out.push({ no, page: { w: mid, h: p.h, items: text.filter((i) => i.x >= mid).map((i) => ({ ...i, x: i.x - mid })) } });
    } else out.push({ no, page: p });
  });
  return out;
}

// ---------------------------------------------------------------- headers and footers

const ROMAN = /^[ivxlcdm]+$/i;
export function romanValue(s: string): number {
  const v: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  let n = 0;
  const a = [...s.toLowerCase()].map((c) => v[c] ?? 0);
  a.forEach((x, i) => (n += x < (a[i + 1] ?? 0) ? -x : x));
  return n;
}
function pageNumber(text: string): number | null {
  const m = /^(?:page\s+)?[-–—~•|[(\s]*(\d{1,4}|[ivxlcdm]{1,7})[-–—~•|\])\s]*(?:(?:of|\/)\s*\d+)?$/i.exec(text.trim());
  if (!m) return null;
  return /^\d/.test(m[1]) ? +m[1] : ROMAN.test(m[1]) ? romanValue(m[1]) : null;
}
const furnitureKey = (t: string) =>
  t
    .toLowerCase()
    .replace(/\d+/g, '#')
    .replace(/(^|\s|\|)[ivxlcdm]{1,7}(?=$|\s|\|)/g, '$1#')
    .replace(/[^\p{L}#]+/gu, '');

function removeFurniture(pages: Line[][], heights: number[]): Line[][] {
  type Cand = { page: number; line: Line; key: string; top: boolean; rank: number };
  const cands: Cand[] = [];
  pages.forEach((lines, page) => {
    const h = heights[page];
    lines.forEach((line, i) => {
      const fromEnd = lines.length - 1 - i;
      if (i < 3 && line.y < h * 0.2) cands.push({ page, line, key: furnitureKey(line.text), top: true, rank: i });
      else if (fromEnd < 3 && line.y > h * 0.8) cands.push({ page, line, key: furnitureKey(line.text), top: false, rank: fromEnd });
    });
  });
  const drop = new Set<Line>();

  // The same words at the same height on several nearby pages.
  const groups = new Map<string, Cand[]>();
  for (const c of cands) {
    if (c.key.replace(/#/g, '').length < 2) continue;
    const k = (c.top ? 't' : 'b') + c.key;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(c);
  }
  for (const g of groups.values()) {
    for (const c of g) {
      const near = g.filter((o) => o.page !== c.page && Math.abs(o.page - c.page) <= 8 && Math.abs(o.line.y - c.line.y) < 4);
      if (near.length >= 2) drop.add(c.line);
    }
  }

  // Page numbers: a lone number whose distance from the PDF page index matches its neighbours.
  const nums = cands.map((c) => ({ c, n: pageNumber(c.line.text) })).filter((x) => x.n !== null) as { c: Cand; n: number }[];
  for (const x of nums) {
    const agree = nums.filter((o) => o.c.page !== x.c.page && Math.abs(o.c.page - x.c.page) <= 12 && Math.abs(o.n - o.c.page - (x.n - x.c.page)) <= 1);
    if (agree.length >= 2) drop.add(x.c.line);
  }

  // Headers that change every chapter: anything else sitting exactly in an established header or footer band.
  for (const top of [true, false]) {
    const ys = [...drop].filter((l) => cands.some((c) => c.line === l && c.top === top)).map((l) => l.y);
    if (ys.length < Math.max(3, pages.length * 0.25)) continue;
    const bandY = mode(ys, 2);
    const spacing = median(pages.flatMap((ls) => ls.slice(1).map((l, i) => l.y - ls[i].y)));
    for (const c of cands) {
      if (c.top !== top || c.rank > 0 || Math.abs(c.line.y - bandY) > 3 || drop.has(c.line)) continue;
      const ls = pages[c.page];
      const i = ls.indexOf(c.line);
      const next = ls[top ? i + 1 : i - 1];
      if (next && Math.abs(next.y - c.line.y) > spacing * 1.25) drop.add(c.line);
    }
  }
  return pages.map((ls) => ls.filter((l) => !drop.has(l)));
}

// ---------------------------------------------------------------- headings and breaks

const ONES = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen';
const TENS = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety';
const NUMBER_WORD = `(?:(?:${TENS})(?:[-\\s](?:one|two|three|four|five|six|seven|eight|nine))?|${ONES}|(?:one|a) hundred(?: and)?(?: [a-z-]+)?)`;
const ORDINAL = 'first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|last|final';
const CHAPTER = new RegExp(`^(?:chapter|chap\\.?|part|book|section|volume|act|letter|canto)\\s+(?:the\\s+)?(?:\\d{1,3}|[ivxlc]{1,8}|${NUMBER_WORD}|${ORDINAL})\\b[.:]?`, 'i');
const NAMED = /^(?:the\s+)?(?:prologue|epilogue|foreword|afterword|preface|introduction|interlude|intermission|coda|postscript|acknowledge?ments|about the author|author['’]s note|a note on the (?:text|type)|dedication|appendix)\b.{0,40}$/i;
const BARE = new RegExp(`^(?:\\d{1,3}|[ivxlc]{1,8}|${NUMBER_WORD})[.:]?$`, 'i');
const SCENE = /^(?:[*#~•·⁂❦❧☙◆◇♦✦✻–—_=+]\s*){1,9}$|^o0o$|^\*\*\*$/i;
const CONTENTS = /^(?:table of )?contents$/i;

export type HeadingKind = 'chapter' | 'named' | 'bare' | null;
export function headingKind(text: string): HeadingKind {
  const t = text.trim();
  if (t.length > 90) return null;
  if (CHAPTER.test(t)) {
    // "Part of me wanted…" is excluded by the pattern; "Chapter one was the hardest to write." is excluded here.
    const rest = t.replace(CHAPTER, '').trim();
    if (/^[a-z]/.test(rest) || (rest.length > 12 && /[.,;]$/.test(rest))) return null;
    return 'chapter';
  }
  if (NAMED.test(t) && !/[,;]$|\w\.$/.test(t) && t.split(/\s+/).length <= 7) return 'named';
  if (BARE.test(t) && (/^\d/.test(t) || t === t.toUpperCase() || /^\p{Lu}/u.test(t))) return 'bare';
  return null;
}

/** Decides whether a word split over two lines was printed with a hyphen of its own, as in "ill-suited". */
function keepsHyphen(a: string, b: string, isWord: (w: string) => boolean) {
  if (isWord(a + b) || (b.length < 3 && b !== 'be')) return false;
  return isWord(b) && (isWord(a) || /^(?:non|ex|semi|anti|mid|pre|co|half)$/.test(a));
}

const TERMINAL = /[.!?…:;—–][”’"')\]]*$/;

// ---------------------------------------------------------------- main

export interface Reflowed {
  blocks: Block[];
  chapters: Chapter[];
  words: number;
  length: number;
}

/** @param words English word list, used to repair words split over two lines. */
export function reflow(rawPages: RawPage[], outline: OutlineEntry[] = [], words: ReadonlySet<string> = new Set()): Reflowed {
  const split = splitSpreads(rawPages);
  const pages = removeFurniture(split.map((s) => toLines(s.page, s.no)), split.map((s) => s.page.h));

  const all = pages.flat();
  const size = mode(all.map((l) => l.size), 0.25, all.map((l) => l.text.length)) || 12;
  const bodyLines = all.filter((l) => Math.abs(l.size - size) < size * 0.08);
  const gaps: number[] = [];
  for (const ls of pages) for (let i = 1; i < ls.length; i++) if (Math.abs(ls[i].size - size) < 1 && Math.abs(ls[i - 1].size - size) < 1) gaps.push(ls[i].y - ls[i - 1].y);
  const spacing = mode(gaps.filter((g) => g > size * 0.8 && g < size * 3), 0.5) || size * 1.3;

  // Block-style books separate every paragraph with a gap; a scene break there needs a bigger one.
  const wide = gaps.filter((g) => g > spacing * 1.25 && g < spacing * 4);
  const paraGap = wide.length > gaps.length * 0.06 ? mode(wide, 0.5) : spacing;
  const sceneGap = Math.max(spacing * 1.8, paraGap * 1.45);

  // Facing pages often have different margins, so measure left and right edges page by page.
  const evenOdd = [0, 1].map((k) => {
    const ls = bodyLines.filter((l) => l.page % 2 === k && l.text.length > 25);
    return { left: mode(ls.map((l) => l.x), 1), right: mode(ls.map((l) => l.right), 2) };
  });
  const frame = pages.map((ls, i) => {
    const long = ls.filter((l) => l.text.length > 25 && Math.abs(l.size - size) < size * 0.08);
    const fallback = evenOdd[(ls[0]?.page ?? i) % 2];
    if (long.length < 6) return fallback.right ? fallback : { left: Math.min(...ls.map((l) => l.x), 72), right: Math.max(...ls.map((l) => l.right), 300) };
    const left = mode(long.map((l) => l.x), 1);
    const rights = long.map((l) => l.right).sort((a, b) => a - b);
    return { left, right: rights[Math.floor(rights.length * 0.9)] };
  });

  // Words seen whole, used to decide whether a line-end hyphen belongs to the word.
  const counts = new Map<string, number>();
  const hyphened = new Set<string>();
  let broken = false; // whether the line before ended in the middle of a word
  for (const l of all) {
    // Halves of a broken word are not words, so leave them out.
    let whole = l.text.toLowerCase();
    if (broken) whole = whole.replace(/^[\p{L}’']+/u, '');
    broken = /\p{L}[-\u00ad\u2010]$/u.test(whole);
    if (broken) whole = whole.replace(/[\p{L}’']+[-\u00ad\u2010]$/u, '');
    for (const w of whole.match(/[\p{L}’']+(?:-[\p{L}’']+)*/gu) ?? []) w.includes('-') ? hyphened.add(w) : counts.set(w, (counts.get(w) ?? 0) + 1);
  }

  const vocab = { has: (w: string) => counts.has(w) };
  const isWord = (w: string) => vocab.has(w) || candidates(w).some((c) => words.has(c));
  const seen = (w: string) => counts.get(w) ?? 0;
  for (const l of all) {
    if (!l.initial || !/^[“"‘]?[AIO]$/.test(l.text.slice(0, l.initial))) continue;
    const rest = /^[\p{L}’']+/u.exec(l.text.slice(l.initial))?.[0].toLowerCase();
    if (!rest || !vocab.has(rest) || seen(l.text[l.initial - 1].toLowerCase() + rest) > 1) continue;
    l.text = `${l.text.slice(0, l.initial)} ${l.text.slice(l.initial)}`;
    l.ital.splice(l.initial, 0, false);
  }

  // The usual first-line indent: how far a line sits in when the line above it starts at the margin.
  const insets: number[] = [];
  pages.forEach((ls, i) => {
    for (let k = 1; k < ls.length; k++) {
      const a = ls[k - 1].x - frame[i].left;
      const b = ls[k].x - frame[i].left;
      if (Math.abs(a) < size * 0.3 && b > size * 0.7 && b < size * 6 && !ls[k].drop) insets.push(b);
    }
  });
  const indent = insets.length > pages.length * 0.3 ? mode(insets, 1) : 0;

  const blocks: Block[] = [];
  const headingY = new Map<Block, number>();
  let cur: { text: string; ital: boolean[]; page: number; kind: 'p' | 'v' } | null = null;
  let afterBreak = true;
  let prev: Line | null = null;
  let prevPage = -1;

  const emit = (k: Block['k'], text: string, ital: boolean[], pg: number): Block => {
    const b: Block = { k, t: text, pg };
    const runs: [number, number][] = [];
    for (let i = 0; i < ital.length; i++) {
      if (!ital[i]) continue;
      let j = i;
      while (j < ital.length && ital[j]) j++;
      runs.push([i, j]);
      i = j;
    }
    if (runs.length) b.i = runs;
    if (k === 'p' && afterBreak) b.f = 1;
    afterBreak = k === 'h' || k === 's';
    blocks.push(b);
    return b;
  };
  const flush = () => {
    if (cur && cur.text.trim()) emit(cur.kind, cur.text, cur.ital, cur.page);
    cur = null;
  };
  const scene = (page: number) => {
    flush();
    const last = blocks[blocks.length - 1];
    if (last && last.k !== 's' && last.k !== 'h') emit('s', '', [], page);
  };
  const join = (l: Line) => {
    if (!cur) return;
    const tail = /([\p{L}’']+)[-\u00ad\u2010]$/u.exec(cur.text);
    const head = /^([\p{L}’']+)/u.exec(l.text);
    if (tail && head && !/[-–—]{2}$/.test(cur.text)) {
      const soft = cur.text.endsWith('\u00ad');
      const a = tail[1].toLowerCase();
      const b = head[1].toLowerCase();
      const before = /([\p{L}’']+-)[\p{L}’']+[-\u2010]$/u.test(cur.text); // "matter-of-" keeps its hyphens
      const keep = !soft && !vocab.has(a + b) && (hyphened.has(`${a}-${b}`) || before || /^\p{Lu}/u.test(head[1]) || keepsHyphen(a, b, isWord));
      if (!keep) {
        cur.text = cur.text.slice(0, -1);
        cur.ital.pop();
      }
    } else if (!/[—–]$|[-]{2}$/.test(cur.text) && !/^[—–]/.test(l.text)) {
      cur.text += ' ';
      cur.ital.push(cur.ital[cur.ital.length - 1] && l.ital[0]);
    } else if (/\s[—–]$/.test(cur.text)) {
      cur.text += ' ';
      cur.ital.push(false);
    }
    cur.text += l.text;
    cur.ital.push(...l.ital);
  };

  pages.forEach((lines, pi) => {
    if (!lines.length) return;
    const { left, right } = frame[pi];
    const width = Math.max(60, right - left);
    const pageH = split[pi].page.h;
    const isContents = lines.some((l) => CONTENTS.test(l.text)) || lines.filter((l) => headingKind(l.text) || /[.\s·…]{3,}\d{1,4}$/.test(l.text)).length >= 4;
    const centred = (l: Line) => {
      const a = l.x - left;
      const b = right - l.right;
      return a > width * 0.08 && b > width * 0.08 && Math.abs(a - b) < width * 0.12;
    };

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const first = i === 0;
      const gap = first ? 0 : l.y - lines[i - 1].y;
      const nextGap = i + 1 < lines.length ? lines[i + 1].y - l.y : pageH;
      const kind = headingKind(l.text);
      const big = l.size > size * 1.14;
      const caps = /\p{Lu}{2}/u.test(l.text) && l.text === l.text.toUpperCase();
      const opening = first && l.y > pageH * 0.14;
      const isolated = (first || gap > spacing * 1.45) && nextGap > spacing * 1.3;

      if (isContents) {
        // Keep a printed contents page readable but never treat its entries as chapters.
        flush();
        if (CONTENTS.test(l.text)) emit('h', l.text, l.ital, l.page);
        else emit('v', l.text.replace(/[.\s·…]{3,}(\d{1,4})$/, '  $1'), l.ital, l.page);
        afterBreak = true;
        prev = l;
        prevPage = pi;
        continue;
      }
      if (SCENE.test(l.text) && l.text.length < 24) {
        scene(l.page);
        prev = null;
        prevPage = pi;
        continue;
      }

      const strong = big || l.bold || caps || centred(l);
      const heading =
        l.text.length < 90 &&
        ((kind === 'chapter' && (strong || isolated || opening)) ||
          (kind === 'named' && (strong || isolated)) ||
          (kind === 'bare' && isolated && (strong || opening)) ||
          (big && l.size > size * 1.25 && !TERMINAL.test(l.text.replace(/\.$/, ''))) ||
          ((l.bold || caps) && isolated && centred(l) && l.text.length < 60));
      // A short centred line straight after a chapter heading is its subtitle.
      const above = blocks[blocks.length - 1];
      const subtitle = !cur && above?.k === 'h' && above.pg === l.page && !!headingKind(above.t) && centred(l) && l.text.length < 60 && !/[.,;”"]$/.test(l.text) && l.y - (headingY.get(above) ?? 0) < spacing * 4;
      if (heading || subtitle) {
        flush();
        const last = blocks[blocks.length - 1];
        // "Chapter 1" followed by its title, or a title set over two lines, is one heading.
        const lastY = last && headingY.get(last);
        if (last?.k === 'h' && last.pg === l.page && lastY !== undefined && l.y - lastY < Math.max(spacing * 4, l.size * 3.2)) {
          const sep = headingKind(last.t) && last.t.length < 24 && !/[:.]$/.test(last.t) ? ': ' : ' ';
          last.t += sep + l.text;
          headingY.set(last, l.y);
        } else {
          const b = emit('h', l.text, [], l.page);
          headingY.set(b, l.y);
        }
        prev = null;
        prevPage = pi;
        continue;
      }

      const inset = l.drop ? 0 : l.x - left;
      const prevInset = prev && !prev.drop && prevPage === pi ? prev.x - left : 0;
      const sameInset = Math.abs(inset - prevInset) <= size * 0.5;
      const prevFull = !!prev && prev.right > right - width * 0.06;
      const insetAt = (k: number) => (lines[k] ? Math.abs(lines[k].x - left - inset) <= size * 0.5 : false);
      // An indented line starts a paragraph unless it is inside a block of equally indented full lines (a quotation).
      const speech = !!prev && /^[“"‘]/.test(l.text) && TERMINAL.test(prev.text);
      const inQuote = sameInset && prevFull && !speech && (insetAt(i + 1) || insetAt(i - 2));
      const usual = indent > 0 && Math.abs(inset - indent) < size * 0.4;
      const indented = !l.drop && inset > size * 0.7 && inset < width * 0.45 && (sameInset ? usual && !inQuote : true);
      const verse = centred(l) && l.right - l.x < width * 0.75;

      // A blank space between body lines on the same page is a scene break.
      if (!first && prev && gap > sceneGap && !headingY.has(blocks[blocks.length - 1]) && cur && !verse) scene(l.page);

      let fresh = !cur;
      if (cur && prev) {
        const prevFrame = frame[prevPage] ?? frame[pi];
        const prevShort = prev.right < prevFrame.right - (prevFrame.right - prevFrame.left) * 0.12;
        if (verse !== (cur.kind === 'v') || verse) fresh = true;
        else if (indented) fresh = true;
        else if (!first && gap > Math.max(spacing * 1.3, paraGap * 0.85) && paraGap > spacing * 1.25) fresh = true;
        else if (prevShort && TERMINAL.test(prev.text)) fresh = true;
        else if (prevShort && /^[“"‘]/.test(l.text) && /[”"’]$/.test(prev.text)) fresh = true;
      }
      if (fresh) {
        flush();
        cur = { text: l.text, ital: [...l.ital], page: l.page, kind: verse ? 'v' : 'p' };
      } else join(l);
      prev = l;
      prevPage = pi;
    }
  });
  flush();
  while (blocks.length && blocks[blocks.length - 1].k === 's') blocks.pop();

  let length = 0;
  let wordCount = 0;
  const starts = blocks.map((b) => {
    const at = length;
    length += b.t.length;
    wordCount += b.t.match(/\S+/g)?.length ?? 0;
    return at;
  });
  return { blocks, chapters: findChapters(blocks, starts, outline, headingY), words: wordCount, length };
}

// ---------------------------------------------------------------- chapters

const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

function findChapters(blocks: Block[], starts: number[], outline: OutlineEntry[], headingY: Map<Block, number>): Chapter[] {
  const found: { title: string; at: number }[] = [];
  if (outline.length >= 2) {
    for (const o of outline) {
      const title = o.title.replace(/\s+/g, ' ').trim();
      if (!title) continue;
      const on = blocks.map((b, i) => ({ b, i })).filter((x) => x.b.pg === o.page);
      const key = squash(title);
      const match =
        on.find((x) => x.b.k === 'h' && (squash(x.b.t).includes(key) || key.includes(squash(x.b.t)))) ??
        on.filter((x) => x.b.k === 'h').sort((a, b) => Math.abs((headingY.get(a.b) ?? 0) - (o.y ?? 0)) - Math.abs((headingY.get(b.b) ?? 0) - (o.y ?? 0)))[0] ??
        on[0];
      const i = match?.i ?? blocks.findIndex((b) => b.pg >= o.page);
      if (i >= 0) found.push({ title, at: starts[i] });
    }
  }
  if (found.length < 2) {
    found.length = 0;
    const heads = blocks.map((b, i) => ({ b, i })).filter((x) => x.b.k === 'h' && !CONTENTS.test(x.b.t));
    const known = heads.filter((x) => headingKind(x.b.t.split(': ')[0]) || headingKind(x.b.t));
    // Without recognisable numbering, larger headings that recur through the book are taken as chapters.
    for (const { b, i } of known.length >= 2 ? known : heads) {
      const next = blocks[i + 1];
      if (next || known.length) found.push({ title: b.t, at: starts[i] });
    }
  }
  found.sort((a, b) => a.at - b.at);
  const out: Chapter[] = [];
  for (const f of found) {
    const last = out[out.length - 1];
    if (last && last.at === f.at) {
      if (!last.title.toLowerCase().includes(f.title.toLowerCase())) last.title = `${last.title}: ${f.title}`;
      continue;
    }
    out.push({ id: `c${out.length}`, title: f.title.slice(0, 120), at: f.at });
  }
  if (!out.length || out[0].at > 0) out.unshift({ id: 'start', title: out.length ? 'Opening pages' : 'Start', at: 0 });
  return out;
}
