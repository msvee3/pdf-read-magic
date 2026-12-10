import { BookCheck, Clock3, Flame, Target } from 'lucide-react';
import { useMemo } from 'react';
import { Card } from '@/components/ui';
import { useLive } from '@/hooks/useLive';
import { db } from '@/services/storage/db';
import { computeStats } from '@/services/storage/productivity';
import { usePrefs } from '@/state/prefs';
import type { DocRecord } from '@/types';
import { formatDuration } from '@/utils/misc';

export default function Stats() {
  const docs = useLive(() => db.docs.toArray(), [], [] as DocRecord[]);
  const sessions = useLive(() => db.sessions.toArray(), [], []);
  const { prefs, setPrefs } = usePrefs();
  const s = useMemo(() => computeStats(sessions, docs), [sessions, docs]);
  const max = Math.max(60, ...s.last7.map((d) => d.seconds), prefs.dailyGoalMinutes * 60);
  const tiles = [
    { icon: Clock3, label: 'Today', value: formatDuration(s.todaySeconds) },
    { icon: Flame, label: 'Streak', value: `${s.streak} day${s.streak === 1 ? '' : 's'}` },
    { icon: BookCheck, label: 'Finished', value: `${s.docsFinished} / ${s.docsTotal}` },
    { icon: Target, label: 'All time', value: formatDuration(s.totalSeconds) },
  ];
  const recent = [...docs].filter((d) => d.lastOpenedAt).sort((a, b) => b.lastOpenedAt! - a.lastOpenedAt!).slice(0, 8);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-8 pt-4 sm:px-6">
      <h1 className="mb-4 text-2xl font-extrabold">Reading stats</h1>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((t) => (
          <Card key={t.label} className="p-4">
            <t.icon size={20} className="text-primary" />
            <div className="mt-2 text-xl font-extrabold">{t.value}</div>
            <div className="text-xs font-semibold text-muted">{t.label}</div>
          </Card>
        ))}
      </div>

      <Card className="mt-5 p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-bold">Last 7 days</h2>
          <label className="flex items-center gap-2 text-sm text-muted">
            Daily goal
            <select
              value={prefs.dailyGoalMinutes}
              onChange={(e) => setPrefs({ dailyGoalMinutes: Number(e.target.value) })}
              className="h-9 rounded-lg border border-line bg-surface-2 px-2 font-semibold text-fg"
              aria-label="Daily reading goal in minutes"
            >
              {[5, 10, 15, 20, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}
            </select>
          </label>
        </div>
        <div className="relative flex h-40 items-end gap-2" role="img" aria-label="Minutes read per day over the last seven days">
          <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-primary/60" style={{ bottom: `${((prefs.dailyGoalMinutes * 60) / max) * 100}%` }}>
            <span className="absolute -top-5 right-0 text-[10px] font-bold text-primary">goal</span>
          </div>
          {s.last7.map((d) => {
            const hit = d.seconds >= prefs.dailyGoalMinutes * 60;
            return (
              <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <div className={`w-full max-w-10 rounded-t-lg transition-all ${hit ? 'bg-success' : 'bg-primary'}`} style={{ height: `${Math.max(d.seconds > 0 ? 4 : 0, (d.seconds / max) * 100)}%` }} title={`${d.day}: ${formatDuration(d.seconds)}`} />
                <span className="text-[10px] font-semibold text-muted">{new Date(d.day + 'T12:00').toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="mt-5 p-5">
        <h2 className="mb-3 font-bold">Reading history</h2>
        {recent.length === 0 ? <p className="text-muted">Nothing yet – open a document to get started.</p> : (
          <ul className="divide-y divide-line">
            {recent.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0 truncate font-semibold">{d.title}</span>
                <span className="shrink-0 text-muted">{new Date(d.lastOpenedAt!).toLocaleDateString()} · {Math.round(d.progress * 100)}%</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">≈ {s.wordsRead.toLocaleString()} words read. Stats are stored only on this device.</p>
      </Card>
    </div>
  );
}
