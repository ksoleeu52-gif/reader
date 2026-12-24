import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import { openPdf, renderPage } from '../import/pdf.ts';
import { deleteMark, getFile, getMarks, putMark, uid, updateBook } from '../lib/db.ts';
import { useBackToClose } from '../lib/overlays.ts';
import { useSettings } from '../lib/settings.ts';
import type { Book, Bookmark } from '../lib/types.ts';
import { Back, List, Pen, Ribbon } from '../ui/icons.tsx';
import { IconButton, Sheet, Slider } from '../ui/kit.tsx';
import { NotesSheet } from './Notes.tsx';
import { PageTurner, type TurnerHandle } from './PageTurner.tsx';
import { Tab } from './Reader.tsx';
import { useWakeLock } from './useWakeLock.ts';

function PagePicture({ doc, n }: { doc: PDFDocumentProxy; n: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    // Twice the screen width keeps the print sharp when pinched larger.
    renderPage(doc, n + 1, Math.min(2200, innerWidth * Math.min(3, devicePixelRatio) * 1.3), ref.current!).catch(() => {});
  }, [doc, n]);
  return (
    <div className="grid h-full place-items-center">
      <canvas ref={ref} aria-label={`Page ${n + 1}`} className="max-h-dvh max-w-full [[data-theme=dark]_&]:brightness-[.8]" />
    </div>
  );
}

/** Shows the original pages of a PDF that has no text in it. */
export function ScannedReader({ book, onClose }: { book: Book; onClose(): void }) {
  const { turn } = useSettings();
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(Math.min(book.pos, book.length - 1));
  const [controls, setControls] = useState(book.pos === 0);
  const [panel, setPanel] = useState<'chapters' | 'notes' | null>(null);
  const [marks, setMarks] = useState<Bookmark[]>([]);
  const [slide, setSlide] = useState<number | null>(null);
  const [error, setError] = useState('');
  const turner = useRef<TurnerHandle>(null);
  useWakeLock();
  useBackToClose(controls && !panel, () => setControls(false));

  useEffect(() => {
    let d: PDFDocumentProxy | null = null;
    getFile(book.id)
      .then((f) => f!.arrayBuffer())
      .then(openPdf)
      .then((x) => setDoc((d = x)))
      .catch(() => setError('The original file could not be opened.'));
    getMarks(book.id).then(setMarks);
    return () => void d?.loadingTask.destroy();
  }, [book.id]);
  const go = (n: number) => {
    setPage(n);
    updateBook(book.id, { pos: n, openedAt: Date.now(), finished: n === book.length - 1 });
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (panel) return;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) turner.current?.turn(1);
      if (['ArrowLeft', 'PageUp'].includes(e.key)) turner.current?.turn(-1);
      if (e.key === 'Escape') setControls((c) => !c);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [panel]);

  const here = marks.find((m) => m.at === page);
  const slot = (n: number) => (doc && n >= 0 && n < book.length ? { key: 'p' + n, node: <PagePicture doc={doc} n={n} /> } : null);
  const cur = slot(page);
  return (
    <div className="fixed inset-0 overflow-hidden bg-paper" data-ready={cur ? '1' : undefined}>
      {cur ? (
        <PageTurner
          ref={turner}
          zoomable
          prev={slot(page - 1)}
          cur={cur}
          next={slot(page + 1)}
          mode={turn}
          onTurn={(d) => go(page + d)}
          onDragStart={() => setControls(false)}
          onTap={(_x, _y, zone) => {
            if (zone === 'middle') return setControls(!controls);
            setControls(false);
            turner.current?.turn(zone === 'right' ? 1 : -1);
          }}
        />
      ) : (
        <p className="grid h-full place-items-center text-soft">{error || 'Opening…'}</p>
      )}
      <header className="bar absolute inset-x-0 top-0 z-20 border-b border-line bg-paper pt-[env(safe-area-inset-top)]" data-hide={controls ? undefined : 'top'}>
        <div className="mx-auto flex h-14 max-w-3xl items-center px-1">
          <IconButton label="Back to library" onClick={onClose}>
            <Back />
          </IconButton>
          <h1 className="font-title grow truncate px-1 text-center text-lg">{book.title}</h1>
          <IconButton
            label={here ? 'Remove bookmark' : 'Bookmark this page'}
            aria-pressed={!!here}
            onClick={async () => {
              if (here) {
                await deleteMark(here.id);
                return setMarks(marks.filter((m) => m !== here));
              }
              const m = { id: uid(), bookId: book.id, at: page, text: `Page ${page + 1}`, createdAt: Date.now() };
              await putMark(m);
              setMarks([...marks, m].sort((a, b) => a.at - b.at));
            }}
          >
            <Ribbon on={!!here} />
          </IconButton>
        </div>
      </header>
      <nav className="bar absolute inset-x-0 bottom-0 z-20 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]" data-hide={controls ? undefined : 'bottom'} aria-label="Reading controls">
        <div className="mx-auto max-w-3xl px-6 pt-3">
          <p className="mb-2 text-[0.94rem] text-soft">This PDF is a scan with no text in it, so the original pages are shown. Pinch to zoom. Text settings, search and listening need a PDF with text.</p>
          <p className="text-right text-[0.9rem] tabular-nums text-soft">
            {(slide ?? page) + 1} of {book.length}  ·  {Math.round((((slide ?? page) + 1) / book.length) * 100)}%
          </p>
          <Slider
            label="Page"
            value={(slide ?? page) + 1}
            min={1}
            max={book.length}
            step={1}
            onChange={(n) => setSlide(n - 1)}
            onDone={(n) => {
              setSlide(null);
              go(n - 1);
            }}
          />
          <div className="grid grid-cols-2 pb-1">
            <Tab icon={<List />} label="Chapters" onClick={() => setPanel('chapters')} />
            <Tab icon={<Pen />} label="Bookmarks" onClick={() => setPanel('notes')} />
          </div>
        </div>
      </nav>
      {panel === 'chapters' && (
        <Sheet title="Chapters" onClose={() => setPanel(null)}>
          {book.chapters.length ? (
            book.chapters.map((c) => (
              <button
                key={c.id}
                type="button"
                className="flex min-h-13 w-full items-center justify-between border-b border-line text-left"
                onClick={() => {
                  go(c.at);
                  setPanel(null);
                }}
              >
                {c.title} <span className="text-soft">{c.at + 1}</span>
              </button>
            ))
          ) : (
            <p className="py-6 text-center text-soft">This scan has no chapter list. Use bookmarks to mark your own places.</p>
          )}
        </Sheet>
      )}
      {panel === 'notes' && (
        <NotesSheet
          marks={marks}
          highlights={[]}
          chapters={[]}
          onEdit={() => {}}
          onGo={(n) => {
            go(n);
            setPanel(null);
          }}
          onRemoveMark={async (m) => {
            await deleteMark(m.id);
            setMarks(marks.filter((x) => x !== m));
          }}
          onClose={() => setPanel(null)}
        />
      )}
    </div>
  );
}
