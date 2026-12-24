import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Block, Book, Bookmark, Highlight } from './types.ts';

interface Schema extends DBSchema {
  books: { key: string; value: Book };
  content: { key: string; value: { id: string; blocks: Block[] } };
  files: { key: string; value: { id: string; file: Blob } };
  covers: { key: string; value: { id: string; image: Blob } };
  bookmarks: { key: string; value: Bookmark; indexes: { book: string } };
  highlights: { key: string; value: Highlight; indexes: { book: string } };
  kv: { key: string; value: unknown };
  dict: { key: string; value: unknown };
}

let opening: Promise<IDBPDatabase<Schema>> | null = null;
export const db = () =>
  (opening ??= openDB<Schema>('reader', 1, {
    upgrade(d) {
      for (const s of ['books', 'content', 'files', 'covers'] as const) d.createObjectStore(s, { keyPath: 'id' });
      for (const s of ['bookmarks', 'highlights'] as const) d.createObjectStore(s, { keyPath: 'id' }).createIndex('book', 'bookId');
      d.createObjectStore('kv');
      d.createObjectStore('dict');
    },
  }));

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const listBooks = async () => (await db()).getAll('books');
export const getBook = async (id: string) => (await db()).get('books', id);
export const getBlocks = async (id: string) => (await (await db()).get('content', id))?.blocks ?? [];
export const getFile = async (id: string) => (await (await db()).get('files', id))?.file;
export const getCover = async (id: string) => (await (await db()).get('covers', id))?.image;

export async function addBook(book: Book, blocks: Block[], file: Blob, cover: Blob | null) {
  const tx = (await db()).transaction(['books', 'content', 'files', 'covers'], 'readwrite');
  await Promise.all([
    tx.objectStore('books').put(book),
    tx.objectStore('content').put({ id: book.id, blocks }),
    tx.objectStore('files').put({ id: book.id, file }),
    cover && tx.objectStore('covers').put({ id: book.id, image: cover }),
    tx.done,
  ]);
}

/** Merges changes into the stored book, so a saved place and an edited title never overwrite each other. */
export async function updateBook(id: string, patch: Partial<Book>) {
  const tx = (await db()).transaction('books', 'readwrite');
  const book = await tx.store.get(id);
  if (book) await tx.store.put({ ...book, ...patch });
  await tx.done;
}

export async function deleteBook(id: string) {
  const tx = (await db()).transaction(['books', 'content', 'files', 'covers', 'bookmarks', 'highlights', 'kv'], 'readwrite');
  for (const s of ['books', 'content', 'files', 'covers'] as const) tx.objectStore(s).delete(id);
  for (const s of ['bookmarks', 'highlights'] as const) for (const k of await tx.objectStore(s).index('book').getAllKeys(id)) tx.objectStore(s).delete(k);
  tx.objectStore('kv').delete('pages:' + id);
  await tx.done;
}

export const getMarks = async (bookId: string) => (await db()).getAllFromIndex('bookmarks', 'book', bookId);
export const putMark = async (m: Bookmark) => (await db()).put('bookmarks', m);
export const deleteMark = async (id: string) => (await db()).delete('bookmarks', id);
export const getHighlights = async (bookId: string) => (await db()).getAllFromIndex('highlights', 'book', bookId);
export const putHighlight = async (h: Highlight) => (await db()).put('highlights', h);
export const deleteHighlight = async (id: string) => (await db()).delete('highlights', id);

export const kvGet = async <T>(key: string) => (await (await db()).get('kv', key)) as T | undefined;
export const kvSet = async (key: string, value: unknown) => (await db()).put('kv', value, key);
export const kvDelete = async (key: string) => (await db()).delete('kv', key);
