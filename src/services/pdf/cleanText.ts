import type { BlockType, PageLine } from '@/types';
import { sanitizeText } from '@/utils/sanitize';
import { looksVisualOrder, visualToLogicalTamil } from './tamil';

export interface PageInput {
  page: number;
  source: 'text' | 'ocr';
  height: number;
  lines: PageLine[];
}

export interface BlockDraft {
  type: BlockType;
  text: string;
  page: number;
}

const TERMINAL = /[.!?:;…”"’')\]]\s*$/;
const BULLET = /^([•·▪◦‣⁃●○■□▸►]|[-–—*])\s+(\S.*)$/;
const ORDERED = /^(\(?\d{1,3}[.)]|\(?[a-zA-Z]\)|\(?[ivxIVX]{1,5}\))\s+(\S.*)$/;
const NUM_WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty';
const CHAPTER_WORD = new RegExp(
  `^(chapter|part|section|appendix|book|unit|lesson)\\s+([0-9]+|[ivxlcdm]+|[a-z]|${NUM_WORDS})(?![\\w])[^.!?]{0,60}$`,
  'i',
);

/**
 * Key used to compare edge lines across pages. Only a leading/trailing page
 * number is ignored ("Title   12", "Page 3 of 9", "- 4 -"); digits inside the
 * text are kept, so chapter headings such as "Chapter 2: …" are never mistaken
 * for a running header.
 */
function normKey(t: string): string {
  let k = t.toLowerCase().replace(/\s+/g, ' ').trim();
  if (/^[-–—\s]*(page\s*)?\d{1,5}(\s*(of|\/)\s*\d{1,5})?[-–—\s]*$/.test(k)) return '#pagenumber';
  k = k.replace(/^(page\s*)?\d{1,5}\s+(?=\D)/, '').replace(/(?<=\D)\s+(page\s*)?\d{1,5}$/, '');
  return k;
}

/** Most common line size, weighted by characters. */
export function bodyFontSize(pages: PageInput[]): number {
  const hist = new Map<number, number>();
  for (const p of pages) {
    if (p.source !== 'text') continue;
    for (const l of p.lines) {
      const k = Math.round(l.s * 2) / 2;
      hist.set(k, (hist.get(k) ?? 0) + l.t.length);
    }
  }
  let best = 0;
  let bestN = -1;
  for (const [k, n] of hist) {
    if (n > bestN) {
      best = k;
      bestN = n;
    }
  }
  return best || 1;
}

/**
 * Detect running headers / footers. A line is removed only when its normalised
 * text (digits collapsed) sits in the top/bottom band of at least half of the
 * pages (min. 3 pages) of a document with at least 4 pages.
 */
export function detectRepeatedEdges(pages: PageInput[]): Set<string> {
  const remove = new Set<string>();
  const textPages = pages.filter((p) => p.source === 'text' && p.lines.length > 0);
  if (textPages.length < 4) return remove;
  const counts = new Map<string, Set<number>>();
  for (const p of textPages) {
    const sorted = [...p.lines].sort((a, b) => a.y - b.y);
    const body = bodyFontSize(pages);
    const small = (l: PageLine) => l.s <= body * 1.12;
    const topBand = sorted.slice(0, 2).filter((l) => l.y < p.height * 0.16 && small(l));
    const botBand = sorted.slice(-2).filter((l) => l.y > p.height * 0.84 && small(l));
    for (const [zone, lines] of [['t', topBand], ['b', botBand]] as const) {
      for (const l of lines) {
        const key = `${zone}|${normKey(l.t)}`;
        if (!counts.has(key)) counts.set(key, new Set());
        counts.get(key)!.add(p.page);
      }
    }
  }
  const threshold = Math.max(3, Math.ceil(textPages.length * 0.5));
  for (const [key, set] of counts) if (set.size >= threshold) remove.add(key);
  return remove;
}

interface Cur {
  type: BlockType;
  text: string;
  page: number;
  lastY: number;
  lastSize: number;
  lastPage: number;
  minX: number;
  lastLen: number;
  isOcr: boolean;
}

function join(a: string, b: string): string {
  if (/[A-Za-zÀ-ɏ]-$/.test(a) && /^[a-zß-ÿ]/.test(b)) {
    return a.slice(0, -1) + b;
  }
  return `${a} ${b}`;
}

/** Fix script-specific extraction problems (currently: Tamil visual vowel order). OCR pages are already logical. */
export function normalizePages(pages: PageInput[]): PageInput[] {
  const textLines = pages.filter((p) => p.source === 'text').flatMap((p) => p.lines.map((l) => l.t));
  if (!looksVisualOrder(textLines)) return pages;
  return pages.map((p) =>
    p.source === 'text' ? { ...p, lines: p.lines.map((l) => ({ ...l, t: visualToLogicalTamil(l.t) })) } : p,
  );
}

export function buildBlocks(input: PageInput[]): BlockDraft[] {
  const pages = normalizePages(input);
  const body = bodyFontSize(pages);
  const repeated = detectRepeatedEdges(pages);
  const out: BlockDraft[] = [];
  let cur: Cur | null = null;

  const flush = () => {
    if (cur && cur.text.trim()) out.push({ type: cur.type, text: cur.text.trim(), page: cur.page });
    cur = null;
  };

  for (const p of [...pages].sort((a, b) => a.page - b.page)) {
    const isOcr = p.source === 'ocr';
    const lines = [...p.lines].sort((a, b) => (isOcr ? 0 : a.y - b.y || a.x - b.x));
    const sortedByY = [...lines].sort((a, b) => a.y - b.y);
    const topSet = new Set(sortedByY.slice(0, 2));
    const botSet = new Set(sortedByY.slice(-2));
    const lens = lines.map((l) => l.t.length).sort((a, b) => a - b);
    const typicalMax = lens.length ? lens[Math.floor(lens.length * 0.9)] : 0;

    for (const raw of isOcr ? p.lines : lines) {
      const text = sanitizeText(raw.t);
      if (!text) continue;
      if (!isOcr) {
        if (topSet.has(raw) && repeated.has(`t|${normKey(text)}`)) continue;
        if (botSet.has(raw) && repeated.has(`b|${normKey(text)}`)) continue;
      }
      const size = isOcr ? body : raw.s;
      const ratio = size / body;

      // --- classify the line -------------------------------------------------
      let type: BlockType = 'p';
      let content = text;
      if (!isOcr && ratio >= 1.15 && text.length <= 140) {
        type = ratio >= 1.6 ? 'h1' : ratio >= 1.3 ? 'h2' : 'h3';
      } else if (text.length <= 70 && CHAPTER_WORD.test(text) && !TERMINAL.test(text)) {
        type = 'h2';
      } else {
        const b = BULLET.exec(text);
        if (b) {
          type = 'li';
          content = b[2];
        } else {
          const o = ORDERED.exec(text);
          if (o && !(cur && cur.type === 'p' && !cur.isOcr && TERMINAL.test(cur.text) === false)) {
            type = 'li';
            content = text; // keep the visible number
          }
        }
      }

      // --- should it continue the block in progress? --------------------------
      let continues = false;
      if (cur) {
        const c: Cur = cur;
        const samePage = c.lastPage === p.page;
        if (type === 'p' && (c.type === 'p' || c.type === 'li')) {
          let ok = true;
          if (raw.gap) ok = false;
          if (ok && samePage && !isOcr && !c.isOcr) {
            const dy = raw.y - c.lastY;
            if (dy > 1.75 * Math.max(size, c.lastSize) || dy < -size) ok = false;
            if (ok && raw.x - c.minX > size * 1.0 && TERMINAL.test(c.text)) ok = false; // first-line indent
          }
          if (ok && !samePage && TERMINAL.test(c.text) && c.type === 'p') ok = false;
          // list items rarely wrap across a page break: only join if the text clearly continues
          if (ok && !samePage && c.type === 'li' && !/^[a-z]/.test(text)) ok = false;
          if (ok && typicalMax > 20 && c.lastLen < typicalMax * 0.55 && TERMINAL.test(c.text) && c.type === 'p') ok = false;
          continues = ok;
        } else if (type !== 'p' && type === c.type && type !== 'li' && samePage && !isOcr) {
          // multi-line heading
          const dy = raw.y - c.lastY;
          continues = dy >= 0 && dy < 1.6 * size && Math.abs(size - c.lastSize) < 0.5;
        }
      }

      if (continues && cur) {
        const c: Cur = cur;
        c.text = join(c.text, content);
        c.lastY = raw.y;
        c.lastSize = size;
        c.lastPage = p.page;
        c.minX = Math.min(c.minX, raw.x);
        c.lastLen = text.length;
      } else {
        flush();
        cur = {
          type,
          text: content,
          page: p.page,
          lastY: raw.y,
          lastSize: size,
          lastPage: p.page,
          minX: raw.x,
          lastLen: text.length,
          isOcr,
        };
      }
    }
  }
  flush();
  return out;
}

export interface Chapter {
  idx: number;
  title: string;
  page: number;
  level: 1 | 2 | 3;
}

/** Table-of-contents style chapter list derived from headings. */
export function extractChapters(blocks: { type: BlockType; text: string; page: number }[]): Chapter[] {
  const heads = blocks
    .map((b, idx) => ({ b, idx }))
    .filter(({ b }) => b.type === 'h1' || b.type === 'h2' || b.type === 'h3');
  const hasTop = heads.some(({ b }) => b.type === 'h1' || b.type === 'h2');
  return heads
    .filter(({ b }) => (hasTop ? b.type !== 'h3' : true))
    .map(({ b, idx }) => ({
      idx,
      title: b.text.length > 90 ? `${b.text.slice(0, 87)}…` : b.text,
      page: b.page,
      level: (b.type === 'h1' ? 1 : b.type === 'h2' ? 2 : 3) as 1 | 2 | 3,
    }));
}

export function countWords(blocks: { text: string }[]): number {
  let n = 0;
  for (const b of blocks) n += b.text.split(/\s+/).filter(Boolean).length;
  return n;
}

/** Split OCR plain text into lines, flagging paragraph breaks (blank lines). */
export function ocrTextToLines(text: string): PageLine[] {
  const lines: PageLine[] = [];
  let gap = false;
  for (const raw of text.split(/\r?\n/)) {
    const t = raw.trim();
    if (!t) {
      gap = true;
      continue;
    }
    lines.push({ t, s: 1, y: 0, x: 0, gap: gap && lines.length > 0 });
    gap = false;
  }
  return lines;
}
