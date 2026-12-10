import type { Preferences, TtsPreferences } from '@/types';
import { db } from './db';

export const DEFAULT_PREFS: Preferences = {
  theme: 'system',
  fontFamily: 'serif',
  fontSize: 19,
  lineHeight: 1.7,
  contentWidth: 'medium',
  dailyGoalMinutes: 20,
  ocrLanguages: ['eng'],
  defaultMode: 'clean',
};

export const DEFAULT_TTS: TtsPreferences = {
  rate: 1,
  voiceId: null,
  lang: null,
  autoScroll: true,
};

export async function loadKV<T>(key: string, fallback: T): Promise<T> {
  const row = await db.kv.get(key);
  return row ? ({ ...(fallback as object), ...(row.value as object) } as T) : fallback;
}

export async function saveKV<T>(key: string, value: T): Promise<void> {
  await db.kv.put({ key, value });
}

export const loadPrefs = () => loadKV('prefs', DEFAULT_PREFS);
export const savePrefs = (p: Preferences) => saveKV('prefs', p);
export const loadTtsPrefs = () => loadKV('tts', DEFAULT_TTS);
export const saveTtsPrefs = (p: TtsPreferences) => saveKV('tts', p);
