import { REWARD_SCENE_LABELS, SHARE_SCENE_LABELS, type RewardScene, type ShareBoosterId } from '../config/ads';
import type {
  MenuRect,
  PlatformAdapter,
  RewardedAdOutcome,
  ViewportMetrics,
} from './types';

export type WebAdSimMode = 'interactive' | 'instant_success' | 'cancel' | 'fail';

export class WebPlatformAdapter implements PlatformAdapter {
  readonly isWeChat = false;
  private canvas: HTMLCanvasElement;
  private glCanvas: HTMLCanvasElement | null;
  private ctx: CanvasRenderingContext2D;
  private simMode: WebAdSimMode = 'interactive';
  private bannerEl: HTMLElement | null;
  private overlayEl: HTMLElement | null;
  private capsuleEl: HTMLElement | null;
  private toastTimer: number | null = null;

  constructor() {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
    if (!canvas) {
      throw new Error('Missing #game-canvas element in index.html');
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to get 2D rendering context');
    }
    this.canvas = canvas;
    this.glCanvas = document.getElementById('game-canvas-3d') as HTMLCanvasElement | null;
    this.ctx = ctx;
    this.bannerEl = document.getElementById('sim-banner');
    this.overlayEl = document.getElementById('sim-ad-overlay');
    this.capsuleEl = document.getElementById('wx-capsule');
    this.syncCanvasSize();
  }

  setAdSimMode(mode: WebAdSimMode): void {
    this.simMode = mode;
  }

  getAdSimMode(): WebAdSimMode {
    return this.simMode;
  }

  toggleCapsule(): boolean {
    if (!this.capsuleEl) return false;
    this.capsuleEl.classList.toggle('hidden');
    return !this.capsuleEl.classList.contains('hidden');
  }

  private syncCanvasSize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
    const width = Math.max(300, Math.round(rect.width || 375));
    const height = Math.max(520, Math.round(rect.height || 760));
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    if (this.glCanvas) {
      this.glCanvas.width = this.canvas.width;
      this.glCanvas.height = this.canvas.height;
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
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
    const width = Math.max(300, rect.width || 375);
    const height = Math.max(520, rect.height || 760);
    return {
      width,
      height,
      dpr,
      safeTop: 10,
      safeBottom: 0,
    };
  }

  getMenuButtonRect(): MenuRect | null {
    if (!this.capsuleEl || this.capsuleEl.classList.contains('hidden')) {
      return null;
    }
    const canvasRect = this.canvas.getBoundingClientRect();
    const capRect = this.capsuleEl.getBoundingClientRect();
    if (capRect.width <= 0) return null;
    return {
      left: capRect.left - canvasRect.left,
      top: capRect.top - canvasRect.top,
      right: capRect.right - canvasRect.left,
      bottom: capRect.bottom - canvasRect.top,
      width: capRect.width,
      height: capRect.height,
    };
  }

  onResize(cb: () => void): void {
    window.addEventListener('resize', () => {
      this.syncCanvasSize();
      cb();
    });
  }

