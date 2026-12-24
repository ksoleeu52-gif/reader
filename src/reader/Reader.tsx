import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { deleteHighlight, deleteMark, getBlocks, getHighlights, getMarks, putHighlight, putMark, uid, updateBook } from '../lib/db.ts';
import { useBackToClose } from '../lib/overlays.ts';
import { useSettings } from '../lib/settings.ts';
import { reopen } from '../lib/sw.ts';
import type { Book, Bookmark, Chapter, Highlight } from '../lib/types.ts';
import { ListenPanel, MiniPlayer, SlowNotice, VoiceSetup } from '../listen/Listen.tsx';
import { player, usePlayer } from '../speech/player.ts';
import { Back, Letters, List, Pen, Ribbon, Search as SearchIcon, Speaker } from '../ui/icons.tsx';
import { IconButton, Sheet, Slider, toast } from '../ui/kit.tsx';
import { AppearanceSheet } from './Appearance.tsx';
import { ChaptersSheet } from './Chapters.tsx';
import { Define } from './Define.tsx';
import { offsetAt, rangesFor } from './dom.ts';
import type { PageRef } from './layout.ts';
import { NoteSheet, NotesSheet } from './Notes.tsx';
import { Page } from './Page.tsx';
import { PageTurner, type TurnerHandle } from './PageTurner.tsx';
import { SearchSheet } from './SearchBook.tsx';
import { SelectionBar } from './Selection.tsx';
import { BookText } from './text.ts';
import { usePagination } from './usePagination.ts';
import { useWakeLock } from './useWakeLock.ts';

