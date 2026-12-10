import { Library as LibraryIcon, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button, EmptyState, Segmented } from '@/components/ui';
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

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-8 pt-4 sm:px-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold">Library</h1>
        <Button onClick={() => void pick()} data-testid="upload">
          <Upload size={18} /> Upload PDF
        </Button>
      </div>
      <ImportQueue />
      {docs.length === 0 ? (
        <EmptyState icon={<LibraryIcon size={36} />} title="Your library is empty" text="Import PDFs from your device. You can select several at once." action={<Button onClick={() => void pick()}><Upload size={18} /> Upload PDF</Button>} />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter by title…"
              aria-label="Filter documents"
              className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-4 outline-none focus:border-primary"
            />
            <Segmented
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
