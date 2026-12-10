export type DocKind = 'text' | 'scanned' | 'mixed';

export interface DocRecord {
  id: string;
  name: string; // original file name
  title: string;
  size: number;
  addedAt: number;
  lastOpenedAt: number | null;
  pageCount: number;
  kind: DocKind;
  /** pages that have no selectable text (candidates for OCR) */
  emptyPages: number[];
  ocrPages: number[]; // pages already OCR'd
  currentPage: number; // 1-based
  /** index of the clean-mode block at the top of the viewport */
  currentBlock: number;
  progress: number; // 0..1
  completedAt: number | null;
  cover?: Blob;
  /** where the original bytes live: IndexedDB blob table or native filesystem */
  storage: 'idb' | 'fs';
  /** words, used for time estimates */
  wordCount: number;
  /** [width,height] of every page in PDF units (for virtual scrolling) */
  pageSizes: [number, number][];
}

/** One visual line of text on a page (top-down coordinates, PDF user units). */
export interface PageLine {
  t: string;
  s: number; // font size / line height
  y: number; // distance from top of page
  x: number;
  /** paragraph break precedes this line (used for OCR lines) */
  gap?: boolean;
}

export interface PageRecord {
  docId: string;
  page: number;
  source: 'text' | 'ocr';
  width: number;
  height: number;
  lines: PageLine[];
}

export type BlockType = 'h1' | 'h2' | 'h3' | 'p' | 'li';

export interface Block {
  docId: string;
  idx: number;
  type: BlockType;
  text: string;
  page: number;
}

export interface Bookmark {
  id: string;
  docId: string;
  page: number;
  /** present for paragraph bookmarks */
  blockIdx?: number;
  label: string;
  createdAt: number;
}

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink';

export interface Highlight {
  id: string;
  docId: string;
  blockIdx: number;
  start: number;
  end: number;
  quote: string;
  page: number;
  color: HighlightColor;
  createdAt: number;
}

export interface Note {
  id: string;
  docId: string;
  page: number;
  blockIdx?: number;
  highlightId?: string;
  text: string;
  quote?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ReadingSession {
  id: string;
  docId: string;
  day: string; // YYYY-MM-DD (local)
  start: number;
  seconds: number;
}

export type ThemeName = 'system' | 'light' | 'dark' | 'sepia' | 'midnight' | 'forest';
export type FontFamilyName = 'serif' | 'sans' | 'mono';

export interface Preferences {
  theme: ThemeName;
  fontFamily: FontFamilyName;
  fontSize: number; // px
  lineHeight: number;
  contentWidth: 'narrow' | 'medium' | 'wide';
  dailyGoalMinutes: number;
  ocrLanguages: string[];
  defaultMode: 'clean' | 'original';
}

export interface TtsPreferences {
  rate: number; // 0.5..2
  voiceId: string | null;
  lang: string | null;
  autoScroll: boolean;
}

export interface KV<T = unknown> {
  key: string;
  value: T;
}
