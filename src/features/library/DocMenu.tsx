import { BookOpen, Download, ScanText, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog, Dialog } from '@/components/ui';
import { OcrDialog } from '@/features/ocr/OcrDialog';
import { deleteDoc } from '@/services/storage/documents';
import { buildMarkdown, collectExportInputs } from '@/services/storage/exporter';
import { shareOrDownload } from '@/services/platform/native';
import { toast } from '@/state/toast';
import { ttsController, useTts } from '@/state/tts';
import type { DocRecord } from '@/types';
import { formatBytes } from '@/utils/misc';

export function DocMenu({ doc, onClose }: { doc: DocRecord | null; onClose: () => void }) {
  const nav = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const [ocr, setOcr] = useState(false);
  const ttsDoc = useTts((s) => s.docId);
  if (!doc) return null;
  const canOcr = doc.emptyPages.length > 0 || doc.kind !== 'text';

  const doExport = async () => {
    const inputs = await collectExportInputs([doc.id]);
    const md = buildMarkdown(inputs, { highlights: true, notes: true, bookmarks: true });
    await shareOrDownload(`${doc.title} – notes.md`, md, 'text/markdown', `Notes from ${doc.title}`);
    onClose();
  };

  const item = 'flex w-full items-center gap-3 rounded-xl px-3 py-3.5 text-left font-semibold hover:bg-surface-2';
  return (
    <>
      <Dialog open={!ocr && !confirm} onClose={onClose} title={doc.title}>
        <p className="mb-2 text-sm text-muted">
          {doc.pageCount} pages · {formatBytes(doc.size)} · {doc.wordCount.toLocaleString()} words
        </p>
        <button className={item} onClick={() => nav(`/read/${doc.id}`)}>
          <BookOpen size={20} /> Open
        </button>
        {canOcr && (
          <button className={item} onClick={() => setOcr(true)}>
            <ScanText size={20} /> Recognise text (OCR)
          </button>
        )}
        <button className={item} onClick={() => void doExport()}>
          <Download size={20} /> Export notes &amp; highlights
        </button>
        <button className={`${item} text-danger`} onClick={() => setConfirm(true)}>
          <Trash2 size={20} /> Delete document
        </button>
      </Dialog>
      <ConfirmDialog
        open={confirm}
        title="Delete this document?"
        text="The PDF and everything stored for it on this device – text, OCR results, bookmarks, highlights and notes – will be permanently deleted."
        confirmLabel="Delete"
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          if (ttsDoc === doc.id) await ttsController.stop();
          await deleteDoc(doc.id);
          toast.success('Document deleted');
          onClose();
        }}
      />
      {ocr && <OcrDialog docId={doc.id} open onClose={() => { setOcr(false); onClose(); }} />}
    </>
  );
}
