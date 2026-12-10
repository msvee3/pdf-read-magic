import type { Block, DocRecord, PageRecord } from '@/types';
import { db, guardQuota } from './db';
import { storeFor } from './fileStore';
import { forgetPassword } from '../pdf/pdfjs';
import { buildBlocks, countWords, type PageInput } from '../pdf/cleanText';

export async function listDocs(): Promise<DocRecord[]> {
  return db.docs.toArray();
}

export async function getDoc(id: string): Promise<DocRecord | undefined> {
  return db.docs.get(id);
}

export async function getPdfBlob(doc: DocRecord): Promise<Blob | null> {
  return storeFor(doc.storage).load(doc.id);
}

export async function updateDoc(id: string, patch: Partial<DocRecord>): Promise<void> {
  await db.docs.update(id, patch);
}

/** Delete a document together with every piece of data associated with it. */
export async function deleteDoc(id: string): Promise<void> {
  forgetPassword(id);
  const doc = await db.docs.get(id);
  if (doc) await storeFor(doc.storage).remove(id);
  await db.transaction(
    'rw',
    [db.docs, db.files, db.pages, db.blocks, db.bookmarks, db.highlights, db.notes, db.sessions],
    async () => {
      await db.docs.delete(id);
      await db.files.delete(id);
      await db.pages.where('docId').equals(id).delete();
      await db.blocks.where('docId').equals(id).delete();
      await db.bookmarks.where('docId').equals(id).delete();
      await db.highlights.where('docId').equals(id).delete();
      await db.notes.where('docId').equals(id).delete();
      await db.sessions.where('docId').equals(id).delete();
    },
  );
}

export async function savePages(pages: PageRecord[]): Promise<void> {
  await guardQuota(() => db.pages.bulkPut(pages));
}

/** Rebuild the clean-reading blocks of a document from its stored page lines. */
export async function rebuildBlocks(docId: string): Promise<Block[]> {
  const pages = await db.pages.where('docId').equals(docId).sortBy('page');
  const input: PageInput[] = pages.map((p) => ({
    page: p.page,
    source: p.source,
    height: p.height,
    lines: p.lines,
  }));
  const blocks: Block[] = buildBlocks(input).map((b, idx) => ({ docId, idx, ...b }));
  await guardQuota(() =>
    db.transaction('rw', db.blocks, db.docs, async () => {
      await db.blocks.where('docId').equals(docId).delete();
      await db.blocks.bulkPut(blocks);
      await db.docs.update(docId, { wordCount: countWords(blocks) });
    }),
  );
  return blocks;
}

export async function getBlocks(docId: string): Promise<Block[]> {
  return db.blocks.where('docId').equals(docId).sortBy('idx');
}

export async function getPages(docId: string): Promise<PageRecord[]> {
  return db.pages.where('docId').equals(docId).sortBy('page');
}
