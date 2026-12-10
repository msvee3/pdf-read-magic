import type { Bookmark, DocRecord, Highlight, Note } from '@/types';
import { db } from './db';

export interface ExportInput {
  doc: DocRecord;
  highlights: Highlight[];
  notes: Note[];
  bookmarks: Bookmark[];
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const quote = (s: string) =>
  s
    .split(/\r?\n/)
    .map((l) => `> ${l}`)
    .join('\n');

export function buildMarkdown(
  inputs: ExportInput[],
  what: { highlights: boolean; notes: boolean; bookmarks?: boolean },
  now = new Date(),
): string {
  const out: string[] = [`# ReadEase export`, '', `_${now.toISOString().slice(0, 10)}_`, ''];
  for (const { doc, highlights, notes, bookmarks } of inputs) {
    const hs = what.highlights ? [...highlights].sort((a, b) => a.page - b.page || a.blockIdx - b.blockIdx || a.start - b.start) : [];
    const standalone = what.notes ? notes.filter((n) => !n.highlightId) : [];
    const bms = what.bookmarks ? bookmarks : [];
    if (!hs.length && !standalone.length && !bms.length && !(what.notes && notes.length)) continue;
    out.push(`## ${oneLine(doc.title)}`, '');
    if (hs.length) {
      out.push('### Highlights', '');
      for (const h of hs) {
        out.push(`${quote(oneLine(h.quote))}`, `— page ${h.page}`, '');
        const n = what.notes ? notes.find((x) => x.highlightId === h.id) : undefined;
        if (n) out.push(`**Note:** ${oneLine(n.text)}`, '');
      }
    }
    if (standalone.length) {
      out.push('### Notes', '');
      for (const n of [...standalone].sort((a, b) => a.page - b.page)) {
        out.push(`- **p. ${n.page}** – ${oneLine(n.text)}${n.quote ? ` (re: “${oneLine(n.quote).slice(0, 100)}”)` : ''}`);
      }
      out.push('');
    }
    if (bms.length) {
      out.push('### Bookmarks', '');
      for (const b of [...bms].sort((a, b) => a.page - b.page)) out.push(`- p. ${b.page} – ${oneLine(b.label)}`);
      out.push('');
    }
  }
  if (out.length <= 4) out.push('_Nothing to export yet._', '');
  return out.join('\n');
}

export async function collectExportInputs(docIds?: string[]): Promise<ExportInput[]> {
  const docs = (await db.docs.toArray()).filter((d) => !docIds || docIds.includes(d.id));
  const res: ExportInput[] = [];
  for (const doc of docs) {
    res.push({
      doc,
      highlights: await db.highlights.where('docId').equals(doc.id).toArray(),
      notes: await db.notes.where('docId').equals(doc.id).toArray(),
      bookmarks: await db.bookmarks.where('docId').equals(doc.id).toArray(),
    });
  }
  return res;
}
