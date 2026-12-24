import { useEffect, useRef, useState } from 'react';
import { kvGet, kvSet } from '../lib/db.ts';
import type { Chapter, Settings } from '../lib/types.ts';
import { Layout, type Geometry } from './layout.ts';
import type { BookText } from './text.ts';

export const FONTS: Record<Settings['font'], { label: string; css: string }> = {
  literata: { label: 'Literata', css: "'Literata Variable', Georgia, serif" },
  source: { label: 'Source', css: "'Source Serif 4 Variable', Georgia, serif" },
  atkinson: { label: 'Atkinson', css: "'Atkinson Hyperlegible', system-ui, sans-serif" },
  system: { label: 'System', css: 'system-ui, Roboto, sans-serif' },
};
/** Widest comfortable line, in multiples of the text size. */
const MAX_LINE = 34;

export function pageGeometry(s: Settings, frame: { w: number; h: number }) {
  const lineHeight = Math.round(s.size * s.leading);
  const width = Math.floor(Math.min(frame.w - s.margin * 2, s.size * MAX_LINE));
  const height = Math.max(3, Math.floor(frame.h / lineHeight)) * lineHeight;
  return { width, height, lineHeight };
}

/**
 * Pages for the current screen and settings. The chapter being read is laid out at once;
 * the rest follow in short idle slices and are remembered for next time.
 */
export function usePagination(bookId: string, text: BookText | null, chapters: Chapter[], s: Settings, frame: { w: number; h: number } | null, host: React.RefObject<HTMLDivElement | null>, pos: number) {
  const [layout, setLayout] = useState<Layout | null>(null);
  const [, bump] = useState(0);
  const at = useRef(pos);
  at.current = pos;
  const marks = chapters.map((c) => c.at).join(',');

  useEffect(() => {
    if (!text || !frame || frame.w < 50 || frame.h < 50) return;
    let live = true;
    let timer = 0;
    (async () => {
      const g = pageGeometry(s, frame);
      const geo: Geometry = { ...g, font: FONTS[s.font].css, size: s.size, justify: s.justify, key: ['v1', g.width, g.height, g.lineHeight, s.font, s.size, s.justify, text.length, marks].join('|') };
      const family = FONTS[s.font].css.split(',')[0];
      await Promise.all([document.fonts.load(`${s.size}px ${family}`), document.fonts.load(`italic ${s.size}px ${family}`)]).catch(() => {});
      const cached = await kvGet<{ key: string; pages: number[][] }>('pages:' + bookId);
      if (!live) return;
      const el = host.current!;
      el.style.setProperty('--read-font', FONTS[s.font].css);
      el.style.setProperty('--read-size', s.size + 'px');
      el.style.setProperty('--read-lh', g.lineHeight + 'px');
      el.style.width = g.width + 'px';
      el.dataset.justify = s.justify ? '1' : '0';
      const next = new Layout(text, chapters, geo, el, cached?.key === geo.key ? cached.pages : null);
      next.find(at.current);
      setLayout(next);
      if (next.complete) return;

      // Nearest chapters first, so page turns across a chapter are always ready.
      const here = next.chapterAt(at.current);
      const order = chapters.map((_, i) => i).sort((a, b) => Math.abs(a - here) - Math.abs(b - here));
      let work: Generator<void> | null = null;
      const slice = () => {
        if (!live) return;
        const t0 = performance.now();
        while (performance.now() - t0 < 9) {
          if (!work) {
            const i = order.shift();
            if (i === undefined) {
              bump((n) => n + 1);
              kvSet('pages:' + bookId, { key: geo.key, pages: next.serialise() });
              return;
            }
            if (next.pages[i]) continue;
            work = next.run(i);
          }
          if (work.next().done) work = null;
        }
        timer = window.setTimeout(slice, 12);
      };
      timer = window.setTimeout(slice, 350);
    })();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [bookId, text, frame?.w, frame?.h, s.font, s.size, s.leading, s.margin, s.justify, marks]);

  return layout;
}
