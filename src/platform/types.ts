import type { RewardScene, ShareBoosterId } from '../config/ads';

export interface ViewportMetrics {
  width: number;
  height: number;
  dpr: number;
  safeTop: number;
  safeBottom: number;
}

export interface MenuRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export type RewardedAdOutcome = 'rewarded' | 'cancelled' | 'failed';

export interface PlatformAdapter {
  readonly isWeChat: boolean;
  getCanvas(): HTMLCanvasElement;
  getWebGLCanvas(): HTMLCanvasElement | null;
  getContext2D(): CanvasRenderingContext2D;
  getViewport(): ViewportMetrics;
  getMenuButtonRect(): MenuRect | null;
  onResize(cb: () => void): void;
  onPointerDown(cb: (x: number, y: number) => void): void;
  onPointerMove(cb: (x: number, y: number) => void): void;
  onPointerUp(cb: (x: number, y: number) => void): void;
  onShow(cb: () => void): void;
  onHide(cb: () => void): void;
  getStorage(key: string): string | null;
  setStorage(key: string, value: string): void;
  removeStorage(key: string): void;
  vibrateShort(style?: 'light' | 'medium' | 'heavy'): void;
  shareAppMessage(title: string, query?: string): void;
  requestShareReward(scene: ShareBoosterId, title: string, query?: string): Promise<boolean>;
  showToast(title: string): void;
  showRewardedVideo(scene: RewardScene): Promise<RewardedAdOutcome>;
  showInterstitial(): Promise<boolean>;
  showBanner(): void;
  hideBanner(): void;
  reportScore(level: number): void;
  openFriendLeaderboard(): void;
  reportEvent(eventId: string, data?: Record<string, string | number>): void;
  createAudioContext(): AudioContext | null;
}
