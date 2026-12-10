import { ChevronUp, Pause, Play, Repeat1, SkipBack, SkipForward, Square, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button, Dialog, IconButton, Toggle, cx } from '@/components/ui';
import { ttsController, useTts } from '@/state/tts';
import { usePrefs } from '@/state/prefs';
import { getTtsAdapter } from '@/services/audio';

export function MiniPlayer({ onOpenFull, className }: { onOpenFull: () => void; className?: string }) {
  const snap = useTts((s) => s.snap);
  const title = useTts((s) => s.title);
  const text = useTts((s) => s.currentText);
  if (snap.state === 'idle') return null;
  const playing = snap.state === 'playing';
  return (
    <div
      role="region"
      aria-label="Audio player"
      className={cx(
        'anim-rise pointer-events-auto mx-auto flex w-full max-w-2xl items-center gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-card',
        className,
      )}
    >
      <button onClick={onOpenFull} className="min-w-0 flex-1 rounded-xl px-3 py-1 text-left" aria-label="Open full player">
        <div className="truncate text-xs font-semibold text-primary">{title || 'Listening'}</div>
        <div className="truncate text-sm text-muted">{text || '…'}</div>
      </button>
      <IconButton label="Previous paragraph" onClick={() => void ttsController.previous()}>
        <SkipBack size={20} />
      </IconButton>
      <IconButton
        label={playing ? 'Pause' : 'Play'}
        onClick={() => void ttsController.toggle()}
        className="bg-primary text-on-primary hover:bg-primary-hover"
      >
        {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
      </IconButton>
      <IconButton label="Next paragraph" onClick={() => void ttsController.next()}>
        <SkipForward size={20} />
      </IconButton>
      <IconButton label="Stop" onClick={() => void ttsController.stop()}>
        <Square size={18} fill="currentColor" />
      </IconButton>
      <IconButton label="Expand player" onClick={onOpenFull} className="hidden sm:inline-flex">
        <ChevronUp size={20} />
      </IconButton>
    </div>
  );
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function FullPlayer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const snap = useTts((s) => s.snap);
  const title = useTts((s) => s.title);
  const text = useTts((s) => s.currentText);
  const voices = useTts((s) => s.voices);
  const loadVoices = useTts((s) => s.loadVoices);
  const prefs = usePrefs((s) => s.tts);
  const setTts = usePrefs((s) => s.setTts);
  const [lang, setLang] = useState<string>(prefs.lang?.split('-')[0] ?? 'all');

  useEffect(() => {
    if (open && voices.length === 0) void loadVoices();
  }, [open, voices.length, loadVoices]);

  const langs = useMemo(() => [...new Set(voices.map((v) => v.lang.split(/[-_]/)[0]))].sort(), [voices]);
  const shown = useMemo(
    () => voices.filter((v) => lang === 'all' || v.lang.split(/[-_]/)[0] === lang),
    [voices, lang],
  );
  const playing = snap.state === 'playing';
  const active = snap.state !== 'idle';
  const native = getTtsAdapter().kind === 'native';

  const langName = (c: string) => {
    try {
      return new Intl.DisplayNames([navigator.language], { type: 'language' }).of(c) ?? c;
    } catch {
      return c;
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Audio player" sheet>
      <p className="text-sm font-semibold text-primary">{title || 'Nothing playing'}</p>
      <div className="my-3 min-h-20 rounded-2xl bg-surface-2 p-4 text-[15px] leading-relaxed" aria-live="polite">
        {text || 'Choose “Listen” in the reader to start reading aloud.'}
      </div>
      {active && (
        <p className="mb-2 text-xs text-muted">
          Paragraph {snap.index + 1} of {snap.total}
        </p>
      )}
      <div className="flex items-center justify-center gap-2">
        <IconButton label="Previous paragraph" onClick={() => void ttsController.previous()} disabled={!active}>
          <SkipBack size={22} />
        </IconButton>
        <IconButton label="Repeat paragraph" onClick={() => void ttsController.repeat()} disabled={!active}>
          <Repeat1 size={22} />
        </IconButton>
        <button
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={() => void ttsController.toggle()}
          disabled={!active}
          className="flex h-16 w-16 items-center justify-center rounded-full bg-primary text-on-primary shadow-card transition active:scale-95 disabled:opacity-40"
        >
          {playing ? <Pause size={28} fill="currentColor" /> : <Play size={28} fill="currentColor" />}
        </button>
        <IconButton label="Stop" onClick={() => void ttsController.stop()} disabled={!active}>
          <Square size={22} fill="currentColor" />
        </IconButton>
        <IconButton label="Next paragraph" onClick={() => void ttsController.next()} disabled={!active}>
          <SkipForward size={22} />
        </IconButton>
      </div>

      <div className="mt-6 space-y-5">
        <div>
          <div className="mb-1 flex items-center justify-between text-sm font-semibold">
            <label htmlFor="tts-speed">Speed</label>
            <span className="text-primary">{prefs.rate.toFixed(2).replace(/0$/, '')}×</span>
          </div>
          <input
            id="tts-speed"
            type="range"
            min={0.5}
            max={2}
            step={0.05}
            value={prefs.rate}
            onChange={(e) => {
              const r = Number(e.target.value);
              setTts({ rate: r });
              void ttsController.setRate(r);
            }}
            className="w-full"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SPEEDS.map((s) => (
              <button
                key={s}
                onClick={() => {
                  setTts({ rate: s });
                  void ttsController.setRate(s);
                }}
                className={cx(
                  'h-8 rounded-lg px-2.5 text-xs font-bold',
                  prefs.rate === s ? 'bg-primary text-on-primary' : 'bg-surface-2 text-muted',
                )}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold">
            Language
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-line bg-surface-2 px-3 font-normal"
            >
              <option value="all">All languages</option>
              {langs.map((l) => (
                <option key={l} value={l}>
                  {langName(l)}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold">
            Voice
            <select
              value={prefs.voiceId ?? ''}
              onChange={(e) => {
                const v = voices.find((x) => x.id === e.target.value);
                setTts({ voiceId: v?.id ?? null, lang: v?.lang ?? null });
                void ttsController.setVoice(v?.id ?? null, v?.lang ?? null);
              }}
              className="mt-1 h-11 w-full rounded-xl border border-line bg-surface-2 px-3 font-normal"
            >
              <option value="">System default</option>
              {shown.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
        </div>
        {voices.length === 0 && (
          <p className="text-xs text-muted">
            No voices were reported by this device. The system default voice will be used
            {native ? '. Install a text-to-speech voice in your device settings.' : '.'}
          </p>
        )}

        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold">Auto-scroll</div>
            <div className="text-xs text-muted">Keep the spoken paragraph in view</div>
          </div>
          <Toggle label="Auto-scroll" checked={prefs.autoScroll} onChange={(v) => setTts({ autoScroll: v })} />
        </div>
        <div className="flex items-start gap-2 rounded-xl bg-surface-2 p-3 text-xs text-muted">
          <Volume2 size={16} className="mt-0.5 shrink-0" />
          {native
            ? 'Using your device’s native speech engine. Audio continues while the screen is locked where the OS allows it.'
            : 'Using your browser’s speech engine. Browsers stop speech when the tab is in the background – use the Android or iOS app for background listening.'}
        </div>
        <Button variant="secondary" className="w-full" onClick={onClose}>
          Done
        </Button>
      </div>
    </Dialog>
  );
}
