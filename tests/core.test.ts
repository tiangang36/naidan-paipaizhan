import assert from 'node:assert/strict';
import test from 'node:test';
import { BOOSTERS_CONFIG } from '../src/config/ads';
import {
  getAllLevelsData,
  getLevelBySourceId,
  getLevelData,
  getShowcaseLevelData,
  getTotalLevelsCount,
} from '../src/core/levelRepository';
import { CarSortSimulation } from '../src/core/simulation';
import { createDefaultSave, StorageManager } from '../src/core/storage';
import { HolderType } from '../src/core/types';
import { AdManager } from '../src/monetization/adManager';
import type { PlatformAdapter } from '../src/platform/types';

function stepForSeconds(sim: CarSortSimulation, seconds: number, dt = 1 / 60): void {
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) {
    sim.step(dt);
    if (sim.status !== 'playing') break;
  }
}

test('前 300 关真实 JSON 数据完整性与上限截断校验', () => {
  assert.equal(getTotalLevelsCount(), 300);
  const levels = getAllLevelsData();
  assert.equal(levels.length, 300);
  assert.equal(getLevelData(301).playLevel, 300);
  assert.equal(getLevelData(999).playLevel, 300);

  for (let i = 0; i < levels.length; i++) {
    const lv = levels[i];
    assert.equal(lv.playLevel, i + 1);
    assert.ok(lv.gridData.length >= 2, `Lv ${lv.playLevel} should have spline points`);
    assert.ok(lv.holders.length >= 2, `Lv ${lv.playLevel} should have holders`);
    assert.ok(lv.capacity >= 6, `Lv ${lv.playLevel} capacity >= 6`);

    const sim = new CarSortSimulation(lv);
    assert.ok(sim.spline.totalLength > 4);
    assert.equal(sim.holders.length, lv.holders.length);
    const capPos = sim.getCapacityIndicatorWorldPos();
    assert.ok(
      Number.isFinite(capPos.x) && Number.isFinite(capPos.y),
      `Lv ${lv.playLevel} capacityTextPosition must resolve to finite world coords`
    );

    if (i < 30) {
      // 校验前 30 关所有车位均通过严格横平竖直正交连线接入轨道，且任意两车位绝不重叠
      const boxes = sim.holders.map((h) => {
        const box = sim.getHolderWorldBox(h);
        const dx = Math.abs(box.frontX - h.attachPoint.x);
        const dy = Math.abs(box.frontY - h.attachPoint.y);
        assert.ok(
          dx < 1e-4 || dy < 1e-4,
          `Lv ${lv.playLevel} holder ${h.id} connection must be strictly orthogonal (dx=${dx}, dy=${dy})`
        );
        const isHoriz = Math.abs(box.dirX) > Math.abs(box.dirY);
        const hx = (isHoriz ? box.length : box.width) / 2;
        const hy = (isHoriz ? box.width : box.length) / 2;
        return {
          id: h.id,
          minX: box.centerX - hx,
          maxX: box.centerX + hx,
          minY: box.centerY - hy,
          maxY: box.centerY + hy,
        };
      });

      for (let aIdx = 0; aIdx < boxes.length; aIdx++) {
        for (let bIdx = aIdx + 1; bIdx < boxes.length; bIdx++) {
          const a = boxes[aIdx];
          const b = boxes[bIdx];
          const overlaps =
            a.minX < b.maxX - 0.05 &&
            a.maxX > b.minX + 0.05 &&
            a.minY < b.maxY - 0.05 &&
            a.maxY > b.minY + 0.05;
          assert.equal(
            overlaps,
            false,
            `Lv ${lv.playLevel} holder ${a.id} overlaps holder ${b.id}`
          );
        }
      }
    }
  }
});

test('第 1 关：派车 -> 环形公路行驶 -> FastGame 自动冲刺 -> 8辆车整齐归位锁定并通关', () => {
  const sim = new CarSortSimulation(getLevelData(1));
  assert.equal(sim.status, 'playing');

  // 点击左车位 H[0]（6辆10号车）上路
  const ok = sim.dispatchHolder(0);
  assert.equal(ok, true);

  // 推进仿真时间直至全部进入 H[1] 归位锁定并通关
  stepForSeconds(sim, 12);
  assert.equal(sim.status, 'won');
  assert.equal(sim.isFastGame, true);
  assert.equal(sim.usedConveyorCapacity, 0);

  // 核心规则校验：H[1] 内 8 辆车完整保留且锁定不可再移动
  assert.equal(sim.holders[0].units.length, 0);
  assert.equal(sim.holders[1].units.length, 8);
  assert.equal(sim.holders[1].completed, true);
  assert.equal(sim.canDispatchHolder(1), false);
});

test('归位锁定隔离性：4格ExtraHolder填满不误锁，RemoveColor+不误删已完成车位', () => {
  const sim5 = new CarSortSimulation(getLevelData(5));
  const extra = sim5.holders.find((h) => h.holderType === HolderType.ExtraHolder)!;
  sim5.triggerFail();
  sim5.applyCurrentEndGameOffer();
  assert.equal(extra.capacity, 4);

  // 4格 ExtraHolder 塞满 4 辆同色车不应锁定为 completed，仍可正常派出
  extra.units = [
    { uid: 't1', colorId: 1, hidden: false },
    { uid: 't2', colorId: 1, hidden: false },
    { uid: 't3', colorId: 1, hidden: false },
    { uid: 't4', colorId: 1, hidden: false },
  ];
  (sim5 as unknown as { checkHolderMatch(h: typeof extra): void }).checkHolderMatch(extra);
  assert.equal(extra.completed, false);
  assert.equal(sim5.canDispatchHolder(extra.id), true);

  // 若某个完整 8 格车位已完成归位，RemoveColor+ 不应删除其中的车辆
  const sim1 = new CarSortSimulation(getLevelData(1));
  sim1.dispatchHolder(0);
  stepForSeconds(sim1, 12);
  assert.equal(sim1.holders[1].completed, true);
  sim1.status = 'playing';
  assert.equal(sim1.useRemoveColor(), null);
  assert.equal(sim1.holders[1].units.length, 8);
});

