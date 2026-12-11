import { ScanText, Wifi } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button, Dialog, Progress, cx } from '@/components/ui';
import { OCR_LANGUAGES, ocrNeedsNetwork } from '@/services/ocr/languages';
import type { OcrProgress } from '@/services/ocr/ocr';
import { db } from '@/services/storage/db';
import { usePrefs } from '@/state/prefs';
import { toast } from '@/state/toast';
import { useLive } from '@/hooks/useLive';

export function OcrDialog({ docId, open, onClose }: { docId: string; open: boolean; onClose: () => void }) {
  const doc = useLive(() => db.docs.get(docId), [docId], undefined);
  const { prefs, setPrefs } = usePrefs();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const abort = useRef<AbortController | null>(null);
  const [scope, setScope] = useState<'empty' | 'all'>('empty');

  if (!doc) return null;
  const todo = doc.emptyPages.filter((p) => !doc.ocrPages.includes(p));
  const allPages = Array.from({ length: doc.pageCount }, (_, i) => i + 1).filter((p) => !doc.ocrPages.includes(p));
  // A document that already has a text layer can still be re-read with OCR (e.g. when its text comes out garbled).
  const forceAll = todo.length === 0;
  const pages = scope === 'empty' && !forceAll ? todo : allPages;
  const langs = prefs.ocrLanguages.length ? prefs.ocrLanguages : ['eng'];
  const needsNet = ocrNeedsNetwork(langs);

  const toggleLang = (code: string) => {
    const next = langs.includes(code) ? langs.filter((l) => l !== code) : [...langs, code];
    setPrefs({ ocrLanguages: next.length ? next : ['eng'] });
  };

  const start = async () => {
    const ac = new AbortController();
    abort.current = ac;
    setRunning(true);
    setProgress({ done: 0, total: pages.length, pageProgress: 0, page: pages[0] });
    try {
      const { runOcr } = await import('@/services/ocr/ocr'); // loads Tesseract only when needed
      const r = await runOcr(docId, pages, langs, setProgress, ac.signal);
      if (r.cancelled) toast.info(`OCR cancelled. ${r.processed} page${r.processed === 1 ? '' : 's'} were saved.`);
      else toast.success(`OCR finished – ${r.processed} page${r.processed === 1 ? '' : 's'} recognised.`);
      if (!r.cancelled) onClose();
    } catch (e) {
      toast.error(`OCR failed: ${(e as Error).message}`);
    } finally {
      setRunning(false);
      setProgress(null);
      abort.current = null;
    }
  };

  const overall = progress ? (progress.done + progress.pageProgress) / Math.max(1, progress.total) : 0;

  return (
    <Dialog open={open} onClose={() => (running ? abort.current?.abort() : onClose())} title="Recognise text (OCR)">
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Scanned pages are converted to text <strong>on this device</strong> using Tesseract. Nothing is uploaded.
          Results are saved so you only do this once.
        </p>
        <div className="rounded-xl bg-surface-2 p-3 text-sm">
          {forceAll ? (
            <>
              Every page already has selectable text. If the text looks wrong (letters out of order or missing, common in some
              Tamil and other Indic-script PDFs), choose the language below and re-read all <strong>{allPages.length}</strong>{' '}
              page{allPages.length === 1 ? '' : 's'} with OCR.
            </>
          ) : (
            <>
              <strong>{todo.length}</strong> page{todo.length === 1 ? '' : 's'} without selectable text ·{' '}
              <strong>{doc.ocrPages.length}</strong> already recognised
            </>
          )}
        </div>
        {!running && (
          <>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Languages</legend>
              <div className="flex flex-wrap gap-2">
                {OCR_LANGUAGES.map((l) => (
                  <button
                    key={l.code}
                    onClick={() => toggleLang(l.code)}
                    aria-pressed={langs.includes(l.code)}
                    className={cx(
                      'h-9 rounded-full border px-3 text-sm font-semibold',
                      langs.includes(l.code) ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface-2 text-muted',
                    )}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              {needsNet && (
                <p className="mt-2 flex items-start gap-2 text-xs text-muted">
                  <Wifi size={14} className="mt-0.5 shrink-0" />
                  Language packs other than English are downloaded once (a small data file, no document content is sent) and then cached.
                </p>
              )}
            </fieldset>
            {doc.kind === 'mixed' && !forceAll ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={scope === 'all'} onChange={(e) => setScope(e.target.checked ? 'all' : 'empty')} />
                Also re-read pages that already have text (slower)
              </label>
            ) : null}
          </>
        )}
        {running && progress && (
          <div aria-live="polite">
            <Progress value={overall} label="OCR progress" />
            <p className="mt-2 text-sm text-muted">
              Page {progress.page} · {progress.done} of {progress.total} done
            </p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          {running ? (
            <Button variant="danger" onClick={() => abort.current?.abort()}>
              Cancel
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
              <Button onClick={start} disabled={pages.length === 0}>
                <ScanText size={18} /> Start OCR ({pages.length})
              </Button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
