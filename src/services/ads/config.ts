import type { PlatformName } from '../platform/platform';

/** Google's official, always-safe test ad units. */
export const GOOGLE_TEST_IDS = {
  android: {
    banner: 'ca-app-pub-3940256099942544/6300978111',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
  },
  ios: {
    banner: 'ca-app-pub-3940256099942544/2934735716',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
  },
} as const;

export interface AdUnitIds {
  banner: string | null;
  interstitial: string | null;
  rewarded: string | null;
}

export interface AdConfig {
  mode: 'test' | 'production';
  isTesting: boolean;
  testDevices: string[];
  ids: AdUnitIds;
}

type Env = Record<string, string | undefined>;

const clean = (v: string | undefined): string | null => {
  const t = (v ?? '').trim();
  return /^ca-app-pub-\d{16}\/\d{10}$/.test(t) ? t : null;
};

/**
 * Resolve ad unit IDs for the current platform.
 * - Dev builds ALWAYS use Google's test units.
 * - Production units are only used when VITE_ADS_MODE=production in a prod build,
 *   and are read from env (never hard-coded). A missing/invalid ID disables
 *   that ad format instead of silently falling back to a different unit.
 */
export function resolveAdConfig(platform: PlatformName, env: Env, isDev: boolean): AdConfig {
  const testDevices = (env.VITE_ADMOB_TEST_DEVICES ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const production = !isDev && env.VITE_ADS_MODE === 'production';
  if (platform !== 'android' && platform !== 'ios') {
    return { mode: 'test', isTesting: true, testDevices, ids: { banner: null, interstitial: null, rewarded: null } };
  }
  if (!production) {
    return { mode: 'test', isTesting: true, testDevices, ids: { ...GOOGLE_TEST_IDS[platform] } };
  }
  const p = platform === 'android' ? 'ANDROID' : 'IOS';
  return {
    mode: 'production',
    isTesting: false,
    testDevices,
    ids: {
      banner: clean(env[`VITE_ADMOB_${p}_BANNER_ID`]),
      interstitial: clean(env[`VITE_ADMOB_${p}_INTERSTITIAL_ID`]),
      rewarded: clean(env[`VITE_ADMOB_${p}_REWARDED_ID`]),
    },
  };
}