test('第 7 关：HiddenUnit 隐藏车在露出前排时自动揭晓', () => {
  const sim = new CarSortSimulation(getLevelData(7));
  const holderWithHidden = sim.holders.find((h) => h.units.some((u) => u.hidden));
  assert.ok(holderWithHidden, 'Level 7 must contain HiddenUnit');

  // 确认最前排初始不隐藏，后排有隐藏车
  const frontUnit = holderWithHidden.units[holderWithHidden.units.length - 1];
  assert.equal(frontUnit.hidden, false);

  const hiddenCountBefore = holderWithHidden.units.filter((u) => u.hidden).length;
  assert.ok(hiddenCountBefore > 0);

  const dispatched = sim.dispatchHolder(holderWithHidden.id);
  assert.equal(dispatched, true);
  const hiddenCountAfter = holderWithHidden.units.filter((u) => u.hidden).length;
  assert.ok(hiddenCountAfter < hiddenCountBefore, 'Exposing hidden row should reveal cars');
});

test('第 10 关 ColorLockedHolder 与第 12 关 LockedHolder 解锁及 RemoveColor+ 联动', () => {
  // 源码第 96 关含 ColorLockedHolder(ColorType=1)
  const sim10 = new CarSortSimulation(getLevelBySourceId(96));
  const colorLocked = sim10.holders.filter((h) => h.lockedByColorId !== null);
  assert.ok(colorLocked.length > 0);
  assert.equal(sim10.isHolderLocked(colorLocked[0]), true);

  // 源码第 101 关含 LockedHolder 与 Tunnel
  const sim12 = new CarSortSimulation(getLevelBySourceId(101));
  const countLocked = sim12.holders.find((h) => h.lockedByCount > 0);
  assert.ok(countLocked);
  const initialDurability = countLocked.lockedByCount;

  // 使用 RemoveColor+ 消除一种颜色，应能减少 LockedHolder 计数
  const removed = sim12.useRemoveColor();
  assert.ok(removed !== null);
  stepForSeconds(sim12, 1.2);
  assert.equal(countLocked.lockedByCount, Math.max(0, initialDurability - 1));
});

test('第 11 关：Tunnel 单向吐车不入库，CustomColoredHolder 仅接收限定色', () => {
  const sim11 = new CarSortSimulation(getLevelBySourceId(100));
  const tunnel = sim11.holders.find((h) => h.holderType === HolderType.Tunnel);
  const custom = sim11.holders.find((h) => h.customColorId !== null);
  assert.ok(tunnel);
  assert.ok(custom);

  // 清空 custom 以便测试空槽接收条件
  const targetColor = custom.customColorId!;
  custom.units = [];
  // 检查私有优先级判定
  const wrongColor = targetColor === 1 ? 4 : 1;
  const acceptWrong = (sim11 as unknown as { getAcceptPriority(h: typeof custom, c: number): number }).getAcceptPriority(custom, wrongColor);
  const acceptRight = (sim11 as unknown as { getAcceptPriority(h: typeof custom, c: number): number }).getAcceptPriority(custom, targetColor);
  const acceptTunnel = (sim11 as unknown as { getAcceptPriority(h: typeof tunnel, c: number): number }).getAcceptPriority(tunnel, 1);

  assert.equal(acceptWrong, 0);
  assert.equal(acceptRight, 3);
  assert.equal(acceptTunnel, 0);
});

test('4 款局内道具：Undo / Shuffle / ExtraCapacity(+2) / RemoveColor+', () => {
  // 1. Undo
  const sim2 = new CarSortSimulation(getLevelData(2));
  const beforeCount = sim2.holders[0].units.length;
  assert.equal(sim2.dispatchHolder(0), true);
  stepForSeconds(sim2, 0.4);
  assert.equal(sim2.canUseUndo(), true);
  assert.equal(sim2.useUndo(), true);
  stepForSeconds(sim2, 1.0);
  assert.equal(sim2.holders[0].units.length, beforeCount);
  assert.equal(sim2.usedConveyorCapacity, 0);

  // 2. ExtraCapacity (+2)
  const capBefore = sim2.maxConveyorCapacity;
  assert.equal(sim2.useExtraCapacity(), true);
  assert.equal(sim2.maxConveyorCapacity, capBefore + 2);

  // 3. Shuffle 点选混色车位重排
  const sim5 = new CarSortSimulation(getLevelData(5));
  const eligible = sim5.getShuffleEligibleHolders();
  assert.ok(eligible.length > 0);
  assert.equal(sim5.enterShuffleMode(), true);
  assert.equal(sim5.shuffleSelecting, true);
  assert.equal(sim5.dispatchHolder(eligible[0].id), true);
  assert.equal(sim5.shuffleSelecting, false);
});

