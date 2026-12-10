import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, IconButton, Progress } from '@/components/ui';
import { useImports } from '@/state/imports';

const STAGE: Record<string, string> = {
  queued: 'Waiting…',
  validating: 'Checking file…',
  extracting: 'Extracting text…',
  saving: 'Saving on this device…',
  done: 'Ready',
  error: 'Failed',
};

export function ImportQueue() {
  const items = useImports((s) => s.items);
  const dismiss = useImports((s) => s.dismiss);
  const clear = useImports((s) => s.clearFinished);
  if (items.length === 0) return null;
  const finished = items.some((i) => i.stage === 'done' || i.stage === 'error');
  return (
    <Card className="anim-rise mb-5 p-3" aria-label="Imports" data-testid="import-queue">
      <div className="mb-1 flex items-center justify-between px-1">
        <h2 className="text-sm font-bold">Importing</h2>
        {finished && (
          <button className="text-xs font-semibold text-primary" onClick={clear}>
            Clear finished
          </button>
        )}
      </div>
      <ul className="divide-y divide-line">
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 px-1 py-2.5">
            {i.stage === 'done' ? (
              <CheckCircle2 className="shrink-0 text-success" size={20} />
            ) : i.stage === 'error' ? (
              <AlertCircle className="shrink-0 text-danger" size={20} />
            ) : (
              <Loader2 className="shrink-0 animate-spin text-primary" size={20} />
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{i.name}</div>
              {i.stage === 'error' ? (
                <div className="text-xs text-danger">{i.error}</div>
              ) : i.stage === 'done' && i.docId ? (
                <Link to={`/read/${i.docId}`} className="text-xs font-semibold text-primary">
                  Open
                </Link>
              ) : (
                <>
                  <div className="text-xs text-muted">{STAGE[i.stage]}</div>
                  <Progress value={i.progress} className="mt-1 !h-1.5" label={`Import progress for ${i.name}`} />
                </>
              )}
            </div>
            {(i.stage === 'done' || i.stage === 'error') && (
              <IconButton label="Dismiss" onClick={() => dismiss(i.id)} className="!h-9 !w-9">
                <X size={16} />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
