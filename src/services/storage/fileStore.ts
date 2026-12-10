import { Directory, Filesystem } from '@capacitor/filesystem';
import { db, guardQuota } from './db';
import { isNative } from '../platform/platform';

/**
 * Where the original PDF bytes live.
 *  - web:    IndexedDB blob table
 *  - native: app-private Capacitor Filesystem (Directory.Data)
 * Nothing leaves the device.
 */
export interface FileStore {
  kind: 'idb' | 'fs';
  save(docId: string, data: Blob): Promise<void>;
  load(docId: string): Promise<Blob | null>;
  remove(docId: string): Promise<void>;
}

export const idbStore: FileStore = {
  kind: 'idb',
  save: (docId, data) => guardQuota(async () => void (await db.files.put({ docId, data }))),
  load: async (docId) => (await db.files.get(docId))?.data ?? null,
  remove: (docId) => db.files.delete(docId),
};

const DIR = 'documents';
const pathOf = (id: string) => `${DIR}/${id}.pdf`;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(r.error);
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.readAsDataURL(blob);
  });
}

function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

export const nativeStore: FileStore = {
  kind: 'fs',
  async save(docId, data) {
    try {
      await Filesystem.writeFile({
        path: pathOf(docId),
        data: await blobToBase64(data),
        directory: Directory.Data,
        recursive: true,
      });
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (/space|quota|ENOSPC/i.test(msg)) {
        const { StorageQuotaError } = await import('./db');
        throw new StorageQuotaError();
      }
      throw e;
    }
  },
  async load(docId) {
    try {
      const r = await Filesystem.readFile({ path: pathOf(docId), directory: Directory.Data });
      const data = typeof r.data === 'string' ? base64ToBlob(r.data, 'application/pdf') : r.data;
      return data;
    } catch {
      return null;
    }
  },
  async remove(docId) {
    try {
      await Filesystem.deleteFile({ path: pathOf(docId), directory: Directory.Data });
    } catch {
      /* already gone */
    }
  },
};

export const defaultStore = (): FileStore => (isNative() ? nativeStore : idbStore);
export const storeFor = (kind: 'idb' | 'fs'): FileStore => (kind === 'fs' ? nativeStore : idbStore);
