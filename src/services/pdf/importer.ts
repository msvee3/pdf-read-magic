import type { DocKind, DocRecord, PageRecord } from '@/types';
import { uid, yieldToUi, titleFromFileName } from '@/utils/misc';
import { sanitizeText } from '@/utils/sanitize';
import { deleteDoc, rebuildBlocks, savePages } from '../storage/documents';
import { db, guardQuota } from '../storage/db';
import { defaultStore } from '../storage/fileStore';
import { canvasToBlob, extractPageLines, renderPageToCanvas } from './extract';
import { openPdf } from './pdfjs';
import { validatePdfFile } from './validate';

export type ImportStage = 'queued' | 'validating' | 'extracting' | 'saving' | 'done' | 'error';

export interface ImportProgress {
  stage: ImportStage;
  progress: number; // 0..1
  message?: string;
}

const MIN_CHARS_PER_TEXT_PAGE = 25;

export function classify(pageCount: number, emptyPages: number): DocKind {
  if (pageCount === 0) return 'text';
  const ratio = emptyPages / pageCount;
  if (ratio >= 0.85) return 'scanned';
  if (ratio > 0.15) return 'mixed';
  return 'text';
}

/**
 * Import one PDF fully on-device: validate, keep the untouched original,
 * extract text, detect scanned pages, build the clean-reading structure.
 */
export async function importPdf(
  file: Blob & { name?: string },
  onProgress: (p: ImportProgress) => void = () => {},
): Promise<DocRecord> {
  const name = file.name || 'document.pdf';
  onProgress({ stage: 'validating', progress: 0 });
  const v = await validatePdfFile(file);
  if (!v.ok) throw new Error(v.reason);

  const buffer = await file.arrayBuffer();
  const id = uid();
  const pdf = await openPdf(buffer, { name, cacheKey: id });
  const store = defaultStore();

  try {
    const pageRecords: PageRecord[] = [];
    const emptyPages: number[] = [];
    const pageSizes: [number, number][] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const ex = await extractPageLines(page);
      pageRecords.push({ docId: id, page: n, source: 'text', width: ex.width, height: ex.height, lines: ex.lines });
      pageSizes.push([ex.width, ex.height]);
      if (ex.chars < MIN_CHARS_PER_TEXT_PAGE) emptyPages.push(n);
      page.cleanup();
      if (pageRecords.length >= 25) await savePages(pageRecords.splice(0));
      onProgress({ stage: 'extracting', progress: (n / pdf.numPages) * 0.9 });
      if (n % 3 === 0) await yieldToUi();
    }
    if (pageRecords.length) await savePages(pageRecords.splice(0));

    onProgress({ stage: 'saving', progress: 0.92 });
    let cover: Blob | undefined;
    try {
      const p1 = await pdf.getPage(1);
      cover = await canvasToBlob(await renderPageToCanvas(p1, 260), 'image/jpeg', 0.78);
    } catch {
      cover = undefined; // a missing cover is not fatal
    }
    let title = titleFromFileName(name);
    try {
      const meta = await pdf.getMetadata();
      const t = sanitizeText(String((meta.info as { Title?: unknown })?.Title ?? ''));
      if (t.length >= 3 && t.length <= 150 && !/^(untitled|microsoft word)/i.test(t)) title = t;
    } catch {
      /* metadata is optional */
    }

    // Keep the original, byte-for-byte.
    await store.save(id, file);

    const doc: DocRecord = {
      id,
      name,
      title,
      size: file.size,
      addedAt: Date.now(),
      lastOpenedAt: null,
      pageCount: pdf.numPages,
      kind: classify(pdf.numPages, emptyPages.length),
      emptyPages,
      ocrPages: [],
      currentPage: 1,
      currentBlock: 0,
      progress: 0,
      completedAt: null,
      cover,
      storage: store.kind,
      wordCount: 0,
      pageSizes,
    };
    await guardQuota(() => db.docs.put(doc));
    onProgress({ stage: 'saving', progress: 0.96 });
    await rebuildBlocks(id);
    onProgress({ stage: 'done', progress: 1 });
    return (await db.docs.get(id)) ?? doc;
  } catch (e) {
    await deleteDoc(id).catch(() => undefined); // never leave half-imported data behind
    onProgress({ stage: 'error', progress: 0, message: (e as Error).message });
    throw e;
  } finally {
    void pdf.loadingTask.destroy();
  }
}
