import type { PageLine } from '@/types';

/** A positioned piece of text in top-down page coordinates. */
export interface Item {
  str: string;
  x: number;
  y: number; // distance from top (baseline)
  w: number;
  s: number; // font size
}

interface Run {
  t: string;
  x: number;
  y: number;
  w: number;
  s: number;
}

function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)] ?? 0;
}

/** Group items into rows (shared baseline) and merge nearby items into runs. */
function toRows(items: Item[]): Run[][] {
  const sorted = items.filter((i) => i.str.trim() !== '').sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Item[][] = [];
  for (const it of sorted) {
    const row = rows[rows.length - 1];
    if (row) {
      const ref = row.reduce((m, r) => Math.max(m, r.s), 0);
      const rowY = row[0].y;
      if (Math.abs(it.y - rowY) <= Math.max(1, ref * 0.45)) {
        row.push(it);
        continue;
      }
    }
    rows.push([it]);
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    const runs: Run[] = [];
    for (const it of row) {
      const last = runs[runs.length - 1];
      const size = Math.max(it.s, 1);
      if (last) {
        const gap = it.x - (last.x + last.w);
        if (gap <= size * 2.5) {
          const needSpace = gap > size * 0.18 && !/\s$/.test(last.t) && !/^\s/.test(it.str);
          const wl = last.t.length;
          const wi = it.str.length;
          last.t += (needSpace ? ' ' : '') + it.str;
          last.s = wi >= wl ? it.s : last.s; // dominant size
          last.w = it.x + it.w - last.x;
          continue;
        }
      }
      runs.push({ t: it.str, x: it.x, y: it.y, w: it.w, s: it.s });
    }
    return runs;
  });
}

/** Find a vertical gutter that no run crosses, near the page middle. */
function findGutter(rows: Run[][], pageWidth: number): [number, number] | null {
  const runs = rows.flat();
  if (runs.length < 12) return null;
  const lo = pageWidth * 0.3;
  const hi = pageWidth * 0.7;
  let best: [number, number] | null = null;
  let start: number | null = null;
  for (let gx = lo; gx <= hi; gx += 2) {
    const clear = !runs.some((r) => r.x < gx && r.x + r.w > gx);
    if (clear && start === null) start = gx;
    if ((!clear || gx + 2 > hi) && start !== null) {
      const end = clear ? gx : gx - 2;
      if (!best || end - start > best[1] - best[0]) best = [start, end];
      start = null;
    }
  }
  if (!best || best[1] - best[0] < median(runs.map((r) => r.s)) * 0.9) return null;
  const mid = (best[0] + best[1]) / 2;
  const bothSides = rows.filter(
    (row) => row.some((r) => r.x + r.w <= mid) && row.some((r) => r.x >= mid),
  ).length;
  return bothSides >= Math.max(4, rows.length * 0.3) ? best : null;
}

export function itemsToLines(items: Item[], pageWidth: number): PageLine[] {
  const rows = toRows(items);
  if (rows.length === 0) return [];
  const mk = (runs: Run[]): PageLine => {
    const widest = runs.reduce((m, r) => (r.t.length > m.t.length ? r : m), runs[0]);
    return { t: runs.map((r) => r.t).join(' '), s: widest.s, y: runs[0].y, x: runs[0].x };
  };

  const gutter = findGutter(rows, pageWidth);
  if (!gutter) return rows.map(mk);

  const mid = (gutter[0] + gutter[1]) / 2;
  const out: PageLine[] = [];
  let left: Run[][] = [];
  let right: Run[][] = [];
  const flush = () => {
    for (const col of [left, right]) for (const r of col) out.push(mk(r));
    left = [];
    right = [];
  };
  for (const row of rows) {
    const spanning = row.some((r) => r.x < gutter[0] && r.x + r.w > gutter[1]);
    if (spanning) {
      flush();
      out.push(mk(row));
      continue;
    }
    const l = row.filter((r) => r.x + r.w / 2 < mid);
    const r = row.filter((r) => r.x + r.w / 2 >= mid);
    if (l.length) left.push(l);
    if (r.length) right.push(r);
  }
  flush();
  return out;
}
