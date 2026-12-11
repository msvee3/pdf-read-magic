import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowLeft, Bookmark, BookOpenText, FileText, Headphones, Highlighter, ListTree, Maximize2, Minimize2,
  Minus, Plus, Search, ScanText, Trash2, Type, Volume2, Copy,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, Dialog, IconButton, Progress, Segmented, cx } from '@/components/ui';
import { OcrDialog } from '@/features/ocr/OcrDialog';
import { CleanView, type CleanViewHandle } from '@/features/reader/CleanView';
import { PdfView, type PdfViewHandle } from '@/features/reader/PdfView';
import { ReaderPanel, type PanelTab } from '@/features/reader/ReaderPanel';
import { TypographySheet } from '@/features/reader/TypographySheet';
import { useReadingTimer } from '@/features/reader/useReadingTimer';
import { FullPlayer, MiniPlayer } from '@/features/tts/Player';
import { useLive } from '@/hooks/useLive';
import { ads } from '@/services/ads';
import { openPdf } from '@/services/pdf/pdfjs';
import { marksLookMissing } from '@/services/pdf/tamil';
import { db } from '@/services/storage/db';
import { getBlocks, getPdfBlob, updateDoc } from '@/services/storage/documents';
import {
  addBookmark, addHighlight, addNote, recolorHighlight, removeBookmark, removeHighlight, removeNote, updateNote,
} from '@/services/storage/productivity';
import { usePrefs } from '@/state/prefs';
import { sessionFlags } from '@/state/session';
import { toast } from '@/state/toast';
import { ttsController, useTts } from '@/state/tts';
import { debounce } from '@/utils/misc';
import type { Block, DocRecord, Highlight, HighlightColor } from '@/types';

const WIDTHS = { narrow: 560, medium: 720, wide: 940 } as const;
const COLORS: HighlightColor[] = ['yellow', 'green', 'blue', 'pink'];

type Mode = 'clean' | 'original';

interface EditorTarget {
  highlight?: Highlight;
  blockIdx?: number;
  page: number;
  quote?: string;
}

function selectionRanges(container: HTMLElement, blocks: Block[]): { blockIdx: number; start: number; end: number }[] | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const r = sel.getRangeAt(0);
  const owner = (n: Node) => (n instanceof Element ? n : n.parentElement)?.closest<HTMLElement>('[data-block]') ?? null;
  const a = owner(r.startContainer);
  const b = owner(r.endContainer);
  if (!a || !b || !container.contains(a) || !container.contains(b)) return null;
  const s = Number(a.dataset.block);
  const e = Number(b.dataset.block);
  const offset = (el: HTMLElement, node: Node, off: number, fallback: number): number => {
    const t = el.querySelector('[data-text]');
    if (!t || !t.contains(node)) return fallback;
    const rr = document.createRange();
    rr.selectNodeContents(t);
    rr.setEnd(node, off);
    return rr.toString().length;
  };
  const out: { blockIdx: number; start: number; end: number }[] = [];
  for (let i = s; i <= e; i++) {
    const blk = blocks[i];
    if (!blk) continue;
    const start = i === s ? offset(a, r.startContainer, r.startOffset, 0) : 0;
    const end = i === e ? offset(b, r.endContainer, r.endOffset, blk.text.length) : blk.text.length;
    if (end > start) out.push({ blockIdx: i, start, end });
  }
  return out.length ? out : null;
}

