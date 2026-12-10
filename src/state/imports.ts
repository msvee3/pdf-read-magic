import { create } from 'zustand';
import type { ImportStage } from '@/services/pdf/importer';
import { StorageQuotaError } from '@/services/storage/db';
import { ads } from '@/services/ads';
import { toast } from './toast';

export interface ImportItem {
  id: number;
  name: string;
  stage: ImportStage;
  progress: number;
  error?: string;
  docId?: string;
}

interface ImportsState {
  items: ImportItem[];
  add: (files: (Blob & { name?: string })[]) => void;
  dismiss: (id: number) => void;
  clearFinished: () => void;
}

let counter = 0;
let running = false;
const queue: { id: number; file: Blob & { name?: string } }[] = [];

export const useImports = create<ImportsState>((set, get) => {
  const patch = (id: number, p: Partial<ImportItem>) =>
    set({ items: get().items.map((i) => (i.id === id ? { ...i, ...p } : i)) });

  async function pump() {
    if (running) return;
    running = true;
    try {
      while (queue.length) {
        const { id, file } = queue.shift()!;
        try {
          const { importPdf } = await import('@/services/pdf/importer'); // pdf.js loads on first import
          const doc = await importPdf(file, (p) => patch(id, { stage: p.stage, progress: p.progress }));
          patch(id, { stage: 'done', progress: 1, docId: doc.id });
          ads.noteImport();
          if (doc.kind !== 'text') {
            toast.info(`“${doc.title}” looks scanned – open it and run OCR to read or listen to it.`);
          }
        } catch (e) {
          const msg = e instanceof StorageQuotaError ? e.message : (e as Error).message || 'Import failed.';
          patch(id, { stage: 'error', error: msg });
          if (e instanceof StorageQuotaError) toast.error(msg);
        }
      }
    } finally {
      running = false;
    }
  }

  return {
    items: [],
    add: (files) => {
      const added: ImportItem[] = files.map((f) => ({
        id: ++counter,
        name: f.name || 'document.pdf',
        stage: 'queued',
        progress: 0,
      }));
      set({ items: [...get().items, ...added] });
      files.forEach((file, i) => queue.push({ id: added[i].id, file }));
      void pump();
    },
    dismiss: (id) => set({ items: get().items.filter((i) => i.id !== id) }),
    clearFinished: () => set({ items: get().items.filter((i) => i.stage !== 'done' && i.stage !== 'error') }),
  };
});
