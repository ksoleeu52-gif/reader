import { addBook, listBooks } from '../lib/db.ts';
import type { Book } from '../lib/types.ts';
import { authorFromText, extractPages, guessTitle, looksScanned, readOutline } from './extract.ts';
import { openPdf, renderPage } from './pdf.ts';
import type { Reflowed } from './reflow.ts';

export interface ImportProgress {
  fraction: number;
  label: string;
}

async function fingerprint(data: ArrayBuffer) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return [...h.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function explain(e: any): Error {
  if (e?.name === 'AbortError') return e;
  if (e?.name === 'PasswordException') return new Error('This PDF is locked with a password. Save an unlocked copy and add that.');
  if (e?.name === 'InvalidPDFException') return new Error('This file is damaged or is not a PDF.');
  if (e?.name === 'QuotaExceededError') return new Error('There is not enough free space on this device to add the book.');
  return new Error('This PDF could not be read. ' + (e?.message ?? ''));
}

/** Reads a PDF into the library. Resolves with the book, or the existing copy if it was added before. */
export async function importBook(file: File, report: (p: ImportProgress) => void, signal: AbortSignal): Promise<{ book: Book; existing: boolean }> {
  try {
    report({ fraction: 0.01, label: 'Opening' });
    const data = await file.arrayBuffer();
    const id = await fingerprint(data);
    const existing = (await listBooks()).find((b) => b.id === id);
    if (existing) return { book: existing, existing: true };
    const blob = new Blob([data], { type: 'application/pdf' }); // pdf.js takes ownership of the buffer
    const doc = await openPdf(data);
    try {
      signal.throwIfAborted();
      let cover: Blob | null = null;
      try {
        const canvas = await renderPage(doc, 1, 480);
        cover = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
      } catch {
        /* the library draws a plain cover instead */
      }
      const meta = (await doc.getMetadata().catch(() => null))?.info as any;
      const pages = await extractPages(doc, (n, total) => report({ fraction: 0.05 + 0.85 * (n / total), label: `Reading page ${n} of ${total}` }), signal);
      const outline = await readOutline(doc);
      signal.throwIfAborted();

      const now = Date.now();
      const base = { id, ...guessTitle(meta ?? {}, file.name), addedAt: now, openedAt: 0, pdfPages: doc.numPages, pos: 0, wpm: 230 };
      let book: Book;
      let blocks: Reflowed['blocks'] = [];
      if (looksScanned(pages)) {
        const chapters = outline.map((o, i) => ({ id: `c${i}`, title: o.title, at: o.page }));
        book = { ...base, scanned: true, length: doc.numPages, words: 0, chapters };
      } else {
        report({ fraction: 0.92, label: 'Setting the pages' });
        const worker = new Worker(new URL('./reflow.worker.ts', import.meta.url), { type: 'module' });
        const result = await new Promise<Reflowed>((ok, fail) => {
          worker.onmessage = (e) => (e.data.ok ? ok(e.data.ok) : fail(new Error(e.data.error)));
          worker.onerror = (e) => fail(new Error(e.message));
          worker.postMessage({ pages, outline, wordsUrl: new URL('./words.bin', document.baseURI).href });
        }).finally(() => worker.terminate());
        blocks = result.blocks;
        base.author ||= authorFromText(blocks.slice(0, 14).map((b) => b.t), base.title);
        book = { ...base, scanned: false, length: result.length, words: result.words, chapters: result.chapters };
      }
      signal.throwIfAborted();
      report({ fraction: 0.98, label: 'Saving' });
      await addBook(book, blocks, blob, cover);
      navigator.storage?.persist?.();
      return { book, existing: false };
    } finally {
      doc.loadingTask.destroy();
    }
  } catch (e) {
    throw explain(e);
  }
}
