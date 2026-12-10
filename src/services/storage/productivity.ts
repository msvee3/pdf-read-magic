import type { Block, Bookmark, DocRecord, Highlight, HighlightColor, Note, ReadingSession } from '@/types';
import { dayKey, uid } from '@/utils/misc';
import { db, guardQuota } from './db';

// ---------------------------------------------------------------- bookmarks
export async function addBookmark(
  docId: string,
  page: number,
  label: string,
  blockIdx?: number,
): Promise<Bookmark> {
  const bm: Bookmark = { id: uid(), docId, page, blockIdx, label: label.slice(0, 160), createdAt: Date.now() };
  await guardQuota(() => db.bookmarks.put(bm));
  return bm;
}
export const removeBookmark = (id: string) => db.bookmarks.delete(id);

// -------------------------------------------------------------- highlights
export async function addHighlight(
  h: Omit<Highlight, 'id' | 'createdAt'>,
): Promise<Highlight> {
  const rec: Highlight = { ...h, id: uid(), createdAt: Date.now() };
  await guardQuota(() => db.highlights.put(rec));
  return rec;
}
export async function removeHighlight(id: string): Promise<void> {
  await db.transaction('rw', db.highlights, db.notes, async () => {
    await db.highlights.delete(id);
    await db.notes.filter((n) => n.highlightId === id).delete();
  });
}
export const recolorHighlight = (id: string, color: HighlightColor) => db.highlights.update(id, { color });

// ------------------------------------------------------------------- notes
export async function addNote(n: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>): Promise<Note> {
  const now = Date.now();
  const rec: Note = { ...n, id: uid(), createdAt: now, updatedAt: now };
  await guardQuota(() => db.notes.put(rec));
  return rec;
}
export const updateNote = (id: string, text: string) => db.notes.update(id, { text, updatedAt: Date.now() });
export const removeNote = (id: string) => db.notes.delete(id);

/**
 * After the clean blocks of a document were rebuilt (e.g. after OCR added
 * pages) block indexes can shift. Re-anchor highlights/bookmarks by quote.
 */
export function reanchorHighlight(h: Highlight, blocks: Block[]): Highlight | null {
  const same = blocks[h.blockIdx];
  if (same && same.text.slice(h.start, h.end) === h.quote) return h;
  const candidates = blocks.filter((b) => b.page === h.page || Math.abs(b.page - h.page) <= 1);
  for (const b of candidates) {
    const at = b.text.indexOf(h.quote);
    if (at >= 0) return { ...h, blockIdx: b.idx, start: at, end: at + h.quote.length };
  }
  return null;
}

export async function reanchorDocument(docId: string, blocks: Block[]): Promise<void> {
  const hs = await db.highlights.where('docId').equals(docId).toArray();
  for (const h of hs) {
    const next = reanchorHighlight(h, blocks);
    if (next === null) await db.highlights.delete(h.id);
    else if (next !== h) await db.highlights.put(next);
  }
}

// ---------------------------------------------------------------- sessions
export async function recordReadingTime(docId: string, sessionId: string, start: number, seconds: number) {
  const rec: ReadingSession = { id: sessionId, docId, day: dayKey(start), start, seconds };
  await db.sessions.put(rec);
}

export interface Stats {
  todaySeconds: number;
  totalSeconds: number;
  streak: number;
  last7: { day: string; seconds: number }[];
  docsTotal: number;
  docsFinished: number;
  wordsRead: number;
}

export function computeStats(sessions: ReadingSession[], docs: DocRecord[], now = Date.now()): Stats {
  const byDay = new Map<string, number>();
  let total = 0;
  for (const s of sessions) {
    byDay.set(s.day, (byDay.get(s.day) ?? 0) + s.seconds);
    total += s.seconds;
  }
  const last7: Stats['last7'] = [];
  for (let i = 6; i >= 0; i--) {
    const d = dayKey(now - i * 86400000);
    last7.push({ day: d, seconds: byDay.get(d) ?? 0 });
  }
  let streak = 0;
  // streak counts consecutive days with reading; today may still be empty
  for (let i = 0; i < 400; i++) {
    const d = dayKey(now - i * 86400000);
    if ((byDay.get(d) ?? 0) >= 60) streak++;
    else if (i === 0) continue;
    else break;
  }
  const wordsRead = Math.round(docs.reduce((a, d) => a + d.wordCount * d.progress, 0));
  return {
    todaySeconds: byDay.get(dayKey(now)) ?? 0,
    totalSeconds: total,
    streak,
    last7,
    docsTotal: docs.length,
    docsFinished: docs.filter((d) => d.completedAt).length,
    wordsRead,
  };
}
