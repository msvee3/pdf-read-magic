import type { PDFPageProxy } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import type { PageLine } from '@/types';
import { itemsToLines, type Item } from './layout';

export interface ExtractedPage {
  width: number;
  height: number;
  lines: PageLine[];
  chars: number;
}

/** Extract positioned text lines from one PDF page (all processing is local). */
export async function extractPageLines(page: PDFPageProxy): Promise<ExtractedPage> {
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const items: Item[] = [];
  for (const raw of content.items) {
    if (!('str' in raw)) continue;
    const it = raw as TextItem;
    if (!it.str) continue;
    const [vx, vy] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
    const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 1;
    items.push({ str: it.str, x: vx, y: vy, w: it.width, s: size });
  }
  const lines = itemsToLines(items, vp.width);
  const chars = lines.reduce((n, l) => n + l.t.replace(/\s/g, '').length, 0);
  return { width: vp.width, height: vp.height, lines, chars };
}

/** Render a page to a canvas at a given CSS width (used for covers / OCR / thumbs). */
export async function renderPageToCanvas(
  page: PDFPageProxy,
  targetWidth: number,
  canvas?: HTMLCanvasElement,
): Promise<HTMLCanvasElement> {
  const base = page.getViewport({ scale: 1 });
  const scale = targetWidth / base.width;
  const vp = page.getViewport({ scale });
  const c = canvas ?? document.createElement('canvas');
  c.width = Math.max(1, Math.floor(vp.width));
  c.height = Math.max(1, Math.floor(vp.height));
  const ctx = c.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas is not available');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
  return c;
}

export function canvasToBlob(c: HTMLCanvasElement, type = 'image/jpeg', quality = 0.8): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), type, quality));
}
