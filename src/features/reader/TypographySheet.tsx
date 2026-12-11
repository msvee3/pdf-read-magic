import { Lock } from 'lucide-react';
import { Dialog, Segmented, cx } from '@/components/ui';
import { BONUS_THEMES, usePrefs } from '@/state/prefs';
import type { ThemeName } from '@/types';

export const THEME_META: Record<ThemeName, { label: string; swatch: string; ring: string }> = {
  system: { label: 'Auto', swatch: 'linear-gradient(135deg,#fff 50%,#111a2b 50%)', ring: '#888' },
  light: { label: 'Light', swatch: '#ffffff', ring: '#cfd9ec' },
  dark: { label: 'Dark', swatch: '#111a2b', ring: '#5a6a8c' },
  sepia: { label: 'Sepia', swatch: '#f4ead3', ring: '#cdbd93' },
  midnight: { label: 'Midnight', swatch: '#000000', ring: '#4cc3ff' },
  forest: { label: 'Forest', swatch: '#eef5ec', ring: '#2f7d4f' },
};

export function ThemePicker() {
  const theme = usePrefs((s) => s.prefs.theme);
  const setPrefs = usePrefs((s) => s.setPrefs);
  const bonusUntil = usePrefs((s) => s.rewards.bonusThemesUntil);
  const bonusOn = bonusUntil > Date.now();
  const list: ThemeName[] = ['system', 'light', 'dark', 'sepia', ...(bonusOn ? BONUS_THEMES : [])];
  return (
    <div role="radiogroup" aria-label="Theme" className="flex flex-wrap gap-3">
      {list.map((t) => (
        <button
          key={t}
          role="radio"
          aria-checked={theme === t}
          onClick={() => setPrefs({ theme: t })}
          className="flex w-16 flex-col items-center gap-1.5"
        >
          <span
            className={cx('h-12 w-12 rounded-full border-2 transition', theme === t ? 'scale-110 ring-2 ring-primary ring-offset-2 ring-offset-surface' : '')}
            style={{ background: THEME_META[t].swatch, borderColor: THEME_META[t].ring }}
          />
          <span className={cx('text-xs font-semibold', theme === t ? 'text-primary' : 'text-muted')}>
            {THEME_META[t].label}
          </span>
        </button>
      ))}
      {!bonusOn && (
        <span className="flex w-16 flex-col items-center gap-1.5 opacity-50" title="Unlock bonus themes in Settings">
          <span className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-dashed border-line">
            <Lock size={16} />
          </span>
          <span className="text-xs font-semibold text-muted">Bonus</span>
        </span>
      )}
    </div>
  );
}

export function TypographySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { prefs, setPrefs } = usePrefs();
  return (
    <Dialog open={open} onClose={onClose} title="Appearance">
      <div className="space-y-6 pt-2">
        <section>
          <h3 className="mb-2 text-sm font-semibold text-muted">Theme</h3>
          <ThemePicker />
        </section>
        <section>
          <h3 className="mb-2 text-sm font-semibold text-muted">Font</h3>
          <Segmented
            label="Font"
            value={prefs.fontFamily}
            onChange={(fontFamily) => setPrefs({ fontFamily })}
            options={[
              { value: 'serif', label: 'Serif' },
              { value: 'sans', label: 'Sans' },
              { value: 'mono', label: 'Mono' },
            ]}
          />
        </section>
        <section>
          <label htmlFor="fs" className="mb-1 flex justify-between text-sm font-semibold text-muted">
            <span>Text size</span>
            <span className="text-fg">{prefs.fontSize}px</span>
          </label>
          <input id="fs" type="range" min={14} max={34} step={1} value={prefs.fontSize} onChange={(e) => setPrefs({ fontSize: Number(e.target.value) })} className="w-full" />
        </section>
        <section>
          <label htmlFor="lh" className="mb-1 flex justify-between text-sm font-semibold text-muted">
            <span>Line spacing</span>
            <span className="text-fg">{prefs.lineHeight.toFixed(1)}</span>
          </label>
          <input id="lh" type="range" min={1.3} max={2.3} step={0.1} value={prefs.lineHeight} onChange={(e) => setPrefs({ lineHeight: Number(e.target.value) })} className="w-full" />
        </section>
        <section>
          <h3 className="mb-2 text-sm font-semibold text-muted">Page width</h3>
          <Segmented
            label="Page width"
            value={prefs.contentWidth}
            onChange={(contentWidth) => setPrefs({ contentWidth })}
            options={[
              { value: 'narrow', label: 'Narrow' },
              { value: 'medium', label: 'Medium' },
              { value: 'wide', label: 'Wide' },
            ]}
          />
        </section>
      </div>
    </Dialog>
  );
}
