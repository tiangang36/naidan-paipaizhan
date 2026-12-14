import {
  IAA_STRATEGY,
  SHARE_SCENE_LABELS,
  type RewardScene,
  type ShareBoosterId,
} from '../config/ads';
import type { StorageManager } from '../core/storage';
import type { PlatformAdapter, RewardedAdOutcome } from '../platform/types';

export class AdManager {
  private rewardedBusy = false;
  private lastInterstitialAt = 0;
  private bannerVisible = false;

  constructor(
    private readonly platform: PlatformAdapter,
    private readonly storage: StorageManager
  ) {}

  isBusy(): boolean {
    return this.rewardedBusy;
  }

  async requestShareBooster(scene: ShareBoosterId): Promise<boolean> {
    if (this.rewardedBusy) {
      return false;
    }
    this.rewardedBusy = true;
    const wasBannerVisible = this.bannerVisible;
    if (wasBannerVisible) {
      this.platform.hideBanner();
    }

    try {
      const ok = await this.platform.requestShareReward(
        scene,
        SHARE_SCENE_LABELS[scene].shareTitle,
        `booster=${scene}`
      );
      if (ok) {
        const data = this.storage.getData();
        data.stats.sharesCompleted += 1;
        this.storage.save();
      } else {
        this.platform.showToast('分享给微信好友即可免费领取道具哦');
      }
      return ok;
    } finally {
      this.rewardedBusy = false;
      if (wasBannerVisible) {
        this.platform.showBanner();
      }
    }
  }

  async watchRewarded(scene: RewardScene): Promise<RewardedAdOutcome> {
    if (this.rewardedBusy) {
      return 'cancelled';
    }
    this.rewardedBusy = true;
    const wasBannerVisible = this.bannerVisible;
    if (wasBannerVisible) {
      this.platform.hideBanner();
    }

    try {
      const outcome = await this.platform.showRewardedVideo(scene);
      if (outcome === 'rewarded') {
        const data = this.storage.getData();
        data.stats.rewardedAdsWatched += 1;
        data.stats.adByScene[scene] = (data.stats.adByScene[scene] ?? 0) + 1;
        this.storage.save();
      } else if (outcome === 'failed') {
        this.platform.showToast('广告暂时加载失败，请稍后再试');
      } else {
        this.platform.showToast('完整观看视频才可获得奖励哦');
      }
      return outcome;
    } finally {
      this.rewardedBusy = false;
      if (wasBannerVisible) {
        this.platform.showBanner();
      }
    }
  }

  async maybeShowInterstitialOnClear(clearedLevel: number): Promise<boolean> {
    if (clearedLevel < IAA_STRATEGY.INTERSTITIAL_MIN_LEVEL) {
      return false;
    }
    if (clearedLevel % IAA_STRATEGY.INTERSTITIAL_EVERY_N_LEVELS !== 0) {
      return false;
    }
    const now = Date.now();
    if (now - this.lastInterstitialAt < IAA_STRATEGY.INTERSTITIAL_COOLDOWN_MS) {
      return false;
    }

    const shown = await this.platform.showInterstitial();
    if (shown) {
      this.lastInterstitialAt = now;
      const data = this.storage.getData();
      data.stats.interstitialsShown += 1;
      this.storage.save();
    }
    return shown;
  }

  setBannerVisible(visible: boolean): void {
    if (this.bannerVisible === visible) return;
    this.bannerVisible = visible;
    if (visible) {
      this.platform.showBanner();
    } else {
      this.platform.hideBanner();
    }
  }
}