type Panel = 'chapters' | 'search' | 'notes' | 'text' | 'listen' | 'setup' | null;
export interface Span {
  from: number;
  to: number;
}
const WORD = /[\p{L}\p{N}’'-]/u;
const samePage = (a: PageRef | null | undefined, b: PageRef | null | undefined) => !!a && !!b && a.chapter === b.chapter && a.index === b.index;

/** Colours text through the CSS Highlight API, which never changes the layout. */
function paint(name: string, ranges: Range[]) {
  const reg = (CSS as any).highlights;
  if (!reg) return;
  if (ranges.length) reg.set(name, new (window as any).Highlight(...ranges));
  else reg.delete(name);
}

export function Reader({ book, onClose }: { book: Book; onClose(): void }) {
  const settings = useSettings();
  const speech = usePlayer();
  const [text, setText] = useState<BookText | null>(null);
  const [chapters, setChapters] = useState(book.chapters);
  const [pos, setPos] = useState(book.pos);
  const [frame, setFrame] = useState<{ w: number; h: number } | null>(null);
  const [controls, setControls] = useState(false);
  const [panel, setPanel] = useState<Panel>(() => (sessionStorage.getItem('reader-setup') ? 'setup' : null));
  const [marks, setMarks] = useState<Bookmark[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [pick, setPick] = useState<Span | null>(null);
  const [found, setFound] = useState<Span | null>(null);
  const [noting, setNoting] = useState<Highlight | null>(null);
  const [defining, setDefining] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);
  const [slide, setSlide] = useState<number | null>(null);
  const [wpm, setWpm] = useState(book.wpm);
  const probe = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const turner = useRef<TurnerHandle>(null);
  const finished = useRef(!!book.finished);
  const wanted = useRef(book.pos);
  const layout = usePagination(book.id, text, chapters, settings, frame, host, pos);
  useWakeLock();

  useEffect(() => {
    getBlocks(book.id).then((b) => setText(new BookText(b)));
    getMarks(book.id).then((m) => setMarks(m.sort((a, b) => a.at - b.at)));
    getHighlights(book.id).then((h) => setHighlights(h.sort((a, b) => a.from - b.from)));
    return () => player.close();
  }, [book.id]);
  useEffect(() => {
    if (text) player.open(book, text, chapters);
  }, [text, chapters]);
  useLayoutEffect(() => {
    const el = probe.current!;
    const measure = () => setFrame((f) => (f && f.w === el.clientWidth && Math.abs(f.h - el.clientHeight) < 1 ? f : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    let t = 0;
    const o = new ResizeObserver(() => {
      clearTimeout(t);
      t = window.setTimeout(measure, 120); // wait for the address bar or a rotation to settle
    });
    o.observe(el);
    return () => {
      clearTimeout(t);
      o.disconnect();
    };
  }, []);

  // ---- where we are
  const endOffset = (p: PageRef) => {
    const e = layout!.end(p);
    return e.b >= text!.blocks.length ? text!.length : layout!.offset(e);
  };
  const at = useMemo(() => layout?.find(pos) ?? null, [layout, pos]);
  const next = at && layout!.next(at);
  const prev = at && layout!.prev(at);
  const span = at ? { from: layout!.offset(layout!.start(at)), to: endOffset(at) } : null;
  const nums = at ? layout!.numbers(at) : null;
  const atEnd = !!at && !next;

  // ---- saving
  const saving = useRef({ timer: 0, patch: null as Partial<Book> | null });
  const flush = useCallback(() => {
    clearTimeout(saving.current.timer);
    const p = saving.current.patch;
    saving.current.patch = null;
    return p ? updateBook(book.id, p) : Promise.resolve();
  }, [book.id]);
  const save = useCallback(
    (p: Partial<Book>) => {
      saving.current.patch = { ...saving.current.patch, ...p };
      clearTimeout(saving.current.timer);
      saving.current.timer = window.setTimeout(flush, 300);
    },
    [flush],
  );
  useEffect(() => {
    const hide = () => document.hidden && flush();
    document.addEventListener('visibilitychange', hide);
    addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);
  const goTo = useCallback(
    (offset: number) => {
      setPos(offset);
      save({ pos: offset, openedAt: Date.now() });
    },
    [save],
  );
  useEffect(() => {
    if (!at || finished.current === atEnd) return;
    finished.current = atEnd;
    save({ finished: atEnd });
  }, [atEnd, !!at]);
  const leave = async () => {
    await flush();
    onClose();
  };

  // ---- turning
  const shownAt = useRef(0);
  useEffect(() => void (shownAt.current = Date.now()), [at?.chapter, at?.index]);
  const onTurn = (dir: 1 | -1) => {
    const to = dir > 0 ? next : prev;
    if (!to || !span) return;
    if (dir > 0 && speech.status === 'off') {
      // Learn the reader's pace from pages read at a believable speed.
      const pace = text!.wordsBetween(span.from, span.to) / ((Date.now() - shownAt.current) / 60_000);
      if (pace > 90 && pace < 650) {
        const w = Math.round(wpm * 0.85 + pace * 0.15);
        setWpm(w);
        save({ wpm: w });
      }
    }
    goTo(layout!.offset(layout!.start(to)));
  };
  const byHand = () => {
    if (speech.status !== 'off') setFollow(false);
    if (found) setFound(null);
  };
  const jump = (offset: number) => {
    const back = pos;
    setPanel(null);
    setControls(false);
    if (speech.status !== 'off') setFollow(false);
    goTo(offset);
    if (layout && !samePage(layout.find(offset), at)) toast({ text: 'Moved to another page.', action: { label: 'Go back', run: () => goTo(back) } });
  };

  // ---- following the voice
  const heard = Math.floor(speech.from + (speech.to - speech.from) * Math.min(1, speech.fraction + 0.015));
  const voiceHere = !!span && speech.to > span.from && speech.from < span.to;
  useEffect(() => {
    if (!layout || !at || !follow || speech.status !== 'playing') return;
    const to = layout.find(Math.min(heard, Math.max(speech.from, speech.to - 1)));
    if (samePage(to, at)) return;
    if (samePage(to, next) && !document.hidden) turner.current?.turn(1);
    else goTo(layout.offset(layout.start(to)));
  }, [heard, follow, speech.status, layout]);
  useEffect(() => {
    if (voiceHere && speech.status === 'playing') setFollow(true);
  }, [voiceHere, speech.status]);

  const openSetup = async (start: number) => {
    wanted.current = start;
    if (!crossOriginIsolated && navigator.serviceWorker?.controller && !sessionStorage.getItem('reader-setup')) {
      // First visit: reopen the page so speech can use every processor core, then come straight back here.
      sessionStorage.setItem('reader-setup', '1');
      await flush();
      return reopen();
    }
    setPanel('setup');
  };
  useEffect(() => sessionStorage.removeItem('reader-setup'), []);
  const listen = async (offset?: number) => {
    if (!span) return;
    setPick(null);
    setControls(false);
    setFollow(true);
    const start = offset ?? span.from;
    if (settings.provider === 'natural' && !(await player.natural.ready())) return openSetup(start);
    player.playFrom(start, offset === undefined);
  };

  // ---- painting highlights, search hits, the selection and the spoken sentence
  useLayoutEffect(() => {
    if (!text || !layout) return;
    const pages = [...document.querySelectorAll<HTMLElement>('[data-page]')];
    const on = (s: Span | null) => (s ? pages.flatMap((p) => rangesFor(p, text, s.from, s.to)) : []);
    paint('mark', highlights.flatMap(on));
    paint('found', on(found));
    paint('pick', on(pick));
    const speaking = speech.status === 'playing' || speech.status === 'paused';
    paint('speak', speaking ? on({ from: speech.from, to: speech.to - trailing(text, speech) }) : []);
  });
  useEffect(() => () => ['mark', 'found', 'pick', 'speak'].forEach((n) => paint(n, [])), []);

  // ---- touch
  const anchor = useRef<Span | null>(null);
  const hit = (x: number, y: number) => {
    const page = turner.current?.current()?.querySelector<HTMLElement>('[data-page]');
    return page && text ? offsetAt(page, text, x, y) : null;
  };
  const wordAt = (offset: number): Span | null => {
    const b = text!.blockAt(offset);
    const s = text!.starts[b];
    const t = text!.blocks[b].t;
    let i = Math.min(offset - s, t.length - 1);
    if (!WORD.test(t[i] ?? '') && WORD.test(t[i - 1] ?? '')) i--;
    if (!WORD.test(t[i] ?? '')) return null;
    let a = i;
    let z = i + 1;
    while (a > 0 && WORD.test(t[a - 1])) a--;
    while (z < t.length && WORD.test(t[z])) z++;
    while (a < z && /['’-]/.test(t[a])) a++;
    while (z > a && /['’-]/.test(t[z - 1])) z--;
    return z > a ? { from: s + a, to: s + z } : null;
  };
  const onHold = (x: number, y: number) => {
    const o = hit(x, y);
    const w = o === null ? null : wordAt(o);
    anchor.current = w;
    setPick(w);
    if (w) setControls(false);
  };
  const onHoldMove = (x: number, y: number) => {
    const o = hit(x, y);
    const w = o === null ? null : wordAt(o);
    if (!w) return;
    anchor.current ??= w;
    setPick({ from: Math.min(anchor.current.from, w.from), to: Math.max(anchor.current.to, w.to) });
  };
  const onTap = (x: number, y: number, zone: 'left' | 'middle' | 'right') => {
    if (pick) return setPick(null);
    if (zone !== 'middle') {
      setControls(false);
      const dir = zone === 'right' ? 1 : -1;
      if (dir > 0 ? next : prev) byHand();
      return turner.current?.turn(dir);
    }
    if (controls) return setControls(false);
    const o = hit(x, y);
    const h = o === null ? undefined : highlights.find((k) => o >= k.from && o < k.to);
    if (h) return setNoting(h);
    if (speech.status !== 'off' && o !== null) {
      setFollow(true);
      // The paragraph may have begun on the page before; start from the part that is visible.
      const start = text!.starts[text!.blockAt(o)];
      return void player.playFrom(Math.max(start, span!.from), start < span!.from);
    }
    setControls(true);
  };

  // ---- keys
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (panel || noting || defining || el.closest?.('input,textarea,select')) return;
      const dir = ({ ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 } as Record<string, 1 | -1>)[e.key];
      if (dir) {
        e.preventDefault();
        byHand();
        turner.current?.turn(dir);
      } else if (e.key === ' ' && !el.closest?.('button')) {
        e.preventDefault();
        if (speech.status !== 'off') player.toggle();
        else turner.current?.turn(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        if (pick) setPick(null);
        else setControls((c) => !c);
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  // ---- bookmarks, highlights, chapters
  const here = span ? marks.filter((m) => m.at >= span.from && m.at < span.to) : [];
  const toggleMark = async () => {
    if (!span) return;
    if (here.length) {
      await Promise.all(here.map((m) => deleteMark(m.id)));
      setMarks((all) => all.filter((m) => !here.includes(m)));
    } else {
      const m: Bookmark = { id: uid(), bookId: book.id, at: span.from, text: text!.slice(span.from, Math.min(span.to, span.from + 140)).trim(), createdAt: Date.now() };
      await putMark(m);
      setMarks((all) => [...all, m].sort((a, b) => a.at - b.at));
    }
  };
  const addHighlight = async (s: Span) => {
    // Overlapping highlights merge into one and keep their notes.
    const over = highlights.filter((h) => h.from < s.to && h.to > s.from);
    const from = Math.min(s.from, ...over.map((h) => h.from));
    const to = Math.max(s.to, ...over.map((h) => h.to));
    const note = over.map((o) => o.note).filter(Boolean).join('\n');
    const h: Highlight = { id: uid(), bookId: book.id, from, to, text: text!.slice(from, to), note, createdAt: Date.now() };
    await putHighlight(h);
    await Promise.all(over.map((o) => deleteHighlight(o.id)));
    setHighlights((all) => [...all.filter((o) => !over.includes(o)), h].sort((a, b) => a.from - b.from));
    setPick(null);
    return h;
  };
  const changeChapters = (c: Chapter[]) => {
    setChapters(c);
    updateBook(book.id, { chapters: c });
  };

  useBackToClose(controls && !panel, () => setControls(false));
  useBackToClose(!!pick, () => setPick(null));

  // ---- page furniture
  const active = speech.status !== 'off';
  const slot = (p: PageRef | null | undefined) => {
    if (!p || !layout || !text) return null;
    const n = layout.numbers(p);
    const words = text.wordsBetween(layout.offset(layout.start(p)), text.starts[layout.bounds[p.chapter][1]]);
    const minutes = words / (active ? 165 * settings.rate : wpm);
    const left = minutes < 0.75 ? 'Under a minute left in chapter' : `${formatMinutes(minutes)} left in chapter`;
    const pct = Math.round((endOffset(p) / text.length) * 100);
    const right = `${n.page} of ${n.exact ? '' : '~'}${n.total}  ·  ${pct}%`;
    return { key: `${layout.geo.key}/${p.chapter}/${p.index}`, node: <Page layout={layout} at={p} header={chapters[p.chapter]?.title ?? ''} left={left} right={right} /> };
  };
  const cur = slot(at);
  const sliding = slide !== null && layout ? layout.byNumber(slide) : null;

  return (
    <div className="fixed inset-0 overflow-hidden bg-paper" data-ready={cur ? '1' : undefined}>
      <div ref={probe} className="page-frame invisible" />
      <div ref={host} className="measure" aria-hidden />
      {cur ? (
        <PageTurner
          ref={turner}
          prev={slot(prev)}
          cur={cur}
          next={slot(next)}
          mode={settings.turn}
          onTurn={onTurn}
          onTap={onTap}
          onHold={onHold}
          onHoldMove={onHoldMove}
          onDragStart={() => {
            setControls(false);
            setPick(null);
            byHand();
          }}
        />
      ) : (
        <p className="grid h-full place-items-center text-soft">Opening…</p>
      )}

      <header className="bar absolute inset-x-0 top-0 z-20 border-b border-line bg-paper pt-[env(safe-area-inset-top)]" data-hide={controls ? undefined : 'top'}>
        <div className="mx-auto flex h-14 max-w-3xl items-center px-1">
          <IconButton label="Back to library" onClick={leave}>
            <Back />
          </IconButton>
          <h1 className="font-title grow truncate px-1 text-center text-lg">{book.title}</h1>
          <IconButton label={here.length ? 'Remove bookmark' : 'Bookmark this page'} aria-pressed={!!here.length} className={here.length ? 'text-accent' : ''} onClick={toggleMark}>
            <Ribbon on={!!here.length} />
          </IconButton>
        </div>
      </header>
      {!controls && here.length > 0 && (
        <span className="pointer-events-none absolute right-4 top-[env(safe-area-inset-top)] z-10 text-accent">
          <Ribbon on size={24} />
        </span>
      )}

      {active && !controls && !pick && <MiniPlayer onMenu={() => setControls(true)} onMore={() => setPanel('listen')} />}
      {active && !follow && !voiceHere && !controls && !pick && (
        <button
          type="button"
          className="absolute bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-20 min-h-12 -translate-x-1/2 rounded-full bg-accent px-6 font-semibold text-on"
          onClick={() => {
            setFollow(true);
            goTo(layout!.offset(layout!.start(layout!.find(speech.from))));
          }}
        >
          Back to the voice
        </button>
      )}
      {active && speech.slow && !panel && !controls && <SlowNotice />}

      <nav className="bar absolute inset-x-0 bottom-0 z-20 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]" data-hide={controls ? undefined : 'bottom'} aria-label="Reading controls">
        <div className="mx-auto max-w-3xl px-2">
          {nums && (
            <div className="px-4 pt-3">
              <p className="flex justify-between gap-4 text-[0.9rem] tabular-nums text-soft">
                <span className="truncate">{chapters[(sliding ?? at!).chapter]?.title}</span>
                <span className="shrink-0">
                  {slide ?? nums.page} of {nums.total}
                </span>
              </p>
              <Slider
                label="Page"
                value={slide ?? nums.page}
                min={1}
                max={nums.total}
                step={1}
                onChange={setSlide}
                onDone={(n) => {
                  setSlide(null);
                  if (n === nums.page) return;
                  const back = pos;
                  byHand();
                  goTo(layout!.offset(layout!.start(layout!.byNumber(n))));
                  toast({ text: `Moved to page ${n}.`, action: { label: 'Go back', run: () => goTo(back) } });
                }}
              />
            </div>
          )}
          <div className="grid grid-cols-5 pb-1">
            <Tab icon={<List />} label="Chapters" onClick={() => setPanel('chapters')} />
            <Tab icon={<SearchIcon />} label="Search" onClick={() => setPanel('search')} />
            <Tab icon={<Speaker />} label={active ? 'Voice' : 'Listen'} on onClick={() => (active ? setPanel('listen') : listen())} />
            <Tab icon={<Pen />} label="Notes" onClick={() => setPanel('notes')} />
            <Tab
              icon={<Letters />}
              label="Text"
              onClick={() => {
                setControls(false);
                setPanel('text');
              }}
            />
          </div>
        </div>
      </nav>

      {pick && text && (
        <SelectionBar
          text={text}
          span={pick}
          onSpan={setPick}
          onHighlight={() => addHighlight(pick)}
          onNote={async () => setNoting(await addHighlight(pick))}
          onDefine={(w) => {
            setPick(null);
            setDefining(w);
          }}
          onListen={() => listen(pick.from)}
          onClose={() => setPick(null)}
        />
      )}
      {panel === 'chapters' && layout && <ChaptersSheet chapters={chapters} current={at!.chapter} layout={layout} page={at!} onGo={jump} onChange={changeChapters} onClose={() => setPanel(null)} />}
      {panel === 'text' && <AppearanceSheet onClose={() => setPanel(null)} />}
      {panel === 'search' && text && (
        <SearchSheet
          text={text}
          chapters={chapters}
          onGo={(s) => {
            jump(s.from);
            setFound(s);
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'notes' && (
        <NotesSheet
          marks={marks}
          highlights={highlights}
          chapters={chapters}
          onGo={jump}
          onEdit={(h) => {
            setPanel(null);
            setNoting(h);
          }}
          onRemoveMark={async (m) => {
            await deleteMark(m.id);
            setMarks((a) => a.filter((x) => x !== m));
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'listen' && (
        <ListenPanel
          onClose={() => setPanel(null)}
          onSetup={() => openSetup(active ? speech.from : span!.from)}
        />
      )}
      {panel === 'setup' && (
        <VoiceSetup
          onClose={() => setPanel(null)}
          onReady={() => {
            setPanel(null);
            setFollow(true);
            player.playFrom(wanted.current, true);
          }}
        />
      )}
      {noting && (
        <NoteSheet
          highlight={noting}
          onSave={async (note) => {
            const h = { ...noting, note };
            await putHighlight(h);
            setHighlights((all) => all.map((x) => (x.id === h.id ? h : x)));
            setNoting(null);
          }}
          onRemove={async () => {
            await deleteHighlight(noting.id);
            setHighlights((all) => all.filter((x) => x.id !== noting.id));
            setNoting(null);
          }}
          onClose={() => setNoting(null)}
        />
      )}
      {defining && (
        <Sheet title={defining} onClose={() => setDefining(null)}>
          <Define word={defining} />
        </Sheet>
      )}
    </div>
  );
}

/** Spaces at the end of a spoken sentence are not worth highlighting. */
function trailing(text: BookText, s: Span) {
  const b = text.blockAt(s.from);
  const t = text.blocks[b].t.slice(s.from - text.starts[b], s.to - text.starts[b]);
  return t.length - t.trimEnd().length;
}

export function formatMinutes(m: number) {
  const n = Math.round(m);
  if (n < 60) return `${Math.max(1, n)} min`;
  return `${Math.floor(n / 60)} hr ${n % 60 ? `${n % 60} min` : ''}`.trim();
}

export function Tab({ icon, label, onClick, on }: { icon: React.ReactNode; label: string; onClick(): void; on?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl text-[0.8rem] ${on ? 'font-semibold text-accent' : ''}`}>
      {icon}
      {label}
    </button>
  );
}