export default function Reader() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const [search] = useSearchParams();
  const prefs = usePrefs((s) => s.prefs);
  const setPrefs = usePrefs((s) => s.setPrefs);
  const ttsPrefs = usePrefs((s) => s.tts);

  const doc = useLive(() => db.docs.get(id), [id], undefined);
  const blocks = useLive(() => getBlocks(id), [id], null as Block[] | null);
  const highlights = useLive(() => db.highlights.where('docId').equals(id).toArray(), [id], [] as Highlight[]);
  const bookmarks = useLive(() => db.bookmarks.where('docId').equals(id).toArray(), [id], []);
  const notes = useLive(() => db.notes.where('docId').equals(id).toArray(), [id], []);

  const [mode, setMode] = useState<Mode | null>(null);
  const [zoom, setZoom] = useState(1);
  const [page, setPage] = useState(1);
  const [chrome, setChrome] = useState(true);
  const [fs, setFs] = useState(false);
  const [panel, setPanel] = useState<{ open: boolean; tab: PanelTab }>({ open: false, tab: 'contents' });
  const [query, setQuery] = useState('');
  const [typo, setTypo] = useState(false);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [fullPlayer, setFullPlayer] = useState(false);
  const [gotoOpen, setGotoOpen] = useState(false);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const [sel, setSel] = useState<{ blockIdx: number; start: number; end: number }[] | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const cleanRef = useRef<CleanViewHandle>(null);
  const pdfViewRef = useRef<PdfViewHandle>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const pdfPromise = useRef<Promise<PDFDocumentProxy | null> | null>(null);
  const pos = useRef({ block: 0, page: 1, ready: false });
  const pending = useRef<Partial<DocRecord>>({});
  const docRef = useRef<DocRecord | undefined>(undefined);
  docRef.current = doc;

  const tts = useTts();
  useReadingTimer(doc?.id);

  // ---- initial state from the stored document (once) -----------------------
  useEffect(() => {
    if (!doc || pos.current.ready) return;
    const qBlock = search.get('block');
    const qPage = search.get('page');
    pos.current = { block: qBlock !== null ? Number(qBlock) || 0 : doc.currentBlock, page: qPage !== null ? Number(qPage) || 1 : doc.currentPage, ready: true };
    setPage(pos.current.page);
    const noText = doc.kind === 'scanned' && doc.ocrPages.length === 0;
    setMode(noText ? 'original' : prefs.defaultMode);
    void updateDoc(doc.id, { lastOpenedAt: Date.now() });
  }, [doc, prefs.defaultMode, search]);

  useEffect(() => {
    if (doc === undefined) return;
    void db.docs.get(id).then((d) => !d && nav('/', { replace: true }));
  }, [id, doc, nav]);

  // ---- lifecycle for ads / back handling ------------------------------------
  useEffect(() => {
    ads.ctx.inReader = true;
    sessionFlags.readSomething = true;
    return () => {
      ads.ctx.inReader = false;
    };
  }, []);

  // ---- persistence of reading position -------------------------------------
  const flush = useMemo(
    () =>
      debounce(() => {
        const patch = pending.current;
        pending.current = {};
        if (Object.keys(patch).length) void updateDoc(id, patch);
      }, 700),
    [id],
  );
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush.flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      flush.flush();
    };
  }, [flush]);

  const savePosition = useCallback(
    (p: { block?: number; page?: number; progress: number }) => {
      const patch: Partial<DocRecord> = { progress: Math.max(0, Math.min(1, p.progress)) };
      if (p.block !== undefined) patch.currentBlock = p.block;
      if (p.page !== undefined) patch.currentPage = p.page;
      const d = docRef.current;
      if (d && !d.completedAt && patch.progress! >= 0.97 && (d.pageCount > 1 || (blocks?.length ?? 0) > 3)) {
        patch.completedAt = Date.now();
        sessionFlags.docCompleted = true;
        toast.success('Finished! 🎉');
      }
      pending.current = { ...pending.current, ...patch };
      flush();
    },
    [flush, blocks],
  );

  const onTopBlock = useCallback(
    (idx: number) => {
      if (!blocks || blocks.length === 0) return;
      const b = blocks[Math.min(idx, blocks.length - 1)];
      pos.current.block = b.idx;
      pos.current.page = b.page;
      setPage(b.page);
      savePosition({ block: b.idx, page: b.page, progress: (b.idx + 1) / blocks.length });
    },
    [blocks, savePosition],
  );

  const onPdfPage = useCallback(
    (p: number) => {
      pos.current.page = p;
      setPage(p);
      const first = blocks?.find((b) => b.page >= p);
      if (first) pos.current.block = first.idx;
      savePosition({ page: p, block: first?.idx, progress: p / Math.max(1, docRef.current?.pageCount ?? 1) });
    },
    [blocks, savePosition],
  );

  // ---- PDF loading (original mode, thumbnails) -----------------------------
  const getPdf = useCallback((): Promise<PDFDocumentProxy | null> => {
    if (pdfPromise.current) return pdfPromise.current;
    pdfPromise.current = (async () => {
      const d = docRef.current;
      if (!d) return null;
      try {
        const blob = await getPdfBlob(d);
        if (!blob) throw new Error('The original PDF is missing from local storage.');
        const p = await openPdf(await blob.arrayBuffer(), { name: d.title, cacheKey: d.id });
        setPdf(p);
        return p;
      } catch (e) {
        setPdfError((e as Error).message);
        pdfPromise.current = null;
        return null;
      }
    })();
    return pdfPromise.current;
  }, []);
  useEffect(() => {
    if (mode === 'original' && doc) void getPdf();
  }, [mode, doc, getPdf]);
  useEffect(
    () => () => {
      void pdfPromise.current?.then((p) => p?.loadingTask.destroy());
    },
    [],
  );

  // ---- mode switching keeps the reading position --------------------------
  const switchMode = (m: Mode) => {
    if (m === mode) return;
    setFocused(null);
    setMode(m);
  };

  // ---- text-to-speech ------------------------------------------------------
  const listen = useCallback(
    (fromBlock?: number) => {
      const d = docRef.current;
      if (!d || !blocks || blocks.length === 0) {
        toast.info('There is no readable text yet. Run OCR first for scanned documents.');
        return;
      }
      let start = fromBlock;
      if (start === undefined) {
        if (mode === 'clean') start = cleanRef.current?.topBlock() ?? pos.current.block;
        else start = blocks.find((b) => b.page >= pos.current.page)?.idx ?? 0;
      }
      void tts.readDocument(d.id, d.title, blocks, start);
    },
    [blocks, mode, tts],
  );

  const toggleListen = () => {
    const st = tts.snap.state;
    if (st !== 'idle' && tts.docId === id) void ttsController.toggle();
    else listen();
  };

  // auto-scroll with the voice
  useEffect(() => {
    if (!ttsPrefs.autoScroll || tts.docId !== id) return;
    if (mode === 'clean' && tts.currentBlock !== null) cleanRef.current?.scrollToBlock(tts.currentBlock, true, 'center');
    else if (mode === 'original' && tts.currentPage) {
      if (tts.currentPage !== pos.current.page) pdfViewRef.current?.scrollToPage(tts.currentPage, true);
    }
  }, [tts.currentBlock, tts.currentPage, tts.docId, id, mode, ttsPrefs.autoScroll]);

  // ---- selection handling ---------------------------------------------------
  useEffect(() => {
    if (mode !== 'clean') return;
    const on = () => {
      const c = scroller.current;
      if (!c || !blocks) return;
      setSel(selectionRanges(c, blocks));
    };
    document.addEventListener('selectionchange', on);
    return () => document.removeEventListener('selectionchange', on);
  }, [mode, blocks]);

  const selText = useMemo(
    () => (sel && blocks ? sel.map((r) => blocks[r.blockIdx].text.slice(r.start, r.end)).join(' ') : ''),
    [sel, blocks],
  );

  const highlightSelection = async (color: HighlightColor): Promise<Highlight | undefined> => {
    if (!sel || !blocks || !doc) return;
    let first: Highlight | undefined;
    for (const r of sel) {
      const b = blocks[r.blockIdx];
      const h = await addHighlight({
        docId: doc.id, blockIdx: r.blockIdx, start: r.start, end: r.end,
        quote: b.text.slice(r.start, r.end), page: b.page, color,
      });
      first ??= h;
    }
    window.getSelection()?.removeAllRanges();
    setSel(null);
    return first;
  };

  // ---- bookmarks -----------------------------------------------------------
  const pageBookmark = bookmarks.find((b) => b.page === page && b.blockIdx === undefined);
  const togglePageBookmark = async () => {
    if (!doc) return;
    if (pageBookmark) return void removeBookmark(pageBookmark.id);
    const first = blocks?.find((b) => b.page === page);
    await addBookmark(doc.id, page, first?.text.slice(0, 120) || `Page ${page}`);
    toast.success(`Bookmarked page ${page}`);
  };
  const toggleBlockBookmark = async (idx: number) => {
    if (!doc || !blocks) return;
    const ex = bookmarks.find((b) => b.blockIdx === idx);
    if (ex) return void removeBookmark(ex.id);
    await addBookmark(doc.id, blocks[idx].page, blocks[idx].text.slice(0, 120), idx);
    toast.success('Paragraph bookmarked');
  };

  // ---- navigation helpers ---------------------------------------------------
  const goBlock = (idx: number) => {
    if (mode === 'clean') cleanRef.current?.scrollToBlock(idx);
    else if (blocks?.[idx]) pdfViewRef.current?.scrollToPage(blocks[idx].page);
    setFocused(idx);
  };
  const goPage = (p: number) => {
    if (mode === 'original') pdfViewRef.current?.scrollToPage(p);
    else {
      const b = blocks?.find((x) => x.page >= p);
      if (b) cleanRef.current?.scrollToBlock(b.idx);
    }
  };
  const openPanel = (tab: PanelTab) => setPanel({ open: true, tab });

  const toggleFs = async () => {
    const next = !fs;
    setFs(next);
    try {
      if (next) await document.documentElement.requestFullscreen?.();
      else if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      /* fullscreen API unavailable (e.g. iOS WebView): immersive mode only */
    }
  };
  useEffect(() => {
    const on = () => !document.fullscreenElement && setFs(false);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  const leave = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    nav('/library');
  };

  // keyboard: page navigation in original mode
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (mode === 'original') {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') pdfViewRef.current?.scrollToPage(Math.min((docRef.current?.pageCount ?? 1), pos.current.page + 1));
        if (e.key === 'ArrowLeft' || e.key === 'PageUp') pdfViewRef.current?.scrollToPage(Math.max(1, pos.current.page - 1));
      }
      if (e.key === '/' ) { e.preventDefault(); openPanel('search'); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [mode]);

  // ---- derived -------------------------------------------------------------
  const bookmarkedBlocks = useMemo(() => new Set(bookmarks.filter((b) => b.blockIdx !== undefined).map((b) => b.blockIdx!)), [bookmarks]);
  const notedBlocks = useMemo(() => new Set(notes.filter((n) => n.blockIdx !== undefined).map((n) => n.blockIdx!)), [notes]);
  const sizes = useMemo(() => (doc?.pageSizes?.length ? doc.pageSizes.map(([w, h]) => ({ w, h })) : []), [doc]);
  // Tamil PDFs whose text layer lost letter marks (தி, கி …): only OCR can restore them.
  const marksMissing = useMemo(() => !!blocks && marksLookMissing(blocks.map((b) => b.text)), [blocks]);

  if (doc === undefined || mode === null || blocks === null) {
    return <div className="flex h-full items-center justify-center text-muted">Opening…</div>;
  }

  const hasText = blocks.length > 0;
  const needsOcr = doc.emptyPages.some((p) => !doc.ocrPages.includes(p));
  const progress = doc.progress;
  const listening = tts.snap.state !== 'idle' && tts.docId === id;

  return (
    <div className="relative flex h-full flex-col bg-[var(--reader-bg)]" data-testid="reader">
      {/* ------------------------------------------------------------ header */}
      {chrome && !fs && (
        <header className="safe-top safe-x z-20 flex items-center gap-1 border-b border-line bg-surface px-2" style={{ minHeight: 56 }}>
          <IconButton label="Back to library" onClick={leave}>
            <ArrowLeft size={22} />
          </IconButton>
          <h1 className="min-w-0 flex-1 truncate px-1 text-[15px] font-bold" title={doc.title}>
            {doc.title}
          </h1>
          <Segmented
            label="Reading mode"
            value={mode}
            onChange={switchMode}
            options={[
              { value: 'clean', label: <span className="inline-flex items-center gap-1"><BookOpenText size={15} /> Clean</span> },
              { value: 'original', label: <span className="inline-flex items-center gap-1"><FileText size={15} /> PDF</span> },
            ]}
          />
        </header>
      )}
      {fs && (
        <IconButton label="Exit fullscreen" onClick={toggleFs} className="absolute right-2 z-30 bg-surface/90 shadow-card" style={{ top: 'calc(var(--sat) + 8px)' }}>
          <Minimize2 size={20} />
        </IconButton>
      )}

      {/* -------------------------------------------------------------- body */}
      <main className="relative min-h-0 flex-1">
        {mode === 'clean' ? (
          <div
            ref={scroller}
            className="absolute inset-0 overflow-y-auto"
            style={{ ['--reader-size' as string]: `${prefs.fontSize}px`, ['--reader-lh' as string]: prefs.lineHeight }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setChrome((c) => !c);
            }}
          >
            <article className={cx('reader-text mx-auto px-6 py-8', `font-${prefs.fontFamily}`)} style={{ maxWidth: WIDTHS[prefs.contentWidth] + 48 }}>
              {!hasText ? (
                <div className="py-16 text-center font-sans">
                  <ScanText size={40} className="mx-auto mb-3 text-primary" />
                  <h2 className="text-lg font-bold">No selectable text found</h2>
                  <p className="mx-auto mt-2 max-w-sm text-muted">
                    This looks like a scanned document. Run OCR to turn it into readable text, or view the original PDF.
                  </p>
                  <div className="mt-5 flex justify-center gap-2">
                    <Button onClick={() => setOcrOpen(true)}>
                      <ScanText size={18} /> Run OCR
                    </Button>
                    <Button variant="secondary" onClick={() => switchMode('original')}>
                      View PDF
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {marksMissing && (
                    <div className="mb-6 rounded-2xl bg-accent-soft p-4 font-sans text-sm" role="note">
                      <strong className="block">Some Tamil letters are missing marks (like தி, நி, கி)</strong>
                      <span className="mt-1 block text-muted">
                        This PDF does not contain them in its text, so they cannot be shown or read aloud. Re-reading the pages with OCR gives the correct text.
                      </span>
                      <Button
                        size="sm"
                        className="mt-3"
                        onClick={() => {
                          setPrefs({ ocrLanguages: ['tam', 'eng'] });
                          setOcrOpen(true);
                        }}
                      >
                        <ScanText size={16} /> Fix with OCR
                      </Button>
                    </div>
                  )}
                  <CleanView
                    blocks={blocks}
                    highlights={highlights}
                    bookmarkedBlocks={bookmarkedBlocks}
                    notedBlocks={notedBlocks}
                    query={query}
                    activeBlock={listening ? tts.currentBlock : null}
                    focusedBlock={focused}
                    initialBlock={pos.current.block}
                    onTopBlock={onTopBlock}
                    onFocus={(i) => setFocused((f) => (f === i ? null : i))}
                    onHighlightClick={(h) => setEditor({ highlight: h, page: h.page, blockIdx: h.blockIdx, quote: h.quote })}
                    onListen={(i) => listen(i)}
                    onBookmark={toggleBlockBookmark}
                    onNote={(i) => setEditor({ blockIdx: i, page: blocks[i].page, quote: blocks[i].text.slice(0, 160) })}
                    handleRef={cleanRef}
                    scrollerRef={scroller}
                  />
                  {needsOcr && (
                    <div className="mt-6 rounded-2xl bg-accent-soft p-4 font-sans text-sm">
                      Some pages have no text.{' '}
                      <button className="font-bold text-primary underline" onClick={() => setOcrOpen(true)}>
                        Run OCR
                      </button>{' '}
                      to include them.
                    </div>
                  )}
                  <div className="h-40" />
                </>
              )}
            </article>
          </div>
        ) : pdf && sizes.length ? (
          <PdfView pdf={pdf} sizes={sizes} zoom={zoom} initialPage={pos.current.page} onPage={onPdfPage} handleRef={pdfViewRef} />
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-center text-muted">
            {pdfError ?? 'Loading PDF…'}
          </div>
        )}

        {/* selection toolbar */}
        {mode === 'clean' && sel && (
          <div className="anim-rise absolute inset-x-0 bottom-3 z-20 mx-auto flex w-fit max-w-[95%] items-center gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-card" role="toolbar" aria-label="Selection actions">
            {COLORS.map((c) => (
              <button key={c} aria-label={`Highlight ${c}`} onClick={() => void highlightSelection(c)} className="h-9 w-9 rounded-full border-2 border-surface shadow" style={{ background: `var(--hl-${c})` }} />
            ))}
            <IconButton label="Highlight and add note" onClick={async () => {
              const q = selText;
              const first = sel[0];
              const h = await highlightSelection('yellow');
              if (h) setEditor({ highlight: h, page: blocks[first.blockIdx].page, blockIdx: first.blockIdx, quote: q });
            }}>
              <Highlighter size={20} />
            </IconButton>
            <IconButton label="Read selected text aloud" onClick={() => { void tts.readText(selText); window.getSelection()?.removeAllRanges(); setSel(null); }}>
              <Volume2 size={20} />
            </IconButton>
            <IconButton label="Copy" onClick={() => { void navigator.clipboard?.writeText(selText); toast.info('Copied'); }}>
              <Copy size={20} />
            </IconButton>
          </div>
        )}
      </main>

      {/* ----------------------------------------------------- audio + footer */}
      {!fs && tts.snap.state !== 'idle' && (
        <div className="px-2 pb-1">
          <MiniPlayer onOpenFull={() => setFullPlayer(true)} />
        </div>
      )}
      {chrome && !fs && (
        <footer className="safe-x z-20 border-t border-line bg-surface" style={{ paddingBottom: 'var(--sab)' }}>
          <div className="flex items-center gap-3 px-4 pt-2">
            <button onClick={() => setGotoOpen(true)} className="text-xs font-bold text-muted hover:text-primary" aria-label="Go to page">
              Page {page} / {doc.pageCount}
            </button>
            <Progress value={progress} className="flex-1" label="Reading progress" />
            <span className="w-9 text-right text-xs font-bold text-muted">{Math.round(progress * 100)}%</span>
          </div>
          <nav aria-label="Reader tools" className="flex items-center justify-around px-1 py-1">
            <IconButton label={pageBookmark ? 'Remove page bookmark' : 'Bookmark this page'} onClick={() => void togglePageBookmark()} active={!!pageBookmark}>
              <Bookmark size={22} fill={pageBookmark ? 'currentColor' : 'none'} />
            </IconButton>
            <IconButton label="Search" onClick={() => openPanel('search')}>
              <Search size={22} />
            </IconButton>
            <IconButton label="Contents, bookmarks and notes" onClick={() => openPanel('contents')}>
              <ListTree size={22} />
            </IconButton>
            <IconButton label={listening && tts.snap.state === 'playing' ? 'Pause listening' : 'Listen'} onClick={toggleListen} active={listening} data-testid="listen">
              <Headphones size={22} />
            </IconButton>
            {mode === 'original' ? (
              <>
                <IconButton label="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}>
                  <Minus size={20} />
                </IconButton>
                <button className="min-w-10 text-xs font-bold text-muted" onClick={() => setZoom(1)} aria-label="Reset zoom to fit width">
                  {Math.round(zoom * 100)}%
                </button>
                <IconButton label="Zoom in" onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}>
                  <Plus size={20} />
                </IconButton>
              </>
            ) : (
              <IconButton label="Appearance" onClick={() => setTypo(true)}>
                <Type size={22} />
              </IconButton>
            )}
            <IconButton label="Fullscreen" onClick={toggleFs}>
              <Maximize2 size={21} />
            </IconButton>
          </nav>
        </footer>
      )}

      {/* ------------------------------------------------------------ dialogs */}
      <ReaderPanel
        open={panel.open}
        onClose={() => setPanel((p) => ({ ...p, open: false }))}
        tab={panel.tab}
        setTab={(tab) => setPanel((p) => ({ ...p, tab }))}
        blocks={blocks}
        bookmarks={bookmarks}
        highlights={highlights}
        notes={notes}
        query={query}
        setQuery={setQuery}
        pageCount={doc.pageCount}
        currentPage={page}
        getPdf={getPdf}
        goBlock={goBlock}
        goPage={goPage}
        onEditHighlight={(h) => setEditor({ highlight: h, page: h.page, blockIdx: h.blockIdx, quote: h.quote })}
      />
      <TypographySheet open={typo} onClose={() => setTypo(false)} />
      <FullPlayer open={fullPlayer} onClose={() => setFullPlayer(false)} />
      <OcrDialog docId={doc.id} open={ocrOpen} onClose={() => setOcrOpen(false)} />
      <GotoDialog open={gotoOpen} onClose={() => setGotoOpen(false)} max={doc.pageCount} onGo={goPage} />
      <NoteEditor target={editor} onClose={() => setEditor(null)} docId={doc.id} notes={notes} highlights={highlights} />
    </div>
  );
}

