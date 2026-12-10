import {
  AdMob,
  AdmobConsentStatus,
  BannerAdPluginEvents,
  BannerAdPosition,
  BannerAdSize,
  InterstitialAdPluginEvents,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';
import type { PluginListenerHandle } from '@capacitor/core';
import type { AdConfig } from './config';
import { isIos } from '../platform/platform';

export interface AdsInit {
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
}

export interface AdsAdapter {
  readonly native: boolean;
  /** UMP consent -> (ATT) -> SDK init. Called on every app launch. */
  init(onBannerHeight: (h: number) => void): Promise<AdsInit>;
  showBanner(): Promise<void>;
  hideBanner(): Promise<void>;
  prepareInterstitial(): Promise<boolean>;
  showInterstitial(): Promise<boolean>;
  prepareRewarded(): Promise<boolean>;
  showRewarded(): Promise<boolean>;
  showPrivacyOptions(): Promise<void>;
}

/** Web / unsupported platforms: the SDK is never loaded. */
export class NoopAdsAdapter implements AdsAdapter {
  readonly native = false;
  async init() {
    return { canRequestAds: false, privacyOptionsRequired: false };
  }
  async showBanner() {}
  async hideBanner() {}
  async prepareInterstitial() {
    return false;
  }
  async showInterstitial() {
    return false;
  }
  async prepareRewarded() {
    return false;
  }
  async showRewarded() {
    return false;
  }
  async showPrivacyOptions() {}
}

export class AdMobAdapter implements AdsAdapter {
  readonly native = true;
  private bannerShown = false;
  private handles: PluginListenerHandle[] = [];

  constructor(private cfg: AdConfig) {}

  async init(onBannerHeight: (h: number) => void): Promise<AdsInit> {
    // 1) Consent: refresh the UMP state on EVERY launch.
    let info = await AdMob.requestConsentInfo({ testDeviceIdentifiers: this.cfg.testDevices });
    if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) {
      info = await AdMob.showConsentForm();
    }
    const privacyOptionsRequired = String(info.privacyOptionsRequirementStatus) === 'REQUIRED';

    // 2) iOS App Tracking Transparency (only when ads may be requested).
    if (info.canRequestAds && isIos()) {
      try {
        const { status } = await AdMob.trackingAuthorizationStatus();
        if (status === 'notDetermined') await AdMob.requestTrackingAuthorization();
      } catch {
        /* ATT is optional – ads can still serve non-personalised */
      }
    }
    if (!info.canRequestAds) return { canRequestAds: false, privacyOptionsRequired };

    // 3) Only now initialise the Mobile Ads SDK.
    await AdMob.initialize({
      initializeForTesting: this.cfg.isTesting,
      testingDevices: this.cfg.testDevices,
      maxAdContentRating: undefined,
    });
    this.handles.push(
      await AdMob.addListener(BannerAdPluginEvents.SizeChanged, (s) => onBannerHeight(this.bannerShown ? s.height : 0)),
      await AdMob.addListener(BannerAdPluginEvents.FailedToLoad, () => onBannerHeight(0)),
    );
    return { canRequestAds: true, privacyOptionsRequired };
  }

  async showBanner() {
    const adId = this.cfg.ids.banner;
    if (!adId) return;
    this.bannerShown = true;
    try {
      await AdMob.showBanner({
        adId,
        adSize: BannerAdSize.ADAPTIVE_BANNER,
        position: BannerAdPosition.BOTTOM_CENTER,
        margin: 0,
        isTesting: this.cfg.isTesting,
      });
      await AdMob.resumeBanner().catch(() => undefined);
    } catch {
      this.bannerShown = false;
    }
  }

  async hideBanner() {
    this.bannerShown = false;
    try {
      await AdMob.hideBanner();
    } catch {
      /* none showing */
    }
  }

  async prepareInterstitial() {
    const adId = this.cfg.ids.interstitial;
    if (!adId) return false;
    try {
      await AdMob.prepareInterstitial({ adId, isTesting: this.cfg.isTesting });
      return true;
    } catch {
      return false;
    }
  }

  async showInterstitial() {
    try {
      await AdMob.showInterstitial();
      return true;
    } catch {
      return false;
    }
  }

  async prepareRewarded() {
    const adId = this.cfg.ids.rewarded;
    if (!adId) return false;
    try {
      await AdMob.prepareRewardVideoAd({ adId, isTesting: this.cfg.isTesting });
      return true;
    } catch {
      return false;
    }
  }

  /** Resolves true ONLY if the SDK reported a completed reward. */
  async showRewarded(): Promise<boolean> {
    let rewarded = false;
    const hs: PluginListenerHandle[] = [];
    try {
      hs.push(await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => (rewarded = true)));
      const dismissed = new Promise<void>(async (resolve) => {
        hs.push(await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => resolve()));
        hs.push(await AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => resolve()));
      });
      await AdMob.showRewardVideoAd();
      await Promise.race([dismissed, new Promise<void>((r) => setTimeout(r, 1500))]);
      return rewarded;
    } catch {
      return rewarded;
    } finally {
      hs.forEach((h) => void h.remove());
    }
  }

  async showPrivacyOptions() {
    await AdMob.showPrivacyOptionsForm();
  }

  onInterstitialDismissed(cb: () => void): Promise<PluginListenerHandle> {
    return AdMob.addListener(InterstitialAdPluginEvents.Dismissed, cb);
  }
}
