// Splits chapters into pages by measuring real rendered text, then breaking between lines.
import { buildBlock, locate, type Spot } from './dom.ts';
import type { Chapter } from '../lib/types.ts';
import type { BookText } from './text.ts';

export interface Geometry {
  width: number;
  height: number;
  lineHeight: number;
  font: string;
  size: number;
  justify: boolean;
  /** Everything that affects where lines break. */
  key: string;
}

export interface PageRef {
  chapter: number;
  /** Page within the chapter. */
  index: number;
}

const BATCH = 40;

export class Layout {
  /** First and one-past-last block of each chapter. */
  readonly bounds: [number, number][];
  readonly pages: (Spot[] | null)[];
  private charsPerPage = 900;

  constructor(
    readonly text: BookText,
    readonly chapters: Chapter[],
    readonly geo: Geometry,
    private host: HTMLElement,
    cached?: number[][] | null,
  ) {
    const first = chapters.map((c, i) => (i === 0 ? 0 : this.chapterBlock(c.at)));
    this.bounds = first.map((b, i) => [b, first[i + 1] ?? text.blocks.length]);
    this.pages = chapters.map((_, i) => {
      const flat = cached?.[i];
      if (!flat?.length) return null;
      const out: Spot[] = [];
      for (let k = 0; k < flat.length; k += 2) out.push({ b: flat[k], c: flat[k + 1] });
      return out;
    });
  }

  private chapterBlock(at: number) {
    // Offsets are shared by empty scene-break blocks; chapters begin at the last block with that offset.
    return this.text.blockAt(at);
  }

  isChapterStart = (b: number) => this.bounds.some(([s]) => s === b);
  get complete() {
    return this.pages.every(Boolean);
  }
  serialise(): number[][] {
    return this.pages.map((p) => (p ?? []).flatMap((s) => [s.b, s.c]));
  }

  chapterAt(offset: number): number {
    let i = this.chapters.length - 1;
    while (i > 0 && this.text.starts[this.bounds[i][0]] > offset) i--;
    return i;
  }
  ensure(chapter: number): Spot[] {
    if (!this.pages[chapter]) for (const _ of this.run(chapter));
    return this.pages[chapter]!;
  }
  find(offset: number): PageRef {
    const chapter = this.chapterAt(offset);
    const pages = this.ensure(chapter);
    let index = pages.length - 1;
    while (index > 0 && this.offset(pages[index]) > offset) index--;
    return { chapter, index };
  }
  offset(s: Spot): number {
    return this.text.starts[s.b] + s.c;
  }
  start(p: PageRef): Spot {
    return this.ensure(p.chapter)[p.index];
  }
  end(p: PageRef): Spot {
    return this.ensure(p.chapter)[p.index + 1] ?? { b: this.bounds[p.chapter][1], c: 0 };
  }
  next(p: PageRef): PageRef | null {
    if (p.index + 1 < this.ensure(p.chapter).length) return { chapter: p.chapter, index: p.index + 1 };
    return p.chapter + 1 < this.chapters.length ? { chapter: p.chapter + 1, index: 0 } : null;
  }
  prev(p: PageRef): PageRef | null {
    if (p.index > 0) return { chapter: p.chapter, index: p.index - 1 };
    return p.chapter > 0 ? { chapter: p.chapter - 1, index: this.ensure(p.chapter - 1).length - 1 } : null;
  }

  private chapterLength(i: number) {
    return this.text.starts[this.bounds[i][1]] - this.text.starts[this.bounds[i][0]];
  }
  /** Page number and total. Chapters not yet measured are estimated from their length. */
  numbers(p: PageRef): { page: number; total: number; exact: boolean } {
    let page = p.index + 1;
    let total = 0;
    let exact = true;
    this.pages.forEach((ps, i) => {
      const n = ps ? ps.length : Math.max(1, Math.ceil(this.chapterLength(i) / this.charsPerPage));
      if (!ps) exact = false;
      if (i < p.chapter) page += n;
      total += n;
    });
    return { page, total, exact };
  }
  /** Finds a page by its number in the whole book. */
  byNumber(n: number): PageRef {
    let left = Math.max(1, n);
    for (let i = 0; i < this.chapters.length; i++) {
      const count = this.pages[i]?.length ?? Math.max(1, Math.ceil(this.chapterLength(i) / this.charsPerPage));
      if (left <= count || i === this.chapters.length - 1) return { chapter: i, index: Math.min(left, this.ensure(i).length) - 1 };
      left -= count;
    }
    return { chapter: 0, index: 0 };
  }

