import { Bookmark, Clock3, Flame, Lock, Play, Plus, Search, Settings, Upload, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, EmptyState, IconButton, Logo, Progress } from '@/components/ui';
import { Cover, DocCard, RecentRow } from '@/features/library/DocCard';
import { DocMenu } from '@/features/library/DocMenu';
import { ImportQueue } from '@/features/library/ImportQueue';
import { useImportPicker } from '@/features/library/useImportPicker';
import { useLive } from '@/hooks/useLive';
import { db } from '@/services/storage/db';
import { computeStats } from '@/services/storage/productivity';
import { usePrefs } from '@/state/prefs';
import type { DocRecord } from '@/types';
import { formatDuration } from '@/utils/misc';

function GoalRing({ value, size = 64 }: { value: number; size?: number }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} role="img" aria-label={`${Math.round(value * 100)}% of daily goal`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={7} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--primary)" strokeWidth={7} strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, value))} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset .5s' }}
      />
    </svg>
  );
}

export default function Home() {
  const docs = useLive(() => db.docs.toArray(), [], [] as DocRecord[]);
  const loaded = useLive(() => db.docs.count().then(() => true), [], false);
  const sessions = useLive(() => db.sessions.toArray(), [], []);
  const goal = usePrefs((s) => s.prefs.dailyGoalMinutes);
  const pick = useImportPicker();
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState<DocRecord | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [contentHits, setContentHits] = useState<{ doc: DocRecord; snippet: string; page: number }[]>([]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    addEventListener('online', on);
    addEventListener('offline', off);
    return () => {
      removeEventListener('online', on);
      removeEventListener('offline', off);
    };
  }, []);

  const stats = useMemo(() => computeStats(sessions, docs), [sessions, docs]);
  const recent = useMemo(
    () => [...docs].filter((d) => d.lastOpenedAt).sort((a, b) => b.lastOpenedAt! - a.lastOpenedAt!),
    [docs],
  );
  const continueDoc = recent.find((d) => d.progress < 0.97);
  const sorted = useMemo(() => [...docs].sort((a, b) => b.addedAt - a.addedAt), [docs]);
  const query = q.trim().toLowerCase();
  const titleHits = query ? sorted.filter((d) => (d.title + ' ' + d.name).toLowerCase().includes(query)) : sorted;

  // full-text search inside documents (local, capped)
  useEffect(() => {
    if (query.length < 3) return setContentHits([]);
    let dead = false;
    const t = setTimeout(async () => {
      const hits: typeof contentHits = [];
      const byId = new Map(docs.map((d) => [d.id, d]));
      await db.blocks
        .filter((b) => b.text.toLowerCase().includes(query))
        .until(() => hits.length >= 25)
        .each((b) => {
          const d = byId.get(b.docId);
          if (!d) return;
          const at = b.text.toLowerCase().indexOf(query);
          hits.push({ doc: d, page: b.page, snippet: `${at > 40 ? '…' : ''}${b.text.slice(Math.max(0, at - 40), at + 90)}…` });
        });
      if (!dead) setContentHits(hits);
    }, 350);
    return () => {
      dead = true;
      clearTimeout(t);
    };
  }, [query, docs]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-8 pt-4 sm:px-6">
      <header className="mb-5 flex items-center gap-3">
        <Logo size={40} />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-extrabold leading-tight">ReadEase</h1>
          <p className="text-xs text-muted">Your private PDF reader</p>
        </div>
        {!online && (
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted" title="Offline – everything still works">
            <WifiOff size={13} /> Offline
          </span>
        )}
        <Link to="/saved"><IconButton label="Bookmarks, highlights and notes"><Bookmark size={22} /></IconButton></Link>
        <Link to="/settings"><IconButton label="Settings"><Settings size={22} /></IconButton></Link>
      </header>

      <ImportQueue />

      {loaded && docs.length === 0 ? (
        <Card className="overflow-hidden">
          <EmptyState
            icon={<Upload size={36} />}
            title="Add your first PDF"
            text="Import a PDF to read it in a clean, comfortable layout – or listen to it. Everything stays on this device and works offline."
            action={
              <div className="flex flex-col items-center gap-3">
                <Button size="lg" onClick={() => void pick()} data-testid="upload-empty">
                  <Plus size={20} /> Upload PDF
                </Button>
                <span className="text-xs text-muted">or drag &amp; drop PDF files anywhere on this window</span>
              </div>
            }
          />
          <ul className="grid gap-3 border-t border-line bg-surface-2/50 p-5 text-sm sm:grid-cols-3">
            {[
              ['🔒', 'Private by design', 'No account, no cloud, no uploads.'],
              ['🎧', 'Listen anywhere', 'Text-to-speech with speed & voice control.'],
              ['🔍', 'Scans too', 'Built-in offline OCR for scanned pages.'],
            ].map(([e, t, d]) => (
              <li key={t} className="flex gap-3"><span className="text-xl">{e}</span><span><b>{t}</b><br /><span className="text-muted">{d}</span></span></li>
            ))}
          </ul>
        </Card>
      ) : (
        <>
          <div className="mb-5 flex gap-2">
            <label className="relative flex-1">
              <span className="sr-only">Search documents</span>
              <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search your documents…"
                className="h-12 w-full rounded-2xl border border-line bg-surface pl-11 pr-4 shadow-card outline-none focus:border-primary"
              />
            </label>
            <Button onClick={() => void pick()} className="h-12 shrink-0" data-testid="upload">
              <Upload size={18} /> <span className="hidden sm:inline">Upload PDF</span>
              <span className="sm:hidden">Add</span>
            </Button>
          </div>

          {!query && (
            <div className="mb-6 grid gap-4 md:grid-cols-[1.4fr_1fr]">
              {continueDoc ? (
                <Link to={`/read/${continueDoc.id}`} className="block" aria-label={`Continue reading ${continueDoc.title}`}>
                  <Card className="flex gap-4 p-4 transition hover:-translate-y-0.5">
                    <Cover doc={continueDoc} className="h-32 w-24 shrink-0 shadow-card" />
                    <div className="flex min-w-0 flex-1 flex-col justify-center">
                      <span className="text-xs font-bold uppercase tracking-wider text-primary">Continue reading</span>
                      <h2 className="mt-1 line-clamp-2 text-lg font-bold leading-snug">{continueDoc.title}</h2>
                      <p className="text-sm text-muted">Page {continueDoc.currentPage} of {continueDoc.pageCount}</p>
                      <Progress value={continueDoc.progress} className="mt-3" label="Reading progress" />
                      <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-primary"><Play size={14} fill="currentColor" /> Resume</span>
                    </div>
                  </Card>
                </Link>
              ) : (
                <Card className="flex items-center gap-3 p-5 text-muted"><Lock size={18} /> Open a document to start tracking your progress.</Card>
              )}
              <Link to="/stats" aria-label="Reading statistics">
                <Card className="flex h-full items-center gap-4 p-4 transition hover:-translate-y-0.5">
                  <div className="relative">
                    <GoalRing value={stats.todaySeconds / 60 / Math.max(1, goal)} />
                    <Clock3 size={18} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-primary" />
                  </div>
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-muted">Today</div>
                    <div className="text-2xl font-extrabold">{formatDuration(stats.todaySeconds)}</div>
                    <div className="text-xs text-muted">Goal {goal} min</div>
                    <div className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-primary"><Flame size={13} /> {stats.streak}-day streak</div>
                  </div>
                </Card>
              </Link>
            </div>
          )}

          {!query && recent.length > 0 && (
            <section className="mb-6" aria-label="Recently opened">
              <h2 className="mb-3 text-base font-bold">Recently opened</h2>
              <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
                {recent.slice(0, 10).map((d) => <RecentRow key={d.id} doc={d} />)}
              </div>
            </section>
          )}

          <section aria-label="Library">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold">{query ? `Results for “${q.trim()}”` : 'Your library'}</h2>
              {!query && <Link to="/library" className="text-sm font-semibold text-primary">See all</Link>}
            </div>
            {titleHits.length === 0 && contentHits.length === 0 ? (
              <p className="py-10 text-center text-muted">No documents match.</p>
            ) : (
              <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {(query ? titleHits : titleHits.slice(0, 10)).map((d) => <DocCard key={d.id} doc={d} onMenu={setMenu} />)}
              </div>
            )}
            {contentHits.length > 0 && (
              <div className="mt-8">
                <h3 className="mb-2 text-sm font-bold">Matches inside documents</h3>
                <Card className="divide-y divide-line">
                  {contentHits.map((h, i) => (
                    <Link key={i} to={`/read/${h.doc.id}`} className="block p-3 hover:bg-surface-2">
                      <div className="text-xs font-semibold text-primary">{h.doc.title} · p. {h.page}</div>
                      <div className="text-sm">{h.snippet}</div>
                    </Link>
                  ))}
                </Card>
              </div>
            )}
          </section>
        </>
      )}
      <DocMenu doc={menu} onClose={() => setMenu(null)} />
    </div>
  );
}