test('失败后 5 档“复活 + 车位”阶梯扩容 (4 -> 6 -> 8 + 路容+2) 与红警阈值', () => {
  const sim5 = new CarSortSimulation(getLevelData(5));
  const extra = sim5.holders.find((h) => h.holderType === HolderType.ExtraHolder)!;
  assert.equal(extra.active, false);

  // 校验红警 85% 阈值
  sim5.usedConveyorCapacity = Math.ceil(sim5.maxConveyorCapacity * 0.85);
  stepForSeconds(sim5, 0.02);
  assert.equal(sim5.isWarningActive, true);
  sim5.usedConveyorCapacity = 0;

  // 第 1 次失败：BonusHolder +4
  sim5.triggerFail();
  assert.equal(sim5.status, 'failed');
  assert.equal(sim5.applyCurrentEndGameOffer(), true);
  assert.equal(extra.active, true);
  assert.equal(extra.capacity, 4);

  // 第 2 次失败：BonusHolder +2 (扩至6) + BonusCapacity +2
  const cap1 = sim5.maxConveyorCapacity;
  sim5.triggerFail();
  assert.equal(sim5.applyCurrentEndGameOffer(), true);
  assert.equal(extra.capacity, 6);
  assert.equal(sim5.maxConveyorCapacity, cap1 + 2);

  // 第 3 次失败：BonusHolder +2 (扩至8上限) + BonusCapacity +2
  const cap2 = sim5.maxConveyorCapacity;
  sim5.triggerFail();
  assert.equal(sim5.applyCurrentEndGameOffer(), true);
  assert.equal(extra.capacity, 8);
  assert.equal(sim5.maxConveyorCapacity, cap2 + 2);

  // 第 4 次失败：仅 BonusCapacity +2
  const cap3 = sim5.maxConveyorCapacity;
  sim5.triggerFail();
  assert.equal(sim5.applyCurrentEndGameOffer(), true);
  assert.equal(extra.capacity, 8);
  assert.equal(sim5.maxConveyorCapacity, cap3 + 2);
});

function assertConveyorInvariants(sim: CarSortSimulation, label: string): number {
  const activeRoad = sim.conveyorVehicles.filter(
    (v) => v.state === 'cruising' || v.state === 'exiting_holder'
  );
  assert.equal(
    sim.usedConveyorCapacity,
    activeRoad.length,
    `${label}: usedConveyorCapacity must equal active road vehicles`
  );
  assert.ok(
    activeRoad.length <= sim.maxConveyorCapacity,
    `${label}: active road vehicles exceeded capacity`
  );

  const seenCells = new Set<number>();
  for (const v of activeRoad) {
    assert.ok(
      v.cellIndex >= 0 && v.cellIndex < sim.checkPoints.length,
      `${label}: invalid cellIndex ${v.cellIndex}`
    );
    assert.equal(
      seenCells.has(v.cellIndex),
      false,
      `${label}: duplicate cellIndex ${v.cellIndex}`
    );
    seenCells.add(v.cellIndex);
    assert.equal(
      sim.checkPoints[v.cellIndex],
      v.uid,
      `${label}: checkPoints[${v.cellIndex}] mismatch`
    );
  }

  let occupiedCount = 0;
  for (const c of sim.checkPoints) {
    if (c !== null) occupiedCount += 1;
  }
  assert.equal(
    occupiedCount,
    activeRoad.length,
    `${label}: checkPoints occupied count must match active road cars`
  );

  const cellLen = sim.getConveyorCellLength();
  const cruising = activeRoad.filter((v) => v.state === 'cruising');
  for (let i = 0; i < cruising.length; i++) {
    for (let j = i + 1; j < cruising.length; j++) {
      const dist = sim.spline.wrappedMinDist(cruising[i].distOnPath, cruising[j].distOnPath);
      assert.ok(
        dist >= cellLen - 1e-3,
        `${label}: cruising cars ${cruising[i].uid} & ${cruising[j].uid} overlapped (dist=${dist}, cellLen=${cellLen})`
      );
    }
  }

  return activeRoad.length;
}

test('传送带反重叠：多车位同帧并发与开放/闭环合流逐帧严格占格不重叠', () => {
  for (const levelData of [
    getLevelData(2),
    getLevelData(5),
    getLevelBySourceId(96),
    getLevelBySourceId(107),
  ]) {
    const level = levelData.playLevel;
    const sim = new CarSortSimulation(levelData);
    let dispatchedCount = 0;
    for (const h of sim.holders) {
      if (sim.dispatchHolder(h.id)) {
        dispatchedCount += 1;
        if (dispatchedCount >= 3) break;
      }
    }
    assert.ok(dispatchedCount >= 1, `Lv ${level} should dispatch at least 1 holder`);

    let maxObservedOnRoad = 0;
    const dt = 1 / 60;
    const steps = Math.ceil(8 / dt);
    for (let s = 0; s < steps; s++) {
      sim.step(dt);
      const count = assertConveyorInvariants(sim, `Lv${level}@step${s}`);
      if (count > maxObservedOnRoad) maxObservedOnRoad = count;

      // 途中继续尝试点击其它可派发车位制造合流交汇
      if (s === 20 || s === 45) {
        for (const h of sim.holders) {
          if (sim.canDispatchHolder(h.id)) {
            sim.dispatchHolder(h.id);
            break;
          }
        }
      }
      if (sim.status !== 'playing') break;
    }

    assert.ok(maxObservedOnRoad > 0, `Lv ${level} should observe vehicles on conveyor`);
    assert.equal(
      sim.getTotalQueuedDispatchCount(),
      0,
      `Lv ${level} dispatchQueue must drain cleanly without starvation`
    );
  }
});

