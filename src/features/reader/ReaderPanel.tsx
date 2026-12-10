import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Bookmark as BookmarkIcon, Highlighter, ListTree, Search, Trash2, StickyNote, LayoutGrid } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Dialog, IconButton, cx } from '@/components/ui';
import type { Block, Bookmark, Highlight, Note } from '@/types';
import { extractChapters } from '@/services/pdf/cleanText';
import { removeBookmark, removeHighlight, removeNote } from '@/services/storage/productivity';
import { searchBlocks } from './segments';
import { Thumbnails } from './Thumbnails';

export type PanelTab = 'contents' | 'search' | 'marks' | 'notes' | 'pages';

const TABS: { id: PanelTab; label: string; icon: typeof Search }[] = [
  { id: 'contents', label: 'Contents', icon: ListTree },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'marks', label: 'Bookmarks', icon: BookmarkIcon },
  { id: 'notes', label: 'Notes', icon: Highlighter },
  { id: 'pages', label: 'Pages', icon: LayoutGrid },
];

export function ReaderPanel({
  open,
  onClose,
  tab,
  setTab,
  blocks,
  bookmarks,
  highlights,
  notes,
  query,
  setQuery,
  pageCount,
  currentPage,
  getPdf,
  goBlock,
  goPage,
  onEditHighlight,
}: {
  open: boolean;
  onClose: () => void;
  tab: PanelTab;
  setTab: (t: PanelTab) => void;
  blocks: Block[];
  bookmarks: Bookmark[];
  highlights: Highlight[];
  notes: Note[];
  query: string;
  setQuery: (q: string) => void;
  pageCount: number;
  currentPage: number;
  getPdf: () => Promise<PDFDocumentProxy | null>;
  goBlock: (idx: number) => void;
  goPage: (p: number) => void;
  onEditHighlight: (h: Highlight) => void;
}) {
  const chapters = useMemo(() => extractChapters(blocks), [blocks]);
  const hits = useMemo(() => (tab === 'search' ? searchBlocks(blocks, query) : []), [blocks, query, tab]);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pdfRequested, setPdfRequested] = useState(false);
  if (tab === 'pages' && open && !pdfRequested) {
    setPdfRequested(true);
    void getPdf().then(setPdf);
  }

  const jump = (b?: number, page?: number) => {
    if (b !== undefined) goBlock(b);
    else if (page !== undefined) goPage(page);
    onClose();
  };

  return (
    <Dialog open={open} onClose={onClose} title="Document" wide sheet>
      <div role="tablist" className="no-scrollbar -mx-1 mb-3 flex gap-1 overflow-x-auto px-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold',
              tab === t.id ? 'bg-primary text-on-primary' : 'bg-surface-2 text-muted',
            )}
          >
            <t.icon size={16} /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'contents' &&
        (chapters.length === 0 ? (
          <p className="py-8 text-center text-muted">No chapters or headings were detected in this document.</p>
        ) : (
          <ul className="divide-y divide-line">
            {chapters.map((c) => (
              <li key={c.idx}>
                <button
                  onClick={() => jump(c.idx)}
                  className="flex w-full items-baseline justify-between gap-3 py-3 text-left hover:text-primary"
                  style={{ paddingLeft: (c.level - 1) * 16 }}
                >
                  <span className={cx(c.level === 1 ? 'font-bold' : 'font-medium')}>{c.title}</span>
                  <span className="shrink-0 text-xs text-muted">p. {c.page}</span>
                </button>
              </li>
            ))}
          </ul>
        ))}

      {tab === 'search' && (
        <div>
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search in this document…"
            aria-label="Search in document"
            className="mb-3 h-12 w-full rounded-xl border border-line bg-surface-2 px-4 outline-none focus:border-primary"
          />
          {query.trim().length >= 2 && (
            <p className="mb-2 text-xs font-semibold text-muted">
              {hits.length === 0 ? 'No results' : `${hits.length}${hits.length >= 300 ? '+' : ''} paragraphs match`}
            </p>
          )}
          <ul className="divide-y divide-line">
            {hits.map((h) => (
              <li key={h.blockIdx}>
                <button onClick={() => jump(h.blockIdx, h.page)} className="w-full py-3 text-left hover:text-primary">
                  <div className="text-xs font-semibold text-muted">
                    Page {h.page} · {h.count} match{h.count > 1 ? 'es' : ''}
                  </div>
                  <div className="text-[15px]">{h.snippet}</div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'marks' &&
        (bookmarks.length === 0 ? (
          <p className="py-8 text-center text-muted">No bookmarks yet. Bookmark a page from the toolbar, or tap a paragraph to bookmark it.</p>
        ) : (
          <ul className="divide-y divide-line">
            {[...bookmarks]
              .sort((a, b) => a.page - b.page)
              .map((b) => (
                <li key={b.id} className="flex items-center gap-2">
                  <button onClick={() => jump(b.blockIdx, b.page)} className="min-w-0 flex-1 py-3 text-left hover:text-primary">
                    <div className="text-xs font-semibold text-muted">
                      Page {b.page}
                      {b.blockIdx !== undefined ? ' · paragraph' : ''}
                    </div>
                    <div className="truncate text-[15px]">{b.label}</div>
                  </button>
                  <IconButton label="Delete bookmark" onClick={() => void removeBookmark(b.id)}>
                    <Trash2 size={18} />
                  </IconButton>
                </li>
              ))}
          </ul>
        ))}

      {tab === 'notes' &&
        (highlights.length === 0 && notes.length === 0 ? (
          <p className="py-8 text-center text-muted">Select text in Clean mode to highlight it or attach a note.</p>
        ) : (
          <div className="space-y-5">
            {highlights.length > 0 && (
              <section>
                <h3 className="mb-1 flex items-center gap-2 text-sm font-bold">
                  <Highlighter size={16} /> Highlights
                </h3>
                <ul className="divide-y divide-line">
                  {[...highlights]
                    .sort((a, b) => a.page - b.page || a.blockIdx - b.blockIdx || a.start - b.start)
                    .map((h) => {
                      const note = notes.find((n) => n.highlightId === h.id);
                      return (
                        <li key={h.id} className="flex items-start gap-2">
                          <button onClick={() => jump(h.blockIdx, h.page)} className="min-w-0 flex-1 py-3 text-left">
                            <div className="text-xs font-semibold text-muted">Page {h.page}</div>
                            <mark className={cx('hl', `hl-${h.color}`)} style={{ color: 'inherit' }}>
                              {h.quote}
                            </mark>
                            {note && <div className="mt-1 text-sm text-muted">📝 {note.text}</div>}
                          </button>
                          <IconButton label="Edit highlight" onClick={() => onEditHighlight(h)}>
                            <StickyNote size={18} />
                          </IconButton>
                        </li>
                      );
                    })}
                </ul>
              </section>
            )}
            {notes.filter((n) => !n.highlightId).length > 0 && (
              <section>
                <h3 className="mb-1 flex items-center gap-2 text-sm font-bold">
                  <StickyNote size={16} /> Notes
                </h3>
                <ul className="divide-y divide-line">
                  {notes
                    .filter((n) => !n.highlightId)
                    .map((n) => (
                      <li key={n.id} className="flex items-start gap-2">
                        <button onClick={() => jump(n.blockIdx, n.page)} className="min-w-0 flex-1 py-3 text-left">
                          <div className="text-xs font-semibold text-muted">Page {n.page}</div>
                          <div>{n.text}</div>
                          {n.quote && <div className="mt-1 truncate text-sm text-muted">“{n.quote}”</div>}
                        </button>
                        <IconButton label="Delete note" onClick={() => void removeNote(n.id)}>
                          <Trash2 size={18} />
                        </IconButton>
                      </li>
                    ))}
                </ul>
              </section>
            )}
          </div>
        ))}

      {tab === 'pages' &&
        (pdf ? (
          <Thumbnails pdf={pdf} pageCount={pageCount} current={currentPage} onPick={(p) => jump(undefined, p)} />
        ) : (
          <p className="py-8 text-center text-muted">Loading pages…</p>
        ))}
    </Dialog>
  );
}

export { removeHighlight };
