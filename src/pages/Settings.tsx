import { Archive, ExternalLink, Gift, HardDrive, Info, Mic, ScanText, ShieldCheck, Trash2, Upload, Palette } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Card, ConfirmDialog, PageHeader, Progress, Segmented, cx } from '@/components/ui';
import { ThemePicker } from '@/features/reader/TypographySheet';
import { ads, useAds } from '@/services/ads';
import { OCR_LANGUAGES } from '@/services/ocr/languages';
import { isNative, platform } from '@/services/platform/platform';
import { shareOrDownload } from '@/services/platform/native';
import { createBackup, restoreBackup } from '@/services/storage/backup';
import { db, requestPersistentStorage, storageEstimate } from '@/services/storage/db';
import { deleteDoc } from '@/services/storage/documents';
import { ttsController } from '@/state/tts';
import { usePrefs } from '@/state/prefs';
import { toast } from '@/state/toast';
import { formatBytes } from '@/utils/misc';

const SITE = 'https://app.oodhwe.in/readease';
const ABOUT_LINKS = [
  { label: 'About ReadEase', href: SITE },
  { label: 'Privacy policy', href: `${SITE}/privacy` },
  { label: 'Terms of service', href: `${SITE}/terms` },
  { label: 'More from developer', href: 'https://play.google.com/store/apps/developer?id=oodhwe' },
];

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="mb-5" aria-label={title}>
      <h2 className="mb-2 flex items-center gap-2 px-1 text-xs font-bold uppercase tracking-[0.12em] text-muted">
        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-accent-soft text-primary">{icon}</span> {title}
      </h2>
      <Card className="space-y-4 p-4">{children}</Card>
    </section>
  );
}

