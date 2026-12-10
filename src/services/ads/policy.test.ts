import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, InterstitialPolicy, type PolicyContext } from './policy';
import { GOOGLE_TEST_IDS, resolveAdConfig } from './config';

const T0 = 1_000_000;
const ctx = (over: Partial<PolicyContext> = {}): PolicyContext => ({
  now: T0 + 10 * 60_000,
  trigger: 'document-completed',
  ttsActive: false,
  inReader: false,
  consentOk: true,
  adLoaded: true,
  appVisible: true,
  ...over,
});

describe('InterstitialPolicy', () => {
  it('shows at a natural break when everything is fine', () => {
    expect(new InterstitialPolicy(DEFAULT_POLICY, T0).canShow(ctx(), 'd1')).toBe(true);
  });
  it('never during reading, TTS, without consent, unloaded or backgrounded', () => {
    const p = new InterstitialPolicy(DEFAULT_POLICY, T0);
    expect(p.canShow(ctx({ inReader: true }), 'd1')).toBe(false);
    expect(p.canShow(ctx({ ttsActive: true }), 'd1')).toBe(false);
    expect(p.canShow(ctx({ consentOk: false }), 'd1')).toBe(false);
    expect(p.canShow(ctx({ adLoaded: false }), 'd1')).toBe(false);
    expect(p.canShow(ctx({ appVisible: false }), 'd1')).toBe(false);
  });
  it('waits after app start and after an import', () => {
    const p = new InterstitialPolicy(DEFAULT_POLICY, T0);
    expect(p.canShow(ctx({ now: T0 + 30_000 }), 'd1')).toBe(false);
    p.recordImport(T0 + 9 * 60_000);
    expect(p.canShow(ctx(), 'd1')).toBe(false);
    expect(p.canShow(ctx({ now: T0 + 13 * 60_000 }), 'd1')).toBe(true);
  });
  it('enforces interval, per-session and per-day caps', () => {
    const p = new InterstitialPolicy(DEFAULT_POLICY, T0);
    p.recordShown(T0 + 10 * 60_000, 'd1');
    expect(p.canShow(ctx({ now: T0 + 12 * 60_000 }), 'd1')).toBe(false);
    expect(p.canShow(ctx({ now: T0 + 16 * 60_000 }), 'd1')).toBe(true);
    p.recordShown(T0 + 16 * 60_000, 'd1');
    p.recordShown(T0 + 22 * 60_000, 'd1');
    expect(p.canShow(ctx({ now: T0 + 40 * 60_000 }), 'd1')).toBe(false); // session cap (3)
  });
  it('library-return needs enough reading since the last ad', () => {
    const p = new InterstitialPolicy(DEFAULT_POLICY, T0);
    expect(p.canShow(ctx({ trigger: 'library-return' }), 'd1')).toBe(false);
    p.recordReading(5 * 60_000);
    expect(p.canShow(ctx({ trigger: 'library-return' }), 'd1')).toBe(true);
  });
});

describe('resolveAdConfig', () => {
  it('uses Google test ids in dev and by default', () => {
    expect(resolveAdConfig('android', {}, true).ids).toEqual(GOOGLE_TEST_IDS.android);
    expect(resolveAdConfig('ios', { VITE_ADS_MODE: 'production' }, true).isTesting).toBe(true);
    expect(resolveAdConfig('ios', {}, false).ids).toEqual(GOOGLE_TEST_IDS.ios);
  });
  it('disables ads on web', () => {
    expect(resolveAdConfig('web', {}, false).ids.banner).toBeNull();
  });
  it('production reads env ids and rejects malformed ones', () => {
    const cfg = resolveAdConfig(
      'android',
      {
        VITE_ADS_MODE: 'production',
        VITE_ADMOB_ANDROID_BANNER_ID: 'ca-app-pub-1234567890123456/1234567890',
        VITE_ADMOB_ANDROID_INTERSTITIAL_ID: 'oops',
      },
      false,
    );
    expect(cfg.isTesting).toBe(false);
    expect(cfg.ids.banner).toBe('ca-app-pub-1234567890123456/1234567890');
    expect(cfg.ids.interstitial).toBeNull();
    expect(cfg.ids.rewarded).toBeNull();
  });
});
