import { hasTamil } from '../pdf/tamil';
import { db } from './db';
import { rebuildBlocks } from './documents';
import { reanchorDocument } from './productivity';

/**
 * Documents imported before Tamil text was repaired keep their garbled clean-reading text. Rebuild those
 * once from the stored page text (no re-import needed, highlights and notes are re-anchored). A per-document
 * marker is stored so every document is checked only once, including ones restored from a backup.
 */
const TAMIL_ORDER = 'migration.tamilOrder.1';

async function migrateTamilOrder(): Promise<void> {
  for (const doc of await db.docs.toArray()) {
    const key = `${TAMIL_ORDER}:${doc.id}`;
    if (await db.kv.get(key)) continue;
    const sample = await db.blocks.where('docId').equals(doc.id).filter((b) => hasTamil(b.text)).first();
    if (sample) await reanchorDocument(doc.id, await rebuildBlocks(doc.id));
    await db.kv.put({ key, value: true });
  }
}

export async function runMigrations(): Promise<void> {
  try {
    await migrateTamilOrder();
  } catch (e) {
    console.error('Data migration failed', e);
  }
}
