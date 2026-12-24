/** One block of a reflowed book. Positions elsewhere are offsets into all block texts laid end to end. */
export interface Block {
  /** p: paragraph, h: heading, s: scene break, v: verse or centred line */
  k: 'p' | 'h' | 's' | 'v';
  t: string;
  /** Italic ranges as [start, end) pairs within `t`. */
  i?: [number, number][];
  /** First paragraph after a heading or break: set without an indent. */
  f?: 1;
  /** Zero-based PDF page the block starts on. */
  pg: number;
}

export interface Chapter {
  id: string;
  title: string;
  /** Global text offset. */
  at: number;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  addedAt: number;
  openedAt: number;
  pdfPages: number;
  /** Scanned PDFs have no text; their original pages are shown instead. */
  scanned: boolean;
  length: number;
  words: number;
  chapters: Chapter[];
  /** Global text offset, or page index for scanned books. */
  pos: number;
  finished?: boolean;
  /** Learned reading speed, words per minute. */
  wpm: number;
}

export interface Bookmark {
  id: string;
  bookId: string;
  at: number;
  text: string;
  createdAt: number;
}

export interface Highlight {
  id: string;
  bookId: string;
  from: number;
  to: number;
  text: string;
  note: string;
  createdAt: number;
}

export interface Settings {
  theme: 'auto' | 'light' | 'dark' | 'sepia';
  font: 'literata' | 'source' | 'atkinson' | 'system';
  size: number;
  leading: number;
  margin: number;
  justify: boolean;
  turn: 'slide' | 'curl' | 'none';
  provider: 'natural' | 'basic';
  voice: string;
  basicVoice: string;
  rate: number;
  engine: 'auto' | 'webgpu' | 'wasm' | 'compact';
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'auto',
  font: 'literata',
  size: 19,
  leading: 1.55,
  margin: 24,
  justify: false,
  turn: 'slide',
  provider: 'natural',
  voice: 'bm_lewis',
  basicVoice: '',
  rate: 1,
  engine: 'auto',
};
