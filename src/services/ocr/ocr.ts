import { createWorker, type Worker } from 'tesseract.js';
import type { PageRecord } from '@/types';
import { db } from '../storage/db';
import { getPdfBlob, rebuildBlocks } from '../storage/documents';
import { ocrTextToLines } from '../pdf/cleanText';
import { renderPageToCanvas } from '../pdf/extract';
import { openPdf } from '../pdf/pdfjs';
import { reanchorDocument } from '../storage/productivity';
import { ocrNeedsNetwork } from './languages';

export interface OcrProgress {
  done: number;
  total: number;
  /** progress of the page currently being recognised, 0..1 */
  pageProgress: number;
  page: number;
}

const base = import.meta.env.BASE_URL;

export async function createOcrWorker(langs: string[], logger?: (p: number) => void): Promise<Worker> {
  const local = !ocrNeedsNetwork(langs);
  return createWorker(langs.length ? langs : ['eng'], 1, {
    workerPath: `${base}ocr/worker.min.js`,
    corePath: `${base}ocr/core`,
    ...(local ? { langPath: `${base}ocr/lang` } : {}),
    workerBlobURL: false,
    logger: (m) => {
      if (m.status === 'recognizing text') logger?.(m.progress);
    },
  });
}

export interface OcrResult {
  processed: number;
  cancelled: boolean;
}

/**
 * Local OCR for the given pages of a document. Results are cached in IndexedDB
 * (pages table, source 'ocr'). Cancellation terminates the engine immediately.
 * No image or text ever leaves the device.
 */
export async function runOcr(
  docId: string,
  pages: number[],
  langs: string[],
  onProgress: (p: OcrProgress) => void,
  signal: AbortSignal,
): Promise<OcrResult> {
  const doc = await db.docs.get(docId);
  if (!doc) throw new Error('Document not found');
  const blob = await getPdfBlob(doc);
  if (!blob) throw new Error('The original PDF is missing from storage.');
  const pdf = await openPdf(await blob.arrayBuffer(), { name: doc.title, cacheKey: doc.id });
  let pageProgress = 0;
  let current = 0;
  const worker = await createOcrWorker(langs, (p) => {
    pageProgress = p;
    onProgress({ done: processed, total: pages.length, pageProgress, page: current });
  });
  let processed = 0;
  const onAbort = () => void worker.terminate();
  signal.addEventListener('abort', onAbort);
  try {
    for (const n of pages) {
      if (signal.aborted) break;
      current = n;
      pageProgress = 0;
      onProgress({ done: processed, total: pages.length, pageProgress: 0, page: n });
      const page = await pdf.getPage(n);
      const canvas = await renderPageToCanvas(page, 1700);
      let text: string;
      try {
        const res = await worker.recognize(canvas);
        text = res.data.text;
      } catch (e) {
        if (signal.aborted) break;
        throw e;
      }
      page.cleanup();
      canvas.width = canvas.height = 0;
      const existing = await db.pages.get([docId, n]);
      const rec: PageRecord = {
        docId,
        page: n,
        source: 'ocr',
        width: existing?.width ?? 612,
        height: existing?.height ?? 792,
        lines: ocrTextToLines(text),
      };
      await db.pages.put(rec);
      const fresh = await db.docs.get(docId);
      if (fresh && !fresh.ocrPages.includes(n)) await db.docs.update(docId, { ocrPages: [...fresh.ocrPages, n] });
      processed++;
      onProgress({ done: processed, total: pages.length, pageProgress: 1, page: n });
    }
  } finally {
    signal.removeEventListener('abort', onAbort);
    await worker.terminate().catch(() => undefined);
    void pdf.loadingTask.destroy();
  }
  if (processed > 0) {
    const blocks = await rebuildBlocks(docId);
    await reanchorDocument(docId, blocks);
  }
  return { processed, cancelled: signal.aborted };
}
