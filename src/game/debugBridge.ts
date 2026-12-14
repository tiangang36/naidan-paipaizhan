import { getResolvedMilestoneLevels, getTotalLevelsCount } from '../core/levelRepository';
import type { WebAdSimMode, WebPlatformAdapter } from '../platform/webAdapter';
import type { GameEngine } from './gameEngine';

export function attachWebDebugBridge(engine: GameEngine): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const webAdapter = engine.platform as WebPlatformAdapter;
  const totalLevels = getTotalLevelsCount();

  const refreshStats = () => {
    const save = engine.storage.getData();
    const sim = engine.getSimulation();
    const lv = sim.levelData;

    const el = (id: string) => document.getElementById(id);
    if (el('st-level')) {
      el('st-level')!.textContent = lv.isShowcase
        ? '机制展示关'
        : `第 ${lv.playLevel} 关 (src=${lv.sourceId})`;
    }
    if (el('st-shares')) el('st-shares')!.textContent = String(save.stats.sharesCompleted ?? 0);
    if (el('st-road')) {
      el('st-road')!.textContent = `${sim.usedConveyorCapacity}/${sim.maxConveyorCapacity}${sim.isFastGame ? ' ⚡终局' : ''}`;
    }
    if (el('st-rewarded')) el('st-rewarded')!.textContent = String(save.stats.rewardedAdsWatched);
    if (el('st-meta')) {
      const typeStr = lv.isCloseConveyor ? '闭合环形公路' : '开放传送门公路';
      el('st-meta')!.textContent = `网格 ${lv.gridSizeX}×${lv.gridSizeY} · ${typeStr} · 车位 ${sim.holders.length}`;
    }
    const levelInput = el('dbg-level-input') as HTMLInputElement | null;
    if (levelInput) {
      levelInput.max = String(totalLevels);
      levelInput.value = String(lv.playLevel);
    }
  };

  engine.setOnDebugChange(refreshStats);

  // 支持 URL 查询参数 ?showcase=1 或 ?level=N 直达指定关或机制展示关
  if (typeof window.location !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('showcase') === '1') {
      engine.loadLevel(0);
      engine.enterPlaying();
    } else if (params.has('level')) {
      const target = Number(params.get('level'));
      if (Number.isFinite(target)) {
        engine.loadLevel(target);
        engine.enterPlaying();
      }
    }
  }

  refreshStats();

  (window as unknown as Record<string, unknown>).__CARSORT_DEBUG__ = {
    jumpToLevel: (lv: number) => {
      engine.loadLevel(lv);
      engine.enterPlaying();
      refreshStats();
    },
    openShowcase: () => {
      engine.loadLevel(0);
      engine.enterPlaying();
      refreshStats();
    },
    grantBoosters: (n = 5) => {
      const b = engine.storage.getData().boosters;
      b.undo += n;
      b.shuffle += n;
      b.extra_capacity += n;
      b.remove_color += n;
      engine.storage.save();
      refreshStats();
    },
    triggerFailTest: () => {
      engine.enterPlaying();
      engine.getSimulation().triggerFail();
      refreshStats();
    },
    getSimulation: () => engine.getSimulation(),
    getStats: () => engine.storage.getData(),
    resetSave: () => {
      engine.storage.reset();
      engine.loadLevel(1);
      engine.enterPlaying();
      refreshStats();
    },
  };

  const dock = document.getElementById('debug-dock');
  const collapseBtn = document.getElementById('dbg-collapse');
  collapseBtn?.addEventListener('click', () => {
    dock?.classList.toggle('collapsed');
    collapseBtn.textContent = dock?.classList.contains('collapsed') ? '展开' : '收起';
  });

  document.getElementById('dbg-jump-level')?.addEventListener('click', () => {
    const input = document.getElementById('dbg-level-input') as HTMLInputElement | null;
    const raw = Math.floor(Number(input?.value || 1));
    const lv = raw === 0 ? 0 : Math.max(1, Math.min(totalLevels, raw));
    engine.loadLevel(lv);
    engine.enterPlaying();
    refreshStats();
  });

  document.getElementById('dbg-open-showcase')?.addEventListener('click', () => {
    engine.loadLevel(0);
    engine.enterPlaying();
    refreshStats();
  });

  const milestoneSelect = document.getElementById('dbg-milestone-select') as HTMLSelectElement | null;
  if (milestoneSelect) {
    milestoneSelect.innerHTML = '<option value="">按机制直达精选关卡...</option>';
    for (const m of getResolvedMilestoneLevels()) {
      const opt = document.createElement('option');
      opt.value = String(m.playLevel);
      opt.textContent = m.label;
      milestoneSelect.appendChild(opt);
    }
    milestoneSelect.addEventListener('change', () => {
      if (!milestoneSelect.value) return;
      const lv = Number(milestoneSelect.value);
      engine.loadLevel(lv);
      engine.enterPlaying();
      refreshStats();
    });
  }

  document.getElementById('dbg-grant-boosters')?.addEventListener('click', () => {
    const save = engine.storage.getData();
    save.boosters.undo += 5;
    save.boosters.shuffle += 5;
    save.boosters.extra_capacity += 5;
    save.boosters.remove_color += 5;
    save.maxUnlockedLevel = totalLevels;
    engine.storage.save();
    engine.sound.playReward();
    refreshStats();
  });

  document.getElementById('dbg-zero-boosters')?.addEventListener('click', () => {
    const save = engine.storage.getData();
    save.boosters.undo = 0;
    save.boosters.shuffle = 0;
    save.boosters.extra_capacity = 0;
    save.boosters.remove_color = 0;
    save.maxUnlockedLevel = totalLevels;
    engine.storage.save();
    refreshStats();
  });

  document.getElementById('dbg-trigger-fail')?.addEventListener('click', () => {
    engine.enterPlaying();
    engine.getSimulation().triggerFail();
    refreshStats();
  });

  document.getElementById('dbg-toggle-capsule')?.addEventListener('click', () => {
    webAdapter.toggleCapsule();
  });

  const colorNumCb = document.getElementById('dbg-color-nums') as HTMLInputElement | null;
  colorNumCb?.addEventListener('change', () => {
    engine.updateFeelConfig({ showColorNumbers: colorNumCb.checked });
  });

  // 速度/手感实时热调滑块
  const bindRange = (
    id: string,
    valId: string,
    apply: (v: number) => void
  ) => {
    const inp = document.getElementById(id) as HTMLInputElement | null;
    const lbl = document.getElementById(valId);
    inp?.addEventListener('input', () => {
      const v = Number(inp.value);
      if (lbl) lbl.textContent = String(v);
      apply(v);
    });
  };
  bindRange('dbg-base-speed', 'dbg-base-speed-val', (v) =>
    engine.updateFeelConfig({ baseStepsPerSecond: v })
  );
  bindRange('dbg-speedup-mult', 'dbg-speedup-mult-val', (v) =>
    engine.updateFeelConfig({ speedUpMultiplier: v })
  );
  bindRange('dbg-fastgame-mult', 'dbg-fastgame-mult-val', (v) =>
    engine.updateFeelConfig({ fastGameMultiplier: v })
  );

  const adSelect = document.getElementById('dbg-ad-mode') as HTMLSelectElement | null;
  adSelect?.addEventListener('change', () => {
    webAdapter.setAdSimMode(adSelect.value as WebAdSimMode);
  });

  document.getElementById('dbg-reset-save')?.addEventListener('click', () => {
    engine.storage.reset();
    engine.loadLevel(1);
    engine.enterPlaying();
    refreshStats();
  });
}