  private toLocalCoords(ev: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top,
    };
  }

  onPointerDown(cb: (x: number, y: number) => void): void {
    this.canvas.addEventListener('pointerdown', (ev) => {
      const p = this.toLocalCoords(ev);
      cb(p.x, p.y);
    });
  }

  onPointerMove(cb: (x: number, y: number) => void): void {
    this.canvas.addEventListener('pointermove', (ev) => {
      const p = this.toLocalCoords(ev);
      cb(p.x, p.y);
    });
  }

  onPointerUp(cb: (x: number, y: number) => void): void {
    window.addEventListener('pointerup', (ev) => {
      const p = this.toLocalCoords(ev);
      cb(p.x, p.y);
    });
  }

  onShow(cb: () => void): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') cb();
    });
  }

  onHide(cb: () => void): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') cb();
    });
  }

  getStorage(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  setStorage(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore
    }
  }

  removeStorage(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }

  vibrateShort(): void {
    try {
      if (navigator.vibrate) {
        navigator.vibrate(14);
      }
    } catch {
      // Ignore
    }
  }

  shareAppMessage(title: string): void {
    this.showToast(`已模拟微信转发：「${title}」`);
  }

  requestShareReward(scene: ShareBoosterId, _title: string, _query?: string): Promise<boolean> {
    const label = SHARE_SCENE_LABELS[scene].overlayText;
    if (this.simMode === 'instant_success') {
      this.showToast(`模拟分享秒过：${label}`);
      return Promise.resolve(true);
    }
    if (this.simMode === 'cancel') {
      this.showToast('模拟取消分享，未发放道具');
      return Promise.resolve(false);
    }
    if (this.simMode === 'fail') {
      this.showToast('模拟分享失败，请稍后再试');
      return Promise.resolve(false);
    }

    return this.openOverlay({
      tag: '微信好友分享模拟',
      emoji: '💬📤🥚',
      sceneText: label,
      countdownSec: 1,
      rewardable: true,
      claimText: '确认已分享并领取',
      closeText: '取消分享',
    }).then((res) => res === 'rewarded');
  }

  showToast(title: string): void {
    let toast = document.getElementById('web-sim-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'web-sim-toast';
      toast.style.cssText =
        'position:absolute;left:50%;top:18%;transform:translateX(-50%);background:#5B3A1E;color:#FFF8EA;border:2.5px solid #FFE2A8;padding:8px 18px;border-radius:999px;font-size:13px;font-weight:800;z-index:60;pointer-events:none;white-space:nowrap;box-shadow:0 4px 0 rgba(91,58,30,0.32),0 8px 18px rgba(0,0,0,0.2);transition:opacity 0.2s;';
      const host = document.getElementById('phone-screen') ?? document.body;
      host.appendChild(toast);
    }
    toast.textContent = title;
    toast.style.opacity = '1';
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      if (toast) toast.style.opacity = '0';
    }, 1800);
  }

  showRewardedVideo(scene: RewardScene): Promise<RewardedAdOutcome> {
    if (this.simMode === 'instant_success') {
      this.showToast(`模拟广告秒过：${REWARD_SCENE_LABELS[scene]}`);
      return Promise.resolve('rewarded');
    }
    if (this.simMode === 'cancel') {
      this.showToast('模拟中途关闭广告，未发放奖励');
      return Promise.resolve('cancelled');
    }
    if (this.simMode === 'fail') {
      this.showToast('模拟广告暂无填充，请稍后再试');
      return Promise.resolve('failed');
    }

    return this.openOverlay({
      tag: '微信激励视频广告模拟',
      emoji: '🥚⚡🎁',
      sceneText: REWARD_SCENE_LABELS[scene],
      countdownSec: 3,
      rewardable: true,
    });
  }

  showInterstitial(): Promise<boolean> {
    if (this.simMode === 'fail') {
      return Promise.resolve(false);
    }
    if (this.simMode === 'instant_success') {
      return Promise.resolve(true);
    }
    return this.openOverlay({
      tag: '微信插屏广告模拟',
      emoji: '✨🥚✨',
      sceneText: '奶蛋主题盲盒大放送 · 休息一下继续闯关',
      countdownSec: 2,
      rewardable: false,
    }).then((res) => res === 'rewarded');
  }

  private openOverlay(opts: {
    tag: string;
    emoji: string;
    sceneText: string;
    countdownSec: number;
    rewardable: boolean;
    claimText?: string;
    closeText?: string;
  }): Promise<RewardedAdOutcome> {
    if (!this.overlayEl) {
      return Promise.resolve('rewarded');
    }

    const tagEl = document.getElementById('sim-ad-tag');
    const emojiEl = document.getElementById('sim-ad-emoji');
    const sceneEl = document.getElementById('sim-ad-scene');
    const countdownEl = document.getElementById('sim-ad-countdown');
    const closeBtn = document.getElementById('sim-ad-close') as HTMLButtonElement | null;
    const claimBtn = document.getElementById('sim-ad-claim') as HTMLButtonElement | null;

    if (tagEl) tagEl.textContent = opts.tag;
    if (emojiEl) emojiEl.textContent = opts.emoji;
    if (sceneEl) sceneEl.textContent = opts.sceneText;

    this.overlayEl.classList.remove('hidden');

    return new Promise((resolve) => {
      let remaining = opts.countdownSec;
      let timerId: number | null = null;
      let done = false;

      const cleanup = () => {
        if (timerId !== null) window.clearInterval(timerId);
        this.overlayEl?.classList.add('hidden');
        closeBtn?.removeEventListener('click', onClose);
        claimBtn?.removeEventListener('click', onClaim);
      };

      const finish = (outcome: RewardedAdOutcome) => {
        if (done) return;
        done = true;
        cleanup();
        resolve(outcome);
      };

      const updateUi = () => {
        if (!countdownEl || !claimBtn) return;
        if (remaining > 0) {
          countdownEl.textContent = opts.rewardable
            ? `还需等待 ${remaining} 秒即可领取`
            : `插屏广告展示中 (${remaining}s)`;
          claimBtn.disabled = true;
          claimBtn.textContent = opts.rewardable ? `等待 ${remaining}s` : `继续 (${remaining}s)`;
        } else {
          countdownEl.textContent = opts.rewardable ? '已完成！点击领取奖励' : '展示完成，点击继续游戏';
          claimBtn.disabled = false;
          claimBtn.textContent = opts.claimText ?? (opts.rewardable ? '领取奖励' : '继续游戏');
        }
      };

      const onClose = () => {
        if (remaining <= 0 && !opts.closeText) {
          finish('rewarded');
        } else {
          finish('cancelled');
        }
      };

      const onClaim = () => {
        if (remaining <= 0) {
          finish('rewarded');
        }
      };

      if (closeBtn) {
        closeBtn.textContent = opts.closeText ?? (opts.rewardable ? '放弃并关闭' : '关闭');
      }

      closeBtn?.addEventListener('click', onClose);
      claimBtn?.addEventListener('click', onClaim);
      updateUi();

      timerId = window.setInterval(() => {
        remaining -= 1;
        updateUi();
        if (remaining <= 0 && timerId !== null) {
          window.clearInterval(timerId);
          timerId = null;
        }
      }, 1000);
    });
  }

  showBanner(): void {
    this.bannerEl?.classList.remove('hidden');
  }

  hideBanner(): void {
    this.bannerEl?.classList.add('hidden');
  }

  reportScore(_level: number): void {
    // Web 端无需微信云存储上报
  }

  openFriendLeaderboard(): void {
    this.showToast('好友排行榜在微信真机环境拉取微信好友数据');
  }

  reportEvent(_eventId: string, _data?: Record<string, string | number>): void {
    // Web 调试环境不上报微信分析事件
  }

  createAudioContext(): AudioContext | null {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      return new AudioCtx();
    } catch {
      return null;
    }
  }
}
