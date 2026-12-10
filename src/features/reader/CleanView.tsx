import { Bookmark, Headphones, MessageSquare } from 'lucide-react';
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import type { Block, Highlight } from '@/types';
import { cx } from '@/components/ui';
import { findMatches, segmentize, type Range } from './segments';

export interface CleanViewHandle {
  scrollToBlock: (idx: number, smooth?: boolean, align?: ScrollLogicalPosition) => void;
  topBlock: () => number;
}

const BULLET_RE = /^\d{1,3}[.)]|^\(?[a-zA-Z]\)|^\(?[ivxIVX]{1,5}\)/;

const BlockView = memo(function BlockView({
  block,
  highlights,
  query,
  active,
  focused,
  bookmarked,
  noted,
  onFocus,
  onHighlightClick,
  onListen,
  onBookmark,
  onNote,
  showPage,
}: {
  block: Block;
  highlights: Highlight[];
  query: string;
  active: boolean;
  focused: boolean;
  bookmarked: boolean;
  noted: boolean;
  onFocus: (idx: number) => void;
  onHighlightClick: (h: Highlight) => void;
  onListen: (idx: number) => void;
  onBookmark: (idx: number) => void;
  onNote: (idx: number) => void;
  showPage: boolean;
}) {
  const ranges: Range[] = [
    ...highlights.map((h) => ({ id: h.id, start: h.start, end: h.end, kind: h.color })),
    ...findMatches(block.text, query).map((m, i) => ({ id: `s${i}`, ...m, kind: 'search' as const })),
  ];
  const segs = segmentize(block.text, ranges);
  const isBullet = block.type === 'li' && !BULLET_RE.test(block.text);
  const Tag = block.type === 'h1' ? 'h2' : block.type === 'h2' ? 'h3' : block.type === 'h3' ? 'h4' : 'p';

  const content = segs.map((s, i) => {
    if (s.ranges.length === 0) return s.text;
    const hl = s.ranges.find((r) => r.kind !== 'search');
    const search = s.ranges.some((r) => r.kind === 'search');
    const cls = cx('hl', hl && `hl-${hl.kind}`, search && 'search-hit');
    return (
      <mark
        key={i}
        className={cls}
        data-hl={hl?.id}
        onClick={hl ? () => onHighlightClick(highlights.find((h) => h.id === hl.id)!) : undefined}
      >
        {s.text}
      </mark>
    );
  });

  return (
    <>
      {showPage && (
        <div className="page-marker" aria-hidden="true">
          Page {block.page}
        </div>
      )}
      <div
        data-block={block.idx}
        data-page={block.page}
        className={cx('reader-block', block.type, isBullet && 'bullet', active && 'active')}
        style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 60px' }}
        onClick={() => {
          if (!window.getSelection()?.toString()) onFocus(block.idx);
        }}
      >
        <Tag data-text="" style={{ margin: 0, font: 'inherit' }}>{content}</Tag>
        {(bookmarked || noted) && (
          <span className="ml-1 inline-flex gap-1 align-middle text-primary">
            {bookmarked && <Bookmark size={14} fill="currentColor" aria-label="Bookmarked" />}
            {noted && <MessageSquare size={14} aria-label="Has note" />}
          </span>
        )}
        {focused && (
          <div className="anim-fade mt-2 flex flex-wrap gap-2" style={{ fontSize: 14, fontFamily: 'var(--font-sans)' }}>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onListen(block.idx);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 font-semibold text-on-primary"
            >
              <Headphones size={16} /> Listen from here
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onBookmark(block.idx);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-surface-2 px-3 font-semibold text-fg"
            >
              <Bookmark size={16} fill={bookmarked ? 'currentColor' : 'none'} /> {bookmarked ? 'Remove bookmark' : 'Bookmark'}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onNote(block.idx);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-surface-2 px-3 font-semibold text-fg"
            >
              <MessageSquare size={16} /> Note
            </button>
          </div>
        )}
      </div>
    </>
  );
});

export function CleanView({
  blocks,
  highlights,
  bookmarkedBlocks,
  notedBlocks,
  query,
  activeBlock,
  focusedBlock,
  initialBlock,
  onTopBlock,
  onFocus,
  onHighlightClick,
  onListen,
  onBookmark,
  onNote,
  handleRef,
  scrollerRef,
}: {
  blocks: Block[];
  highlights: Highlight[];
  bookmarkedBlocks: Set<number>;
  notedBlocks: Set<number>;
  query: string;
  activeBlock: number | null;
  focusedBlock: number | null;
  initialBlock: number;
  onTopBlock: (idx: number) => void;
  onFocus: (idx: number) => void;
  onHighlightClick: (h: Highlight) => void;
  onListen: (idx: number) => void;
  onBookmark: (idx: number) => void;
  onNote: (idx: number) => void;
  handleRef: Ref<CleanViewHandle>;
  scrollerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const inner = useRef<HTMLDivElement>(null);

  const byBlock = useMemo(() => {
    const m = new Map<number, Highlight[]>();
    for (const h of highlights) {
      const l = m.get(h.blockIdx);
      if (l) l.push(h);
      else m.set(h.blockIdx, [h]);
    }
    return m;
  }, [highlights]);

  const find = useCallback(
    (idx: number) => inner.current?.querySelector<HTMLElement>(`[data-block="${idx}"]`) ?? null,
    [],
  );

  const topBlock = useCallback((): number => {
    const sc = scrollerRef.current;
    const root = inner.current;
    if (!sc || !root) return 0;
    const els = root.querySelectorAll<HTMLElement>('[data-block]');
    const top = sc.getBoundingClientRect().top + 8;
    // first block whose bottom edge is below the top of the viewport (binary search)
    let lo = 0;
    let hi = els.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (els[mid].getBoundingClientRect().bottom > top) hi = mid;
      else lo = mid + 1;
    }
    return els[lo] ? Number(els[lo].dataset.block) : 0;
  }, [scrollerRef]);

  useImperativeHandle(
    handleRef,
    () => ({
      scrollToBlock: (idx, smooth, align = 'start') =>
        find(idx)?.scrollIntoView({ block: align, behavior: smooth ? 'smooth' : 'auto' }),
      topBlock,
    }),
    [find, topBlock],
  );

  const didInit = useRef(false);
  useEffect(() => {
    if (didInit.current || blocks.length === 0) return;
    didInit.current = true;
    requestAnimationFrame(() => find(initialBlock)?.scrollIntoView({ block: 'start' }));
  }, [blocks.length, initialBlock, find]);

  useEffect(() => {
    const sc = scrollerRef.current;
    if (!sc) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const on = () => {
      clearTimeout(t);
      t = setTimeout(() => onTopBlock(topBlock()), 180);
    };
    sc.addEventListener('scroll', on, { passive: true });
    return () => {
      sc.removeEventListener('scroll', on);
      clearTimeout(t);
    };
  }, [scrollerRef, onTopBlock, topBlock]);

  return (
    <div ref={inner}>
      {blocks.map((b, i) => (
        <BlockView
          key={b.idx}
          block={b}
          highlights={byBlock.get(b.idx) ?? EMPTY}
          query={query}
          active={activeBlock === b.idx}
          focused={focusedBlock === b.idx}
          bookmarked={bookmarkedBlocks.has(b.idx)}
          noted={notedBlocks.has(b.idx)}
          showPage={i === 0 || blocks[i - 1].page !== b.page}
          onFocus={onFocus}
          onHighlightClick={onHighlightClick}
          onListen={onListen}
          onBookmark={onBookmark}
          onNote={onNote}
        />
      ))}
    </div>
  );
}

const EMPTY: Highlight[] = [];
