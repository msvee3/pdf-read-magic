import type { PDFDocumentProxy } from 'pdfjs-dist';
import { memo, useEffect, useRef, useState } from 'react';
import { renderPageToCanvas } from '@/services/pdf/extract';

const Thumb = memo(function Thumb({
  pdf,
  page,
  active,
  onPick,
}: {
  pdf: PDFDocumentProxy;
  page: number;
  active: boolean;
  onPick: (p: number) => void;
}) {
  const host = useRef<HTMLButtonElement>(null);
  const [seen, setSeen] = useState(false);
  const canvasHost = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!seen) return;
    let dead = false;
    (async () => {
      const p = await pdf.getPage(page);
      const c = await renderPageToCanvas(p, 150);
      p.cleanup();
      if (dead) return;
      c.style.width = '100%';
      c.style.height = 'auto';
      canvasHost.current?.replaceChildren(c);
    })().catch(() => undefined);
    return () => {
      dead = true;
    };
  }, [seen, pdf, page]);

  return (
    <button
      ref={host}
      onClick={() => onPick(page)}
      aria-label={`Go to page ${page}`}
      aria-current={active}
      className={`rounded-lg border-2 p-1 text-center transition ${active ? 'border-primary bg-accent-soft' : 'border-transparent hover:bg-surface-2'}`}
    >
      <div ref={canvasHost} className="min-h-24 overflow-hidden rounded bg-white shadow-card" />
      <div className="mt-1 text-xs font-semibold text-muted">{page}</div>
    </button>
  );
});

export function Thumbnails({
  pdf,
  pageCount,
  current,
  onPick,
}: {
  pdf: PDFDocumentProxy;
  pageCount: number;
  current: number;
  onPick: (p: number) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {Array.from({ length: pageCount }, (_, i) => (
        <Thumb key={i} pdf={pdf} page={i + 1} active={i + 1 === current} onPick={onPick} />
      ))}
    </div>
  );
}