export default function Settings() {
  const { prefs, setPrefs, tts, setTts, rewards, grantBonusThemes } = usePrefs();
  const adsReady = useAds((s) => s.ready);
  const privacyRequired = useAds((s) => s.privacyOptionsRequired);
  const rewardedAvailable = useAds((s) => s.rewardedAvailable);
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [wipe, setWipe] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => void storageEstimate().then(setEst);
  useEffect(() => {
    refresh();
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  const bonusActive = rewards.bonusThemesUntil > Date.now();
  const native = isNative();

  const backup = async () => {
    setBusy(true);
    try {
      const { blob, docCount } = await createBackup();
      await shareOrDownload(`readease-backup-${new Date().toISOString().slice(0, 10)}.zip`, blob, 'application/zip', 'ReadEase backup');
      toast.success(`Backup created (${docCount} document${docCount === 1 ? '' : 's'}, ${formatBytes(blob.size)})`);
    } catch (e) {
      toast.error(`Backup failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const restore = async (f: File) => {
    setBusy(true);
    try {
      const r = await restoreBackup(f);
      toast.success(`Restored ${r.added} document${r.added === 1 ? '' : 's'}${r.skipped ? ` (${r.skipped} already present)` : ''}.`);
      await usePrefs.getState().load();
      refresh();
    } catch (e) {
      toast.error(`Restore failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const eraseAll = async () => {
    await ttsController.stop();
    const docs = await db.docs.toArray();
    for (const d of docs) await deleteDoc(d.id);
    await Promise.all([db.kv.clear(), db.sessions.clear(), db.bookmarks.clear(), db.highlights.clear(), db.notes.clear()]);
    await usePrefs.getState().load();
    toast.success('All local data deleted');
    refresh();
  };

  const watchAd = async () => {
    const ok = await ads.showRewarded();
    if (ok) {
      grantBonusThemes(24);
      toast.success('Bonus themes unlocked for 24 hours. Thank you!');
    } else toast.info('No reward was granted – the ad was not completed or is unavailable right now.');
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-8 pt-4 sm:px-6">
      <PageHeader title="Settings" />

      <Section icon={<Palette size={16} />} title="Appearance">
        <ThemePicker />
        <div>
          <div className="mb-2 text-sm font-semibold">Open documents in</div>
          <Segmented full label="Default reading mode" value={prefs.defaultMode} onChange={(defaultMode) => setPrefs({ defaultMode })}
            options={[{ value: 'clean', label: 'Clean reading' }, { value: 'original', label: 'Original PDF' }]} />
        </div>
        <div>
          <label htmlFor="fsz" className="mb-1 flex justify-between text-sm font-semibold"><span>Reading text size</span><span className="text-primary">{prefs.fontSize}px</span></label>
          <input id="fsz" type="range" min={14} max={34} value={prefs.fontSize} onChange={(e) => setPrefs({ fontSize: Number(e.target.value) })} className="w-full" />
          <p className="reader-text mt-2 rounded-xl p-3" style={{ ['--reader-size' as string]: `${prefs.fontSize}px`, ['--reader-lh' as string]: prefs.lineHeight, background: 'var(--reader-bg)', fontFamily: prefs.fontFamily === 'serif' ? 'var(--font-serif)' : undefined }}>
            The quick brown fox jumps over the lazy dog.
          </p>
        </div>
      </Section>

      <Section icon={<Mic size={16} />} title="Reading goal & speech">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="goal" className="text-sm font-semibold">Daily reading goal</label>
          <select id="goal" value={prefs.dailyGoalMinutes} onChange={(e) => setPrefs({ dailyGoalMinutes: Number(e.target.value) })} className="h-10 rounded-lg border border-line bg-surface-2 px-2 font-semibold">
            {[5, 10, 15, 20, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="rate" className="mb-1 flex justify-between text-sm font-semibold"><span>Default speaking speed</span><span className="text-primary">{tts.rate.toFixed(2).replace(/0$/, '')}×</span></label>
          <input id="rate" type="range" min={0.5} max={2} step={0.05} value={tts.rate} onChange={(e) => { setTts({ rate: Number(e.target.value) }); void ttsController.setRate(Number(e.target.value)); }} className="w-full" />
          <p className="mt-1 text-xs text-muted">Choose the voice and language in the audio player while listening.</p>
        </div>
      </Section>

      <Section icon={<ScanText size={16} />} title="OCR languages">
        <p className="text-sm text-muted">Used when you run OCR on scanned pages. English is bundled and works offline; other languages download a small data pack once.</p>
        <div className="flex flex-wrap gap-2">
          {OCR_LANGUAGES.map((l) => {
            const on = prefs.ocrLanguages.includes(l.code);
            return (
              <button key={l.code} aria-pressed={on} onClick={() => {
                const next = on ? prefs.ocrLanguages.filter((x) => x !== l.code) : [...prefs.ocrLanguages, l.code];
                setPrefs({ ocrLanguages: next.length ? next : ['eng'] });
              }} className={cx('h-9 rounded-full border px-3 text-sm font-semibold', on ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface-2 text-muted')}>
                {l.label}
              </button>
            );
          })}
        </div>
      </Section>

      <Section icon={<HardDrive size={16} />} title="Storage & backup">
        {est && est.quota > 0 && (
          <div>
            <div className="mb-1 flex justify-between text-sm"><span className="font-semibold">Used on this device</span><span className="text-muted">{formatBytes(est.usage)} of {formatBytes(est.quota)}</span></div>
            <Progress value={est.usage / est.quota} label="Storage used" />
          </div>
        )}
        {persisted === false && !native && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 p-3 text-sm">
            <span>Ask the browser not to clear your documents when space runs low.</span>
            <Button size="sm" variant="secondary" onClick={async () => { setPersisted(await requestPersistentStorage()); }}>Protect</Button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void backup()} disabled={busy}><Archive size={18} /> Create backup</Button>
          <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy}><Upload size={18} /> Restore backup</Button>
          <input ref={fileRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f); }} />
        </div>
        <p className="text-xs text-muted">Backups contain your PDFs, text, bookmarks, highlights and notes as a single .zip file. They never leave your device unless you share the file yourself. Restoring adds missing documents and never overwrites existing ones.</p>
        <Button variant="danger" onClick={() => setWipe(true)}><Trash2 size={18} /> Delete all data</Button>
      </Section>

      {native && (
        <Section icon={<Gift size={16} />} title="Bonus (optional)">
          <p className="text-sm text-muted">
            Reading is always free and never needs ads. If you like, watch a short video to unlock the <b>Midnight</b> and <b>Forest</b> reading themes for 24 hours.
          </p>
          {bonusActive ? (
            <p className="text-sm font-semibold text-success">Bonus themes active until {new Date(rewards.bonusThemesUntil).toLocaleString()}.</p>
          ) : (
            <Button onClick={() => void watchAd()} disabled={!adsReady || !rewardedAvailable}>
              <Gift size={18} /> Watch a video to unlock
            </Button>
          )}
          {!adsReady && <p className="text-xs text-muted">Ads are unavailable (consent not given, offline, or still loading).</p>}
        </Section>
      )}

      <Section icon={<ShieldCheck size={16} />} title="Privacy">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>No account, no sign-in, no servers. Your documents never leave this device.</li>
          <li>Text recognition (OCR) and text-to-speech run locally.</li>
          <li>{native ? 'Ads are shown only on non-reading screens. Document contents, notes and reading history are never shared with advertisers.' : 'The web version shows no ads.'}</li>
        </ul>
        {native && privacyRequired && (
          <Button variant="secondary" onClick={() => void ads.showPrivacyOptions()}>Ad privacy options</Button>
        )}
      </Section>

      <Section icon={<Info size={16} />} title="About">
        <p className="text-sm text-muted">ReadEase 1.0.0 · running on {platform()}{native ? '' : ' (web/PWA)'}.</p>
        <ul className="divide-y divide-line overflow-hidden rounded-xl bg-surface-2 text-sm">
          {ABOUT_LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-3 px-3 py-3 font-medium hover:bg-accent-soft">
                {l.label} <ExternalLink size={16} className="text-muted" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </Section>

      <ConfirmDialog open={wipe} onClose={() => setWipe(false)} title="Delete everything?" confirmLabel="Delete all"
        text="All documents, OCR results, bookmarks, highlights, notes, statistics and settings on this device will be permanently deleted. Create a backup first if you may need them." onConfirm={() => void eraseAll()} />
    </div>
  );
}
