// Builds the DOM for a stretch of the book. Measuring and display share this code, so pages always match.
import { headingKind } from '../import/reflow.ts';
import type { BookText } from './text.ts';

/** A position as block index and character within it. */
export interface Spot {
  b: number;
  c: number;
}

function fill(el: HTMLElement, text: string, italics: [number, number][] | undefined, from: number, to: number) {
  let at = from;
  for (const [a, z] of italics ?? []) {
    if (z <= from || a >= to) continue;
    const s = Math.max(a, from);
    const e = Math.min(z, to);
    if (s > at) el.append(text.slice(at, s));
    const i = document.createElement('i');
    i.textContent = text.slice(s, e);
    el.append(i);
    at = e;
  }
  if (at < to) el.append(text.slice(at, to));
}

export function buildBlock(text: BookText, b: number, from = 0, to = Infinity, chapterStart = false): HTMLElement {
  const block = text.blocks[b];
  const end = Math.min(to, block.t.length);
  const el = document.createElement(block.k === 'h' ? 'h2' : block.k === 's' ? 'div' : 'p');
  el.dataset.b = String(b);
  el.dataset.c = String(from);
  el.className = `b-${block.k}`;
  if (block.k === 's') {
    el.setAttribute('role', 'separator');
    return el;
  }
  if (block.k === 'h') {
    if (chapterStart) el.classList.add('b-open');
    // "Chapter 4: The Storm" is set as a small number line above its title.
    const colon = block.t.indexOf(': ');
    if (colon > 0 && colon < 40 && headingKind(block.t.slice(0, colon)) && from === 0) {
      const num = document.createElement('span');
      num.className = 'b-num';
      num.append(block.t.slice(0, colon));
      const sep = document.createElement('span');
      sep.className = 'b-sep';
      sep.append(': ');
      el.append(num, sep, block.t.slice(colon + 2));
    } else el.append(block.t.slice(from, end));
    return el;
  }
  if (from > 0) el.classList.add('b-cont');
  else if (block.f) el.classList.add('b-first');
  fill(el, block.t, block.i, from, end);
  if (end < block.t.length) {
    el.classList.add('b-cut');
    // The browser hyphenated a word exactly where the page ends.
    if (/\p{L}/u.test(block.t[end - 1] ?? '') && /\p{L}/u.test(block.t[end] ?? '')) el.classList.add('b-hyphen');
  }
  return el;
}

export function buildPage(text: BookText, from: Spot, to: Spot, isChapterStart: (b: number) => boolean): DocumentFragment {
  const f = document.createDocumentFragment();
  for (let b = from.b; b <= to.b && b < text.blocks.length; b++) {
    const a = b === from.b ? from.c : 0;
    const z = b === to.b ? to.c : Infinity;
    if (b === to.b && z === 0) break;
    f.append(buildBlock(text, b, a, z, isChapterStart(b)));
  }
  return f;
}

/** Finds the text node and offset for a character index inside an element. */
export function locate(el: Node, index: number): { node: Text; offset: number } | null {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = index;
  let last: Text | null = null;
  for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
    if (left < n.length || (left === n.length && !n.nextSibling && !n.parentElement?.nextSibling)) return { node: n, offset: left };
    left -= n.length;
    last = n;
  }
  return last ? { node: last, offset: last.length } : null;
}

/** DOM range on a page for global offsets [from, to), clipped to what the page shows. */
export function rangesFor(page: HTMLElement, text: BookText, from: number, to: number): Range[] {
  const out: Range[] = [];
  for (const el of page.querySelectorAll<HTMLElement>('[data-b]')) {
    const start = text.starts[+el.dataset.b!] + +el.dataset.c!;
    const len = el.textContent!.length;
    const a = Math.max(0, from - start);
    const z = Math.min(len, to - start);
    if (a >= z) continue;
    const s = locate(el, a);
    const e = locate(el, z);
    if (!s || !e) continue;
    const r = document.createRange();
    r.setStart(s.node, s.offset);
    r.setEnd(e.node, e.offset);
    out.push(r);
  }
  return out;
}

/** Global text offset under a point, or null when the point is not on text. */
export function offsetAt(page: HTMLElement, text: BookText, x: number, y: number): number | null {
  const doc = document as any;
  let node: Node | null = null;
  let offset = 0;
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y);
    if (p) (node = p.offsetNode), (offset = p.offset);
  } else if (doc.caretRangeFromPoint) {
    const r = doc.caretRangeFromPoint(x, y);
    if (r) (node = r.startContainer), (offset = r.startOffset);
  }
  if (!node || !page.contains(node) || node.nodeType !== Node.TEXT_NODE) return null;
  const el = node.parentElement!.closest<HTMLElement>('[data-b]');
  if (!el) return null;
  const box = el.getBoundingClientRect();
  if (y < box.top - 6 || y > box.bottom + 6) return null;
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let before = 0;
  for (let n = w.nextNode(); n && n !== node; n = w.nextNode()) before += (n as Text).length;
  return text.starts[+el.dataset.b!] + +el.dataset.c! + before + offset;
}
