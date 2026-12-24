import { useCallback, useEffect, useRef, useState } from 'react';
import { importBook, type ImportProgress } from './import/importBook.ts';
import { getBook, listBooks, updateBook } from './lib/db.ts';
import { useBackToClose } from './lib/overlays.ts';
import type { Book } from './lib/types.ts';
import { Library } from './library/Library.tsx';
import { Reader } from './reader/Reader.tsx';
import { ScannedReader } from './reader/ScannedReader.tsx';
import { Guard } from './ui/Guard.tsx';
import { toast, Toasts } from './ui/kit.tsx';

export interface Job extends ImportProgress {
  id: number;
  name: string;
  error?: string;
  cancel(): void;
}

export function App() {
  const [books, setBooks] = useState<Book[] | null>(null);
  const [open, setOpen] = useState<Book | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const nextJob = useRef(1);
  const line = useRef(Promise.resolve());

  const refresh = useCallback(async () => setBooks(await listBooks()), []);
  const openBook = useCallback(async (id: string) => {
    const book = await getBook(id);
    if (!book) return;
    await updateBook(id, { openedAt: Date.now() });
    try {
      sessionStorage.setItem('reader-open', id);
    } catch {
      /* private mode */
    }
    toast(null);
    setOpen(book);
  }, []);
  const closeBook = useCallback(() => {
    sessionStorage.removeItem('reader-open');
    setOpen(null);
    refresh();
  }, [refresh]);
  useBackToClose(!!open, closeBook);

  useEffect(() => {
    refresh();
    const last = sessionStorage.getItem('reader-open'); // return to the book after a reload
    if (last) openBook(last);
  }, []);

  const add = useCallback(
    (files: Iterable<File>) => {
      const all = [...files];
      const pdfs = all.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
      if (all.length && !pdfs.length) toast({ text: 'Only PDF files can be added.' });
      for (const file of pdfs) {
        const id = nextJob.current++;
        const stop = new AbortController();
        const patch = (p: Partial<Job>) => setJobs((j) => j.map((x) => (x.id === id ? { ...x, ...p } : x)));
        const drop = () => setJobs((j) => j.filter((x) => x.id !== id));
        setJobs((j) => [...j, { id, name: file.name.replace(/\.pdf$/i, ''), fraction: 0, label: 'Waiting', cancel: () => (stop.abort(), drop()) }]);
        // One at a time keeps memory use low on a phone.
        line.current = line.current.then(async () => {
          if (stop.signal.aborted) return;
          try {
            const { book, existing } = await importBook(file, patch, stop.signal);
            drop();
            await refresh();
            toast({ text: existing ? `“${book.title}” is already in your library.` : `Added “${book.title}”.`, action: { label: 'Read', run: () => openBook(book.id) } });
          } catch (e) {
            if (!stop.signal.aborted) patch({ error: (e as Error).message });
          }
        });
      }
    },
    [refresh, openBook],
  );

  return (
    <>
      {open ? (
        <Guard key={open.id} onLeave={closeBook}>
          {open.scanned ? <ScannedReader book={open} onClose={closeBook} /> : <Reader book={open} onClose={closeBook} />}
        </Guard>
      ) : (
        <Library books={books} jobs={jobs} onAdd={add} onOpen={openBook} onChange={refresh} />
      )}
      <Toasts />
    </>
  );
}