test('传送带反重叠：行进途中连续触发 ExtraCapacity(+2) 重分配网格仍保持零重叠', () => {
  const sim = new CarSortSimulation(getLevelData(5));
  let dispatched = 0;
  for (const h of sim.holders) {
    if (sim.dispatchHolder(h.id)) {
      dispatched += 1;
      if (dispatched >= 3) break;
    }
  }

  const dt = 1 / 60;
  for (let s = 0; s < 360; s++) {
    if (s === 25 || s === 55) {
      assert.equal(sim.useExtraCapacity(), true);
    }
    sim.step(dt);
    assertConveyorInvariants(sim, `Lv5Expand@step${s}`);
    if (sim.status !== 'playing') break;
  }
});

test('无金币化与合规道具获取渠道校验（全道具走激励视频，无诱导分享/无金币）', async () => {
  const def = createDefaultSave();
  assert.equal('coins' in def, false);
  assert.equal(def.stats.sharesCompleted, 0);
  assert.deepEqual(def.boosters, {
    undo: 0,
    shuffle: 0,
    extra_capacity: 0,
    remove_color: 0,
  });

  const methodMap = Object.fromEntries(BOOSTERS_CONFIG.map((b) => [b.id, b.obtainMethod]));
  assert.equal(methodMap.undo, 'ad');
  assert.equal(methodMap.shuffle, 'ad');
  assert.equal(methodMap.extra_capacity, 'ad');
  assert.equal(methodMap.remove_color, 'ad');

  const store = new Map<string, string>([
    ['carsort_replica_save_v1', JSON.stringify({ level: 12, coins: 999 })],
  ]);
  const shareCalls: string[] = [];
  const adCalls: string[] = [];
  const noop = () => {};
  const mockPlatform: PlatformAdapter = {
    isWeChat: false,
    getCanvas: () => null as unknown as HTMLCanvasElement,
    getWebGLCanvas: () => null,
    getContext2D: () => null as unknown as CanvasRenderingContext2D,
    getViewport: () => ({ width: 375, height: 667, dpr: 2, safeTop: 0, safeBottom: 0 }),
    getMenuButtonRect: () => null,
    onResize: noop,
    onPointerDown: noop,
    onPointerMove: noop,
    onPointerUp: noop,
    onShow: noop,
    onHide: noop,
    getStorage: (k) => store.get(k) ?? null,
    setStorage: (k, v) => {
      store.set(k, v);
    },
    removeStorage: (k) => {
      store.delete(k);
    },
    vibrateShort: noop,
    shareAppMessage: noop,
    requestShareReward: async (scene) => {
      shareCalls.push(scene);
      return true;
    },
    showToast: noop,
    showRewardedVideo: async (scene) => {
      adCalls.push(scene);
      return 'rewarded';
    },
    showInterstitial: async () => true,
    showBanner: noop,
    hideBanner: noop,
    reportScore: noop,
    openFriendLeaderboard: noop,
    reportEvent: noop,
    createAudioContext: () => null,
  };

  const storage = new StorageManager(mockPlatform);
  const loaded = storage.getData();
  assert.equal('coins' in loaded, false);
  assert.equal(loaded.level, 12);

  const ads = new AdManager(mockPlatform, storage);
  const undoAdRes = await ads.watchRewarded('undo');
  assert.equal(undoAdRes, 'rewarded');

  const adRes = await ads.watchRewarded('extra_capacity');
  assert.equal(adRes, 'rewarded');
  assert.deepEqual(adCalls, ['undo', 'extra_capacity']);
  assert.equal(storage.getData().stats.rewardedAdsWatched, 2);
});

