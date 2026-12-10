import { create } from 'zustand';
import type { Preferences, TtsPreferences } from '@/types';
import {
  DEFAULT_PREFS,
  DEFAULT_TTS,
  loadKV,
  loadPrefs,
  loadTtsPrefs,
  saveKV,
  savePrefs,
  saveTtsPrefs,
} from '@/services/storage/prefs';
import { applyNativeTheme } from '@/services/platform/native';

export interface Rewards {
  bonusThemesUntil: number;
}

interface PrefsState {
  loaded: boolean;
  prefs: Preferences;
  tts: TtsPreferences;
  rewards: Rewards;
  load: () => Promise<void>;
  setPrefs: (p: Partial<Preferences>) => void;
  setTts: (p: Partial<TtsPreferences>) => void;
  grantBonusThemes: (hours: number) => void;
}

export function resolveTheme(t: Preferences['theme']): Exclude<Preferences['theme'], 'system'> {
  if (t !== 'system') return t;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export const BONUS_THEMES: Preferences['theme'][] = ['midnight', 'forest'];

export function applyTheme(t: Preferences['theme']) {
  const r = resolveTheme(t);
  document.documentElement.dataset.theme = r;
  try {
    localStorage.setItem('readease.theme', t);
  } catch {
    /* ignore */
  }
  void applyNativeTheme(r);
}

export const usePrefs = create<PrefsState>((set, get) => ({
  loaded: false,
  prefs: DEFAULT_PREFS,
  tts: DEFAULT_TTS,
  rewards: { bonusThemesUntil: 0 },
  load: async () => {
    const [prefs, tts, rewards] = await Promise.all([
      loadPrefs(),
      loadTtsPrefs(),
      loadKV<Rewards>('rewards', { bonusThemesUntil: 0 }),
    ]);
    // a bonus theme whose unlock expired falls back to the system theme
    if (BONUS_THEMES.includes(prefs.theme) && rewards.bonusThemesUntil < Date.now()) prefs.theme = 'system';
    set({ prefs, tts, rewards, loaded: true });
    applyTheme(prefs.theme);
  },
  setPrefs: (p) => {
    const prefs = { ...get().prefs, ...p };
    set({ prefs });
    if (p.theme) applyTheme(prefs.theme);
    void savePrefs(prefs);
  },
  setTts: (p) => {
    const tts = { ...get().tts, ...p };
    set({ tts });
    void saveTtsPrefs(tts);
  },
  grantBonusThemes: (hours) => {
    const rewards = { bonusThemesUntil: Date.now() + hours * 3600_000 };
    set({ rewards });
    void saveKV('rewards', rewards);
  },
}));

if (typeof matchMedia !== 'undefined') {
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    const { prefs } = usePrefs.getState();
    if (prefs.theme === 'system') applyTheme('system');
  });
}
