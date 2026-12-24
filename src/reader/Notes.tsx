import { useState } from 'react';
import type { Bookmark, Chapter, Highlight } from '../lib/types.ts';
import { Trash } from '../ui/icons.tsx';
import { Button, Choice, IconButton, Sheet } from '../ui/kit.tsx';

interface Props {
  marks: Bookmark[];
  highlights: Highlight[];
  chapters: Chapter[];
  onGo(offset: number): void;
  onEdit(h: Highlight): void;
  onRemoveMark(m: Bookmark): void;
  onClose(): void;
}
export function NotesSheet({ marks, highlights, chapters, onGo, onEdit, onRemoveMark, onClose }: Props) {
  const [tab, setTab] = useState<'marks' | 'highlights'>(marks.length || !highlights.length ? 'marks' : 'highlights');
  const chapter = (at: number) => chapters.findLast((c) => c.at <= at)?.title;
  return (
    <Sheet title="Bookmarks and notes" onClose={onClose} tall={marks.length + highlights.length > 4}>
      <Choice
        label="Show"
        value={tab}
        onChange={(v) => setTab(v)}
        options={[
          { value: 'marks', label: 'Bookmarks' },
          { value: 'highlights', label: 'Highlights' },
        ]}
      />
      {tab === 'marks' ? (
        marks.length ? (
          <ul className="mt-2">
            {marks.map((m) => (
              <li key={m.id} className="flex items-center gap-1 border-b border-line last:border-0">
                <button type="button" className="min-h-14 min-w-0 grow py-3 text-left" onClick={() => onGo(m.at)}>
                  <span className="block truncate text-[0.9rem] text-soft">{chapter(m.at)}</span>
                  <span className="font-title line-clamp-2 leading-snug">{m.text}</span>
                </button>
                <IconButton label="Remove bookmark" className="text-soft" onClick={() => onRemoveMark(m)}>
                  <Trash size={21} />
                </IconButton>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-8 text-center text-soft">No bookmarks yet. Tap the ribbon at the top of a page to add one.</p>
        )
      ) : highlights.length ? (
        <ul className="mt-2">
          {highlights.map((h) => (
            <li key={h.id} className="border-b border-line py-3 last:border-0">
              <button type="button" className="w-full text-left" onClick={() => onGo(h.from)}>
                <span className="block truncate text-[0.9rem] text-soft">{chapter(h.from)}</span>
                <span className="font-title line-clamp-4 leading-snug">
                  <mark className="bg-[var(--mark)] text-ink">{h.text}</mark>
                </span>
              </button>
              <button type="button" className="mt-1 min-h-11 w-full whitespace-pre-wrap text-left text-[0.96rem]" onClick={() => onEdit(h)}>
                {h.note || <span className="font-semibold text-accent">Add a note</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-8 text-center text-soft">No highlights yet. Press and hold a word, then choose Highlight.</p>
      )}
    </Sheet>
  );
}

export function NoteSheet({ highlight, onSave, onRemove, onClose }: { highlight: Highlight; onSave(note: string): void; onRemove(): void; onClose(): void }) {
  const [note, setNote] = useState(highlight.note);
  return (
    <Sheet title="Note" onClose={onClose}>
      <p className="font-title mb-4 line-clamp-4 leading-snug">
        <mark className="bg-[var(--mark)] text-ink">{highlight.text}</mark>
      </p>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} aria-label="Your note" placeholder="Write a note" className="w-full rounded-xl border border-line bg-paper p-4 text-base placeholder:text-soft" />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button kind="danger" onClick={onRemove}>
          Remove highlight
        </Button>
        <Button kind="main" onClick={() => onSave(note.trim())}>
          Save note
        </Button>
      </div>
    </Sheet>
  );
}
