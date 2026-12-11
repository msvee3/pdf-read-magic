import { BookOpen, Bookmark, ChevronRight, Flame, Headphones, Play, Plus, ScanText, Search, Settings, ShieldCheck, Upload, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, IconButton, Logo, cx } from '@/components/ui';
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
  const pct = Math.round(Math.min(1, value) * 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} role="img" aria-label={`${pct}% of daily goal`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={7} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={value >= 1 ? 'var(--success)' : 'var(--primary)'} strokeWidth={7} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, value))} transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset .5s' }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-extrabold" aria-hidden="true">{pct}%</span>
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Reading late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

const FEATURES = [
  { icon: ShieldCheck, title: 'Private by design', text: 'No account, no cloud, no uploads.' },
  { icon: Headphones, title: 'Listen anywhere', text: 'Text-to-speech with speed & voice control.' },
  { icon: ScanText, title: 'Scans too', text: 'Built-in offline OCR for scanned pages.' },
];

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
        <Logo size={44} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-muted">{greeting()}</p>
          <h1 className="text-[22px] font-extrabold leading-tight tracking-tight">ReadEase</h1>
        </div>
        {!online && (
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted" title="Offline – everything still works">
            <WifiOff size={13} /> Offline
          </span>
        )}
        <Link to="/saved" className="md:hidden"><IconButton label="Bookmarks, highlights and notes"><Bookmark size={22} /></IconButton></Link>
        <Link to="/settings" className="md:hidden"><IconButton label="Settings"><Settings size={22} /></IconButton></Link>
      </header>

      <ImportQueue />

      {loaded && docs.length === 0 ? (
        <div className="anim-rise">
          <section className="brand-hero rounded-3xl px-6 pb-7 pt-8 text-center shadow-card">
            <Logo size={96} className="mx-auto" />
            <h2 className="mt-5 text-2xl font-extrabold tracking-tight">Add your first PDF</h2>
            <p className="mx-auto mt-2 max-w-sm text-[15px] leading-relaxed text-white/85">
              Read it in a clean, comfortable layout – or listen to it. Everything stays on this device and works offline.
            </p>
            <Button size="lg" onClick={() => void pick()} data-testid="upload-empty" className="press mt-6 !bg-white !text-[#0d4fcc] shadow-lg hover:!bg-white/90">
              <Plus size={20} /> Upload PDF
            </Button>
            <p className="mt-3 hidden text-xs text-white/70 sm:block">or drag &amp; drop PDF files anywhere on this window</p>
          </section>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {FEATURES.map((f) => (
              <li key={f.title}>
                <Card className="flex h-full items-start gap-3 p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-primary"><f.icon size={20} /></span>
                  <span className="text-sm"><b className="block">{f.title}</b><span className="text-muted">{f.text}</span></span>
                </Card>
              </li>
            ))}
          </ul>
        </div>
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
                className="h-12 w-full rounded-2xl border border-line bg-surface pl-11 pr-4 shadow-card outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/15"
              />
            </label>
            <Button onClick={() => void pick()} className="press h-12 w-12 shrink-0 !rounded-2xl !px-0 sm:w-auto sm:!px-4" data-testid="upload" aria-label="Upload PDF">
              <Plus size={22} className="sm:hidden" />
              <Upload size={18} className="hidden sm:block" /> <span className="hidden sm:inline">Upload PDF</span>
            </Button>
          </div>

          {!query && (
            <div className="mb-7 grid gap-3 md:grid-cols-[1.4fr_1fr] md:gap-4">
              {continueDoc ? (
                <Link to={`/read/${continueDoc.id}`} className="press block rounded-3xl" aria-label={`Continue reading ${continueDoc.title}`}>
                  <section className="brand-hero flex h-full gap-4 rounded-3xl p-4 shadow-card">
                    <Cover doc={continueDoc} className="h-36 w-[6.5rem] shrink-0 shadow-lg ring-2 ring-white/25" />
                    <div className="flex min-w-0 flex-1 flex-col justify-center">
                      <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/75">Continue reading</span>
                      <h2 className="mt-1 line-clamp-2 text-lg font-bold leading-snug">{continueDoc.title}</h2>
                      <p className="mt-0.5 text-sm text-white/75">
                        Page {continueDoc.currentPage} of {continueDoc.pageCount} · {Math.round(continueDoc.progress * 100)}%
                      </p>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-label="Reading progress" aria-valuenow={Math.round(continueDoc.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full rounded-full bg-white" style={{ width: `${Math.round(continueDoc.progress * 100)}%` }} />
                      </div>
                      <span className="mt-3.5 inline-flex h-9 w-fit items-center gap-1.5 rounded-full bg-white px-4 text-sm font-bold text-[#0d4fcc] shadow">
                        <Play size={14} fill="currentColor" /> Resume
                      </span>
                    </div>
                  </section>
                </Link>
              ) : (
                <section className="brand-hero flex items-center gap-4 rounded-3xl p-5 shadow-card">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15"><BookOpen size={24} /></span>
                  <div>
                    <h2 className="font-bold">Pick a document to begin</h2>
                    <p className="text-sm text-white/80">Your place is saved automatically, so you can always continue here.</p>
                  </div>
                </section>
              )}
              <Link to="/stats" aria-label="Reading statistics" className="press block rounded-2xl">
                <Card className="flex h-full items-center gap-4 p-4">
                  <GoalRing value={stats.todaySeconds / 60 / Math.max(1, goal)} size={60} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Today</div>
                    <div className="text-xl font-extrabold leading-tight">
                      {formatDuration(stats.todaySeconds)} <span className="text-sm font-semibold text-muted">/ {goal} min</span>
                    </div>
                    <div className={cx('mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold', stats.streak > 0 ? 'bg-accent/15 text-accent-ink' : 'bg-surface-2 text-muted')}>
                      <Flame size={13} fill={stats.streak > 0 ? 'currentColor' : 'none'} /> {stats.streak}-day streak
                    </div>
                  </div>
                  <ChevronRight size={20} className="shrink-0 text-muted" />
                </Card>
              </Link>
            </div>
          )}

          {!query && recent.length > 0 && (
            <section className="mb-7" aria-label="Recently opened">
              <h2 className="mb-3 text-lg font-bold tracking-tight">Recently opened</h2>
              <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
                {recent.slice(0, 10).map((d) => <RecentRow key={d.id} doc={d} />)}
              </div>
            </section>
          )}

          <section aria-label="Library">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold tracking-tight">{query ? `Results for “${q.trim()}”` : 'Your library'}</h2>
              {!query && (
                <Link to="/library" className="inline-flex items-center gap-0.5 rounded-full px-2 py-1 text-sm font-semibold text-primary hover:bg-accent-soft">
                  See all <ChevronRight size={16} />
                </Link>
              )}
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