  /** Lays out one chapter, yielding between batches so long books never block the screen. */
  *run(chapter: number): Generator<void> {
    const { height: H, lineHeight: lh } = this.geo;
    const [first, last] = this.bounds[chapter];
    const pages: Spot[] = [{ b: first, c: 0 }];
    let y = 0;
    /** A heading placed on this page that must not be left alone at the bottom. */
    let heading: number | null = null;
    const breakAt = (s: Spot) => {
      pages.push(s);
      y = 0;
      heading = null;
    };

    for (let from = first; from < last; from += BATCH) {
      if (from > first) yield;
      const to = Math.min(last, from + BATCH);
      const els: HTMLElement[] = [];
      for (let b = from; b < to; b++) els.push(buildBlock(this.text, b, 0, Infinity, b === first));
      this.host.replaceChildren(...els);
      const tops = els.map((e) => e.offsetTop);
      const heights = els.map((e, i) => (i + 1 < els.length ? tops[i + 1] : this.host.scrollHeight) - tops[i]);

      for (let i = 0; i < els.length; i++) {
        const b = from + i;
        const block = this.text.blocks[b];
        const h = heights[i];
        const fits = y + h <= H + 1;
        if (block.k === 'h' || block.k === 's') {
          if (!fits && y > 0) breakAt({ b, c: 0 });
          if (block.k === 'h' && y > 0) heading ??= b;
          y += h;
          continue;
        }
        let lines = Math.max(1, Math.round(h / lh));
        let done = 0; // lines already placed
        while (y + (lines - done) * lh > H + 1) {
          let room = Math.floor((H - y + 1) / lh);
          const left = lines - done;
          if (left - room === 1) room--; // never leave a single last line for the next page
          const atTop = y === 0;
          if (room < 2 && !atTop) {
            // Too little space to start here. Take a heading along if it would be stranded.
            if (done === 0 && heading !== null) breakAt({ b: heading, c: 0 });
            else breakAt({ b, c: done === 0 ? 0 : this.lineStart(els[i], done, lh) });
            if (pages[pages.length - 1].b !== b) for (let k = pages[pages.length - 1].b; k < b; k++) y += heights[k - from] ?? lh * 2;
            continue;
          }
          room = Math.max(1, Math.min(room, left - 1));
          done += room;
          breakAt({ b, c: this.lineStart(els[i], done, lh) });
        }
        y += (lines - done) * lh;
        heading = null;
      }
    }
    // Drop duplicates that a stranded heading at a batch edge could create.
    this.pages[chapter] = pages.filter((s, i) => i === 0 || s.b > pages[i - 1].b || (s.b === pages[i - 1].b && s.c > pages[i - 1].c));
    this.host.replaceChildren();
    const chars = this.chapterLength(chapter);
    if (chars > 3000) this.charsPerPage = chars / this.pages[chapter]!.length;
  }

  /** Character index where the given line of a paragraph begins. */
  private lineStart(el: HTMLElement, line: number, lh: number): number {
    const text = el.textContent!;
    const limit = el.getBoundingClientRect().top + (line - 0.5) * lh;
    const range = document.createRange();
    const middle = (i: number): number => {
      for (let k = i; k < text.length; k++) {
        const s = locate(el, k)!;
        range.setStart(s.node, s.offset);
        range.setEnd(s.node, Math.min(s.offset + 1, s.node.length));
        const rects = range.getClientRects();
        const r = rects[rects.length - 1];
        if (r && r.height) return (r.top + r.bottom) / 2;
      }
      return Infinity;
    };
    let lo = 1;
    let hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (middle(mid) > limit) hi = mid;
      else lo = mid + 1;
    }
    while (text[lo] === ' ') lo++;
    return lo;
  }
}