test('连续 aabbcc 车龙堵门插队：仅等首个 a 驶过门口即刻插入 X1/X2，上游 abbcc 原地礼让后顺接跟随', () => {
  // 1. 在源码 107 关闭环赛道构造严格连续的 A1, A2, B1, B2, C1, C2 六车车龙（A1 正堵在 H[0] 门口）
  const sim18 = new CarSortSimulation(getLevelBySourceId(107));
  const targetH = sim18.holders[0];
  const doorway = targetH.splineOutGridIndex;
  const slots = sim18.checkPoints.length;
  const groupX = sim18.getFrontGroup(targetH);
  assert.equal(groupX.length, 2);

  // 清空并锁住场上其它接收位，保证测试期间车龙与插入车专注验证通行顺序而不提前入库
  for (const h of sim18.holders) {
    if (h.id !== targetH.id) h.lockedByCount = 9;
  }

  const trainLabels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const trainUids: string[] = [];
  const stepDur = sim18.getStepDuration();

  for (let offset = 0; offset < trainLabels.length; offset++) {
    const cellIdx = (doorway - offset + slots) % slots;
    const dist = sim18.getSlotDist(cellIdx);
    const sample = sim18.spline.sampleAtDist(dist);
    const uid = `train_${trainLabels[offset]}`;
    trainUids.push(uid);
    sim18.checkPoints[cellIdx] = uid;
    sim18.usedConveyorCapacity += 1;
    sim18.conveyorVehicles.push({
      uid,
      colorId: 15,
      originHolderId: 99,
      state: 'cruising',
      cellIndex: cellIdx,
      prevCellIndex: cellIdx,
      stepFromDist: dist,
      stepElapsed: stepDur,
      stepDuration: stepDur,
      isYielding: false,
      distOnPath: dist,
      totalTraveled: 10,
      skipOriginDistLeft: 0,
      hasMovedFromOrigin: true,
      fromX: sample.x,
      fromY: sample.y,
      toX: sample.x,
      toY: sample.y,
      animElapsed: 0,
      animDelay: 0,
      animDuration: 0.16,
      targetHolderId: null,
      reservedSlot: false,
      x: sample.x,
      y: sample.y,
      angle: sample.angle,
      scale: 1,
    });
  }

  // 点击 H[0] 准备将 2 辆 X1, X2 插入车龙：此刻 doorway 被 A1 占用，点击当帧 0 辆擅自起飞，原位可见等待
  const beforeVisible = sim18.getVisibleHolderUnits(targetH);
  assert.equal(sim18.dispatchHolder(targetH.id), true);
  assert.equal(sim18.conveyorVehicles.filter((v) => v.originHolderId === targetH.id).length, 0);
  assert.equal(sim18.getVisibleHolderUnits(targetH).length, beforeVisible.length);

  // 推进仿真直到 X1, X2 均完成插队切入，逐帧验证零重叠且上游 A2~C2 曾在门口礼让等待
  let sawUpstreamYielding = false;
  let resumedTrain = false;
  const dt = 1 / 60;
  for (let s = 0; s < 180; s++) {
    sim18.step(dt);
    assertConveyorInvariants(sim18, `AABBCC_Train@step${s}`);

    const a2 = sim18.conveyorVehicles.find((v) => v.uid === 'train_A2')!;
    const c2 = sim18.conveyorVehicles.find((v) => v.uid === 'train_C2')!;
    if (a2.isYielding && c2.isYielding) {
      sawUpstreamYielding = true;
    }

    const xCruising = sim18.conveyorVehicles.filter(
      (v) => v.originHolderId === targetH.id && v.state === 'cruising'
    );
    if (targetH.dispatchQueue.length === 0 && xCruising.length === 2 && !a2.isYielding) {
      // 等 A2 恢复推进并稳步跟随在 X2 之后一轮步进
      if (s > 110) {
        resumedTrain = true;
        break;
      }
    }
  }

  assert.equal(sawUpstreamYielding, true, 'Upstream A2..C2 must brake/yield while doorway is blocked');
  assert.equal(resumedTrain, true, 'Upstream A2..C2 must resume once X1/X2 finished cutting in');

  // 校验整列车龙最终严格保持 A1 -> X1 -> X2 -> A2 -> B1 -> B2 -> C1 -> C2 的前后相对秩序
  const a1 = sim18.conveyorVehicles.find((v) => v.uid === 'train_A1')!;
  const ordered = sim18.conveyorVehicles
    .filter((v) => v.state === 'cruising')
    .sort((u, v) => {
      const du = (a1.cellIndex - u.cellIndex + slots) % slots;
      const dv = (a1.cellIndex - v.cellIndex + slots) % slots;
      return du - dv;
    })
    .map((v) => (v.uid.startsWith('train_') ? v.uid.replace('train_', '') : 'X'));

  assert.deepEqual(ordered, ['A1', 'X', 'X', 'A2', 'B1', 'B2', 'C1', 'C2']);
});

test('原版 4 档接收优先级与 TransferringUnits 入库拦截/抖动反馈', () => {
  const sim = new CarSortSimulation(getLevelBySourceId(100));
  const custom = sim.holders.find((h) => h.customColorId !== null)!;
  const targetColor = custom.customColorId!;
  const otherHolders = sim.holders.filter(
    (h) => h.id !== custom.id && h.holderType === HolderType.Default && h.customColorId === null && !sim.isHolderLocked(h)
  );
  assert.ok(otherHolders.length >= 3);

  const singleColorHolder = otherHolders[0];
  const mixedHolder = otherHolders[1];
  const emptyHolder = otherHolders[2];

  custom.units = [];
  singleColorHolder.units = [
    { uid: 's1', colorId: targetColor, hidden: false },
    { uid: 's2', colorId: targetColor, hidden: false },
  ];
  mixedHolder.units = [
    { uid: 'm1', colorId: targetColor === 1 ? 2 : 1, hidden: false },
    { uid: 'm2', colorId: targetColor, hidden: false },
  ];
  emptyHolder.units = [];

  const getPrio = (h: typeof custom, c: number) =>
    (sim as unknown as { getAcceptPriority(x: typeof custom, col: number): number }).getAcceptPriority(h, c);

  assert.equal(getPrio(custom, targetColor), 3);
  assert.equal(getPrio(singleColorHolder, targetColor), 2.5);
  assert.equal(getPrio(mixedHolder, targetColor), 2);
  assert.equal(getPrio(emptyHolder, targetColor), 1);

  // 正在有车辆飞入(entering_holder)的目标车位应被判定为 TransferringUnits 禁止点击
  sim.conveyorVehicles.push({
    uid: 'in_1',
    colorId: targetColor,
    originHolderId: emptyHolder.id,
    state: 'entering_holder',
    cellIndex: -1,
    prevCellIndex: -1,
    stepFromDist: 0,
    stepElapsed: 0,
    stepDuration: 0.16,
    isYielding: false,
    distOnPath: 0,
    totalTraveled: 5,
    skipOriginDistLeft: 0,
    hasMovedFromOrigin: true,
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0,
    animElapsed: 0,
    animDelay: 0,
    animDuration: 0.16,
    targetHolderId: singleColorHolder.id,
    reservedSlot: true,
    x: 0,
    y: 0,
    angle: 0,
    scale: 1,
  });

  assert.equal(sim.canDispatchHolder(singleColorHolder.id), false);
  assert.equal(sim.dispatchHolder(singleColorHolder.id), false);
  assert.ok(singleColorHolder.rejectShakeTimer > 0);
  const rejectEv = sim.consumeEvents().find((e) => e.type === 'reject' && e.holderId === singleColorHolder.id);
  assert.ok(rejectEv);
});

