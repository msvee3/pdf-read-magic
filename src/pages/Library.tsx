import { Library as LibraryIcon, Search, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button, EmptyState, PageHeader, Segmented } from '@/components/ui';
import { DocCard } from '@/features/library/DocCard';
import { DocMenu } from '@/features/library/DocMenu';
import { ImportQueue } from '@/features/library/ImportQueue';
import { useImportPicker } from '@/features/library/useImportPicker';
import { useLive } from '@/hooks/useLive';
import { db } from '@/services/storage/db';
import type { DocRecord } from '@/types';

type Sort = 'recent' | 'added' | 'title' | 'progress';

export default function Library() {
  const docs = useLive(() => db.docs.toArray(), [], [] as DocRecord[]);
  const pick = useImportPicker();
  const [sort, setSort] = useState<Sort>('recent');
  const [filter, setFilter] = useState('');
  const [menu, setMenu] = useState<DocRecord | null>(null);

  const list = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const l = docs.filter((d) => !f || (d.title + d.name).toLowerCase().includes(f));
    const cmp: Record<Sort, (a: DocRecord, b: DocRecord) => number> = {
      recent: (a, b) => (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt),
      added: (a, b) => b.addedAt - a.addedAt,
      title: (a, b) => a.title.localeCompare(b.title),
      progress: (a, b) => b.progress - a.progress,
    };
    return l.sort(cmp[sort]);
  }, [docs, sort, filter]);
  const finished = docs.filter((d) => d.completedAt).length;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-8 pt-4 sm:px-6">
      <PageHeader
        title="Library"
        subtitle={docs.length ? `${docs.length} document${docs.length === 1 ? '' : 's'} · ${finished} finished` : undefined}
        actions={
          <Button onClick={() => void pick()} data-testid="upload" className="press !rounded-full">
            <Upload size={18} /> Upload
          </Button>
        }
      />
      <ImportQueue />
      {docs.length === 0 ? (
        <EmptyState icon={<LibraryIcon size={36} />} title="Your library is empty" text="Import PDFs from your device. You can select several at once." action={<Button onClick={() => void pick()}><Upload size={18} /> Upload PDF</Button>} />
      ) : (
        <>
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="relative min-w-0 flex-1">
              <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter by title…"
                aria-label="Filter documents"
                className="h-11 w-full rounded-xl border border-line bg-surface pl-10 pr-4 outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/15"
              />
            </label>
            <Segmented
              full
              label="Sort"
              value={sort}
              onChange={setSort}
              options={[
                { value: 'recent', label: 'Recent' },
                { value: 'added', label: 'Added' },
                { value: 'title', label: 'A–Z' },
                { value: 'progress', label: 'Progress' },
              ]}
            />
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {list.map((d) => <DocCard key={d.id} doc={d} onMenu={setMenu} />)}
          </div>
          {list.length === 0 && <p className="py-10 text-center text-muted">No documents match.</p>}
        </>
      )}
      <DocMenu doc={menu} onClose={() => setMenu(null)} />
    </div>
  );
}
