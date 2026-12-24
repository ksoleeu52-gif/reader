import { useSyncExternalStore } from 'react';
import { getCover } from '../lib/db.ts';
import { getSettings, setSettings } from '../lib/settings.ts';
import type { Book, Chapter } from '../lib/types.ts';
import type { BookText } from '../reader/text.ts';
import { BasicProvider } from './basic.ts';
import { NaturalProvider } from './natural.ts';
import type { PrepareProgress, Utterance, VoiceProvider } from './provider.ts';
import { chunkBlock, type Chunk } from './sentences.ts';

interface Place {
  b: number;
  i: number;
}
export type Sleep = { kind: 'minutes'; at: number } | { kind: 'chapter' } | null;
export interface PlayerState {
  status: 'off' | 'loading' | 'playing' | 'paused';
  /** Global offsets of the sentence being read. */
  from: number;
  to: number;
  /** How far through the sentence, 0 to 1. */
  fraction: number;
  waiting: boolean;
  slow: boolean;
  progress: PrepareProgress | null;
  error: string;
  sleep: Sleep;
}
const OFF: PlayerState = { status: 'off', from: 0, to: 0, fraction: 0, waiting: false, slow: false, progress: null, error: '', sleep: null };

/** Reads a book aloud sentence by sentence, using whichever voice provider is chosen. */
class Player {
  state = OFF;
  readonly natural = new NaturalProvider();
  readonly basic = new BasicProvider();
  private listeners = new Set<() => void>();
  private book: { meta: Book; text: BookText; chapters: Chapter[] } | null = null;
  private chunks = new Map<number, Chunk[]>();
  private place: Place = { b: 0, i: 0 };
  private run = 0;
  private sleepTimer = 0;

  constructor() {
    this.natural.onSlow = () => this.set({ slow: true });
    this.natural.onWaiting = (waiting) => this.set({ waiting });
    this.natural.onInterrupted = () => this.state.status === 'playing' && (this.set({ status: 'paused' }), this.syncSession());
    document.addEventListener('visibilitychange', () => this.state.status === 'playing' && this.provider.prefetch(this.upcoming()));
  }
  get provider(): VoiceProvider {
    return getSettings().provider === 'natural' ? this.natural : this.basic;
  }
  subscribe = (l: () => void) => (this.listeners.add(l), () => void this.listeners.delete(l));
  private set(p: Partial<PlayerState>) {
    this.state = { ...this.state, ...p };
    this.listeners.forEach((l) => l());
  }

  open(meta: Book, text: BookText, chapters: Chapter[]) {
    if (this.book?.meta.id !== meta.id) this.close();
    this.book = { meta, text, chapters };
  }

  private chunksOf(b: number) {
    let c = this.chunks.get(b);
    if (!c) this.chunks.set(b, (c = chunkBlock(this.book!.text.blocks[b])));
    return c;
  }
  private step(p: Place, dir: 1 | -1): Place | null {
    let { b, i } = p;
    i += dir;
    while (true) {
      if (b < 0 || b >= this.book!.text.blocks.length) return null;
      const n = this.chunksOf(b).length;
      if (i >= 0 && i < n) return { b, i };
      b += dir;
      if (b < 0 || b >= this.book!.text.blocks.length) return null;
      i = dir > 0 ? 0 : this.chunksOf(b).length - 1;
    }
  }
  private utterance(p: Place): Utterance {
    const c = this.chunksOf(p.b)[p.i];
    return { id: `${this.book!.meta.id}:${p.b}:${c.a}`, text: c.say, tail: c.tail };
  }
  private upcoming(): Utterance[] {
    const out: Utterance[] = [];
    let p: Place | null = this.place;
    for (let n = 0; p && n < 120; n++) {
      if (this.chunksOf(p.b)[p.i]) out.push(this.utterance(p));
      p = this.step(p, 1);
    }
    return out;
  }

  /**
   * Starts reading at the sentence containing a global offset. Call from a tap so sound is allowed.
   * With `wholeSentence`, a sentence already under way at that point is skipped.
   */
  async playFrom(offset: number, wholeSentence = false) {
    if (!this.book) return;
    const { text } = this.book;
    const b = text.blockAt(offset);
    const c = offset - text.starts[b];
    let i = this.chunksOf(b).findIndex((x) => (wholeSentence ? x.a >= c : x.z > c));
    let place: Place | null = { b, i };
    if (i < 0) place = this.step({ b, i: this.chunksOf(b).length - 1 }, 1);
    if (!place) return;
    this.place = place;
    this.held = false;
    if (getSettings().provider === 'natural') this.natural.unlock();
    await this.loop();
  }

