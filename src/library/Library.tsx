import { useEffect, useMemo, useRef, useState } from 'react';
import type { Job } from '../App.tsx';
import { deleteBook, getCover, updateBook } from '../lib/db.ts';
import type { Book } from '../lib/types.ts';
import { Button, Field, IconButton, Sheet, toast } from '../ui/kit.tsx';
import { Close, Dots, Plus, Search } from '../ui/icons.tsx';

export const percent = (b: Book) => (b.finished ? 100 : b.length ? Math.min(99, Math.round((b.pos / b.length) * 100)) : 0);

const urls = new Map<string, string>();
export function Cover({ book, className = '' }: { book: Book; className?: string }) {
  const [url, setUrl] = useState(urls.get(book.id));
  useEffect(() => {
    if (urls.has(book.id)) return setUrl(urls.get(book.id));
    getCover(book.id).then((c) => {
      if (!c) return;
      urls.set(book.id, URL.createObjectURL(c));
      setUrl(urls.get(book.id));
    });
  }, [book.id]);
  return (
    <span className={`relative block aspect-[2/3] overflow-hidden rounded-md border border-line bg-raise ${className}`}>
      {url ? (
        <img src={url} alt="" className="size-full object-cover object-top [[data-theme=dark]_&]:brightness-[.82]" />
      ) : (
        <span className="font-title grid size-full place-items-center p-3 text-center text-sm">{book.title}</span>
      )}
    </span>
  );
}
const Bar = ({ value }: { value: number }) => (
  <span className="block h-1 overflow-hidden rounded-full bg-line">
    <span className="block h-full rounded-full bg-accent" style={{ width: `${value}%` }} />
  </span>
);

type Sort = 'recent' | 'title' | 'author' | 'progress';
interface Props {
  books: Book[] | null;
  jobs: Job[];
  onAdd(files: Iterable<File>): void;
  onOpen(id: string): void;
  onChange(): void;
}