test('门口唯一格阻塞等待（绝不跳格）、发车队列未空禁回流与满路防死锁失败判定', () => {
  // 1. 仅堵住离 h.attachDist 最近的门口单一网格，即便前后都是空位也必须返回 -1 等待
  const sim10 = new CarSortSimulation(getLevelBySourceId(96));
  const h = sim10.holders[2];
  const findDoorway = (d: number) =>
    (sim10 as unknown as { findNearestDispatchCell(attachDist: number): number }).findNearestDispatchCell(d);

  const doorwaySlot = findDoorway(h.attachDist);
  assert.ok(doorwaySlot >= 0);
  sim10.checkPoints[doorwaySlot] = 'doorway_blocker';
  sim10.usedConveyorCapacity += 1;
  assert.equal(findDoorway(h.attachDist), -1);

  // 2. 第 1 关：H[1] 塞入异色车(colorId=1)使其不可接收 10 号车，测试队列未清空时 H[0] 仍拒收 + 满路队列不死锁
  const sim1 = new CarSortSimulation(getLevelData(1));
  const h0 = sim1.holders[0];
  const h1 = sim1.holders[1];
  h1.units = [{ uid: 'block_h1', colorId: 1, hidden: false }];

  // 模拟路容只剩 2 格：同步修正 splineOutGridIndex 后点击 H[0] 仍应把全部 6 辆同色排入队列（不截断）
  sim1.maxConveyorCapacity = 2;
  sim1.checkPoints = [null, null];
  h0.splineOutGridIndex = 0;
  h1.splineOutGridIndex = 1;
  const expectedBatch = sim1.getFrontGroup(h0).length;
  assert.equal(expectedBatch, 6);
  assert.equal(sim1.dispatchHolder(h0.id), true);
  assert.equal(h0.units.length, 0);
  assert.equal(1 + h0.dispatchQueue.length, 6);

  // 推进直到 2 格轨道被占满且场上没有任何其他可接收该色的车位，应自动触发 failed 而非因 dispatchQueue 未空卡死
  stepForSeconds(sim1, 8);
  assert.equal(sim1.status, 'failed');
});

test('连续同色蛋(bbbb)上带零卡顿：首蛋落轨即顺接推进且逐蛋匀速无停顿', () => {
  // 第 2 关包含 4 连同色待发车组，验证连续出队进入传送带全程顺滑无停顿
  const sim = new CarSortSimulation(getLevelData(2));
  const fourHolder = sim.holders.find((h) => sim.getFrontGroup(h).length >= 3);
  assert.ok(fourHolder, 'Expected a holder with >= 3 consecutive same-color units on Lv2');
  const h = fourHolder!;
  const groupCount = sim.getFrontGroup(h).length;
  const doorway = h.splineOutGridIndex;

  // 清空其他接收位并上锁，保证测试聚焦于连发上带动作本身
  for (const other of sim.holders) {
    if (other.id !== h.id) other.lockedByCount = 9;
  }

  assert.equal(sim.dispatchHolder(h.id), true);

  const dt = 1 / 60;
  let stallFramesAtDoorway = 0;
  let maxCruisingCount = 0;
  for (let s = 0; s < 160; s++) {
    sim.step(dt);
    assertConveyorInvariants(sim, `SmoothBatch@step${s}`);

    // 若首蛋或后续蛋停在门口进入 cruising 且 stepElapsed === stepDuration（非礼让静止），累计停滞帧数
    const pausedAtDoorway = sim.conveyorVehicles.filter(
      (v) =>
        v.originHolderId === h.id &&
        v.state === 'cruising' &&
        v.cellIndex === doorway &&
        v.stepElapsed >= v.stepDuration - 1e-4
    );
    if (pausedAtDoorway.length > 0) {
      stallFramesAtDoorway += 1;
    }

    const cruisingCount = sim.conveyorVehicles.filter(
      (v) => v.originHolderId === h.id && v.state === 'cruising'
    ).length;
    maxCruisingCount = Math.max(maxCruisingCount, cruisingCount);
    if (h.dispatchQueue.length === 0 && cruisingCount >= groupCount) {
      break;
    }
  }

  assert.equal(h.dispatchQueue.length, 0);
  assert.equal(maxCruisingCount, groupCount);
  assert.ok(
    stallFramesAtDoorway <= 1,
    `Expected <= 1 boundary transition frame at doorway, got ${stallFramesAtDoorway}`
  );
});

