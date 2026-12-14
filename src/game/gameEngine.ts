import { AssetManager } from '../assets/assetManager';
import { SoundManager } from '../audio/soundManager';
import {
  BOOSTERS_CONFIG,
  type BoosterId,
  type RewardScene,
  type ShareBoosterId,
} from '../config/ads';
import { getCarColor } from '../config/colors';
import { DEFAULT_TUNABLE_FEEL, type TunableFeelConfig } from '../config/feel';
import { getLevelData, getTotalLevelsCount } from '../core/levelRepository';
import { CarSortSimulation } from '../core/simulation';
import { StorageManager } from '../core/storage';
import { AdManager } from '../monetization/adManager';
import type { PlatformAdapter } from '../platform/types';
import {
  computeBoardCamera,
  getHolderScreenRect,
  renderBoard,
  worldToScreen,
  type CameraTransform,
} from '../render/boardRenderer';
import { renderBoardOverlays2D } from '../render/boardOverlays2D';
import { pointInRect } from '../render/canvasUtils';
import { EffectsManager } from '../render/effects';
import { computeGameHudLayout, type GameHudLayout } from '../render/layout';
import { BoardRenderer3D } from '../render/three/boardRenderer3D';
import {
  renderActiveModal,
  renderHomeScreen,
  renderHudAndBoosters,
  renderSplashScreen,
  type ActiveModal,
  type HitZone,
  type ScreenMode,
} from '../render/uiRenderer';

export class GameEngine {
  private screen: ScreenMode = 'splash';
  private modal: ActiveModal = 'none';
  private splashTimer = 0;
  private readonly splashDuration = 1.8;
  private timeSec = 0;
  private lastTs = 0;

  private feel: TunableFeelConfig = { ...DEFAULT_TUNABLE_FEEL };
  private sim: CarSortSimulation;
  private layout: GameHudLayout;
  private cam: CameraTransform;
  private board3D: BoardRenderer3D | null = null;
  private hitZones: HitZone[] = [];
  private effects = new EffectsManager();

  private pendingWinModalTimer = 0;
  private levelPage = 0;
  private modalAge = 0;
  private pressedId: string | null = null;
  private pressedTimer = 0;
  private onDebugChange?: () => void;

  constructor(
    readonly platform: PlatformAdapter,
    readonly storage: StorageManager,
    readonly ads: AdManager,
    readonly sound: SoundManager,
    readonly assets: AssetManager
  ) {
    const save = this.storage.getData();
    const maxLv = getTotalLevelsCount();
    let clampedSave = false;
    if (save.level > maxLv) {
      save.level = maxLv;
      clampedSave = true;
    }
    if (save.maxUnlockedLevel > maxLv) {
      save.maxUnlockedLevel = maxLv;
      clampedSave = true;
    }
    if (clampedSave) {
      this.storage.save();
    }
    this.sound.setPreferences(save.settings.sfx, save.settings.bgm);
    this.assets.preloadAll();

    this.layout = computeGameHudLayout(
      this.platform.getViewport(),
      this.platform.getMenuButtonRect()
    );
    this.sim = new CarSortSimulation(
      getLevelData(save.level),
      this.feel,
      save.speedBoostRemainingSec
    );
    this.cam = computeBoardCamera(this.sim, this.layout.boardRect);

    const glCanvas = this.platform.getWebGLCanvas();
    if (glCanvas) {
      try {
        this.board3D = new BoardRenderer3D(glCanvas, this.platform.isWeChat);
        this.board3D.rebuildLevel(this.sim, this.layout.viewport, this.layout.boardRect);
      } catch (err) {
        console.warn('[BoardRenderer3D] WebGL init failed, falling back to 2D:', err);
        this.board3D = null;
      }
    }

    this.bindPlatformEvents();
  }

  setOnDebugChange(cb: () => void): void {
    this.onDebugChange = cb;
  }

  getSimulation(): CarSortSimulation {
    return this.sim;
  }

  getFeelConfig(): TunableFeelConfig {
    return this.feel;
  }

  updateFeelConfig(patch: Partial<TunableFeelConfig>): void {
    Object.assign(this.feel, patch);
    this.sim.feel = this.feel;
    this.onDebugChange?.();
  }

