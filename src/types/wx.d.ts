/// <reference lib="dom" />

interface WxTouch {
  identifier: number;
  clientX: number;
  clientY: number;
  pageX: number;
  pageY: number;
}

interface WxTouchEvent {
  touches: WxTouch[];
  changedTouches: WxTouch[];
  timeStamp: number;
}

interface WxSystemInfo {
  windowWidth: number;
  windowHeight: number;
  pixelRatio: number;
  platform: string;
  safeArea?: {
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
    height: number;
  };
}

interface WxMenuButtonRect {
  width: number;
  height: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface WxRewardedVideoAd {
  load(): Promise<void>;
  show(): Promise<void>;
  onLoad(cb: () => void): void;
  offLoad(cb: () => void): void;
  onError(cb: (err: { errCode?: number; errMsg?: string }) => void): void;
  offError(cb: (err: { errCode?: number; errMsg?: string }) => void): void;
  onClose(cb: (res?: { isEnded: boolean }) => void): void;
  offClose(cb: (res?: { isEnded: boolean }) => void): void;
}

interface WxInterstitialAd {
  load(): Promise<void>;
  show(): Promise<void>;
  onLoad(cb: () => void): void;
  onError(cb: (err: { errCode?: number; errMsg?: string }) => void): void;
  onClose(cb: () => void): void;
  destroy?(): void;
}

interface WxBannerAd {
  style: { left: number; top: number; width: number; height?: number };
  show(): Promise<void>;
  hide(): void;
  destroy(): void;
  onError(cb: (err: { errCode?: number; errMsg?: string }) => void): void;
  onResize(cb: (res: { width: number; height: number }) => void): void;
}

interface WxCanvas extends HTMLCanvasElement {
  width: number;
  height: number;
}

interface WxGlobal {
  createCanvas(): WxCanvas;
  getWindowInfo?(): WxSystemInfo;
  getSystemInfoSync(): WxSystemInfo;
  getMenuButtonBoundingClientRect?(): WxMenuButtonRect;
  onTouchStart(cb: (ev: WxTouchEvent) => void): void;
  onTouchMove(cb: (ev: WxTouchEvent) => void): void;
  onTouchEnd(cb: (ev: WxTouchEvent) => void): void;
  onTouchCancel(cb: (ev: WxTouchEvent) => void): void;
  onShow(cb: () => void): void;
  offShow?(cb: () => void): void;
  onHide(cb: () => void): void;
  getStorageSync(key: string): string;
  setStorageSync(key: string, data: string): void;
  removeStorageSync(key: string): void;
  vibrateShort(opts?: { type?: 'heavy' | 'medium' | 'light' }): void;
  showShareMenu?(opts?: { withShareTicket?: boolean; menus?: string[] }): void;
  onShareAppMessage?(cb: () => { title: string; imageUrl?: string; query?: string }): void;
  shareAppMessage?(opts: { title: string; imageUrl?: string; query?: string }): void;
  createRewardedVideoAd?(opts: { adUnitId: string }): WxRewardedVideoAd;
  createInterstitialAd?(opts: { adUnitId: string }): WxInterstitialAd;
  createBannerAd?(opts: { adUnitId: string; adIntervals?: number; style: { left: number; top: number; width: number } }): WxBannerAd;
  setUserCloudStorage?(opts: { KVDataList: Array<{ key: string; value: string }> }): void;
  getOpenDataContext?(): { postMessage(msg: unknown): void };
  createWebAudioContext?(): AudioContext;
  createImage?(): HTMLImageElement;
  showToast?(opts: { title: string; icon?: string; duration?: number }): void;
  reportEvent?(eventId: string, data?: Record<string, string | number>): void;
  onAudioInterruptionBegin?(cb: () => void): void;
  onAudioInterruptionEnd?(cb: () => void): void;
}

declare const wx: WxGlobal | undefined;
declare const GameGlobal: Record<string, unknown> | undefined;
declare const __AVAILABLE_SPRITES__: string[] | undefined;