test('全机制展示关卡零重叠校验 + 钥匙/锤子/变色蛋机制联动验证', () => {
  const showcaseLv = getShowcaseLevelData();
  const sim = new CarSortSimulation(showcaseLv);
  assert.equal(sim.levelData.isShowcase, true);
  assert.ok(sim.holders.length >= 16);

  // 1. 校验机制展示关任意两车位正交连接且绝不重叠
  const boxes = sim.holders.map((h) => {
    const box = sim.getHolderWorldBox(h);
    const dx = Math.abs(box.frontX - h.attachPoint.x);
    const dy = Math.abs(box.frontY - h.attachPoint.y);
    assert.ok(dx < 1e-4 || dy < 1e-4, `Showcase holder ${h.id} must be orthogonal`);
    const isHoriz = Math.abs(box.dirX) > Math.abs(box.dirY);
    const hx = (isHoriz ? box.length : box.width) / 2;
    const hy = (isHoriz ? box.width : box.length) / 2;
    return {
      id: h.id,
      minX: box.centerX - hx,
      maxX: box.centerX + hx,
      minY: box.centerY - hy,
      maxY: box.centerY + hy,
    };
  });
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlaps =
        a.minX < b.maxX - 0.05 &&
        a.maxX > b.minX + 0.05 &&
        a.minY < b.maxY - 0.05 &&
        a.maxY > b.minY + 0.05;
      assert.equal(overlaps, false, `Showcase holder ${a.id} overlaps holder ${b.id}`);
    }
  }

  // 2. 派发含 ColoredHammer(14) 的车位[2]，应自动击碎 ColoredStone(15) + 触发 ColorSwapUnit(18) 变色翻转
  const stoneUnitBefore = sim.holders[2].units.find((u) => u.stoneColorId !== null);
  const swapUnit = sim.holders[0].units.find((u) => u.swapColorId !== null)!;
  const swapColorBefore = swapUnit.colorId;
  const swapAltBefore = swapUnit.swapColorId!;
  assert.ok(stoneUnitBefore);

  assert.equal(sim.dispatchHolder(2), true);
  assert.equal(stoneUnitBefore.stoneColorId, null, 'ColoredHammer must shatter ColoredStone');
  assert.equal(swapUnit.colorId, swapAltBefore, 'ColorSwapUnit must swap primary color');
  assert.equal(swapUnit.swapColorId, swapColorBefore, 'ColorSwapUnit must swap alt color');

  // 3. 派发含 KeyHolderUnit(5) 的车位[4]，应解开 PadlockHolder(6) 车位[3]
  const padlockHolder = sim.holders[3];
  assert.equal(sim.isHolderLocked(padlockHolder), true);
  assert.equal(sim.dispatchHolder(4), true);
  assert.equal(sim.isHolderLocked(padlockHolder), false, 'KeyHolderUnit must unlock PadlockHolder');
});

test('全关卡恒定原版传送带线速度校验（含最短/最长 cellLength 及路容+2 扩容不变性）', () => {
  const sampleLevels = [
    getLevelData(1),
    getLevelData(12),
    getLevelData(30),
    getLevelBySourceId(81),
    getShowcaseLevelData(),
  ];

  const expectedWorldSpeed = sampleLevels[0] ? new CarSortSimulation(sampleLevels[0]).feel.baseStepsPerSecond : 10;

  for (const lv of sampleLevels) {
    const sim = new CarSortSimulation(lv);
    const cellLen = sim.getConveyorCellLength();
    const worldSpeed = sim.getConveyorWorldSpeed();
    const stepDur = sim.getStepDuration();

    assert.ok(
      Math.abs(worldSpeed - expectedWorldSpeed) < 1e-6,
      `Level ${lv.playLevel}(src=${lv.sourceId}) worldSpeed=${worldSpeed} expected=${expectedWorldSpeed}`
    );
    assert.ok(
      Math.abs(stepDur * worldSpeed - cellLen) < 1e-6,
      `Level ${lv.playLevel} stepDur*worldSpeed=${stepDur * worldSpeed} must equal cellLen=${cellLen}`
    );

    // 校验物理紧密槽位步长：全关卡单步节奏一致紧凑 (<= 0.22s，对齐 0.16s 入库动作节奏)
    assert.ok(
      stepDur <= 0.22,
      `Level ${lv.playLevel} stepDur=${stepDur.toFixed(3)}s should stay tight <= 0.22s`
    );

    // 使用 ExtraCapacity (+2) 后，单格不变短或更短，物理传送带线速度保持恒定不变
    assert.equal(sim.useExtraCapacity(), true);
    const expandedCellLen = sim.getConveyorCellLength();
    const expandedWorldSpeed = sim.getConveyorWorldSpeed();
    const expandedStepDur = sim.getStepDuration();
    assert.ok(expandedCellLen <= cellLen + 1e-6);
    assert.ok(Math.abs(expandedWorldSpeed - expectedWorldSpeed) < 1e-6);
    assert.ok(Math.abs(expandedStepDur * expandedWorldSpeed - expandedCellLen) < 1e-6);
  }

  // 实测最短格关卡 (Lv 30, cellLen=3.0) 与最长格关卡 (src=81, cellLen≈11.15) 在 1.0 秒内实际驶过的世界距离一致 (~10.0 u)
  const measureDistanceInOneSec = (srcId: number): number => {
    const sim = new CarSortSimulation(getLevelBySourceId(srcId));
    for (const h of sim.holders) {
      h.lockedByCount = 9;
    }
    const stepDur = sim.getStepDuration();
    const dist0 = sim.getSlotDist(0);
    const sample0 = sim.spline.sampleAtDist(dist0);
    const uid = `speed_probe_${srcId}`;
    sim.checkPoints[1] = uid;
    sim.usedConveyorCapacity = 1;
    sim.conveyorVehicles.push({
      uid,
      colorId: 1,
      originHolderId: -1,
      state: 'cruising',
      cellIndex: 1,
      prevCellIndex: 0,
      stepFromDist: dist0,
      stepElapsed: 0,
      stepDuration: stepDur,
      isYielding: false,
      distOnPath: dist0,
      totalTraveled: 0,
      skipOriginDistLeft: 0,
      hasMovedFromOrigin: true,
      fromX: sample0.x,
      fromY: sample0.y,
      toX: sample0.x,
      toY: sample0.y,
      animElapsed: 0,
      animDelay: 0,
      animDuration: 0.16,
      targetHolderId: null,
      reservedSlot: false,
      x: sample0.x,
      y: sample0.y,
      angle: sample0.angle,
      scale: 1,
    });

    for (let f = 0; f < 60; f++) {
      sim.step(1 / 60);
    }
    return sim.conveyorVehicles[0].totalTraveled;
  };

  const distShortCell = measureDistanceInOneSec(30);
  const distLongCell = measureDistanceInOneSec(81);
  assert.ok(
    Math.abs(distShortCell - expectedWorldSpeed) < 0.35,
    `src=30 traveled ${distShortCell.toFixed(3)} in 1s, expected ~${expectedWorldSpeed}`
  );
  assert.ok(
    Math.abs(distLongCell - expectedWorldSpeed) < 0.35,
    `src=81 traveled ${distLongCell.toFixed(3)} in 1s, expected ~${expectedWorldSpeed}`
  );
  assert.ok(
    Math.abs(distShortCell - distLongCell) < 0.35,
    `Expected uniform traveled distance across levels: src=30(${distShortCell.toFixed(3)}) vs src=81(${distLongCell.toFixed(3)})`
  );

  // 实测不同关卡首蛋及连续后续蛋离开车位(exiting_holder)时的节奏均与入库速度 (0.16s) 对齐
  for (const lv of sampleLevels) {
    const sim = new CarSortSimulation(lv);
    const batchH = sim.holders.find(
      (h) => h.active && !sim.isHolderLocked(h) && sim.getFrontGroup(h).length >= 2
    );
    if (!batchH) continue;
    for (const other of sim.holders) {
      if (other.id !== batchH.id) other.lockedByCount = 9;
    }
    assert.equal(sim.dispatchHolder(batchH.id), true);

    const recordedExitDurs: number[] = [];
    const seenUids = new Set<string>();
    for (let f = 0; f < 120; f++) {
      for (const v of sim.conveyorVehicles) {
        if (v.state === 'exiting_holder' && !seenUids.has(v.uid)) {
          seenUids.add(v.uid);
          recordedExitDurs.push(v.animDuration);
          assert.ok(
            v.animDuration <= 0.16 + 1e-4,
            `Lv ${lv.playLevel} exit animDuration=${v.animDuration.toFixed(3)}s should match 0.16s enter pop`
          );
        }
      }
      if (recordedExitDurs.length >= 2) break;
      sim.step(1 / 60);
    }
    assert.ok(
      recordedExitDurs.length >= 2,
      `Lv ${lv.playLevel} expected at least 2 exiting eggs, got ${recordedExitDurs.length}`
    );
  }

  // 验证 4 连发同色蛋 (Lv 2) 在 0.90s 内全部快速涌出并顺畅滑上传送带
  const sim2Fast = new CarSortSimulation(getLevelData(2));
  const fourH = sim2Fast.holders.find((h) => sim2Fast.getFrontGroup(h).length >= 4)!;
  assert.ok(fourH);
  for (const other of sim2Fast.holders) {
    if (other.id !== fourH.id) other.lockedByCount = 9;
  }
  const batchLen = sim2Fast.getFrontGroup(fourH).length;
  assert.equal(sim2Fast.dispatchHolder(fourH.id), true);
  stepForSeconds(sim2Fast, 0.90);
  assert.equal(fourH.dispatchQueue.length, 0);
  assert.ok(
    sim2Fast.conveyorVehicles.filter((v) => v.originHolderId === fourH.id && v.state === 'cruising').length >= batchLen
  );
});