  private bindPlatformEvents(): void {
    this.platform.onResize(() => {
      this.layout = computeGameHudLayout(
        this.platform.getViewport(),
        this.platform.getMenuButtonRect()
      );
      this.cam = computeBoardCamera(this.sim, this.layout.boardRect);
      this.board3D?.resize(this.layout.viewport, this.sim, this.layout.boardRect);
    });

    this.platform.onPointerDown((x, y) => {
      this.sound.unlock();
      this.handlePointerDown(x, y);
    });

    this.platform.onHide(() => {
      this.persistSpeedTime();
      this.sound.pause();
    });

    this.platform.onShow(() => {
      this.sound.resume();
    });
  }

  private persistSpeedTime(): void {
    const save = this.storage.getData();
    save.speedBoostRemainingSec = this.sim.speedBoostRemainingSec;
    this.storage.save();
  }

  start(): void {
    this.lastTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.update(dt);
      this.render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  loadLevel(playLevel: number): void {
    const maxLv = getTotalLevelsCount();
    const rawLv = Math.floor(playLevel);
    const safeLevel = rawLv === 0 ? 0 : Math.max(1, Math.min(maxLv, rawLv));
    const save = this.storage.getData();
    if (safeLevel > 0) {
      save.level = safeLevel;
      save.maxUnlockedLevel = Math.max(save.maxUnlockedLevel, safeLevel);
      this.levelPage = Math.floor((safeLevel - 1) / 20);
    }
    save.speedBoostRemainingSec = this.sim.speedBoostRemainingSec;
    this.storage.save();

    this.sim = new CarSortSimulation(
      getLevelData(safeLevel),
      this.feel,
      save.speedBoostRemainingSec
    );
    this.layout = computeGameHudLayout(
      this.platform.getViewport(),
      this.platform.getMenuButtonRect()
    );
    this.cam = computeBoardCamera(this.sim, this.layout.boardRect);
    this.board3D?.rebuildLevel(this.sim, this.layout.viewport, this.layout.boardRect);
    this.effects.clear();
    this.pendingWinModalTimer = 0;
    this.setModal('none');
    this.platform.reportEvent('level_start', { level: safeLevel });
    this.onDebugChange?.();
  }

  enterPlaying(): void {
    this.screen = 'playing';
    this.layout = computeGameHudLayout(
      this.platform.getViewport(),
      this.platform.getMenuButtonRect()
    );
    this.cam = computeBoardCamera(this.sim, this.layout.boardRect);
    this.board3D?.resize(this.layout.viewport, this.sim, this.layout.boardRect);
    this.setModal('none');
    this.onDebugChange?.();
  }

  private setModal(next: ActiveModal): void {
    if (this.modal !== next) {
      this.modal = next;
      this.modalAge = 0;
    }
    this.syncBanner();
  }

  private syncBanner(): void {
    this.ads.setBannerVisible(this.screen === 'playing' && this.modal === 'none');
  }

  private update(dt: number): void {
    this.timeSec += dt;

    if (this.screen === 'splash') {
      this.splashTimer += dt;
      if (this.splashTimer >= this.splashDuration) {
        this.screen = 'home';
        if (!this.storage.getData().privacyAccepted) {
          this.setModal('privacy');
        } else {
          this.syncBanner();
        }
      }
      return;
    }

    if (this.modal !== 'none') {
      this.modalAge += dt;
    }
    if (this.pressedTimer > 0) {
      this.pressedTimer -= dt;
      if (this.pressedTimer <= 0) {
        this.pressedTimer = 0;
        this.pressedId = null;
      }
    }

    this.effects.update(dt);

    if (this.pendingWinModalTimer > 0) {
      this.pendingWinModalTimer -= dt;
      if (this.pendingWinModalTimer <= 0) {
        this.pendingWinModalTimer = 0;
        this.setModal('win');
        this.onDebugChange?.();
        void this.ads.maybeShowInterstitialOnClear(this.sim.levelData.playLevel);
      }
      return;
    }

    if (this.screen === 'playing' && this.modal === 'none') {
      this.sim.step(dt);
      this.processSimulationEvents();
    }
  }

  private projectToScreen(wx: number, wy: number, heightY = 0.8): { x: number; y: number } {
    if (this.board3D) {
      return this.board3D.projectWorldToScreen(wx, wy, heightY, this.layout.viewport);
    }
    return worldToScreen(this.cam, wx, wy);
  }

  private processSimulationEvents(): void {
    const events = this.sim.consumeEvents();
    if (events.length === 0) return;

    for (const ev of events) {
      if (ev.type === 'dispatch') {
        this.sound.playDrive();
        this.onDebugChange?.();
      } else if (ev.type === 'reject') {
        this.sound.playError();
        this.vibrate('light');
      } else if (ev.type === 'park') {
        this.sound.playPark();
        this.onDebugChange?.();
      } else if (ev.type === 'reveal') {
        this.sound.playReveal();
        if (ev.x !== undefined && ev.y !== undefined) {
          const p = this.projectToScreen(ev.x, ev.y);
          this.effects.spawnSparkles(p.x, p.y, '#FACC15', 10);
        }
      } else if (ev.type === 'match') {
        this.sound.playLaneComplete();
        this.vibrate('medium');
        if (ev.x !== undefined && ev.y !== undefined) {
          const p = this.projectToScreen(ev.x, ev.y);
          this.effects.spawnConfettiBurst(p.x, p.y, 24);
          this.effects.spawnFloatingText(p.x, p.y - 16, '归窝完成!', '#10B981');
        }
        this.onDebugChange?.();
      } else if (ev.type === 'unlock_holder') {
        this.sound.playReveal();
        if (ev.x !== undefined && ev.y !== undefined) {
          const p = this.projectToScreen(ev.x, ev.y);
          this.effects.spawnFloatingText(p.x, p.y - 14, '蛋窝解锁!', '#3B82F6');
        }
      } else if (ev.type === 'fast_game') {
        this.effects.spawnFloatingText(
          this.layout.viewport.width / 2,
          this.layout.boardRect.y + 36,
          '终局冲刺加速!',
          '#F59E0B'
        );
      } else if (ev.type === 'booster_shuffle') {
        const save = this.storage.getData();
        save.boosters.shuffle = Math.max(0, (save.boosters.shuffle ?? 0) - 1);
        this.storage.save();
        this.sound.playReveal();
        this.platform.reportEvent('booster_use', {
          booster: 'shuffle',
          level: this.sim.levelData.playLevel,
        });
        if (ev.x !== undefined && ev.y !== undefined) {
          const p = this.projectToScreen(ev.x, ev.y);
          this.effects.spawnFloatingText(p.x, p.y - 16, '蛋窝重排!', '#8B5CF6');
        }
        this.onDebugChange?.();
      } else if (ev.type === 'win') {
        this.handleWin();
      } else if (ev.type === 'fail') {
        this.sound.playError();
        this.vibrate('heavy');
        this.platform.reportEvent('level_fail', {
          level: this.sim.levelData.playLevel,
          fail_count: this.sim.endGameFailCount,
        });
        this.setModal('fail');
        this.onDebugChange?.();
      }
    }
  }

  private handleWin(): void {
    const save = this.storage.getData();
    const lv = this.sim.levelData.playLevel;

    save.streak += 1;
    save.stats.levelsCleared += 1;
    save.speedBoostRemainingSec = this.sim.speedBoostRemainingSec;
    if (lv > 0) {
      const nextLv = Math.min(getTotalLevelsCount(), lv + 1);
      save.level = nextLv;
      save.maxUnlockedLevel = Math.max(save.maxUnlockedLevel, nextLv);
    }
    this.storage.save();

    this.platform.reportScore(save.maxUnlockedLevel);
    this.platform.reportEvent('level_win', { level: lv, streak: save.streak });
    this.sound.playWin();
    this.vibrate('heavy');
    this.effects.spawnConfettiBurst(
      this.layout.viewport.width / 2,
      this.layout.viewport.height * 0.38,
      36
    );

    // 预留 0.65 秒让玩家看清最后一列车辆整齐归位锁定与礼花，再弹出结算窗
    this.pendingWinModalTimer = 0.65;
    this.onDebugChange?.();
  }

  private vibrate(style: 'light' | 'medium' | 'heavy'): void {
    if (this.storage.getData().settings.vibrate) {
      this.platform.vibrateShort(style);
    }
  }

  private handlePointerDown(x: number, y: number): void {
    if (this.screen === 'splash' || this.ads.isBusy()) return;

    if (this.modal !== 'none' || this.screen === 'home') {
      for (let i = this.hitZones.length - 1; i >= 0; i--) {
        if (pointInRect(x, y, this.hitZones[i].rect)) {
          this.pressedId = this.hitZones[i].id;
          this.pressedTimer = 0.14;
          this.handleAction(this.hitZones[i].id);
          return;
        }
      }
      return;
    }

    // 局内按钮
    for (let i = this.hitZones.length - 1; i >= 0; i--) {
      if (pointInRect(x, y, this.hitZones[i].rect)) {
        this.pressedId = this.hitZones[i].id;
        this.pressedTimer = 0.14;
        this.handleAction(this.hitZones[i].id);
        return;
      }
    }

    // 命中棋盘车位（3D 模式下通过射线拾取，2D 降级模式通过屏幕矩形）
    let hitHolderId: number | null = null;
    if (this.board3D) {
      hitHolderId = this.board3D.pickHolderAt(x, y, this.layout.viewport);
    } else {
      for (const h of this.sim.holders) {
        const rect = getHolderScreenRect(this.sim, this.cam, h);
        if (pointInRect(x, y, rect)) {
          hitHolderId = h.id;
          break;
        }
      }
    }

    if (hitHolderId !== null) {
      const h = this.sim.holders[hitHolderId];
      if (!h) return;
      const ok = this.sim.dispatchHolder(h.id);
      if (ok) {
        this.vibrate('light');
        this.processSimulationEvents();
        this.onDebugChange?.();
      } else {
        this.processSimulationEvents();
        if (this.sim.isHolderLocked(h)) {
          if (h.lockedByColorId !== null && h.lockedByColorCount > 0) {
            const colorName = getCarColor(h.lockedByColorId).name;
            this.platform.showToast(`归纳${colorName}色的奶蛋后解锁`);
          } else if (h.lockedByCount > 0) {
            this.platform.showToast(`完成 ${h.lockedByCount} 次归纳后解锁`);
          } else if (h.padlockDurability > 0) {
            this.platform.showToast('派出对应颜色的钥匙奶蛋解锁');
          } else {
            this.platform.showToast('该蛋窝暂未解锁');
          }
        } else if (this.sim.usedConveyorCapacity >= this.sim.maxConveyorCapacity) {
          this.platform.showToast('传送带已满，请先等待空位');
        }
      }
    }
  }

  private handleAction(id: string): void {
    this.sound.playTap();

    if (id === 'home_play') {
      this.loadLevel(this.storage.getData().level);
      this.enterPlaying();
      return;
    }
    if (id === 'home_levels' || id === 'btn_levels') {
      const curLv = this.sim.levelData.playLevel;
      this.levelPage = curLv > 0 ? Math.floor((curLv - 1) / 20) : 0;
      this.setModal('levels');
      return;
    }
    if (
      id === 'levels_prev' ||
      id === 'levels_next' ||
      id === 'levels_prev10' ||
      id === 'levels_next10'
    ) {
      const totalPages = Math.max(1, Math.ceil(getTotalLevelsCount() / 20));
      const delta =
        id === 'levels_prev'
          ? -1
          : id === 'levels_next'
            ? 1
            : id === 'levels_prev10'
              ? -10
              : 10;
      this.levelPage = (this.levelPage + delta + totalPages * 10) % totalPages;
      return;
    }
    if (id === 'home_settings' || id === 'btn_settings') {
      this.setModal('settings');
      return;
    }
    if (id === 'home_privacy') {
      this.setModal('privacy');
      return;
    }
    if (id === 'home_age12') {
      this.setModal('age12');
      return;
    }
    if (id === 'privacy_accept') {
      this.storage.getData().privacyAccepted = true;
      this.storage.save();
      this.setModal('none');
      return;
    }
    if (id === 'modal_close') {
      this.setModal('none');
      return;
    }
    if (id === 'btn_home') {
      this.persistSpeedTime();
      this.screen = 'home';
      this.setModal('none');
      return;
    }
    if (id === 'btn_speedup') {
      this.setModal('speedup');
      return;
    }

    if (id.startsWith('pick_lv_')) {
      const lv = Number(id.replace('pick_lv_', ''));
      this.loadLevel(lv);
      this.enterPlaying();
      return;
    }

    if (id === 'set_sfx' || id === 'set_bgm' || id === 'set_vibrate') {
      const s = this.storage.getData().settings;
      if (id === 'set_sfx') s.sfx = !s.sfx;
      if (id === 'set_bgm') s.bgm = !s.bgm;
      if (id === 'set_vibrate') s.vibrate = !s.vibrate;
      this.sound.setPreferences(s.sfx, s.bgm);
      this.storage.save();
      return;
    }

    if (id === 'set_restart' || id === 'fail_restart') {
      this.storage.getData().streak = 0;
      this.storage.save();
      this.loadLevel(this.sim.levelData.playLevel);
      return;
    }

    if (id === 'win_next') {
      this.loadLevel(this.storage.getData().level);
      return;
    }

    if (id === 'fail_ad_revive') {
      void this.handleFailOfferAd();
      return;
    }

    if (id === 'speed_ad') {
      void this.handleSpeedUpAd();
      return;
    }

    if (id.startsWith('booster_')) {
      const bid = id.replace('booster_', '') as BoosterId;
      void this.handleBoosterClick(bid);
    }
  }

  private async handleFailOfferAd(): Promise<void> {
    const res = await this.ads.watchRewarded('endgame_offer');
    this.platform.reportEvent('ad_rewarded', { scene: 'endgame_offer', outcome: res });
    if (res !== 'rewarded') return;
    this.sim.applyCurrentEndGameOffer();
    this.setModal('none');
    this.sound.playLaneComplete();
    this.platform.reportEvent('revive_success', {
      level: this.sim.levelData.playLevel,
      tier: this.sim.endGameFailCount,
    });
    this.platform.showToast('复活成功！奶蛋继续冲！');
    this.onDebugChange?.();
  }

  private async handleSpeedUpAd(): Promise<void> {
    const res = await this.ads.watchRewarded('speed_up');
    this.platform.reportEvent('ad_rewarded', { scene: 'speed_up', outcome: res });
    if (res !== 'rewarded') return;
    this.sim.activateSpeedBoost();
    this.persistSpeedTime();
    this.setModal('none');
    this.sound.playReveal();
    this.platform.showToast('极速模式已激活！');
    this.onDebugChange?.();
  }

  private async handleBoosterClick(bid: BoosterId): Promise<void> {
    const meta = BOOSTERS_CONFIG.find((b) => b.id === bid)!;
    const save = this.storage.getData();
    const unlocked =
      save.maxUnlockedLevel >= meta.unlockLevel ||
      this.sim.levelData.playLevel >= meta.unlockLevel;
    if (!unlocked) {
      this.sound.playError();
      this.platform.showToast(`第 ${meta.unlockLevel} 关解锁「${meta.name}」`);
      return;
    }

    const curCount = save.boosters[bid] ?? 0;
    if (curCount <= 0) {
      if (meta.obtainMethod === 'share') {
        const ok = await this.ads.requestShareBooster(bid as ShareBoosterId);
        if (!ok) return;
        save.boosters[bid] = curCount + 1;
        this.storage.save();
        this.sound.playReward();
        this.platform.showToast(`分享成功！获得 1 次「${meta.shortName}」`);
        this.onDebugChange?.();
        return;
      }

      const res = await this.ads.watchRewarded(bid as RewardScene);
      this.platform.reportEvent('ad_rewarded', { scene: bid, outcome: res });
      if (res !== 'rewarded') return;
      save.boosters[bid] = curCount + 1;
      this.storage.save();
      this.sound.playReward();
      this.platform.showToast(`观看完成！获得 1 次「${meta.shortName}」`);
      this.onDebugChange?.();
      return;
    }

    let consumed = false;
    if (bid === 'undo') {
      consumed = this.sim.useUndo();
      if (!consumed) this.platform.showToast('当前没有可撤回的奶蛋');
    } else if (bid === 'shuffle') {
      if (this.sim.getShuffleEligibleHolders().length === 0) {
        this.platform.showToast('当前没有可洗牌的混色蛋窝');
      } else {
        this.sim.enterShuffleMode();
        if (!this.sim.shuffleSelecting) return;
        // 真正扣次数在点选具体车位完成洗牌时？为了简单直觉，如果玩家选好再扣更合理；这里在选中后扣或在提示后等玩家点击时扣
        // 若直接进选区模式，由下面的包装改为进入选区后完成再扣，但为保洁净此处直接在成功进入且未取消时提示
        this.platform.showToast('请点击发光的高亮蛋窝');
        return;
      }
    } else if (bid === 'extra_capacity') {
      consumed = this.sim.useExtraCapacity();
      if (consumed) {
        this.effects.spawnFloatingText(
          this.layout.viewport.width / 2,
          this.layout.boardRect.y + 42,
          '传送带容量 +2!',
          '#10B981'
        );
      }
    } else if (bid === 'remove_color') {
      const removedColor = this.sim.useRemoveColor();
      consumed = removedColor !== null;
      if (removedColor !== null) {
        this.effects.spawnFloatingText(
          this.layout.viewport.width / 2,
          this.layout.boardRect.y + 42,
          `已归纳全部${getCarColor(removedColor).name}色奶蛋!`,
          '#8B5CF6'
        );
      }
    }

    if (consumed) {
      save.boosters[bid] = Math.max(0, curCount - 1);
      this.storage.save();
      this.sound.playReveal();
      this.platform.reportEvent('booster_use', {
        booster: bid,
        level: this.sim.levelData.playLevel,
      });
      this.onDebugChange?.();
    } else {
      this.sound.playError();
    }
  }

  private render(): void {
    const ctx = this.platform.getContext2D();
    const vp = this.layout.viewport;
    ctx.save();
    ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);
    ctx.clearRect(0, 0, vp.width, vp.height);

    let tutorialHintPos: { x: number; y: number } | null = null;
    if (
      this.screen === 'playing' &&
      this.modal === 'none' &&
      this.sim.levelData.playLevel === 1 &&
      this.sim.conveyorVehicles.length === 0 &&
      this.sim.holders.every((h) => h.dispatchQueue.length === 0 && !h.completed)
    ) {
      const target = this.sim.holders.find((h) => h.units.length > 0 && !this.sim.isHolderLocked(h));
      if (target) {
        const box = this.sim.getHolderWorldBox(target);
        tutorialHintPos = this.projectToScreen(box.centerX, box.centerY, 1.4);
      }
    }

    this.hitZones = [];
    const uiState = {
      screen: this.screen,
      modal: this.modal,
      splashProgress: Math.min(1, this.splashTimer / this.splashDuration),
      save: this.storage.getData(),
      sim: this.sim,
      layout: this.layout,
      assets: this.assets,
      timeSec: this.timeSec,
      totalLevels: getTotalLevelsCount(),
      levelPage: this.levelPage,
      modalAge: this.modalAge,
      pressedId: this.pressedId,
      tutorialHintPos,
    };

    if (this.screen === 'splash') {
      renderSplashScreen(ctx, uiState);
      ctx.restore();
      if (this.platform.isWeChat && this.board3D) {
        this.board3D.renderer.clear();
        this.board3D.compositeUiOverlay(this.platform.getCanvas(), vp);
      }
      return;
    }

    if (this.screen === 'home') {
      renderHomeScreen(ctx, uiState, this.hitZones);
      renderActiveModal(ctx, uiState, this.hitZones);
      ctx.restore();
      if (this.platform.isWeChat && this.board3D) {
        this.board3D.renderer.clear();
        this.board3D.compositeUiOverlay(this.platform.getCanvas(), vp);
      }
      return;
    }

    if (this.board3D) {
      this.board3D.syncAndRender(this.sim, vp, this.layout.boardRect, this.timeSec);
      renderBoardOverlays2D(ctx, this.sim, this.board3D, vp, this.layout.boardRect);
    } else {
      // 2D 兜底渲染
      ctx.fillStyle = '#FAF3E3';
      ctx.fillRect(0, 0, vp.width, vp.height);
      renderBoard(ctx, this.sim, this.cam, this.layout.boardRect, this.assets, this.timeSec);
    }

    this.effects.render(ctx);
    renderHudAndBoosters(ctx, uiState, this.hitZones);
    renderActiveModal(ctx, uiState, this.hitZones);

    ctx.restore();
    if (this.platform.isWeChat && this.board3D) {
      this.board3D.compositeUiOverlay(this.platform.getCanvas(), vp);
    }
  }
}