export function Library({ books, jobs, onAdd, onOpen, onChange }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem('reader-sort') as Sort) || 'recent');
  const [menu, setMenu] = useState<Book | null>(null);
  const [over, setOver] = useState(false);

  useEffect(() => {
    let depth = 0;
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => has(e) && (depth++, setOver(true));
    const leave = (e: DragEvent) => has(e) && --depth <= 0 && ((depth = 0), setOver(false));
    const move = (e: DragEvent) => has(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!has(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      onAdd(e.dataTransfer!.files);
    };
    const paste = (e: ClipboardEvent) => e.clipboardData?.files.length && onAdd(e.clipboardData.files);
    addEventListener('dragenter', enter);
    addEventListener('dragleave', leave);
    addEventListener('dragover', move);
    addEventListener('drop', drop);
    addEventListener('paste', paste);
    return () => {
      removeEventListener('dragenter', enter);
      removeEventListener('dragleave', leave);
      removeEventListener('dragover', move);
      removeEventListener('drop', drop);
      removeEventListener('paste', paste);
    };
  }, [onAdd]);

  const current = useMemo(() => [...(books ?? [])].filter((b) => b.openedAt && !b.finished).sort((a, b) => b.openedAt - a.openedAt)[0], [books]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (books ?? []).filter((b) => !q || `${b.title} ${b.author}`.toLowerCase().includes(q));
    const name = (s: string) => s.toLowerCase().replace(/^(?:the|a|an)\s+/, '');
    const surname = (s: string) => name(s.trim().split(/\s+/).pop() || '\uffff');
    return list.sort(
      {
        recent: (a: Book, b: Book) => Math.max(b.openedAt, b.addedAt) - Math.max(a.openedAt, a.addedAt),
        title: (a: Book, b: Book) => name(a.title).localeCompare(name(b.title)),
        author: (a: Book, b: Book) => surname(a.author).localeCompare(surname(b.author)) || name(a.title).localeCompare(name(b.title)),
        progress: (a: Book, b: Book) => percent(b) - percent(a),
      }[sort],
    );
  }, [books, query, sort]);

  const empty = books?.length === 0 && !jobs.length;
  return (
    <main className="mx-auto min-h-full max-w-5xl px-5 pb-32 pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="flex min-h-14 items-center">
        <h1 className="font-title text-[1.7rem]">Reader</h1>
      </header>

      {jobs.length > 0 && (
        <ul className="mb-5 grid gap-2" aria-live="polite">
          {jobs.map((j) => (
            <li key={j.id} className="rounded-xl bg-raise py-2 pl-4 pr-1">
              <div className="flex items-center gap-2">
                <div className="min-w-0 grow">
                  <p className="truncate font-semibold">{j.name}</p>
                  <p className={`text-[0.9rem] ${j.error ? 'text-warn' : 'tabular-nums text-soft'}`}>{j.error ?? j.label}</p>
                </div>
                <IconButton label={j.error ? 'Dismiss' : 'Cancel'} onClick={j.cancel}>
                  <Close size={20} />
                </IconButton>
              </div>
              {!j.error && (
                <div className="mb-1.5 mr-3 mt-1" role="progressbar" aria-label={`Adding ${j.name}`} aria-valuenow={Math.round(j.fraction * 100)}>
                  <Bar value={j.fraction * 100} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {empty && (
        <section className="mx-auto mt-[16vh] max-w-xs text-center">
          <p className="font-title text-2xl text-balance">Add a novel to begin</p>
          <p className="mt-3 text-soft">Choose a PDF from this device. It is turned into clean pages and stays private to you.</p>
          <Button kind="main" className="mt-7 w-full" onClick={() => picker.current!.click()}>
            Choose a PDF
          </Button>
          <p className="mt-4 hidden text-[0.94rem] text-soft [@media(hover:hover)]:block">You can also drop a file here or paste it.</p>
        </section>
      )}

      {current && !query && (
        <button type="button" onClick={() => onOpen(current.id)} className="mb-7 flex w-full max-w-xl items-center gap-4 rounded-2xl bg-raise p-3 text-left">
          <Cover book={current} className="w-20 shrink-0" />
          <span className="min-w-0 grow pr-2">
            <span className="block text-[0.9rem] text-soft">Continue reading</span>
            <span className="font-title mt-0.5 line-clamp-2 text-lg leading-snug">{current.title}</span>
            <span className="mb-3 mt-0.5 block truncate text-[0.9rem] text-soft">{chapterName(current)}</span>
            <Bar value={percent(current)} />
            <span className="mt-1.5 block text-[0.9rem] tabular-nums text-soft">{percent(current)}% read</span>
          </span>
        </button>
      )}

      {!!books?.length && (
        <>
          <div className="mb-5 flex gap-2">
            <label className="flex min-h-12 min-w-0 grow items-center gap-2 rounded-xl border border-line px-3 text-soft focus-within:border-accent sm:max-w-sm">
              <Search size={20} />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search books" aria-label="Search books" className="min-w-0 grow bg-transparent text-base text-ink outline-none placeholder:text-soft" />
            </label>
            <select
              aria-label="Sort by"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as Sort);
                localStorage.setItem('reader-sort', e.target.value);
              }}
              className="min-h-12 rounded-xl border border-line bg-paper px-3 text-base"
            >
              <option value="recent">Recent</option>
              <option value="title">Title</option>
              <option value="author">Author</option>
              <option value="progress">Progress</option>
            </select>
          </div>
          {shown.length === 0 && <p className="py-10 text-center text-soft">No books match “{query.trim()}”.</p>}
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.2rem,1fr))] gap-x-5 gap-y-7">
            {shown.map((b) => (
              <li key={b.id} className="min-w-0">
                <button type="button" onClick={() => onOpen(b.id)} className="block w-full text-left" aria-label={`Open ${b.title}`}>
                  <Cover book={b} />
                </button>
                <div className="mt-2 flex items-start">
                  <div className="min-w-0 grow">
                    <p className="font-title line-clamp-2 leading-snug">{b.title}</p>
                    {b.author && <p className="truncate text-[0.9rem] text-soft">{b.author}</p>}
                    <p className="text-[0.9rem] tabular-nums text-soft">{b.finished ? 'Finished' : b.openedAt ? `${percent(b)}% read` : 'Not started'}</p>
                  </div>
                  <IconButton label={`Options for ${b.title}`} className="-mr-3 -mt-2 text-soft" onClick={() => setMenu(b)}>
                    <Dots size={20} />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => picker.current!.click()} className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] right-5 flex min-h-14 items-center gap-2 rounded-2xl bg-accent pl-4 pr-6 font-semibold text-on shadow-lg shadow-black/20">
            <Plus /> Add book
          </button>
        </>
      )}

      <input
        ref={picker}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        onChange={(e) => {
          onAdd(e.target.files ?? []);
          e.target.value = '';
        }}
      />
      {over && <div className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-2xl border-2 border-dashed border-accent bg-paper/90 text-lg">Drop to add to your library</div>}
      {menu && <BookMenu book={menu} onClose={() => setMenu(null)} onChange={onChange} />}
    </main>
  );
}

function chapterName(b: Book) {
  let name = b.author;
  for (const c of b.chapters) if (c.at <= b.pos) name = c.title;
  return name;
}

function BookMenu({ book, onClose, onChange }: { book: Book; onClose(): void; onChange(): void }) {
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author);
  const [sure, setSure] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateBook(book.id, { title: title.trim() || book.title, author: author.trim() });
    onChange();
    onClose();
  };
  if (sure)
    return (
      <Sheet title="Delete this book?" onClose={onClose}>
        <p className="mb-5">“{book.title}” will be removed from this device with its place, bookmarks, highlights and notes. Your original PDF is not touched.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => setSure(false)}>Keep it</Button>
          <Button
            kind="danger"
            onClick={async () => {
              await deleteBook(book.id);
              onChange();
              onClose();
              toast({ text: `Deleted “${book.title}”.` });
            }}
          >
            Delete book
          </Button>
        </div>
      </Sheet>
    );
  return (
    <Sheet title="Book details" onClose={onClose}>
      <form onSubmit={save} className="grid gap-4">
        <Field label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Field label="Author" value={author} onChange={(e) => setAuthor(e.target.value)} />
        <Button kind="main" type="submit">
          Save
        </Button>
        {book.finished && (
          <Button
            onClick={async () => {
              await updateBook(book.id, { finished: false, pos: 0 });
              onChange();
              onClose();
            }}
          >
            Start again from the beginning
          </Button>
        )}
        <Button kind="danger" onClick={() => setSure(true)}>
          Delete book
        </Button>
      </form>
    </Sheet>
  );
}
