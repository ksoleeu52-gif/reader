import { useDeferredValue, useMemo, useState } from 'react';
import type { Chapter } from '../lib/types.ts';
import { Search } from '../ui/icons.tsx';
import { Sheet } from '../ui/kit.tsx';
import type { Span } from './Reader.tsx';
import type { BookText } from './text.ts';

const LIMIT = 200;
/** Case, accents and quote styles do not matter. Every replacement keeps the length, so positions stay true. */
const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[\u00c0-\u024f]/g, (c) => c.normalize('NFD')[0]);

export function searchBook(text: BookText, query: string): Span[] {
  const q = fold(query.trim());
  if (q.length < 2) return [];
  const out: Span[] = [];
  for (let b = 0; b < text.blocks.length; b++) {
    const t = fold(text.blocks[b].t);
    for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) {
      out.push({ from: text.starts[b] + i, to: text.starts[b] + i + q.length });
      if (out.length > LIMIT) return out;
    }
  }
  return out;
}

export function SearchSheet({ text, chapters, onGo, onClose }: { text: BookText; chapters: Chapter[]; onGo(s: Span): void; onClose(): void }) {
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query);
  const hits = useMemo(() => searchBook(text, q), [text, q]);
  const more = hits.length > LIMIT;
  let last = '';
  return (
    <Sheet title="Search this book" onClose={onClose} tall>
      <label className="sticky top-0 flex min-h-12 items-center gap-2 rounded-xl border border-line bg-paper px-3 text-soft focus-within:border-accent">
        <Search size={20} />
        <input autoFocus type="search" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Word or phrase" aria-label="Word or phrase" className="min-w-0 grow bg-transparent text-base text-ink outline-none placeholder:text-soft" />
      </label>
      {q.trim().length >= 2 && (
        <p className="py-3 text-[0.9rem] text-soft" role="status">
          {hits.length === 0 ? `“${q.trim()}” is not in this book.` : more ? `Showing the first ${LIMIT} matches.` : `${hits.length} ${hits.length === 1 ? 'match' : 'matches'}`}
        </p>
      )}
      <ul>
        {hits.slice(0, LIMIT).map((h) => {
          const b = text.blockAt(h.from);
          const t = text.blocks[b].t;
          const a = h.from - text.starts[b];
          const z = h.to - text.starts[b];
          const cut = t.lastIndexOf(' ', Math.max(0, a - 45)) + 1;
          const after = t.length > z + 70 ? t.slice(z, Math.max(z, t.lastIndexOf(' ', z + 70))) : t.slice(z);
          const chapter = chapters.findLast((c) => c.at <= h.from)?.title ?? '';
          const head = chapter !== last;
          last = chapter;
          return (
            <li key={h.from}>
              {head && <h3 className="pb-1 pt-4 text-[0.9rem] font-semibold">{chapter}</h3>}
              <button type="button" onClick={() => onGo(h)} className="font-title min-h-12 w-full border-b border-line py-2.5 text-left text-[0.98rem] leading-snug">
                {cut > 0 && a > 45 && '…'}
                {t.slice(a > 45 ? cut : 0, a)}
                <mark className="rounded-sm bg-accent px-0.5 text-on">{t.slice(a, z)}</mark>
                {after}
                {z + after.length < t.length && '…'}
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
