import type { Block } from '../lib/types.ts';

/** A book's text with fast conversion between global offsets and blocks. */
export class BookText {
  readonly starts: Int32Array;
  readonly length: number;
  constructor(readonly blocks: Block[]) {
    this.starts = new Int32Array(blocks.length + 1);
    let at = 0;
    blocks.forEach((b, i) => ((this.starts[i] = at), (at += b.t.length)));
    this.starts[blocks.length] = this.length = at;
  }
  /** Index of the block containing a global offset. Skips empty blocks such as scene breaks. */
  blockAt(offset: number): number {
    let lo = 0;
    let hi = this.blocks.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return Math.max(0, lo);
  }
  slice(from: number, to: number): string {
    let out = '';
    for (let b = this.blockAt(from); b < this.blocks.length && this.starts[b] < to; b++) {
      const s = this.starts[b];
      const part = this.blocks[b].t.slice(Math.max(0, from - s), to - s);
      if (part) out += (out && !out.endsWith(' ') ? ' ' : '') + part;
    }
    return out;
  }
  wordsBetween(from: number, to: number): number {
    return Math.max(0, to - from) / 5.7;
  }
}