  private async loop() {
    const run = ++this.run;
    const s = getSettings();
    const provider = this.provider;
    (provider === this.natural ? this.basic : this.natural).stop();
    provider.setVoice(s.provider === 'natural' ? s.voice : s.basicVoice);
    provider.setRate(s.rate);
    this.mark();
    this.set({ status: 'loading', error: '', waiting: false }); // `slow` stays: skipping must not hide the notice
    try {
      await provider.prepare((progress) => run === this.run && this.set({ progress }));
      if (run !== this.run) return;
      this.set({ status: 'playing', progress: null });
      this.startSession();
      while (run === this.run) {
        provider.prefetch(this.upcoming());
        this.mark();
        await provider.speak(this.utterance(this.place), (fraction) => run === this.run && this.set({ fraction }));
        if (run !== this.run) return;
        const next = this.step(this.place, 1);
        if (!next) return this.close();
        const leaving = this.chapterOf(next) !== this.chapterOf(this.place);
        this.place = next;
        if (this.state.sleep?.kind === 'chapter' && leaving) {
          this.setSleep(null);
          this.run++;
          this.mark();
          this.set({ status: 'paused' });
          return this.syncSession();
        }
      }
    } catch (e) {
      if (run !== this.run || (e as Error).name === 'AbortError') return;
      this.set({ status: 'paused', progress: null, waiting: false, error: (e as Error).message });
    }
  }
  private mark() {
    const c = this.chunksOf(this.place.b)[this.place.i];
    const s = this.book!.text.starts[this.place.b];
    if (c) this.set({ from: s + c.a, to: s + c.z, fraction: 0 });
    this.syncSession();
  }
  private chapterOf(p: Place) {
    const at = this.book!.text.starts[p.b];
    let n = 0;
    this.book!.chapters.forEach((c, i) => c.at <= at && (n = i));
    return n;
  }

  private held = false;
  pause = () => {
    if (this.state.status !== 'playing') return;
    this.held = true;
    this.provider.pause();
    this.set({ status: 'paused' });
    this.syncSession();
  };
  resume = () => {
    if (this.state.status !== 'paused' || !this.book) return;
    if (this.held && !this.state.error) {
      this.held = false;
      this.set({ status: 'playing' });
      this.provider.resume();
      this.syncSession();
    } else this.loop();
  };
  toggle = () => (this.state.status === 'playing' ? this.pause() : this.resume());
  skip = (dir: 1 | -1) => {
    if (this.state.status === 'off' || !this.book) return;
    const next = this.step(this.place, dir);
    if (!next) return;
    this.place = next;
    this.held = false;
    const paused = this.state.status === 'paused';
    this.run++;
    this.provider.stop();
    if (paused) this.mark();
    else this.loop();
  };
  /** Applies a new voice or provider, carrying on from the same sentence. */
  refresh() {
    if (this.state.status === 'off') return;
    const playing = this.state.status !== 'paused';
    this.held = false;
    this.run++;
    this.natural.stop();
    this.basic.stop();
    this.set({ slow: false, error: '', waiting: false, progress: null });
    if (playing) this.loop();
  }
  setRate(rate: number) {
    setSettings({ rate });
    this.set({ slow: false }); // judged afresh at the new speed
    this.provider.setRate(rate);
  }
  dismissSlow() {
    this.set({ slow: false });
  }
  setSleep(sleep: Sleep) {
    clearTimeout(this.sleepTimer);
    if (sleep?.kind === 'minutes') this.sleepTimer = window.setTimeout(() => (this.pause(), this.set({ sleep: null })), sleep.at - Date.now());
    this.set({ sleep });
  }
  close() {
    this.run++;
    this.held = false;
    clearTimeout(this.sleepTimer);
    this.natural.stop();
    this.basic.stop();
    this.chunks.clear();
    this.state = OFF;
    this.set({});
    if ('mediaSession' in navigator) (navigator.mediaSession.metadata = null), (navigator.mediaSession.playbackState = 'none');
  }

  // ---- lock screen and headphone controls
  private art: string | null = null;
  private async startSession() {
    if (!('mediaSession' in navigator)) return;
    const m = navigator.mediaSession;
    const on = (a: MediaSessionAction, f: (() => void) | null) => {
      try {
        m.setActionHandler(a, f);
      } catch {
        /* not supported here */
      }
    };
    on('play', this.resume);
    on('pause', this.pause);
    on('stop', this.pause);
    on('previoustrack', () => this.skip(-1));
    on('nexttrack', () => this.skip(1));
    const cover = await getCover(this.book!.meta.id);
    if (this.art) URL.revokeObjectURL(this.art);
    this.art = cover ? URL.createObjectURL(cover) : null;
    this.shown = '';
    this.syncSession();
  }
  private shown = '';
  private syncSession() {
    if (!('mediaSession' in navigator) || !this.book) return;
    const m = navigator.mediaSession;
    m.playbackState = this.state.status === 'playing' ? 'playing' : this.state.status === 'paused' ? 'paused' : 'none';
    const title = this.book.chapters[this.chapterOf(this.place)]?.title ?? this.book.meta.title;
    if (title === this.shown) return;
    this.shown = title;
    m.metadata = new MediaMetadata({ title, artist: this.book.meta.author || 'Reader', album: this.book.meta.title, artwork: this.art ? [{ src: this.art, sizes: '480x720', type: 'image/jpeg' }] : [] });
  }
}

export const player = new Player();
// Lets the checks in scripts/ see the player's state.
if (location.hostname === 'localhost') (window as any).readerPlayer = player;
export const usePlayer = () => useSyncExternalStore(player.subscribe, () => player.state);
