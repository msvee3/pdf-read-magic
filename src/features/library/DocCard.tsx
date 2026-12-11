import { CheckCircle2, FileText, MoreVertical, ScanText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { IconButton, cx } from '@/components/ui';
import { useBlobUrl } from '@/hooks/useCover';
import type { DocRecord } from '@/types';
import { timeAgo } from '@/utils/misc';

export function Cover({ doc, className, progress }: { doc: DocRecord; className?: string; progress?: boolean }) {
  const url = useBlobUrl(doc.cover);
  const pct = Math.round(Math.min(1, Math.max(0, doc.progress)) * 100);
  return (
    <div className={cx('relative overflow-hidden rounded-xl bg-accent-soft ring-1 ring-black/5', className)}>
      {url ? (
        <img src={url} alt="" className="h-full w-full bg-white object-cover object-top" loading="lazy" draggable={false} />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-primary">
          <FileText size={32} />
        </div>
      )}
      {/* subtle page-edge shading so white covers don't melt into the background */}
      <div className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-r from-black/[0.06] via-transparent to-transparent" aria-hidden="true" />
      {progress && pct > 0 && !doc.completedAt && (
        <div className="absolute inset-x-0 bottom-0 h-1 bg-black/10" aria-hidden="true">
          <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

export function DocCard({ doc, onMenu }: { doc: DocRecord; onMenu: (d: DocRecord) => void }) {
  const pct = Math.round(doc.progress * 100);
  const needsOcr = doc.kind !== 'text' && doc.emptyPages.some((p) => !doc.ocrPages.includes(p));
  return (
    <div className="group relative" data-testid="doc-card">
      <Link to={`/read/${doc.id}`} className="press block rounded-2xl outline-offset-4" aria-label={`Open ${doc.title}`}>
        <div className="relative">
          <Cover doc={doc} progress className="aspect-[3/4] w-full shadow-card transition group-hover:-translate-y-0.5" />
          {doc.completedAt ? (
            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-success px-2 py-0.5 text-[11px] font-bold text-white shadow">
              <CheckCircle2 size={12} /> Finished
            </span>
          ) : !doc.lastOpenedAt ? (
            <span className="absolute bottom-2 left-2 rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-on-primary shadow">New</span>
          ) : null}
        </div>
        <div className="mt-2 px-0.5">
          <h3 className="line-clamp-2 text-sm font-bold leading-snug">{doc.title}</h3>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
            <span>{doc.pageCount} p.</span>
            {!doc.completedAt && pct > 0 && <><span aria-hidden="true">·</span><span>{pct}%</span></>}
            {needsOcr && (
              <span className="inline-flex items-center gap-0.5 font-semibold text-primary" title="Scanned pages – OCR available">
                <ScanText size={13} /> scan
              </span>
            )}
          </div>
          <span className="sr-only" role="progressbar" aria-label={`${doc.title} progress`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} />
        </div>
      </Link>
      <IconButton
        label={`Options for ${doc.title}`}
        onClick={() => onMenu(doc)}
        className="absolute right-1.5 top-1.5 !h-9 !w-9 bg-surface/85 shadow-card backdrop-blur"
      >
        <MoreVertical size={18} />
      </IconButton>
    </div>
  );
}

export function RecentRow({ doc }: { doc: DocRecord }) {
  return (
    <Link to={`/read/${doc.id}`} className="press flex w-28 shrink-0 flex-col rounded-xl" aria-label={`Open ${doc.title}`}>
      <Cover doc={doc} progress className="aspect-[3/4] w-full shadow-card" />
      <span className="mt-1.5 line-clamp-2 text-xs font-semibold leading-snug">{doc.title}</span>
      <span className="text-[11px] text-muted">{doc.lastOpenedAt ? timeAgo(doc.lastOpenedAt) : ''}</span>
    </Link>
  );
}
