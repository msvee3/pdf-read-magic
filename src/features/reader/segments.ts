import type { HighlightColor } from '@/types';

export interface Range {
  id: string;
  start: number;
  end: number;
  kind: HighlightColor | 'search';
}

export interface Segment {
  text: string;
  /** innermost-last list of ranges covering this segment */
  ranges: Range[];
}

/** Split text into segments by range boundaries (overlaps allowed). */
export function segmentize(text: string, ranges: Range[]): Segment[] {
  if (ranges.length === 0) return [{ text, ranges: [] }];
  const cuts = new Set<number>([0, text.length]);
  for (const r of ranges) {
    cuts.add(Math.max(0, Math.min(text.length, r.start)));
    cuts.add(Math.max(0, Math.min(text.length, r.end)));
  }
  const pts = [...cuts].sort((a, b) => a - b);
  const out: Segment[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    if (a === b) continue;
    out.push({ text: text.slice(a, b), ranges: ranges.filter((r) => r.start < b && r.end > a) });
  }
  return out;
}

/** All case-insensitive occurrences of `query` in `text`. */
export function findMatches(text: string, query: string): { start: number; end: number }[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const hay = text.toLowerCase();
  const res: { start: number; end: number }[] = [];
  let from = 0;
  for (;;) {
    const at = hay.indexOf(q, from);
    if (at < 0 || res.length > 200) break;
    res.push({ start: at, end: at + q.length });
    from = at + q.length;
  }
  return res;
}

export interface SearchHit {
  blockIdx: number;
  page: number;
  snippet: string;
  count: number;
}

export function searchBlocks(
  blocks: { idx: number; page: number; text: string }[],
  query: string,
  limit = 300,
): SearchHit[] {
  const hits: SearchHit[] = [];
  for (const b of blocks) {
    const m = findMatches(b.text, query);
    if (m.length === 0) continue;
    const a = Math.max(0, m[0].start - 40);
    const e = Math.min(b.text.length, m[0].end + 70);
    hits.push({
      blockIdx: b.idx,
      page: b.page,
      snippet: `${a > 0 ? '…' : ''}${b.text.slice(a, e)}${e < b.text.length ? '…' : ''}`,
      count: m.length,
    });
    if (hits.length >= limit) break;
  }
  return hits;
}
