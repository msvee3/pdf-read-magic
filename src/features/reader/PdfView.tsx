import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { pdfjs } from '@/services/pdf/pdfjs';

export interface PdfViewHandle {
  scrollToPage: (page: number, smooth?: boolean) => void;
}

interface Size {
  w: number;
  h: number;
}

const GAP = 14;
const PAD = 12;

const PageCanvas = memo(function PageCanvas({
  pdf,
  pageNumber,
  scale,
}: {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let task: RenderTask | null = null;
    let textLayer: InstanceType<typeof pdfjs.TextLayer> | null = null;
    let page: PDFPageProxy | null = null;
    (async () => {
      try {
        page = await pdf.getPage(pageNumber);
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const vp = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.floor(vp.width * dpr);
        canvas.height = Math.floor(vp.height * dpr);
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;
        task = page.render({
          canvas,
          canvasContext: ctx,
          viewport: page.getViewport({ scale: scale * dpr }),
        });
        task.promise.catch(() => undefined); // cancellation before we await it is expected
        const textContent = await page.getTextContent();
        if (cancelled) return;
        const tl = textRef.current;
        if (tl) {
          tl.replaceChildren();
          tl.style.setProperty('--total-scale-factor', String(scale));
          tl.style.setProperty('--scale-factor', String(scale));
          textLayer = new pdfjs.TextLayer({ textContentSource: textContent, container: tl, viewport: vp });
          void textLayer.render().catch(() => undefined);
        }
        await task.promise;
      } catch (e) {
        if ((e as { name?: string })?.name !== 'RenderingCancelledException') console.warn('[pdf] render', e);
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
      textLayer?.cancel();
      page?.cleanup();
      const c = canvasRef.current;
      if (c) {
        c.width = 0; // release canvas memory
        c.height = 0;
      }
    };
  }, [pdf, pageNumber, scale]);

  return (
    <>
      <canvas ref={canvasRef} aria-label={`Page ${pageNumber}`} role="img" />
      <div ref={textRef} className="textLayer" />
    </>
  );
});

export function PdfView({
  pdf,
  sizes,
  zoom,
  initialPage,
  onPage,
  handleRef,
}: {
  pdf: PDFDocumentProxy;
  sizes: Size[];
  zoom: number;
  initialPage: number;
  onPage: (page: number) => void;
  handleRef: Ref<PdfViewHandle>;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewH, setViewH] = useState(800);
  const didInit = useRef(false);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth);
      setViewH(el.clientHeight);
    });
    ro.observe(el);
    setWidth(el.clientWidth);
    setViewH(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  const maxW = useMemo(() => Math.max(...sizes.map((s) => s.w), 1), [sizes]);
  const fit = Math.max(0.2, (width - PAD * 2) / maxW);
  const scale = fit * zoom;

  const layout = useMemo(() => {
    const tops: number[] = [];
    let y = PAD;
    for (const s of sizes) {
      tops.push(y);
      y += s.h * scale + GAP;
    }
    return { tops, total: y + PAD };
  }, [sizes, scale]);

  const pageAt = useCallback(
    (y: number) => {
      let lo = 0;
      let hi = layout.tops.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (layout.tops[mid] <= y) lo = mid;
        else hi = mid - 1;
      }
      return lo;
    },
    [layout],
  );

  useImperativeHandle(
    handleRef,
    () => ({
      scrollToPage: (page, smooth) => {
        const el = scroller.current;
        const top = layout.tops[Math.max(0, Math.min(page - 1, layout.tops.length - 1))];
        if (el && top !== undefined) el.scrollTo({ top: top - 8, behavior: smooth ? 'smooth' : 'auto' });
      },
    }),
    [layout],
  );

  // restore position once the layout is known
  useEffect(() => {
    if (didInit.current || width === 0) return;
    didInit.current = true;
    const top = layout.tops[Math.max(0, initialPage - 1)] ?? 0;
    scroller.current?.scrollTo({ top: Math.max(0, top - 8) });
  }, [width, layout, initialPage]);

  // keep the same page in view when the zoom level changes
  const lastPage = useRef(initialPage);
  useEffect(() => {
    const el = scroller.current;
    if (!el || !didInit.current) return;
    el.scrollTo({ top: Math.max(0, (layout.tops[lastPage.current - 1] ?? 0) - 8) });
  }, [layout]);

  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    setScrollTop(el.scrollTop);
    const p = pageAt(el.scrollTop + el.clientHeight * 0.35) + 1;
    if (p !== lastPage.current) {
      lastPage.current = p;
      onPage(p);
    }
  }, [onPage, pageAt]);

  const first = Math.max(0, pageAt(scrollTop) - 1);
  const last = Math.min(sizes.length - 1, pageAt(scrollTop + viewH) + 1);
  const visible: number[] = [];
  for (let i = first; i <= last; i++) visible.push(i);

  return (
    <div ref={scroller} onScroll={onScroll} className="absolute inset-0 overflow-auto bg-surface-2" tabIndex={0} aria-label="PDF pages">
      <div style={{ height: layout.total, position: 'relative', minWidth: sizes.length ? maxW * scale + PAD * 2 : 0 }}>
        {visible.map((i) => (
          <div
            key={i}
            className="pdf-page"
            data-page={i + 1}
            style={{
              position: 'absolute',
              top: layout.tops[i],
              left: '50%',
              transform: 'translateX(-50%)',
              width: sizes[i].w * scale,
              height: sizes[i].h * scale,
              margin: 0,
            }}
          >
            <PageCanvas pdf={pdf} pageNumber={i + 1} scale={scale} />
          </div>
        ))}
      </div>
    </div>
  );
}
