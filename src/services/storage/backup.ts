import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import type { DocRecord } from '@/types';
import { BACKUP_TABLES, db, guardQuota } from './db';
import { defaultStore, storeFor } from './fileStore';

const FORMAT = 'readease-backup';
const VERSION = 1;

export interface BackupResult {
  blob: Blob;
  docCount: number;
}

/** Create a local backup (.zip): all metadata as JSON + the original PDFs. */
export async function createBackup(): Promise<BackupResult> {
  const zip: Zippable = {};
  const tables: Record<string, unknown[]> = {};
  for (const name of BACKUP_TABLES) {
    const rows = await db.table(name).toArray();
    tables[name] =
      name === 'docs' ? rows.map((r: DocRecord) => ({ ...r, cover: undefined })) : rows;
  }
  const docs = (await db.docs.toArray()) as DocRecord[];
  for (const d of docs) {
    const pdf = await storeFor(d.storage).load(d.id);
    if (pdf) zip[`files/${d.id}.pdf`] = [new Uint8Array(await pdf.arrayBuffer()), { level: 0 }];
    if (d.cover) zip[`covers/${d.id}.png`] = [new Uint8Array(await d.cover.arrayBuffer()), { level: 0 }];
  }
  zip['manifest.json'] = strToU8(
    JSON.stringify({ format: FORMAT, version: VERSION, createdAt: Date.now(), tables }),
  );
  const out = zipSync(zip, { level: 6 });
  return { blob: new Blob([out as BlobPart], { type: 'application/zip' }), docCount: docs.length };
}

export interface RestoreSummary {
  added: number;
  skipped: number;
}

/** Merge a backup into the local library. Existing documents are never overwritten. */
export async function restoreBackup(file: Blob): Promise<RestoreSummary> {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifestRaw = files['manifest.json'];
  if (!manifestRaw) throw new Error('This is not a ReadEase backup (manifest missing).');
  let manifest: { format?: string; version?: number; tables?: Record<string, unknown[]> };
  try {
    manifest = JSON.parse(strFromU8(manifestRaw));
  } catch {
    throw new Error('The backup manifest is corrupted.');
  }
  if (manifest.format !== FORMAT || !manifest.tables) throw new Error('This is not a ReadEase backup.');
  if ((manifest.version ?? 0) > VERSION) throw new Error('This backup was made by a newer version of ReadEase.');

  const t = manifest.tables;
  const store = defaultStore();
  const existing = new Set((await db.docs.toArray()).map((d) => d.id));
  const newDocs = ((t.docs ?? []) as DocRecord[]).filter((d) => !existing.has(d.id));
  const newIds = new Set(newDocs.map((d) => d.id));
  const summary: RestoreSummary = { added: 0, skipped: (t.docs?.length ?? 0) - newDocs.length };

  for (const d of newDocs) {
    const pdf = files[`files/${d.id}.pdf`];
    if (!pdf) continue; // an entry without its original PDF is unusable
    await store.save(d.id, new Blob([pdf as BlobPart], { type: 'application/pdf' }));
    const cover = files[`covers/${d.id}.png`];
    const rec: DocRecord = {
      ...d,
      storage: store.kind,
      cover: cover ? new Blob([cover as BlobPart], { type: 'image/png' }) : undefined,
    };
    await guardQuota(() => db.docs.put(rec));
    summary.added++;
  }
  const keep = (rows: unknown[] | undefined) =>
    (rows ?? []).filter((r) => newIds.has((r as { docId: string }).docId));
  await guardQuota(async () => {
    await db.pages.bulkPut(keep(t.pages) as never[]);
    await db.blocks.bulkPut(keep(t.blocks) as never[]);
    await db.bookmarks.bulkPut(keep(t.bookmarks) as never[]);
    await db.highlights.bulkPut(keep(t.highlights) as never[]);
    await db.notes.bulkPut(keep(t.notes) as never[]);
    await db.sessions.bulkPut(keep(t.sessions) as never[]);
    for (const kv of (t.kv ?? []) as { key: string; value: unknown }[]) {
      if (!(await db.kv.get(kv.key))) await db.kv.put(kv);
    }
  });
  return summary;
}
