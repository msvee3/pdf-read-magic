import { create } from 'zustand';
import { dayKey } from '@/utils/misc';
import { AdMobAdapter, NoopAdsAdapter, type AdsAdapter } from './adapters';
import { resolveAdConfig } from './config';
import { InterstitialPolicy, type InterstitialTrigger } from './policy';
import { isNative, platform } from '../platform/platform';

interface AdsState {
  /** SDK initialised and consent allows ad requests */
  ready: boolean;
  /** layout space (CSS px) currently occupied by the native banner */
  bannerHeight: number;
  privacyOptionsRequired: boolean;
  rewardedAvailable: boolean;
  setBannerHeight: (h: number) => void;
}

export const useAds = create<AdsState>((set) => ({
  ready: false,
  bannerHeight: 0,
  privacyOptionsRequired: false,
  rewardedAvailable: false,
  setBannerHeight: (h) => {
    set({ bannerHeight: h });
    document.documentElement.style.setProperty('--ad-h', `${Math.max(0, Math.round(h))}px`);
  },
}));

const STORAGE_KEY = 'readease.ads.v1';

class AdsService {
  private adapter: AdsAdapter = new NoopAdsAdapter();
  private policy: InterstitialPolicy;
  private interstitialReady = false;
  private retry = 0;
  private bannerWanted = false;
  private initialised = false;
  /** dynamic context supplied by the app */
  ctx = { ttsActive: false, inReader: false };

  constructor() {
    let persisted: { lastShown: number | null; day: string; n: number } | undefined;
    try {
      persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') ?? undefined;
    } catch {
      persisted = undefined;
    }
    this.policy = new InterstitialPolicy(undefined, Date.now(), persisted);
  }

  /** Called on every app launch (native only). Never throws. */
  async init(): Promise<void> {
    if (this.initialised) return;
    this.initialised = true;
    if (!isNative()) return; // web version is ad-free
    const cfg = resolveAdConfig(platform(), import.meta.env as Record<string, string | undefined>, import.meta.env.DEV);
    this.adapter = new AdMobAdapter(cfg);
    try {
      const r = await this.adapter.init((h) => useAds.getState().setBannerHeight(h));
      useAds.setState({ ready: r.canRequestAds, privacyOptionsRequired: r.privacyOptionsRequired });
      if (r.canRequestAds) {
        void this.preloadInterstitial();
        const ok = await this.adapter.prepareRewarded();
        useAds.setState({ rewardedAvailable: ok });
        if (this.bannerWanted) void this.adapter.showBanner();
      }
    } catch (e) {
      console.warn('[ads] init failed – continuing ad-free', e);
      useAds.setState({ ready: false });
    }
  }

  private get ready() {
    return useAds.getState().ready;
  }

  setBanner(visible: boolean) {
    this.bannerWanted = visible;
    if (!this.ready) return;
    if (visible) void this.adapter.showBanner();
    else {
      void this.adapter.hideBanner();
      useAds.getState().setBannerHeight(0);
    }
  }

  private async preloadInterstitial() {
    this.interstitialReady = await this.adapter.prepareInterstitial();
    if (!this.interstitialReady) {
      this.retry = Math.min(this.retry + 1, 5);
      setTimeout(() => void this.preloadInterstitial(), 30_000 * this.retry); // graceful back-off
    } else this.retry = 0;
  }

  noteImport() {
    this.policy.recordImport(Date.now());
  }
  noteReading(ms: number) {
    this.policy.recordReading(ms);
  }

  /** Try to show an interstitial at a natural break. Returns whether one was shown. */
  async maybeShowInterstitial(trigger: InterstitialTrigger): Promise<boolean> {
    if (!this.ready) return false;
    const now = Date.now();
    const day = dayKey(now);
    const ok = this.policy.canShow(
      {
        now,
        trigger,
        ttsActive: this.ctx.ttsActive,
        inReader: this.ctx.inReader,
        consentOk: true,
        adLoaded: this.interstitialReady,
        appVisible: document.visibilityState === 'visible',
      },
      day,
    );
    if (!ok) return false;
    this.interstitialReady = false;
    const shown = await this.adapter.showInterstitial();
    if (shown) {
      this.policy.recordShown(Date.now(), day);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.policy.persisted(day)));
      } catch {
        /* storage full – harmless */
      }
    }
    void this.preloadInterstitial();
    return shown;
  }

  /** Optional rewarded ad, always initiated by the user. */
  async showRewarded(): Promise<boolean> {
    if (!this.ready) return false;
    const ok = await this.adapter.showRewarded();
    const again = await this.adapter.prepareRewarded();
    useAds.setState({ rewardedAvailable: again });
    return ok;
  }

  showPrivacyOptions() {
    return this.adapter.showPrivacyOptions();
  }
}

export const ads = new AdsService();
