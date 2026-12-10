import Dexie, { type Table } from 'dexie';
import type {
  Block,
  Bookmark,
  DocRecord,
  Highlight,
  KV,
  Note,
  PageRecord,
  ReadingSession,
} from '@/types';

export interface FileRecord {
  docId: string;
  data: Blob;
}

export class ReadEaseDB extends Dexie {
  docs!: Table<DocRecord, string>;
  files!: Table<FileRecord, string>;
  pages!: Table<PageRecord, [string, number]>;
  blocks!: Table<Block, [string, number]>;
  bookmarks!: Table<Bookmark, string>;
  highlights!: Table<Highlight, string>;
  notes!: Table<Note, string>;
  sessions!: Table<ReadingSession, string>;
  kv!: Table<KV, string>;

  constructor(name = 'readease') {
    super(name);
    this.version(1).stores({
      docs: 'id, lastOpenedAt, addedAt, title',
      files: 'docId',
      pages: '[docId+page], docId',
      blocks: '[docId+idx], docId, [docId+page]',
      bookmarks: 'id, docId, createdAt',
      highlights: 'id, docId, createdAt',
      notes: 'id, docId, createdAt',
      sessions: 'id, docId, day',
      kv: 'key',
    });
  }
}

export const db = new ReadEaseDB();

/** Table names whose rows are exported in backups (files are handled separately). */
export const BACKUP_TABLES = ['docs', 'pages', 'blocks', 'bookmarks', 'highlights', 'notes', 'sessions', 'kv'] as const;

export class StorageQuotaError extends Error {
  constructor(message = 'Not enough storage space on this device.') {
    super(message);
    this.name = 'StorageQuotaError';
  }
}

export function isQuotaError(e: unknown): boolean {
  const err = e as { name?: string; inner?: { name?: string }; message?: string } | null;
  const n = err?.name ?? '';
  const inner = err?.inner?.name ?? '';
  return (
    n === 'QuotaExceededError' ||
    inner === 'QuotaExceededError' ||
    n === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    /quota/i.test(err?.message ?? '')
  );
}

/** Wrap a storage write so quota failures surface as a friendly StorageQuotaError. */
export async function guardQuota<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (isQuotaError(e)) throw new StorageQuotaError();
    throw e;
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e) return null;
    return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
  } catch {
    return null;
  }
}
