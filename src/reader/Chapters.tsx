import { useEffect, useRef, useState } from 'react';
import { uid } from '../lib/db.ts';
import type { Chapter } from '../lib/types.ts';
import { Button, Field, IconButton, Sheet } from '../ui/kit.tsx';
import { Check, Pen, Trash } from '../ui/icons.tsx';
import type { Layout, PageRef } from './layout.ts';

interface Props {
  chapters: Chapter[];
  current: number;
  layout: Layout;
  page: PageRef;
  onGo(offset: number): void;
  onChange(c: Chapter[]): void;
  onClose(): void;
}
export function ChaptersSheet({ chapters, current, layout, page, onGo, onChange, onClose }: Props) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const here = useRef<HTMLLIElement>(null);
  useEffect(() => {
    here.current?.scrollIntoView({ block: 'center' }); // returns a promise in newer Chrome, so it must not be returned here
  }, []);

  // A new chapter begins at the first paragraph that starts on this page.
  const start = layout.start(page);
  const end = layout.end(page);
  let block = start.c === 0 ? start.b : start.b + 1;
  const { text } = layout;
  while (block < end.b && text.blocks[block].k === 's') block++;
  if (block >= text.blocks.length || (block > start.b && block >= end.b && end.c === 0)) block = start.b;
  const at = text.starts[block];
  const taken = chapters.some((c) => c.at === at);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    onChange([...chapters, { id: uid(), title: name.trim() || 'New chapter', at }].sort((a, b) => a.at - b.at));
    setAdding(false);
    setName('');
  };
  return (
    <Sheet
      title="Chapters"
      onClose={onClose}
      tall={chapters.length > 7}
      action={
        <button type="button" className="flex min-h-12 items-center gap-1.5 px-3 font-semibold text-accent" onClick={() => setEditing(!editing)}>
          {editing ? <Check size={20} /> : <Pen size={20} />}
          {editing ? 'Done' : 'Edit'}
        </button>
      }
    >
      <ul>
        {chapters.map((c, i) => {
          const p = layout.numbers({ chapter: i, index: 0 });
          return (
            <li key={c.id} ref={i === current ? here : undefined} className="border-b border-line last:border-0">
              {editing ? (
                <div className="flex items-center gap-1 py-1.5">
                  <input
                    aria-label={`Name of chapter ${i + 1}`}
                    defaultValue={c.title}
                    onBlur={(e) => {
                      const title = e.target.value.trim();
                      if (title && title !== c.title) onChange(chapters.map((x) => (x.id === c.id ? { ...x, title } : x)));
                      else e.target.value = c.title;
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    className="min-h-12 min-w-0 grow rounded-xl border border-line bg-paper px-3 text-base"
                  />
                  <IconButton label={`Remove ${c.title}`} className="text-warn" disabled={i === 0} onClick={() => onChange(chapters.filter((x) => x.id !== c.id))}>
                    <Trash size={21} />
                  </IconButton>
                </div>
              ) : (
                <button
                  type="button"
                  aria-current={i === current ? 'true' : undefined}
                  onClick={() => onGo(i === 0 ? 0 : c.at)}
                  className={`-mx-3 flex min-h-13 w-[calc(100%+1.5rem)] items-center justify-between gap-4 rounded-lg px-3 py-2 text-left ${i === current ? 'bg-raise font-semibold text-accent' : ''}`}
                >
                  <span className="line-clamp-2">{c.title}</span>
                  <span className="shrink-0 text-[0.9rem] font-normal tabular-nums text-soft">{p.page}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {editing && (
        <div className="mt-4">
          {adding ? (
            <form onSubmit={add} className="grid gap-3">
              <Field label="Chapter name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
              <p className="line-clamp-2 text-[0.9rem] text-soft">Starts at “{text.blocks[block].t.slice(0, 90)}…”</p>
              <Button kind="main" type="submit">
                Add chapter
              </Button>
            </form>
          ) : (
            <Button className="w-full" disabled={taken} onClick={() => setAdding(true)}>
              {taken ? 'This page already starts a chapter' : 'Add a chapter on this page'}
            </Button>
          )}
          <p className="mt-3 text-[0.9rem] text-soft">Removing a chapter keeps its text and joins it to the one before.</p>
        </div>
      )}
    </Sheet>
  );
}