test('源车位完全清空后（如 aabbccdd 全部上传送带），最先绕回该空栏口的蛋及同色后续蛋应正常进入', () => {
  const lv = getLevelData(2);
  const sim = new CarSortSimulation(lv);
  sim.maxConveyorCapacity = Math.max(sim.maxConveyorCapacity, 12);

  const h0 = sim.holders[0];
  for (const other of sim.holders) {
    if (other.id !== h0.id) other.lockedByCount = 9;
  }

  // 构造 aabbccdd（底部为 a=1，靠近栏口为 d=4），4 次点击后全部 8 个蛋上传送带且 h0 完全清空
  const colors = [1, 1, 2, 2, 3, 3, 4, 4];
  h0.capacity = 8;
  h0.customColorId = null;
  h0.units = colors.map((colorId, idx) => ({
    uid: `egg_${idx}`,
    colorId,
    hidden: false,
  }));

  const dt = 1 / 60;
  let dispatchedBatches = 0;
  let observedEmptyOrigin = false;
  let sawImmediateReentryBeforeEmpty = false;

  for (let s = 0; s < 1200; s++) {
    if (dispatchedBatches < 4 && sim.canDispatchHolder(h0.id)) {
      assert.equal(sim.dispatchHolder(h0.id), true);
      dispatchedBatches += 1;
    }

    sim.step(dt);
    assertConveyorInvariants(sim, `AABBCCDD@step${s}`);

    if (dispatchedBatches === 4 && h0.units.length === 0 && h0.dispatchQueue.length === 0) {
      observedEmptyOrigin = true;
    }
    if (dispatchedBatches < 4 && h0.units.some((u) => u.colorId === 4) && !observedEmptyOrigin) {
      sawImmediateReentryBeforeEmpty = true;
    }

    if (observedEmptyOrigin && h0.units.length === 2 && sim.conveyorVehicles.every((v) => v.state !== 'entering_holder')) {
      break;
    }
  }

  assert.equal(dispatchedBatches, 4);
  assert.equal(observedEmptyOrigin, true, 'Origin holder should fully empty onto conveyor first');
  assert.equal(sawImmediateReentryBeforeEmpty, false, 'Eggs must not snap back immediately on exit');
  assert.equal(sim.status, 'playing');
  // d=4 最先出发，绕行一圈后应最先抵达空栏口并进入（2 个同色 4），其余 6 个异色蛋继续留在传送带上
  assert.equal(h0.units.length, 2);
  assert.deepEqual(
    h0.units.map((u) => u.colorId),
    [4, 4]
  );
  assert.equal(sim.conveyorVehicles.length, 6);
});