function GotoDialog({ open, onClose, max, onGo }: { open: boolean; onClose: () => void; max: number; onGo: (p: number) => void }) {
  const [v, setV] = useState('');
  return (
    <Dialog open={open} onClose={onClose} title="Go to page">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const n = Math.max(1, Math.min(max, Number(v) || 1));
          onGo(n);
          setV('');
          onClose();
        }}
        className="flex gap-2"
      >
        <input autoFocus type="number" inputMode="numeric" min={1} max={max} value={v} onChange={(e) => setV(e.target.value)} placeholder={`1 – ${max}`} aria-label="Page number" className="h-12 flex-1 rounded-xl border border-line bg-surface-2 px-4 outline-none focus:border-primary" />
        <Button type="submit">Go</Button>
      </form>
    </Dialog>
  );
}

function NoteEditor({ target, onClose, docId, notes, highlights }: { target: EditorTarget | null; onClose: () => void; docId: string; notes: import('@/types').Note[]; highlights: Highlight[] }) {
  const live = target?.highlight ? highlights.find((h) => h.id === target.highlight!.id) : undefined;
  const existing = target
    ? notes.find((n) => (target.highlight ? n.highlightId === target.highlight.id : n.blockIdx === target.blockIdx && !n.highlightId))
    : undefined;
  const [text, setText] = useState('');
  const [lastKey, setLastKey] = useState<string | null>(null);
  const key = target ? `${target.highlight?.id ?? ''}|${target.blockIdx ?? ''}` : null;
  if (key !== lastKey) {
    setLastKey(key);
    setText(existing?.text ?? '');
  }
  if (!target) return null;
  const save = async () => {
    const t = text.trim();
    if (existing) {
      if (!t) await removeNote(existing.id);
      else await updateNote(existing.id, t);
    } else if (t) {
      await addNote({
        docId, page: target.page, blockIdx: target.blockIdx, highlightId: target.highlight?.id,
        text: t, quote: target.quote,
      });
    }
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title={target.highlight ? 'Highlight' : 'Note'}>
      {target.quote && <blockquote className="mb-3 rounded-xl bg-surface-2 p-3 text-sm italic text-muted">“{target.quote.slice(0, 280)}”</blockquote>}
      {live && (
        <div className="mb-3 flex items-center gap-2">
          {COLORS.map((c) => (
            <button key={c} aria-label={`Colour ${c}`} aria-pressed={live.color === c}
              onClick={() => void recolorHighlight(live.id, c)}
              className={cx('h-9 w-9 rounded-full border-2', live.color === c ? 'border-primary' : 'border-surface')}
              style={{ background: `var(--hl-${c})` }} />
          ))}
        </div>
      )}
      <label className="block text-sm font-semibold">
        Note
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} autoFocus placeholder="Write a note…" className="mt-1 w-full rounded-xl border border-line bg-surface-2 p-3 font-normal outline-none focus:border-primary" />
      </label>
      <div className="mt-4 flex items-center justify-between gap-2">
        {target.highlight ? (
          <Button variant="ghost" onClick={() => { void removeHighlight(target.highlight!.id); onClose(); }} className="text-danger">
            <Trash2 size={16} /> Remove highlight
          </Button>
        ) : <span />}
        <Button onClick={() => void save()}>Save</Button>
      </div>
    </Dialog>
  );
}
