import { FileText, MoreVertical, ScanText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Chip, IconButton, Progress, cx } from '@/components/ui';
import { useBlobUrl } from '@/hooks/useCover';
import type { DocRecord } from '@/types';
import { timeAgo } from '@/utils/misc';

export function Cover({ doc, className }: { doc: DocRecord; className?: string }) {
  const url = useBlobUrl(doc.cover);
  return (
    <div className={cx('relative overflow-hidden rounded-xl bg-accent-soft', className)}>
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover object-top" loading="lazy" draggable={false} />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-primary">
          <FileText size={32} />
        </div>
      )}
    </div>
  );
}

export function DocCard({ doc, onMenu }: { doc: DocRecord; onMenu: (d: DocRecord) => void }) {
  const pct = Math.round(doc.progress * 100);
  return (
    <div className="group relative" data-testid="doc-card">
      <Link to={`/read/${doc.id}`} className="block rounded-2xl outline-offset-4" aria-label={`Open ${doc.title}`}>
        <Cover doc={doc} className="aspect-[3/4] w-full shadow-card transition group-hover:-translate-y-0.5" />
        <div className="mt-2 px-0.5">
          <h3 className="line-clamp-2 text-sm font-bold leading-snug">{doc.title}</h3>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-muted">
            <span>{doc.pageCount} p.</span>
            {doc.completedAt ? <Chip className="!py-0.5">Finished</Chip> : pct > 0 ? <span>{pct}%</span> : <span>New</span>}
            {doc.kind !== 'text' && doc.emptyPages.some((p) => !doc.ocrPages.includes(p)) && (
              <span className="inline-flex items-center gap-0.5 text-primary" title="Scanned pages – OCR available">
                <ScanText size={13} /> scan
              </span>
            )}
          </div>
          <Progress value={doc.progress} className="mt-1.5 !h-1" label={`${doc.title} progress`} />
        </div>
      </Link>
      <IconButton
        label={`Options for ${doc.title}`}
        onClick={() => onMenu(doc)}
        className="absolute right-1 top-1 !h-9 !w-9 bg-surface/90 shadow-card backdrop-blur"
      >
        <MoreVertical size={18} />
      </IconButton>
    </div>
  );
}

export function RecentRow({ doc }: { doc: DocRecord }) {
  return (
    <Link to={`/read/${doc.id}`} className="flex w-28 shrink-0 flex-col" aria-label={`Open ${doc.title}`}>
      <Cover doc={doc} className="aspect-[3/4] w-full shadow-card" />
      <span className="mt-1.5 line-clamp-2 text-xs font-semibold leading-snug">{doc.title}</span>
      <span className="text-[11px] text-muted">{doc.lastOpenedAt ? timeAgo(doc.lastOpenedAt) : ''}</span>
    </Link>
  );
}
