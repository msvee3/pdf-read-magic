import { Bookmark, Download, Highlighter, StickyNote, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, EmptyState, IconButton, PageHeader, cx } from '@/components/ui';
import { useLive } from '@/hooks/useLive';
import { shareOrDownload } from '@/services/platform/native';
import { db } from '@/services/storage/db';
import { buildMarkdown, collectExportInputs } from '@/services/storage/exporter';
import { removeBookmark, removeHighlight, removeNote } from '@/services/storage/productivity';
import { toast } from '@/state/toast';
import type { DocRecord } from '@/types';

type Tab = 'bookmarks' | 'highlights' | 'notes';

export default function Saved() {
  const [tab, setTab] = useState<Tab>('bookmarks');
  const docs = useLive(() => db.docs.toArray(), [], [] as DocRecord[]);
  const bookmarks = useLive(() => db.bookmarks.orderBy('createdAt').reverse().toArray(), [], []);
  const highlights = useLive(() => db.highlights.orderBy('createdAt').reverse().toArray(), [], []);
  const notes = useLive(() => db.notes.orderBy('createdAt').reverse().toArray(), [], []);
  const title = useMemo(() => new Map(docs.map((d) => [d.id, d.title])), [docs]);

  const doExport = async (what: { highlights: boolean; notes: boolean; bookmarks?: boolean }, name: string) => {
    const md = buildMarkdown(await collectExportInputs(), what);
    await shareOrDownload(name, md, 'text/markdown', name);
    toast.success('Export ready');
  };

  const tabs: { id: Tab; label: string; icon: typeof Bookmark; n: number }[] = [
    { id: 'bookmarks', label: 'Bookmarks', icon: Bookmark, n: bookmarks.length },
    { id: 'highlights', label: 'Highlights', icon: Highlighter, n: highlights.length },
    { id: 'notes', label: 'Notes', icon: StickyNote, n: notes.length },
  ];
  const link = (docId: string, page: number, blockIdx?: number) =>
    `/read/${docId}${blockIdx !== undefined ? `?block=${blockIdx}` : `?page=${page}`}`;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-8 pt-4 sm:px-6">
      <PageHeader title="Saved" subtitle="Bookmarks, highlights and notes from all your documents" />
      <div role="tablist" aria-label="Saved items" className="mb-5 flex rounded-2xl bg-surface-2 p-1">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={cx('inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-1 text-[13px] font-semibold transition', tab === t.id ? 'bg-surface text-primary shadow-card' : 'text-muted')}>
            <t.icon size={16} className="shrink-0" /> <span className="truncate">{t.label}</span>
            {t.n > 0 && <span className={cx('rounded-full px-1.5 text-[11px] leading-5', tab === t.id ? 'bg-accent-soft' : 'bg-line/70')}>{t.n}</span>}
          </button>
        ))}
      </div>

      {tab === 'bookmarks' && (bookmarks.length === 0 ? (
        <EmptyState icon={<Bookmark size={36} />} title="No bookmarks yet" text="Bookmark a page or tap a paragraph in the reader to save your place." />
      ) : (
        <Card className="divide-y divide-line">
          {bookmarks.map((b) => (
            <div key={b.id} className="flex items-center gap-2 pr-2">
              <Link to={link(b.docId, b.page, b.blockIdx)} className="min-w-0 flex-1 p-4">
                <div className="text-xs font-bold text-primary">{title.get(b.docId) ?? 'Deleted document'} · p. {b.page}</div>
                <div className="truncate">{b.label}</div>
              </Link>
              <IconButton label="Delete bookmark" onClick={() => void removeBookmark(b.id)}><Trash2 size={18} /></IconButton>
            </div>
          ))}
        </Card>
      ))}

      {tab === 'highlights' && (highlights.length === 0 ? (
        <EmptyState icon={<Highlighter size={36} />} title="No highlights yet" text="Select text in the Clean reading mode to highlight it." />
      ) : (
        <>
          <div className="mb-3 flex justify-end">
            <Button variant="secondary" size="sm" onClick={() => void doExport({ highlights: true, notes: false }, 'ReadEase highlights.md')}>
              <Download size={16} /> Export highlights
            </Button>
          </div>
          <Card className="divide-y divide-line">
            {highlights.map((h) => (
              <div key={h.id} className="flex items-start gap-2 pr-2">
                <Link to={link(h.docId, h.page, h.blockIdx)} className="min-w-0 flex-1 p-4">
                  <div className="mb-1 text-xs font-bold text-primary">{title.get(h.docId) ?? 'Deleted document'} · p. {h.page}</div>
                  <mark className={`hl hl-${h.color}`}>{h.quote}</mark>
                </Link>
                <IconButton label="Delete highlight" onClick={() => void removeHighlight(h.id)} className="mt-2"><Trash2 size={18} /></IconButton>
              </div>
            ))}
          </Card>
        </>
      ))}

      {tab === 'notes' && (notes.length === 0 ? (
        <EmptyState icon={<StickyNote size={36} />} title="No notes yet" text="Tap a paragraph or highlight in the reader to attach a note." />
      ) : (
        <>
          <div className="mb-3 flex justify-end">
            <Button variant="secondary" size="sm" onClick={() => void doExport({ highlights: true, notes: true, bookmarks: false }, 'ReadEase notes.md')}>
              <Download size={16} /> Export notes
            </Button>
          </div>
          <Card className="divide-y divide-line">
            {notes.map((n) => (
              <div key={n.id} className="flex items-start gap-2 pr-2">
                <Link to={link(n.docId, n.page, n.blockIdx)} className="min-w-0 flex-1 p-4">
                  <div className="mb-1 text-xs font-bold text-primary">{title.get(n.docId) ?? 'Deleted document'} · p. {n.page}</div>
                  <div>{n.text}</div>
                  {n.quote && <div className="mt-1 truncate text-sm text-muted">“{n.quote}”</div>}
                </Link>
                <IconButton label="Delete note" onClick={() => void removeNote(n.id)} className="mt-2"><Trash2 size={18} /></IconButton>
              </div>
            ))}
          </Card>
        </>
      ))}
    </div>
  );
}
