import { AD_UNIT_IDS, type RewardScene, type ShareBoosterId } from '../config/ads';
import type {
  MenuRect,
  PlatformAdapter,
  RewardedAdOutcome,
  ViewportMetrics,
} from './types';
import { getPrimaryWxCanvas, patchWxCanvas } from './wxPolyfill';

export class WxPlatformAdapter implements PlatformAdapter {
  readonly isWeChat = true;
  private glCanvas: WxCanvas;
  private canvas: WxCanvas;
  private ctx: CanvasRenderingContext2D;
  private rewardedAd: WxRewardedVideoAd | null = null;
  private interstitialAd: WxInterstitialAd | null = null;
  private bannerAd: WxBannerAd | null = null;
  private cachedMetrics: ViewportMetrics;

  constructor() {
    if (typeof wx === 'undefined') {
      throw new Error('WxPlatformAdapter initialized outside WeChat Mini Game runtime');
    }
    // 微信小游戏规范：首次调用 wx.createCanvas() 创建主屏上屏画布（已在 wxPolyfill 中率先占住）
    // 再次调用创建离屏 2D 画布用于 HUD/弹窗，随后通过 CanvasTexture 叠加到主屏
    this.glCanvas = getPrimaryWxCanvas() ?? patchWxCanvas(wx.createCanvas());
    this.canvas = patchWxCanvas(wx.createCanvas());
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to obtain 2D context from offscreen wx.createCanvas()');
    }
    this.ctx = ctx;
    this.cachedMetrics = this.computeMetrics();
    this.syncCanvasSize();
    this.initShareMenu();
    this.preloadRewardedAd();
  }

  private isPlaceholderUnitId(id: string): boolean {
    return !id || id.includes('placeholder');
  }

  private preloadRewardedAd(): void {
    if (
      this.isPlaceholderUnitId(AD_UNIT_IDS.REWARDED_VIDEO_UNIT_ID) ||
      !wx?.createRewardedVideoAd
    ) {
      return;
    }
    try {
      this.rewardedAd = wx.createRewardedVideoAd({
        adUnitId: AD_UNIT_IDS.REWARDED_VIDEO_UNIT_ID,
      });
      this.rewardedAd.load().catch(() => {});
    } catch {
      // Ignore preload failure
    }
  }

  private computeMetrics(): ViewportMetrics {
    let winWidth = 375;
    let winHeight = 667;
    let dpr = 2;
    let safeTop = 24;
    let safeBottom = 0;

    try {
      const info = wx!.getWindowInfo ? wx!.getWindowInfo() : wx!.getSystemInfoSync();
      winWidth = info.windowWidth || winWidth;
      winHeight = info.windowHeight || winHeight;
      dpr = Math.min(1.75, Math.max(1, info.pixelRatio || 2));
      if (info.safeArea) {
        safeTop = info.safeArea.top;
        safeBottom = Math.max(0, winHeight - info.safeArea.bottom);
      }
    } catch {
      // Fallback to default metrics
    }

    return {
      width: winWidth,
      height: winHeight,
      dpr,
      safeTop,
      safeBottom,
    };
  }

  private syncCanvasSize(): void {
    const m = this.cachedMetrics;
    const pw = Math.round(m.width * m.dpr);
    const ph = Math.round(m.height * m.dpr);
    this.glCanvas.width = pw;
    this.glCanvas.height = ph;
    this.canvas.width = pw;
    this.canvas.height = ph;
  }

  private initShareMenu(): void {
    try {
      wx?.showShareMenu?.({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline'],
      });
      wx?.onShareAppMessage?.(() => ({
        title: '《奶蛋排排站》奶蛋挤成一团啦！快来帮它们排排站回窝！',
      }));
    } catch {
      // Ignore on unsupported base lib
    }
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  getWebGLCanvas(): HTMLCanvasElement | null {
    return this.glCanvas;
  }

  getContext2D(): CanvasRenderingContext2D {
    return this.ctx;
  }

  getViewport(): ViewportMetrics {
    return this.cachedMetrics;
  }

  getMenuButtonRect(): MenuRect | null {
    try {
      const rect = wx?.getMenuButtonBoundingClientRect?.();
      if (!rect || rect.width <= 0) return null;
      return {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    } catch {
      return null;
    }
  }

  onResize(_cb: () => void): void {
    // 微信小游戏固定竖屏，无需窗口 resize
  }

  onPointerDown(cb: (x: number, y: number) => void): void {
    wx?.onTouchStart((ev) => {
      const touch = ev.touches[0] ?? ev.changedTouches[0];
      if (touch) cb(touch.clientX, touch.clientY);
    });
  }

  onPointerMove(cb: (x: number, y: number) => void): void {
    wx?.onTouchMove((ev) => {
      const touch = ev.touches[0] ?? ev.changedTouches[0];
      if (touch) cb(touch.clientX, touch.clientY);
    });
  }

  onPointerUp(cb: (x: number, y: number) => void): void {
    wx?.onTouchEnd((ev) => {
      const touch = ev.changedTouches[0] ?? ev.touches[0];
      if (touch) cb(touch.clientX, touch.clientY);
    });
  }

  onShow(cb: () => void): void {
    wx?.onShow(cb);
    wx?.onAudioInterruptionEnd?.(cb);
  }

  onHide(cb: () => void): void {
    wx?.onHide(cb);
    wx?.onAudioInterruptionBegin?.(cb);
  }

  getStorage(key: string): string | null {
    try {
      const val = wx?.getStorageSync(key);
      return typeof val === 'string' && val.length > 0 ? val : null;
    } catch {
      return null;
    }
  }

  setStorage(key: string, value: string): void {
    try {
      wx?.setStorageSync(key, value);
    } catch {
      // Ignore quota errors
    }
  }

  removeStorage(key: string): void {
    try {
      wx?.removeStorageSync(key);
    } catch {
      // Ignore
    }
  }

  vibrateShort(style: 'light' | 'medium' | 'heavy' = 'light'): void {
    try {
      wx?.vibrateShort({ type: style });
    } catch {
      // Ignore
    }
  }

  shareAppMessage(title: string, query?: string): void {
    try {
      wx?.shareAppMessage?.({ title, query });
    } catch {
      this.showToast('分享功能请在微信客户端内体验');
    }
  }

  requestShareReward(_scene: ShareBoosterId, title: string, query?: string): Promise<boolean> {
    if (!wx?.shareAppMessage) {
      this.showToast('当前环境暂不支持微信分享');
      return Promise.resolve(false);
    }

    try {
      wx.shareAppMessage({ title, query });
    } catch {
      this.showToast('分享调起失败，请稍后再试');
      return Promise.resolve(false);
    }

    let isDevTools = false;
    try {
      isDevTools = wx.getSystemInfoSync?.().platform === 'devtools';
    } catch {
      // Ignore
    }

    if (isDevTools) {
      return new Promise((resolve) => {
        setTimeout(() => resolve(true), 600);
      });
    }

    const startedAt = Date.now();
    return new Promise((resolve) => {
      let settled = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;

      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (timerId !== null) clearTimeout(timerId);
        wx?.offShow?.(onReturn);
        resolve(ok);
      };

      const onReturn = () => {
        finish(Date.now() - startedAt >= 1500);
      };

      wx?.onShow?.(onReturn);
      timerId = setTimeout(() => finish(false), 30_000);
    });
  }

  showToast(title: string): void {
    try {
      wx?.showToast?.({ title, icon: 'none', duration: 1800 });
    } catch {
      // Ignore
    }
  }

  showRewardedVideo(_scene: RewardScene): Promise<RewardedAdOutcome> {
    if (this.isPlaceholderUnitId(AD_UNIT_IDS.REWARDED_VIDEO_UNIT_ID)) {
      this.showToast('广告位配置中，请稍后再试');
      return Promise.resolve('failed');
    }
    if (!wx?.createRewardedVideoAd) {
      this.showToast('当前环境暂不支持激励视频广告');
      return Promise.resolve('failed');
    }

    if (!this.rewardedAd) {
      try {
        this.rewardedAd = wx.createRewardedVideoAd({
          adUnitId: AD_UNIT_IDS.REWARDED_VIDEO_UNIT_ID,
        });
      } catch {
        return Promise.resolve('failed');
      }
    }

    const ad = this.rewardedAd;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (outcome: RewardedAdOutcome) => {
        if (settled) return;
        settled = true;
        ad.offClose(onClose);
        ad.offError(onError);
        resolve(outcome);
      };

      const onClose = (res?: { isEnded: boolean }) => {
        if (!res || res.isEnded) {
          finish('rewarded');
        } else {
          finish('cancelled');
        }
      };

      const onError = () => {
        finish('failed');
      };

      ad.onClose(onClose);
      ad.onError(onError);

      ad.show().catch(() => {
        ad.load()
          .then(() => ad.show())
          .catch(() => finish('failed'));
      });
    });
  }

  showInterstitial(): Promise<boolean> {
    if (
      this.isPlaceholderUnitId(AD_UNIT_IDS.INTERSTITIAL_UNIT_ID) ||
      !wx?.createInterstitialAd
    ) {
      return Promise.resolve(false);
    }
    try {
      if (!this.interstitialAd) {
        this.interstitialAd = wx.createInterstitialAd({
          adUnitId: AD_UNIT_IDS.INTERSTITIAL_UNIT_ID,
        });
      }
      return this.interstitialAd
        .show()
        .then(() => true)
        .catch(() => false);
    } catch {
      return Promise.resolve(false);
    }
  }

  showBanner(): void {
    if (this.isPlaceholderUnitId(AD_UNIT_IDS.BANNER_UNIT_ID) || !wx?.createBannerAd) return;
    try {
      const m = this.cachedMetrics;
      if (!this.bannerAd) {
        const bannerWidth = Math.min(320, Math.max(280, m.width - 24));
        this.bannerAd = wx.createBannerAd({
          adUnitId: AD_UNIT_IDS.BANNER_UNIT_ID,
          adIntervals: 30,
          style: {
            left: (m.width - bannerWidth) / 2,
            top: m.height - 60 - m.safeBottom,
            width: bannerWidth,
          },
        });
        this.bannerAd.onResize((res) => {
          if (this.bannerAd) {
            this.bannerAd.style.top = m.height - res.height - m.safeBottom;
          }
        });
        this.bannerAd.onError(() => {
          // 静默忽略未开通流量主时的错误
        });
      }
      this.bannerAd.show().catch(() => {});
    } catch {
      // Ignore
    }
  }

  hideBanner(): void {
    try {
      this.bannerAd?.hide();
    } catch {
      // Ignore
    }
  }

  reportScore(level: number): void {
    try {
      wx?.setUserCloudStorage?.({
        KVDataList: [{ key: 'level', value: String(level) }],
      });
    } catch {
      // Ignore
    }
  }

  openFriendLeaderboard(): void {
    try {
      wx?.getOpenDataContext?.().postMessage({ type: 'showLeaderboard' });
    } catch {
      // Ignore
    }
  }

  reportEvent(eventId: string, data?: Record<string, string | number>): void {
    try {
      wx?.reportEvent?.(eventId, data ?? {});
    } catch {
      // Ignore analytics errors
    }
  }

  createAudioContext(): AudioContext | null {
    try {
      if (wx?.createWebAudioContext) {
        return wx.createWebAudioContext();
      }
    } catch {
      // Ignore
    }
    return null;
  }
}
