import { END_GAME_OFFERS } from '../config/ads';
import {
  BINARY_FEEL_CONSTANTS,
  DEFAULT_TUNABLE_FEEL,
  type TunableFeelConfig,
} from '../config/feel';
import { SplinePath } from './splinePath';
import {
  HolderType,
  StateType,
  type ConveyorVehicle,
  type HolderRuntime,
  type RawLevelData,
  type SimulationEvent,
  type SimulationStatus,
  type UndoBatchRecord,
  type VehicleUnit,
} from './types';

export interface ShuffleAnimState {
  holderId: number;
  elapsed: number;
  totalDuration: number;
}

export class CarSortSimulation {
  readonly levelData: RawLevelData;
  readonly spline: SplinePath;
  readonly holders: HolderRuntime[] = [];
  readonly conveyorVehicles: ConveyorVehicle[] = [];
  readonly events: SimulationEvent[] = [];

  status: SimulationStatus = 'playing';
  maxConveyorCapacity: number;
  usedConveyorCapacity = 0;
  checkPoints: Array<string | null> = [];
  beltPhase = 0;
  isWarningActive = false;
  isFastGame = false;
  shuffleSelecting = false;
  shuffleAnim: ShuffleAnimState | null = null;
  endGameFailCount = 0;
  speedBoostRemainingSec = 0;

  private static readonly TARGET_SLOT_SPACING = 2.15;

  private uidCounter = 1;
  private fastGameTickCounter = 0;
  private stepClock = 0;
  private undoStack: UndoBatchRecord[] = [];
  private removeColorWaitTimer = 0;
  private pendingRemoveColorId: number | null = null;

  constructor(
    levelData: RawLevelData,
    public feel: TunableFeelConfig = { ...DEFAULT_TUNABLE_FEEL },
    initialSpeedBoostSec = 0
  ) {
    this.levelData = levelData;
    this.maxConveyorCapacity = levelData.capacity;
    this.speedBoostRemainingSec = Math.max(0, initialSpeedBoostSec);
    this.spline = new SplinePath(levelData.gridData, levelData.isCloseConveyor);
    const slotCount = Math.max(
      this.maxConveyorCapacity,
      Math.round(this.spline.totalLength / CarSortSimulation.TARGET_SLOT_SPACING)
    );
    this.checkPoints = new Array<string | null>(slotCount).fill(null);
    this.initHolders();
  }

  private initHolders(): void {
    this.levelData.holders.forEach((raw, idx) => {
      const holderType = (raw.holderType ?? 0) as HolderType;
      const isExtra = holderType === HolderType.ExtraHolder;
      const capacity = isExtra ? 4 : Math.max(1, raw.width * raw.height);

      let lockedByCount = 0;
      let lockedByColorId: number | null = null;
      let lockedByColorCount = 0;
      let customColorId: number | null = null;
      let padlockColorId: number | null = null;
      let padlockDurability = 0;
      let coveredDurability = 0;
      let conveyorBlockedDurability = 0;
      let conveyorColorBlockedId: number | null = null;
      let conveyorBlockChannel: { start: number; end: number; count: number } | null = null;
      let linkUnlockerId: number | null = null;
      let linkUnlockerColorId: number | null = null;
      const linkedLockedByIds: number[] = [];
      let tunnelLockedById: number | null = null;
      let tunnelUnlockerId: number | null = null;
      let rollingCoveredRows = 0;
      let secretCoveredId: number | null = null;
      let secretCoverTriggerId: number | null = null;
      let barrierColorId: number | null = null;
      let barrierStartRow = 0;
      let barrierCoveredRows = 0;

      for (const st of raw.states ?? []) {
        switch (st.type) {
          case StateType.LockedHolder:
            lockedByCount = Math.max(1, st.durability ?? 1);
            break;
          case StateType.ColorLockedHolder:
            lockedByColorId = st.colorType ?? null;
            lockedByColorCount = Math.max(1, st.durability ?? 1);
            break;
          case StateType.CustomColoredHolder:
            customColorId = st.colorType ?? null;
            break;
          case StateType.PadlockHolder:
            padlockColorId = st.colorType ?? null;
            padlockDurability = Math.max(1, st.durability ?? 1);
            break;
          case StateType.CoveredLockedHolder:
            coveredDurability = Math.max(1, st.durability ?? 1);
            break;
          case StateType.ConveyorBlockedHolder:
            conveyorBlockedDurability = Math.max(1, st.durability ?? 1);
            conveyorBlockChannel = st.channelInfo ?? null;
            break;
          case StateType.ConveyorColorBlockedHolder:
            conveyorColorBlockedId = st.colorType ?? null;
            conveyorBlockChannel = st.channelInfo ?? null;
            break;
          case StateType.LinkedUnlockerHolder:
            linkUnlockerId = st.linkId ?? null;
            linkUnlockerColorId = st.colorType ?? null;
            break;
          case StateType.LinkedLockedHolder:
            if (Array.isArray(st.unlockerIds)) {
              for (const uid of st.unlockerIds) linkedLockedByIds.push(uid);
            }
            break;
          case StateType.TunnelLockedHolder:
            tunnelLockedById = st.stateId ?? null;
            break;
          case StateType.TunnelUnlockerHolder:
            tunnelUnlockerId = st.stateId ?? null;
            break;
          case StateType.RollingParkCoverHolderState:
            rollingCoveredRows = Math.max(1, st.coveredRowCount ?? 2);
            break;
          case StateType.SecretParkCoveredHolderState:
            secretCoveredId = st.stateId ?? null;
            break;
          case StateType.SecretParkCoverHolderState:
            secretCoverTriggerId = st.stateId ?? null;
            break;
          case StateType.BarrierCoverHolderState:
            barrierColorId = st.colorType ?? null;
            barrierStartRow = Math.max(0, st.startRowIndex ?? 0);
            barrierCoveredRows = Math.max(1, st.coveredRowCount ?? 2);
            break;
          default:
            break;
        }
      }

      const rawUnits = raw.gameUnits ?? [];
      const units: VehicleUnit[] = rawUnits.map((u) => {
        const states = u.states ?? [];
        let hidden = false;
        let keyColorId: number | null = null;
        let frozenDurability = 0;
        let screwed = false;
        let wrappedColorId: number | null = null;
        let stickyDir: number | null = null;
        let isClearable = false;
        let hammerColorId: number | null = null;
        let stoneColorId: number | null = null;
        let swapColorId: number | null = null;
        let isMystery = false;
        let carrierChildColors: number[] | null = null;
        let rollingCovered = false;
        let barrierCovered = false;

        for (const st of states) {
          switch (st.type) {
            case StateType.HiddenUnit:
              hidden = true;
              break;
            case StateType.KeyHolderUnit:
              keyColorId = st.colorType ?? u.color;
              break;
            case StateType.FrozenUnit:
              frozenDurability = Math.max(1, st.durability ?? 1);
              break;
            case StateType.ScrewedUnit:
              screwed = true;
              break;
            case StateType.SurpriseUnit:
              wrappedColorId = st.wrappedColor ?? u.color;
              break;
            case StateType.StickyUnit:
              stickyDir = st.direction ?? 1;
              break;
            case StateType.ClearableUnits:
              isClearable = true;
              break;
            case StateType.ColoredHammer:
              hammerColorId = st.colorType ?? u.color;
              break;
            case StateType.ColoredStone:
              stoneColorId = st.colorType ?? u.color;
              break;
            case StateType.ColorSwapUnit:
              swapColorId = st.colorType ?? u.color;
              break;
            case StateType.MysteryUnit:
              isMystery = true;
              break;
            case StateType.CarrierUnit:
              carrierChildColors = st.childColors ? [...st.childColors] : [u.color];
              break;
            case StateType.RollingParkCoveredUnitState:
              rollingCovered = true;
              break;
            case StateType.BarrierCoveredUnitState:
              barrierCovered = true;
              break;
            default:
              break;
          }
        }

        return {
          uid: `U_${this.levelData.playLevel}_${this.uidCounter++}`,
          colorId: u.color,
          hidden,
          keyColorId,
          frozenDurability,
          screwed,
          wrappedColorId,
          stickyDir,
          isClearable,
          hammerColorId,
          stoneColorId,
          swapColorId,
          isMystery,
          carrierChildColors,
          rollingCovered,
          barrierCovered,
        };
      });

      const proj = this.spline.projectHolderAttachment(
        raw.x,
        raw.y,
        raw.directionValue
      );

      this.holders.push({
        id: idx,
        x: raw.x,
        y: raw.y,
        width: raw.width,
        height: raw.height,
        direction: raw.direction,
        directionValue: raw.directionValue,
        holderType,
        slot: raw.slot ?? 0,
        capacity,
        units,
        active: !isExtra,
        lockedByCount,
        lockedByColorId,
        lockedByColorCount,
        customColorId,
        padlockColorId,
        padlockDurability,
        coveredDurability,
        conveyorBlockedDurability,
        conveyorColorBlockedId,
        conveyorBlockChannel,
        linkUnlockerId,
        linkUnlockerColorId,
        linkedLockedByIds,
        tunnelLockedById,
        tunnelUnlockerId,
        rollingCoveredRows,
        secretCoveredId,
        secretCoverTriggerId,
        barrierColorId,
        barrierStartRow,
        barrierCoveredRows,
        showcaseTag: raw.showcaseTag,
        attachDist: proj.attachDist,
        splineOutGridIndex: this.computeHolderSplineCell(proj.attachDist),
        attachPoint: proj.attachPoint,
        rayDist: proj.rayDist,
        dispatchQueue: [],
        dispatchTimer: 0,
        bounceTimer: 0,
        shiftTimer: 0,
        expandTimer: 0,
        rejectShakeTimer: 0,
        completed: false,
        matchedTimes: 0,
      });
    });

    // 确保初始队首不出现意外的隐藏态（安全兜底）
    for (const h of this.holders) {
      this.revealFrontPairIfNeeded(h);
    }
  }

  consumeEvents(): SimulationEvent[] {
    if (this.events.length === 0) return [];
    const copy = [...this.events];
    this.events.length = 0;
    return copy;
  }

  isHolderLocked(h: HolderRuntime): boolean {
    return (
      h.lockedByCount > 0 ||
      h.lockedByColorCount > 0 ||
      h.padlockDurability > 0 ||
      h.coveredDurability > 0 ||
      h.conveyorBlockedDurability > 0 ||
      h.conveyorColorBlockedId !== null ||
      h.linkedLockedByIds.length > 0 ||
      h.tunnelLockedById !== null ||
      h.secretCoveredId !== null
    );
  }

  getHolderUsedSlots(h: HolderRuntime): number {
    const incoming = this.conveyorVehicles.filter(
      (v) => v.state === 'entering_holder' && v.targetHolderId === h.id && v.reservedSlot
    ).length;
    return h.units.length + incoming;
  }

  private isUnitBlockedFromDispatch(u: VehicleUnit): boolean {
    return (
      u.hidden ||
      Boolean(u.isMystery) ||
      (u.frozenDurability ?? 0) > 0 ||
      Boolean(u.screwed) ||
      u.stoneColorId !== null && u.stoneColorId !== undefined ||
      Boolean(u.rollingCovered) ||
      Boolean(u.barrierCovered)
    );
  }

  /**
   * 队首连续同色未阻塞车辆（数组从前到后依次离场；Tunnel / OpenTunnel 每次限发 1 排）
   */
  getFrontGroup(h: HolderRuntime): VehicleUnit[] {
    if (!h.active || h.completed || this.isHolderLocked(h) || h.units.length === 0) return [];
    const front = h.units[h.units.length - 1];
    if (this.isUnitBlockedFromDispatch(front)) return [];

    const isTunnelOut =
      h.holderType === HolderType.Tunnel || h.holderType === HolderType.OpenTunnel;
    const maxCount = isTunnelOut ? Math.max(1, h.width) : h.units.length;
    const group: VehicleUnit[] = [];
    for (let i = h.units.length - 1; i >= 0 && group.length < maxCount; i--) {
      const u = h.units[i];
      if (this.isUnitBlockedFromDispatch(u)) break;
      if (u.colorId !== front.colorId) {
        // 粘连双蛋：若当前最前端与相邻格黏连，且对方也未上锁阻塞，则绑定顺带发车
        const prev = group[group.length - 1];
        if (
          group.length === 1 &&
          (prev?.stickyDir !== null && prev?.stickyDir !== undefined ||
            u.stickyDir !== null && u.stickyDir !== undefined)
        ) {
          group.push(u);
          break;
        }
        break;
      }
      group.push(u);
    }
    return group;
  }

  /**
   * 计算车位在世界坐标系中的贴边正交矩形：
   * 前端出口紧贴轨道边缘（距中心线 ROAD_HALF_WIDTH），常规车位向后延伸至接近锚点，
   * ExtraHolder 随容量 4->6->8 从轨道边缘向后展开。
   */
  getHolderWorldBox(h: HolderRuntime): {
    centerX: number;
    centerY: number;
    length: number;
    width: number;
    frontX: number;
    frontY: number;
    backX: number;
    backY: number;
    dirX: number;
    dirY: number;
  } {
    const dir = SplinePath.directionVector(h.directionValue);
    const ROAD_HALF_WIDTH = 1.45;
    const CONNECT_GAP = 0.25;
    const fullLength = Math.min(
      11.5,
      Math.max(4.6, (h.rayDist - ROAD_HALF_WIDTH - CONNECT_GAP) * 1.34)
    );
    const cols = Math.max(1, h.width);
    const rows = Math.max(1, Math.ceil(h.capacity / cols));
    const widthWorld = cols * 2.38;

    let lengthWorld = fullLength;
    if (h.holderType === HolderType.ExtraHolder) {
      // ExtraHolder 初始(2x2/4格)从轨道边向后占一半，扩容至6/8格时再向后伸展
      const ratio = !h.active ? 0.45 : Math.min(1, rows / 4);
      lengthWorld = fullLength * ratio;
    }

    const frontX = h.attachPoint.x - dir.dx * (ROAD_HALF_WIDTH + CONNECT_GAP);
    const frontY = h.attachPoint.y - dir.dy * (ROAD_HALF_WIDTH + CONNECT_GAP);
    const backX = frontX - dir.dx * lengthWorld;
    const backY = frontY - dir.dy * lengthWorld;

    return {
      centerX: (frontX + backX) / 2,
      centerY: (frontY + backY) / 2,
      length: lengthWorld,
      width: widthWorld,
      frontX,
      frontY,
      backX,
      backY,
      dirX: dir.dx,
      dirY: dir.dy,
    };
  }

  /**
   * 车辆槽位在车位本地世界坐标（索引 0 在最内侧，capacity-1 在最靠轨道前排）
   */
  getSlotWorldPos(h: HolderRuntime, slotIndex: number): { x: number; y: number } {
    const box = this.getHolderWorldBox(h);
    const right = { dx: box.dirY, dy: -box.dirX };
    const cols = Math.max(1, h.width);
    const rows = Math.max(1, Math.ceil(h.capacity / cols));
    const col = slotIndex % cols;
    const rowFromBack = Math.floor(slotIndex / cols);

    const rowStep = (box.length * 0.9) / Math.max(1, rows);
    const maxColStep = (box.width * 0.86) / Math.max(1, cols);
    const colStep = Math.min(maxColStep, rowStep * 1.04);
    const colOffset = (col - (cols - 1) / 2) * colStep;
    const rowOffset = (rowFromBack - (rows - 1) / 2) * rowStep;

    return {
      x: box.centerX + right.dx * colOffset + box.dirX * rowOffset,
      y: box.centerY + right.dy * colOffset + box.dirY * rowOffset,
    };
  }

  /**
   * 获取车位内当前所有仍停放在槽位中的可见车辆（含已点击排队、正等待入口空位的待发车辆）
   */
  getVisibleHolderUnits(h: HolderRuntime): Array<{
    unit: VehicleUnit;
    slotIndex: number;
    waitingToExit: boolean;
    isNextToExit: boolean;
  }> {
    const out: Array<{
      unit: VehicleUnit;
      slotIndex: number;
      waitingToExit: boolean;
      isNextToExit: boolean;
    }> = [];
    for (let i = 0; i < h.units.length; i++) {
      out.push({
        unit: h.units[i],
        slotIndex: i,
        waitingToExit: false,
        isNextToExit: false,
      });
    }
    const qLen = h.dispatchQueue.length;
    for (let k = qLen - 1; k >= 0; k--) {
      out.push({
        unit: h.dispatchQueue[k],
        slotIndex: h.units.length + (qLen - 1 - k),
        waitingToExit: true,
        isNextToExit: k === 0,
      });
    }
    return out;
  }

  private revealFrontPairIfNeeded(h: HolderRuntime): string[] {
    const revealed: string[] = [];
    if (h.units.length === 0) return revealed;
    const cols = Math.max(1, h.width);
    const frontIdx = h.units.length - 1;
    // 如果队首是隐藏车，或者同排成对的隐藏车同时到达前排，则一起揭晓
    const rowStart = Math.floor(frontIdx / cols) * cols;
    for (let i = frontIdx; i >= rowStart; i--) {
      if (h.units[i].hidden || h.units[i].isMystery) {
        h.units[i].hidden = false;
        h.units[i].isMystery = false;
        revealed.push(h.units[i].uid);
      }
    }
    if (h.rollingCoveredRows > 0) {
      const frontUnit = h.units[frontIdx];
      if (frontUnit?.rollingCovered) {
        for (let i = frontIdx; i >= rowStart; i--) {
          h.units[i].rollingCovered = false;
        }
        h.rollingCoveredRows = Math.max(0, h.rollingCoveredRows - 1);
      }
    }
    if (revealed.length > 0) {
      const pos = this.getSlotWorldPos(h, frontIdx);
      this.events.push({ type: 'reveal', x: pos.x, y: pos.y, holderId: h.id });
    }
    return revealed;
  }

  getConveyorSlotCount(): number {
    return Math.max(1, this.checkPoints.length);
  }

  getConveyorCellLength(): number {
    return this.spline.totalLength / this.getConveyorSlotCount();
  }

  getConveyorWorldSpeed(): number {
    return this.getCurrentSpeedStepsPerSec();
  }

  getCurrentCellsPerSec(): number {
    return this.getConveyorWorldSpeed() / Math.max(0.25, this.getConveyorCellLength());
  }

  getStepDuration(): number {
    return 1 / Math.max(0.1, this.getCurrentCellsPerSec());
  }

  getSlotDist(cellIndex: number): number {
    return this.spline.wrapDist(cellIndex * this.getConveyorCellLength());
  }

  private computeHolderSplineCell(attachDist: number): number {
    const slots = this.getConveyorSlotCount();
    const cellLen = this.getConveyorCellLength();
    const raw = Math.round(attachDist / Math.max(1e-4, cellLen));
    return ((raw % slots) + slots) % slots;
  }

  private getBlockedDoorwayCells(): Set<number> {
    const blocked = new Set<number>();
    // 满路防死锁：当道路 100% 满载时解除门口阻断让整环继续流动以寻找消色/归位或触发失败
    if (this.usedConveyorCapacity >= this.maxConveyorCapacity) {
      return blocked;
    }
    for (const h of this.holders) {
      if (h.dispatchQueue.length > 0) {
        blocked.add(h.splineOutGridIndex);
      }
    }
    return blocked;
  }

  getTotalQueuedDispatchCount(): number {
    let total = 0;
    for (const h of this.holders) {
      total += h.dispatchQueue.length;
    }
    return total;
  }

  getReservedRoadCapacity(): number {
    return this.usedConveyorCapacity + this.getTotalQueuedDispatchCount();
  }

  private releaseVehicleCheckPoint(car: ConveyorVehicle): void {
    if (car.cellIndex >= 0) {
      if (car.cellIndex < this.checkPoints.length && this.checkPoints[car.cellIndex] === car.uid) {
        this.checkPoints[car.cellIndex] = null;
      }
      car.cellIndex = -1;
      this.usedConveyorCapacity = Math.max(0, this.usedConveyorCapacity - 1);
    }
  }

  private static lerpAngle(a: number, b: number, t: number): number {
    let diff = (b - a) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff <= -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  /**
   * 仅检查车位对应的固定门口网格 splineOutGridIndex：
   * 若门口此时有车则暂返 -1（上游后续车将被阻塞礼让，待门口这辆车一驶过立刻插队切入）。
   */
  private findNearestDispatchCell(attachDist: number): number {
    const doorwaySlot = this.computeHolderSplineCell(attachDist);
    if (doorwaySlot < 0 || doorwaySlot >= this.checkPoints.length) return -1;
    if (this.checkPoints[doorwaySlot] !== null) {
      return -1;
    }
    return doorwaySlot;
  }

  private expandConveyorCapacity(delta: number): void {
    if (delta <= 0) return;

    this.maxConveyorCapacity += delta;
    if (this.maxConveyorCapacity <= this.checkPoints.length) {
      return;
    }

    const activeRoadCars = this.conveyorVehicles
      .filter((v) => v.state === 'cruising' || v.state === 'exiting_holder')
      .sort((a, b) => a.distOnPath - b.distOnPath);

    const slots = this.maxConveyorCapacity;
    this.checkPoints = new Array<string | null>(slots).fill(null);
    const newCellLen = this.getConveyorCellLength();

    for (const h of this.holders) {
      h.splineOutGridIndex = this.computeHolderSplineCell(h.attachDist);
    }

    const stepDur = this.getStepDuration();
    for (const car of activeRoadCars) {
      const raw = Math.round(car.distOnPath / Math.max(1e-4, newCellLen));
      const baseCell = ((raw % slots) + slots) % slots;

      let chosen = -1;
      for (let offset = 0; offset < slots; offset++) {
        const candidates =
          offset === 0 ? [baseCell] : [(baseCell + offset) % slots, (baseCell - offset + slots * 2) % slots];
        for (const cand of candidates) {
          if (this.checkPoints[cand] === null) {
            chosen = cand;
            break;
          }
        }
        if (chosen >= 0) break;
      }

      if (chosen >= 0) {
        this.checkPoints[chosen] = car.uid;
        car.cellIndex = chosen;
        car.prevCellIndex = chosen;
        car.stepFromDist = this.getSlotDist(chosen);
        car.distOnPath = car.stepFromDist;
        car.stepElapsed = stepDur;
        car.stepDuration = stepDur;
        car.isYielding = false;
        const sample = this.spline.sampleAtDist(car.distOnPath);
        if (car.state === 'cruising') {
          car.x = sample.x;
          car.y = sample.y;
          car.angle = sample.angle;
          car.scale = sample.portalScale;
        } else {
          car.toX = sample.x;
          car.toY = sample.y;
        }
      }
    }
  }

  private rejectHolderClick(h: HolderRuntime): void {
    h.rejectShakeTimer = 0.28;
    const box = this.getHolderWorldBox(h);
    this.events.push({
      type: 'reject',
      x: box.centerX,
      y: box.centerY,
      holderId: h.id,
    });
  }

  canDispatchHolder(holderId: number): boolean {
    if (this.status !== 'playing') return false;
    const h = this.holders[holderId];
    if (!h || !h.active || h.completed || this.isHolderLocked(h)) return false;
    if (h.dispatchQueue.length > 0 || h.units.length === 0) return false;
    if (
      this.conveyorVehicles.some(
        (v) =>
          (v.state === 'entering_holder' || v.state === 'undoing') &&
          v.targetHolderId === h.id
      )
    ) {
      return false;
    }
    const group = this.getFrontGroup(h);
    if (group.length === 0) return false;
    return (
      this.usedConveyorCapacity < this.maxConveyorCapacity &&
      this.getReservedRoadCapacity() < this.maxConveyorCapacity
    );
  }

  dispatchHolder(holderId: number): boolean {
    if (this.shuffleSelecting) {
      return this.applyShuffleOnHolder(holderId);
    }
    const h = this.holders[holderId];
    if (!this.canDispatchHolder(holderId)) {
      if (h && h.active && !h.completed && h.units.length > 0 && this.status === 'playing') {
        this.rejectHolderClick(h);
      }
      return false;
    }
    const group = this.getFrontGroup(h);
    if (group.length === 0) return false;

    // 整组入队，未发射的后续车辆保留在原槽位可见（惊喜礼盒解包 + 母舰展开子蛋）
    const sentUnits: VehicleUnit[] = [];
    for (let i = 0; i < group.length; i++) {
      const u = h.units.pop()!;
      if (u.wrappedColorId !== null && u.wrappedColorId !== undefined) {
        u.wrappedColorId = null;
      }
      if (u.carrierChildColors && u.carrierChildColors.length > 0) {
        for (const childCid of u.carrierChildColors) {
          sentUnits.push({
            uid: `U_${this.levelData.playLevel}_${this.uidCounter++}`,
            colorId: childCid,
            hidden: false,
          });
        }
      } else {
        sentUnits.push(u);
      }
    }

    const revealedIds = this.revealFrontPairIfNeeded(h);
    h.dispatchQueue.push(...sentUnits);
    h.dispatchTimer = 0;
    h.bounceTimer = BINARY_FEEL_CONSTANTS.BOUNCE_DURATION;
    if (h.units.length > 0) {
      h.shiftTimer = BINARY_FEEL_CONSTANTS.READY_SHIFT_DURATION;
    }

    this.applyDispatchMechanics(sentUnits, h);

    this.undoStack.push({
      fromHolderId: h.id,
      unitIds: sentUnits.map((u) => u.uid),
      revealedUnitIds: revealedIds,
    });
    if (this.undoStack.length > 15) {
      this.undoStack.shift();
    }

    const launched = this.trySpawnFromDispatchQueue(h);
    // 若门口此刻被占用，保持队列等待；一旦门口车走掉或腾出即在首帧立刻切入插队
    h.dispatchTimer = launched ? 0 : this.feel.dispatchStaggerSec;
    return true;
  }

  private trySpawnFromDispatchQueue(
    h: HolderRuntime,
    currentStepDuration?: number,
    initialElapsed = 0
  ): boolean {
    if (h.dispatchQueue.length === 0) return false;
    if (this.usedConveyorCapacity >= this.maxConveyorCapacity) return false;
    const slotIdx = h.splineOutGridIndex;
    if (slotIdx < 0 || slotIdx >= this.checkPoints.length || this.checkPoints[slotIdx] !== null) {
      return false;
    }

    const unit = h.dispatchQueue.shift()!;
    this.checkPoints[slotIdx] = unit.uid;
    this.usedConveyorCapacity += 1;

    const cellLen = this.getConveyorCellLength();
    const frontSlotIdx = h.units.length + h.dispatchQueue.length;
    const startPos = this.getSlotWorldPos(h, frontSlotIdx);
    const slotDist = this.getSlotDist(slotIdx);
    const roadSample = this.spline.sampleAtDist(slotDist);
    const stepDur = currentStepDuration ?? this.getStepDuration();
    const worldSpeed = this.getConveyorWorldSpeed();
    const mult = Math.max(0.5, worldSpeed / Math.max(1, this.feel.baseStepsPerSecond));
    const uniformExitDur = Math.max(0.055, Math.min(0.16, 0.16 / mult));

    // 若前一辆车正从该门口网格滑向下游，将入轨着陆时刻对齐其剩余步进时间；
    // 同时通过 animDelay + uniformExitDur 确保任意关卡蛋仔离位线速度均严格统一为原版恒定速率
    const leavingCar = this.conveyorVehicles.find(
      (v) =>
        v.state === 'cruising' &&
        !v.isYielding &&
        v.prevCellIndex === slotIdx &&
        v.stepElapsed < v.stepDuration
    );

    let animDuration: number;
    let animDelay = 0;

    if (leavingCar) {
      let remainingStep: number;
      if (
        initialElapsed > 0 ||
        (Math.abs(leavingCar.stepDuration - stepDur) < 0.02 &&
          Math.abs(leavingCar.stepElapsed - initialElapsed) < 0.02)
      ) {
        remainingStep = Math.max(0.05, stepDur - Math.min(stepDur * 0.9, Math.max(0, leavingCar.stepElapsed)));
      } else {
        remainingStep = Math.max(0.05, leavingCar.stepDuration - leavingCar.stepElapsed);
      }
      animDuration = Math.min(uniformExitDur, remainingStep);
      animDelay = Math.max(0, remainingStep - animDuration);
    } else {
      const hasCruising = this.conveyorVehicles.some((v) => v.state === 'cruising');
      if (!hasCruising) {
        animDuration = Math.min(uniformExitDur, stepDur);
        animDelay = 0;
        this.stepClock = Math.max(0, stepDur - animDuration);
      } else {
        const rem = Math.max(0, stepDur - this.stepClock);
        const targetArrival = rem >= uniformExitDur * 0.55 ? rem : rem + stepDur;
        animDuration = Math.min(uniformExitDur, targetArrival);
        animDelay = Math.max(0, targetArrival - animDuration);
      }
    }

    const skipOriginDistLeft = Math.max(1.2, cellLen * 0.55);

    if (h.units.length + h.dispatchQueue.length > 0) {
      h.shiftTimer = BINARY_FEEL_CONSTANTS.READY_SHIFT_DURATION;
    }

    const holderDir = SplinePath.directionVector(h.directionValue);
    const holderDirAngle = Math.atan2(holderDir.dy, holderDir.dx);
    const mergeAngle = Math.atan2(roadSample.y - startPos.y, roadSample.x - startPos.x);

    this.conveyorVehicles.push({
      uid: unit.uid,
      colorId: unit.colorId,
      originHolderId: h.id,
      state: 'exiting_holder',
      cellIndex: slotIdx,
      prevCellIndex: slotIdx,
      stepFromDist: slotDist,
      stepElapsed: animDuration,
      stepDuration: animDuration,
      isYielding: false,
      distOnPath: slotDist,
      totalTraveled: 0,
      skipOriginDistLeft,
      hasMovedFromOrigin: false,
      fromX: startPos.x,
      fromY: startPos.y,
      toX: roadSample.x,
      toY: roadSample.y,
      animElapsed: 0,
      animDelay,
      animDuration,
      targetHolderId: null,
      reservedSlot: false,
      x: startPos.x,
      y: startPos.y,
      angle: animDelay > 0 ? holderDirAngle : mergeAngle,
      scale: 1,
    });

    h.dispatchTimer = 0;
    this.events.push({
      type: 'dispatch',
      x: startPos.x,
      y: startPos.y,
      colorId: unit.colorId,
      holderId: h.id,
    });
    return true;
  }

  private getCurrentSpeedStepsPerSec(): number {
    let mult = 1;
    if (this.speedBoostRemainingSec > 0) {
      mult *= this.feel.speedUpMultiplier;
    }
    if (this.isFastGame) {
      mult *= this.feel.fastGameMultiplier;
    }
    return this.feel.baseStepsPerSecond * mult;
  }

  /**
   * 按原版 TransferPriorityOrder 评估车位 h 对 colorId 的 4 档接收优先级：
   * 0 = 不可接收
   * 1 = 普通空车位
   * 2 = 混色车位但队首同色 / 已预留同色入库的空车位
   * 2.5 = SingleUnitID 纯同色车位（全列均可见且同色）
   * 3 = CustomColoredHolder 限定专属位
   */
  private applyDispatchMechanics(sentUnits: VehicleUnit[], sourceHolder: HolderRuntime): void {
    // 1. 钥匙开挂锁 / 彩色锤碎石 / 炫彩变色翻转
    for (const u of sentUnits) {
      if (u.keyColorId !== null && u.keyColorId !== undefined) {
        for (const h of this.holders) {
          if (h.padlockDurability > 0 && (h.padlockColorId === null || h.padlockColorId === u.keyColorId)) {
            h.padlockDurability = Math.max(0, h.padlockDurability - 1);
            if (!this.isHolderLocked(h)) {
              h.bounceTimer = BINARY_FEEL_CONSTANTS.BOUNCE_DURATION;
              const box = this.getHolderWorldBox(h);
              this.events.push({ type: 'unlock_holder', x: box.centerX, y: box.centerY, holderId: h.id });
            }
          }
        }
      }

      if (u.hammerColorId !== null && u.hammerColorId !== undefined) {
        for (const h of this.holders) {
          for (const unit of h.units) {
            if (unit.stoneColorId === u.hammerColorId) {
              unit.stoneColorId = null;
            }
          }
        }
      }
    }

    // 2. 场上变色蛋 (ColorSwapUnit) 每次发车后切换成对色彩
    for (const h of this.holders) {
      for (const unit of h.units) {
        if (unit.swapColorId !== null && unit.swapColorId !== undefined) {
          const prev = unit.colorId;
          unit.colorId = unit.swapColorId;
          unit.swapColorId = prev;
        }
      }
    }

    // 3. 若解锁源车位已腾空，触发联动锁 / 隧道锁 / 秘密顶盖解锁
    if (sourceHolder.units.length === 0) {
      this.triggerSourceEmptiedUnlockers(sourceHolder);
    }
  }

  private triggerSourceEmptiedUnlockers(sourceHolder: HolderRuntime): void {
    const emitUnlock = (target: HolderRuntime) => {
      target.bounceTimer = BINARY_FEEL_CONSTANTS.BOUNCE_DURATION;
      const box = this.getHolderWorldBox(target);
      this.events.push({ type: 'unlock_holder', x: box.centerX, y: box.centerY, holderId: target.id });
    };

    if (sourceHolder.linkUnlockerId !== null) {
      const lid = sourceHolder.linkUnlockerId;
      for (const h of this.holders) {
        const idx = h.linkedLockedByIds.indexOf(lid);
        if (idx >= 0) {
          h.linkedLockedByIds.splice(idx, 1);
          if (!this.isHolderLocked(h)) emitUnlock(h);
        }
      }
    }

    if (sourceHolder.tunnelUnlockerId !== null) {
      const tid = sourceHolder.tunnelUnlockerId;
      for (const h of this.holders) {
        if (h.tunnelLockedById === tid) {
          h.tunnelLockedById = null;
          if (!this.isHolderLocked(h)) emitUnlock(h);
        }
      }
    }

    if (sourceHolder.secretCoverTriggerId !== null) {
      const sid = sourceHolder.secretCoverTriggerId;
      for (const h of this.holders) {
        if (h.secretCoveredId === sid) {
          h.secretCoveredId = null;
          if (!this.isHolderLocked(h)) emitUnlock(h);
        }
      }
    }
  }

  private getAcceptPriority(h: HolderRuntime, colorId: number): number {
    if (!h.active || h.completed || this.isHolderLocked(h)) return 0;
    if (h.holderType === HolderType.Tunnel || h.holderType === HolderType.OpenTunnel) return 0;
    if (h.dispatchQueue.length > 0) return 0;
    if (this.getHolderUsedSlots(h) >= h.capacity) return 0;

    const incoming = this.conveyorVehicles.find(
      (v) => v.state === 'entering_holder' && v.targetHolderId === h.id && v.reservedSlot
    );
    if (incoming && incoming.colorId !== colorId) return 0;

    if (h.customColorId !== null) {
      if (h.customColorId !== colorId) return 0;
      if (h.units.length > 0) {
        const front = h.units[h.units.length - 1];
        if (front.hidden || front.colorId !== colorId) return 0;
      }
      return 3;
    }

    if (h.units.length === 0) {
      return incoming ? 2 : 1;
    }

    const front = h.units[h.units.length - 1];
    if (front.hidden || front.colorId !== colorId) return 0;

    const isSingleUnitId = h.units.every(
      (u) => !u.hidden && !u.isMystery && u.colorId === colorId
    );
    return isSingleUnitId ? 2.5 : 2;
  }

  private getEffectiveAcceptPriorityForCar(car: ConveyorVehicle, h: HolderRuntime): number {
    const prio = this.getAcceptPriority(h, car.colorId);
    if (prio <= 0) return 0;
    if (h.id === car.originHolderId) {
      if (!car.hasMovedFromOrigin || car.skipOriginDistLeft > 0) return 0;
    }
    return prio;
  }

  private pickTargetHolderOnPass(
    car: ConveyorVehicle,
    prevDist: number,
    nextDist: number
  ): HolderRuntime | null {
    let bestHere: HolderRuntime | null = null;
    let bestHerePriority = 0;

    for (const h of this.holders) {
      const matchedCell =
        h.splineOutGridIndex === car.cellIndex ||
        this.didPassDist(prevDist, nextDist, h.attachDist);
      if (!matchedCell) continue;
      const prio = this.getEffectiveAcceptPriorityForCar(car, h);
      if (prio > bestHerePriority) {
        bestHerePriority = prio;
        bestHere = h;
      }
    }

    if (!bestHere) return null;

    // 遵循原版 HasHolderWithHigherPriority：场上仍有更高优先级可接收车位时，不在当前低优车位提前入库
    const hasHigherElsewhere = this.holders.some(
      (other) =>
        other.id !== bestHere!.id &&
        this.getEffectiveAcceptPriorityForCar(car, other) > bestHerePriority
    );
    if (hasHigherElsewhere) {
      return null;
    }

    return bestHere;
  }

  private didPassDist(prevDist: number, nextDist: number, targetDist: number): boolean {
    const len = this.spline.totalLength;
    const p = this.spline.wrapDist(prevDist);
    const n = this.spline.wrapDist(nextDist);
    const t = this.spline.wrapDist(targetDist);
    if (p <= n) {
      return t >= p - 0.001 && t <= n + 0.001;
    }
    // 跨过样条终点回绕
    return t >= p - 0.001 || t <= n + 0.001;
  }

  private finalizeExitingCarArrival(car: ConveyorVehicle, stepDur: number): void {
    const slotDist = this.getSlotDist(car.cellIndex);
    const sample = this.spline.sampleAtDist(slotDist);
    car.state = 'cruising';
    car.prevCellIndex = car.cellIndex;
    car.stepFromDist = slotDist;
    car.distOnPath = slotDist;
    car.stepElapsed = stepDur;
    car.stepDuration = stepDur;
    car.isYielding = false;
    car.x = sample.x;
    car.y = sample.y;
    car.angle = sample.angle;
    car.scale = sample.portalScale;

    // 若对面异源车位恰共享同一门口网格且可接收，立即吸入
    const origin = this.holders[car.originHolderId];
    if (origin) {
      const immediateTarget = this.pickTargetHolderOnPass(
        car,
        this.spline.wrapDist(slotDist - 0.05),
        slotDist
      );
      if (immediateTarget) {
        this.beginEnterHolder(car, immediateTarget);
      }
    }
  }

  /**
   * 固定离散网格传送带步进一格（还原原版 CheckPointStatus.Blocked + SplineStepMotion）：
   * 正在待发车位的 doorway 网格被标记为 Blocked，门口已有车继续驶离，上游来车自动刹车礼让，
   * 腾出 doorway 网格后立即由待发车位插队占入，待整组插完再统一解除阻塞。
   */
  private advanceConveyorOneStep(stepDuration: number, initialElapsed = 0): void {
    // 若有离位蛋已接近着陆点（1ms 浮点误差），在本拍步进前顺滑完成入轨，杜绝等待整拍导致卡顿
    for (let i = 0; i < this.conveyorVehicles.length; i++) {
      const v = this.conveyorVehicles[i];
      if (v.state === 'exiting_holder' && v.animElapsed >= v.animDuration - 0.025) {
        this.finalizeExitingCarArrival(v, stepDuration);
      }
    }

    const slots = this.getConveyorSlotCount();
    const cellLen = this.getConveyorCellLength();
    const carByCell = new Map<number, ConveyorVehicle>();
    const exitingCells = new Set<number>();

    for (const v of this.conveyorVehicles) {
      if (v.cellIndex < 0) continue;
      if (v.state === 'cruising') {
        carByCell.set(v.cellIndex, v);
      } else if (v.state === 'exiting_holder') {
        exitingCells.add(v.cellIndex);
      }
    }

    const blockedCells = this.getBlockedDoorwayCells();
    const canAdvance = new Array<boolean>(slots).fill(false);

    if (carByCell.size === slots && blockedCells.size === 0 && exitingCells.size === 0) {
      // 整环 100% 满载且无待插队阻塞时整体同步旋转前进
      canAdvance.fill(true);
    } else {
      let changed = true;
      for (let pass = 0; pass < slots && changed; pass++) {
        changed = false;
        for (const [c] of carByCell) {
          if (canAdvance[c]) continue;
          const next = (c + 1) % slots;
          if (blockedCells.has(next) || exitingCells.has(next)) continue;
          if (!carByCell.has(next) || canAdvance[next]) {
            canAdvance[c] = true;
            changed = true;
          }
        }
      }
    }

    const advancing: ConveyorVehicle[] = [];
    for (const [, car] of carByCell) {
      if (canAdvance[car.cellIndex]) {
        advancing.push(car);
        if (this.checkPoints[car.cellIndex] === car.uid) {
          this.checkPoints[car.cellIndex] = null;
        }
      } else {
        car.prevCellIndex = car.cellIndex;
        car.stepFromDist = this.getSlotDist(car.cellIndex);
        car.distOnPath = car.stepFromDist;
        car.stepElapsed = stepDuration;
        car.stepDuration = stepDuration;
        car.isYielding = true;
        const sample = this.spline.sampleAtDist(car.distOnPath);
        car.x = sample.x;
        car.y = sample.y;
        car.angle = sample.angle;
        car.scale = sample.portalScale;
      }
    }

    const clampedElapsed = Math.min(stepDuration, Math.max(0, initialElapsed));
    const u0 = clampedElapsed / Math.max(0.001, stepDuration);
    for (const car of advancing) {
      const oldCell = car.cellIndex;
      const newCell = (oldCell + 1) % slots;
      car.prevCellIndex = oldCell;
      car.cellIndex = newCell;
      this.checkPoints[newCell] = car.uid;
      car.stepFromDist = this.getSlotDist(oldCell);
      car.distOnPath = this.spline.wrapDist(car.stepFromDist + cellLen * u0);
      car.stepElapsed = clampedElapsed;
      car.stepDuration = stepDuration;
      car.isYielding = false;
      if (u0 > 0) {
        const carryDist = cellLen * u0;
        car.totalTraveled += carryDist;
        if (car.skipOriginDistLeft > 0) {
          car.skipOriginDistLeft = Math.max(0, car.skipOriginDistLeft - carryDist);
        }
        const s0 = this.spline.sampleAtDist(car.distOnPath);
        car.x = s0.x;
        car.y = s0.y;
        car.angle = s0.angle;
        car.scale = s0.portalScale;
      }
    }

    // 门口腾出后立刻把队列中的下一辆待插队车辆接入该网格
    for (const h of this.holders) {
      if (h.dispatchQueue.length > 0) {
        this.trySpawnFromDispatchQueue(h, stepDuration, initialElapsed);
      }
    }
  }

  step(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    if (safeDt <= 0) return;

    // 计时器更新
    if (this.speedBoostRemainingSec > 0 && this.status === 'playing') {
      this.speedBoostRemainingSec = Math.max(0, this.speedBoostRemainingSec - safeDt);
    }
    for (const h of this.holders) {
      if (h.bounceTimer > 0) h.bounceTimer = Math.max(0, h.bounceTimer - safeDt);
      if (h.shiftTimer > 0) h.shiftTimer = Math.max(0, h.shiftTimer - safeDt);
      if (h.expandTimer > 0) h.expandTimer = Math.max(0, h.expandTimer - safeDt);
      if (h.rejectShakeTimer > 0) h.rejectShakeTimer = Math.max(0, h.rejectShakeTimer - safeDt);
    }

    if (this.shuffleAnim) {
      this.shuffleAnim.elapsed += safeDt;
      if (this.shuffleAnim.elapsed >= this.shuffleAnim.totalDuration) {
        this.shuffleAnim = null;
      }
    }

    if (this.pendingRemoveColorId !== null) {
      this.removeColorWaitTimer -= safeDt;
      if (this.removeColorWaitTimer <= 0) {
        const cid = this.pendingRemoveColorId;
        this.pendingRemoveColorId = null;
        this.launchRemoveColorFlights(cid);
      }
    }

    const cellLen = this.getConveyorCellLength();
    const stepDur = this.getStepDuration();
    const deltaCells = safeDt * this.getCurrentCellsPerSec();
    this.beltPhase = (this.beltPhase + deltaCells) % this.getConveyorSlotCount();

    // 1. 逐帧平滑插值所有在途与进出车位动画
    for (let i = this.conveyorVehicles.length - 1; i >= 0; i--) {
      const car = this.conveyorVehicles[i];

      if (car.state === 'exiting_holder') {
        if (car.animDelay > 0) {
          if (car.animDelay >= safeDt) {
            car.animDelay -= safeDt;
            car.x = car.fromX;
            car.y = car.fromY;
            continue;
          }
          const moveDt = safeDt - car.animDelay;
          car.animDelay = 0;
          car.animElapsed += moveDt;
        } else {
          car.animElapsed += safeDt;
        }

        const slotDist = this.getSlotDist(car.cellIndex);
        const sample = this.spline.sampleAtDist(slotDist);
        car.distOnPath = slotDist;
        car.toX = sample.x;
        car.toY = sample.y;

        const t = Math.min(1, car.animElapsed / car.animDuration);
        const posT = t;
        const turnT = t * t * (3 - 2 * t);
        car.x = car.fromX + (car.toX - car.fromX) * posT;
        car.y = car.fromY + (car.toY - car.fromY) * posT;
        const mergeAngle = Math.atan2(car.toY - car.fromY, car.toX - car.fromX);
        car.angle = CarSortSimulation.lerpAngle(mergeAngle, sample.angle, turnT);
        car.scale = sample.portalScale;

        if (t >= 1 - 1e-4) {
          this.finalizeExitingCarArrival(car, stepDur);
        }
      } else if (car.state === 'cruising') {
        if (!car.isYielding && car.stepElapsed < car.stepDuration) {
          const prevDist = car.distOnPath;
          car.stepElapsed = Math.min(car.stepDuration, car.stepElapsed + safeDt);
          const u = car.stepElapsed / Math.max(0.001, car.stepDuration);
          const nextDist = this.spline.wrapDist(car.stepFromDist + cellLen * u);
          const stepDelta = Math.max(
            0,
            nextDist >= prevDist ? nextDist - prevDist : this.spline.wrappedForwardDist(prevDist, nextDist)
          );

          car.distOnPath = nextDist;
          car.totalTraveled += stepDelta;
          if (car.skipOriginDistLeft > 0) {
            car.skipOriginDistLeft = Math.max(0, car.skipOriginDistLeft - stepDelta);
          }
          car.hasMovedFromOrigin =
            car.hasMovedFromOrigin ||
            (car.totalTraveled >= cellLen * 1.5 && car.skipOriginDistLeft <= 0);

          const sample = this.spline.sampleAtDist(nextDist);
          car.x = sample.x;
          car.y = sample.y;
          car.angle = sample.angle;
          car.scale = sample.portalScale;

          if (car.stepElapsed >= car.stepDuration) {
            const arrivalDist = this.getSlotDist(car.cellIndex);
            car.distOnPath = arrivalDist;
            const target = this.pickTargetHolderOnPass(car, car.stepFromDist, arrivalDist);
            if (target) {
              this.beginEnterHolder(car, target);
            }
          }
        }
      } else if (car.state === 'entering_holder') {
        car.animElapsed += safeDt;
        const t = Math.min(1, car.animElapsed / car.animDuration);
        const ease = 1 - (1 - t) * (1 - t);
        car.x = car.fromX + (car.toX - car.fromX) * ease;
        car.y = car.fromY + (car.toY - car.fromY) * ease;
        car.scale = 1;
        if (t >= 1) {
          this.completeEnterHolder(i);
        }
      } else if (car.state === 'undoing') {
        if (car.animDelay > 0) {
          car.animDelay -= safeDt;
          continue;
        }
        car.animElapsed += safeDt;
        const t = Math.min(1, car.animElapsed / car.animDuration);
        const ease = 1 - (1 - t) * (1 - t);
        const arc = Math.sin(t * Math.PI) * 2.2;
        car.x = car.fromX + (car.toX - car.fromX) * ease;
        car.y = car.fromY + (car.toY - car.fromY) * ease + arc;
        car.scale = 1 + Math.sin(t * Math.PI) * 0.2;
        if (t >= 1) {
          const targetHolder = this.holders[car.targetHolderId ?? -1];
          if (targetHolder) {
            targetHolder.units.push({
              uid: car.uid,
              colorId: car.colorId,
              hidden: false,
            });
            targetHolder.bounceTimer = BINARY_FEEL_CONSTANTS.BOUNCE_DURATION;
          }
          this.conveyorVehicles.splice(i, 1);
        }
      } else if (car.state === 'removing') {
        if (car.animDelay > 0) {
          car.animDelay -= safeDt;
          continue;
        }
        car.animElapsed += safeDt;
        const t = Math.min(1, car.animElapsed / car.animDuration);
        const arc = Math.sin(t * Math.PI) * 4.5;
        car.x = car.fromX + (car.toX - car.fromX) * t;
        car.y = car.fromY + (car.toY - car.fromY) * t + arc;
        car.scale = Math.max(0, 1 - t * 0.85);
        if (t >= 1) {
          this.conveyorVehicles.splice(i, 1);
        }
      }
    }

    // 2. 离散传送带节拍步进（带阻塞礼让与门口插队唤醒）
    if (this.status === 'playing') {
      this.stepClock += safeDt;
      while (this.stepClock >= stepDur - 1e-6) {
        this.stepClock = Math.max(0, this.stepClock - stepDur);
        this.advanceConveyorOneStep(stepDur, this.stepClock);
      }

      // 若某车位门口恰好刚刚腾空（例如过路车刚入库），立刻尝试接出待发队列
      for (const h of this.holders) {
        if (h.dispatchQueue.length > 0 && this.checkPoints[h.splineOutGridIndex] === null) {
          this.trySpawnFromDispatchQueue(h, stepDur);
        }
      }
    }

    this.updateWarningAndStatus();
  }

  private beginEnterHolder(car: ConveyorVehicle, target: HolderRuntime): void {
    const slotIdx = this.getHolderUsedSlots(target);
    const slotPos = this.getSlotWorldPos(target, slotIdx);
    this.releaseVehicleCheckPoint(car);
    car.state = 'entering_holder';
    car.targetHolderId = target.id;
    car.reservedSlot = true;
    car.fromX = car.x;
    car.fromY = car.y;
    car.toX = slotPos.x;
    car.toY = slotPos.y;
    car.animElapsed = 0;
    const mult = Math.max(0.5, this.getConveyorWorldSpeed() / Math.max(1, this.feel.baseStepsPerSecond));
    car.animDuration = Math.max(0.06, Math.min(0.16, 0.16 / mult));
    car.angle = Math.atan2(slotPos.y - car.y, slotPos.x - car.x);
  }

  private completeEnterHolder(vehicleIndex: number): void {
    const car = this.conveyorVehicles[vehicleIndex];
    const target = this.holders[car.targetHolderId ?? -1];
    this.conveyorVehicles.splice(vehicleIndex, 1);
    if (!target) return;

    target.units.push({
      uid: car.uid,
      colorId: car.colorId,
      hidden: false,
    });
    target.bounceTimer = BINARY_FEEL_CONSTANTS.BOUNCE_DURATION;
    this.events.push({
      type: 'park',
      x: car.toX,
      y: car.toY,
      colorId: car.colorId,
      holderId: target.id,
    });

    this.checkHolderMatch(target);
  }

  private checkHolderMatch(h: HolderRuntime): void {
    if (
      h.completed ||
      !h.active ||
      this.isHolderLocked(h) ||
      h.holderType === HolderType.Tunnel ||
      h.holderType === HolderType.OpenTunnel ||
      h.capacity < 8 ||
      h.units.length < h.capacity
    ) {
      return;
    }
    const firstColor = h.units[0].colorId;
    const allSame = h.units.every((u) => !u.hidden && !u.isMystery && u.colorId === firstColor);
    if (!allSame) return;

    // 整列凑满归位：保留全部车辆整齐摆放在该车位内，并锁定不可再移动
    h.completed = true;
    h.matchedTimes += 1;
    h.bounceTimer = BINARY_FEEL_CONSTANTS.BOUNCE_DURATION;
    const box = this.getHolderWorldBox(h);
    this.events.push({
      type: 'match',
      x: box.centerX,
      y: box.centerY,
      colorId: firstColor,
      holderId: h.id,
    });

    this.notifyColorGroupCleared(firstColor);
  }

  private notifyColorGroupCleared(colorId: number): void {
    for (const other of this.holders) {
      if (!other.active) continue;
      let unlockedNow = false;
      if (other.lockedByCount > 0) {
        other.lockedByCount -= 1;
        if (!this.isHolderLocked(other)) unlockedNow = true;
      }
      if (other.lockedByColorCount > 0 && other.lockedByColorId === colorId) {
        other.lockedByColorCount -= 1;
        if (!this.isHolderLocked(other)) unlockedNow = true;
      }
      if (other.coveredDurability > 0) {
        other.coveredDurability -= 1;
        if (!this.isHolderLocked(other)) unlockedNow = true;
      }
      if (other.conveyorBlockedDurability > 0) {
        other.conveyorBlockedDurability -= 1;
        if (!this.isHolderLocked(other)) unlockedNow = true;
      }
      if (other.conveyorColorBlockedId === colorId) {
        other.conveyorColorBlockedId = null;
        if (!this.isHolderLocked(other)) unlockedNow = true;
      }
      if (other.barrierColorId === colorId) {
        other.barrierColorId = null;
        for (const u of other.units) {
          u.barrierCovered = false;
        }
        other.bounceTimer = BINARY_FEEL_CONSTANTS.BOUNCE_DURATION;
      }

      // 消色融冰 / 卸螺丝 / 拆礼盒
      for (const u of other.units) {
        if ((u.frozenDurability ?? 0) > 0) {
          u.frozenDurability = Math.max(0, (u.frozenDurability ?? 1) - 1);
        }
        if (u.screwed) {
          u.screwed = false;
        }
        if (u.wrappedColorId === colorId) {
          u.wrappedColorId = null;
        }
      }

      if (unlockedNow) {
        other.bounceTimer = BINARY_FEEL_CONSTANTS.BOUNCE_DURATION;
        const box = this.getHolderWorldBox(other);
        this.events.push({
          type: 'unlock_holder',
          x: box.centerX,
          y: box.centerY,
          holderId: other.id,
        });
      }
    }
  }

  private updateWarningAndStatus(): void {
    if (this.status !== 'playing') return;

    // 1. 85% 满载或剩余 <= 4 格红色预警
    const fillRatio = this.usedConveyorCapacity / Math.max(1, this.maxConveyorCapacity);
    const remaining = this.maxConveyorCapacity - this.usedConveyorCapacity;
    const shouldWarn =
      fillRatio >= BINARY_FEEL_CONSTANTS.WARNING_FILL_THRESHOLD ||
      remaining <= BINARY_FEEL_CONSTANTS.WARNING_REMAINING_CELLS;
    if (shouldWarn && !this.isWarningActive) {
      this.events.push({ type: 'warning_start' });
    }
    this.isWarningActive = shouldWarn;

    // 2. 胜利判定：所有车位要么为空要么已凑满锁定，且公路与发车队列均清空
    const allHoldersResolved = this.holders.every(
      (h) => h.dispatchQueue.length === 0 && (h.units.length === 0 || h.completed)
    );
    if (allHoldersResolved && this.conveyorVehicles.length === 0) {
      this.status = 'won';
      this.events.push({ type: 'win' });
      return;
    }

    // 3. FastGame 自动终局加速判定（每 6 tick 检测）
    this.fastGameTickCounter += 1;
    if (!this.isFastGame && this.fastGameTickCounter >= BINARY_FEEL_CONSTANTS.FAST_GAME_CHECK_INTERVAL) {
      this.fastGameTickCounter = 0;
      if (this.checkShouldTriggerFastGame()) {
        this.isFastGame = true;
        this.events.push({ type: 'fast_game' });
      }
    }

    // 4. 失败判定（对齐原版 SplineElementsManager.RunCapacityFailCheck，不再因待发队列阻塞而死锁）
    const hasPendingDispatch = this.holders.some((h) => h.dispatchQueue.length > 0);
    const hasActiveAnim = this.conveyorVehicles.some((v) => v.state !== 'cruising');
    if (hasActiveAnim || this.pendingRemoveColorId !== null) {
      return;
    }

    const cruisingCars = this.conveyorVehicles.filter((v) => v.state === 'cruising');
    if (cruisingCars.length === 0) return;

    const anyAcceptableOnRoad = cruisingCars.some((car) =>
      this.holders.some((h) => this.getEffectiveAcceptPriorityForCar(car, h) > 0)
    );

    if (this.usedConveyorCapacity >= this.maxConveyorCapacity && !anyAcceptableOnRoad) {
      this.triggerFail();
      return;
    }

    // 死循环判定：无待发队列、路容未满，但所有车位都无法继续派车且公路车辆绕行超过一圈仍无合法去处
    const canDispatchAny = this.holders.some((h) => this.canDispatchHolder(h.id));
    if (
      !hasPendingDispatch &&
      !canDispatchAny &&
      !anyAcceptableOnRoad &&
      cruisingCars.every((c) => c.totalTraveled > this.spline.totalLength * 1.1)
    ) {
      this.triggerFail();
    }
  }

  private checkShouldTriggerFastGame(): boolean {
    // 若没有任何未完成车位仍有车待派，仅剩公路车辆驶向最后归宿，开启 FastGame
    const remainingHolderUnits = this.holders.reduce(
      (acc, h) => acc + (h.completed ? 0 : h.units.length),
      0
    );
    if (remainingHolderUnits === 0 && this.conveyorVehicles.length > 0) {
      return true;
    }
    // 或者未完成区域只剩最后 1 种颜色，且公路上有车正在收尾
    const activeColors = new Set<number>();
    for (const h of this.holders) {
      if (h.completed) continue;
      for (const u of h.units) activeColors.add(u.colorId);
    }
    for (const c of this.conveyorVehicles) activeColors.add(c.colorId);
    return activeColors.size <= 1 && this.conveyorVehicles.length > 0;
  }

  triggerFail(): void {
    if (this.status !== 'playing') return;
    this.status = 'failed';
    this.endGameFailCount += 1;
    this.events.push({ type: 'fail' });
  }

  // ==================== 4 款局内道具 ====================

  canUseUndo(): boolean {
    if (this.status !== 'playing' || this.undoStack.length === 0) return false;
    const top = this.undoStack[this.undoStack.length - 1];
    const originHolder = this.holders[top.fromHolderId];
    // 当该批次中仍有车辆在主干道巡航/离位中，或仍在出口队列排队时允许撤回
    return top.unitIds.some(
      (uid) =>
        this.conveyorVehicles.some(
          (v) => v.uid === uid && (v.state === 'cruising' || v.state === 'exiting_holder')
        ) || (originHolder?.dispatchQueue.some((u) => u.uid === uid) ?? false)
    );
  }

  useUndo(): boolean {
    if (!this.canUseUndo()) return false;
    const record = this.undoStack.pop()!;
    const targetHolder = this.holders[record.fromHolderId];
    if (!targetHolder) return false;

    // 还原之前揭晓的盲盒车
    if (record.revealedUnitIds.length > 0) {
      const revSet = new Set(record.revealedUnitIds);
      for (const u of targetHolder.units) {
        if (revSet.has(u.uid)) u.hidden = true;
      }
    }

    // 取消该车位仍在排队的吐车
    let restoredFromQueue = 0;
    while (targetHolder.dispatchQueue.length > 0) {
      const q = targetHolder.dispatchQueue.pop()!;
      targetHolder.units.push(q);
      restoredFromQueue += 1;
    }

    const uidSet = new Set(record.unitIds);
    let idx = 0;
    for (const car of this.conveyorVehicles) {
      if (uidSet.has(car.uid) && (car.state === 'cruising' || car.state === 'exiting_holder')) {
        this.releaseVehicleCheckPoint(car);
        const destIdx = Math.min(targetHolder.capacity - 1, targetHolder.units.length + idx);
        const destPos = this.getSlotWorldPos(targetHolder, destIdx);
        car.state = 'undoing';
        car.targetHolderId = targetHolder.id;
        car.fromX = car.x;
        car.fromY = car.y;
        car.toX = destPos.x;
        car.toY = destPos.y;
        car.animDelay = idx * BINARY_FEEL_CONSTANTS.UNDO_PER_PIECE_DELAY;
        car.animElapsed = 0;
        car.animDuration = BINARY_FEEL_CONSTANTS.UNDO_JUMP_DURATION;
        idx += 1;
      }
    }

    if (idx > 0 || restoredFromQueue > 0) {
      this.events.push({ type: 'booster_undo', holderId: targetHolder.id });
      return true;
    }
    return false;
  }

  getShuffleEligibleHolders(): HolderRuntime[] {
    return this.holders.filter(
      (h) =>
        h.active &&
        !h.completed &&
        !this.isHolderLocked(h) &&
        h.dispatchQueue.length === 0 &&
        h.units.length >= 2 &&
        new Set(h.units.map((u) => u.colorId)).size > 1
    );
  }

  enterShuffleMode(): boolean {
    if (this.status !== 'playing') return false;
    if (this.getShuffleEligibleHolders().length === 0) return false;
    this.shuffleSelecting = !this.shuffleSelecting;
    return true;
  }

  applyShuffleOnHolder(holderId: number): boolean {
    const h = this.holders[holderId];
    if (!h || !this.getShuffleEligibleHolders().some((x) => x.id === h.id)) {
      this.shuffleSelecting = false;
      return false;
    }
    this.shuffleSelecting = false;

    // 统计哪些颜色只差一组或场上纯色车位正需要该色，作为最前排优先色
    const colorWeights = new Map<number, number>();
    for (const u of h.units) {
      colorWeights.set(u.colorId, (colorWeights.get(u.colorId) ?? 0) + 1);
    }

    let bestColor = h.units[h.units.length - 1].colorId;
    let bestScore = -1;
    for (const [cid, countInH] of colorWeights.entries()) {
      let score = countInH * 2;
      // 如果场上其他纯色车位或专属位正等这个颜色，大幅加权
      for (const other of this.holders) {
        if (other.id === h.id || !other.active || this.isHolderLocked(other)) continue;
        if (other.customColorId === cid) score += 20;
        else if (
          other.units.length > 0 &&
          other.units.every((u) => !u.hidden && u.colorId === cid)
        ) {
          score += 15 + other.units.length;
        }
      }
      // 尽量换一个跟当前队首不同的色
      if (cid === h.units[h.units.length - 1].colorId) {
        score -= 5;
      }
      if (score > bestScore) {
        bestScore = score;
        bestColor = cid;
      }
    }

    // 把 bestColor 的所有车辆移到数组末尾（即最前排出口），且设为可见
    const backUnits: VehicleUnit[] = [];
    const frontUnits: VehicleUnit[] = [];
    for (const u of h.units) {
      if (u.colorId === bestColor) {
        u.hidden = false;
        frontUnits.push(u);
      } else {
        backUnits.push(u);
      }
    }
    h.units = [...backUnits, ...frontUnits];
    this.revealFrontPairIfNeeded(h);

    const total =
      BINARY_FEEL_CONSTANTS.SHUFFLE_SIDE_DURATION +
      BINARY_FEEL_CONSTANTS.SHUFFLE_VERTICAL_DURATION +
      BINARY_FEEL_CONSTANTS.SHUFFLE_SETTLE_DURATION;
    this.shuffleAnim = { holderId: h.id, elapsed: 0, totalDuration: total };
    h.bounceTimer = BINARY_FEEL_CONSTANTS.BOUNCE_DURATION;
    const box = this.getHolderWorldBox(h);
    this.events.push({ type: 'booster_shuffle', x: box.centerX, y: box.centerY, holderId: h.id });
    return true;
  }

  useExtraCapacity(): boolean {
    if (this.status !== 'playing') return false;
    this.expandConveyorCapacity(2);
    this.events.push({ type: 'booster_capacity' });
    this.updateWarningAndStatus();
    return true;
  }

  useRemoveColor(): number | null {
    if (this.status !== 'playing' || this.pendingRemoveColorId !== null) return null;

    // 评分选出最优、且至少有1辆可消除车辆的颜色（优先考虑公路滞留色或未锁定车位内的多数量色）
    const colorScores = new Map<number, number>();
    for (const v of this.conveyorVehicles) {
      if (v.state === 'cruising' || v.state === 'exiting_holder') {
        colorScores.set(v.colorId, (colorScores.get(v.colorId) ?? 0) + 12);
      }
    }
    for (const h of this.holders) {
      if (!h.active || h.completed || this.isHolderLocked(h)) continue;
      for (const u of h.units) {
        colorScores.set(u.colorId, (colorScores.get(u.colorId) ?? 0) + 5);
      }
      for (const q of h.dispatchQueue) {
        colorScores.set(q.colorId, (colorScores.get(q.colorId) ?? 0) + 12);
      }
    }

    let bestColor: number | null = null;
    let bestScore = -1;
    for (const [cid, s] of colorScores.entries()) {
      if (s > bestScore) {
        bestScore = s;
        bestColor = cid;
      }
    }
    if (bestColor === null) return null;

    // 1. 先揭晓该色隐藏车（等待 0.25s 后飞走消除）
    for (const h of this.holders) {
      if (!h.active || h.completed || this.isHolderLocked(h)) continue;
      for (const u of h.units) {
        if (u.colorId === bestColor && u.hidden) {
          u.hidden = false;
        }
      }
    }

    this.pendingRemoveColorId = bestColor;
    this.removeColorWaitTimer = BINARY_FEEL_CONSTANTS.REMOVE_COLOR_REVEAL_WAIT;
    this.events.push({ type: 'booster_remove_color', colorId: bestColor });
    return bestColor;
  }

  private launchRemoveColorFlights(colorId: number): void {
    const flyTarget = {
      x: this.levelData.gridSizeX * 0.5,
      y: this.levelData.gridSizeY + 4,
    };
    let staggerIdx = 0;

    // 从公路吸走
    for (const car of this.conveyorVehicles) {
      if (car.colorId === colorId && (car.state === 'cruising' || car.state === 'exiting_holder')) {
        this.releaseVehicleCheckPoint(car);
        car.state = 'removing';
        car.fromX = car.x;
        car.fromY = car.y;
        car.toX = flyTarget.x;
        car.toY = flyTarget.y;
        car.animDelay = staggerIdx * BINARY_FEEL_CONSTANTS.REMOVE_COLOR_STAGGER;
        car.animElapsed = 0;
        car.animDuration = BINARY_FEEL_CONSTANTS.REMOVE_COLOR_FLY_DURATION;
        staggerIdx += 1;
      }
    }

    // 从未锁定且未归位完成的车位（及待发队列）吸走
    for (const h of this.holders) {
      if (!h.active || h.completed || this.isHolderLocked(h)) continue;

      if (h.dispatchQueue.length > 0) {
        const keptQueue: VehicleUnit[] = [];
        const qLen = h.dispatchQueue.length;
        for (let qIdx = 0; qIdx < qLen; qIdx++) {
          const q = h.dispatchQueue[qIdx];
          if (q.colorId === colorId) {
            const slotIdx = h.units.length + (qLen - 1 - qIdx);
            const frontPos = this.getSlotWorldPos(h, slotIdx);
            this.conveyorVehicles.push({
              uid: q.uid,
              colorId: q.colorId,
              originHolderId: h.id,
              state: 'removing',
              cellIndex: -1,
              prevCellIndex: -1,
              stepFromDist: h.attachDist,
              stepElapsed: 0,
              stepDuration: 0.4,
              isYielding: false,
              distOnPath: h.attachDist,
              totalTraveled: 0,
              skipOriginDistLeft: 0,
              hasMovedFromOrigin: false,
              fromX: frontPos.x,
              fromY: frontPos.y,
              toX: flyTarget.x,
              toY: flyTarget.y,
              animElapsed: 0,
              animDelay: staggerIdx * BINARY_FEEL_CONSTANTS.REMOVE_COLOR_STAGGER,
              animDuration: BINARY_FEEL_CONSTANTS.REMOVE_COLOR_FLY_DURATION,
              targetHolderId: null,
              reservedSlot: false,
              x: frontPos.x,
              y: frontPos.y,
              angle: 0,
              scale: 1,
            });
            staggerIdx += 1;
          } else {
            keptQueue.push(q);
          }
        }
        h.dispatchQueue = keptQueue;
      }

      const kept: VehicleUnit[] = [];
      let removedAny = false;
      h.units.forEach((u, idx) => {
        if (u.colorId === colorId) {
          removedAny = true;
          const pos = this.getSlotWorldPos(h, idx);
          this.conveyorVehicles.push({
            uid: u.uid,
            colorId: u.colorId,
            originHolderId: h.id,
            state: 'removing',
            cellIndex: -1,
            prevCellIndex: -1,
            stepFromDist: h.attachDist,
            stepElapsed: 0,
            stepDuration: 0.4,
            isYielding: false,
            distOnPath: h.attachDist,
            totalTraveled: 0,
            skipOriginDistLeft: 0,
            hasMovedFromOrigin: false,
            fromX: pos.x,
            fromY: pos.y,
            toX: flyTarget.x,
            toY: flyTarget.y,
            animElapsed: 0,
            animDelay: staggerIdx * BINARY_FEEL_CONSTANTS.REMOVE_COLOR_STAGGER,
            animDuration: BINARY_FEEL_CONSTANTS.REMOVE_COLOR_FLY_DURATION,
            targetHolderId: null,
            reservedSlot: false,
            x: pos.x,
            y: pos.y,
            angle: 0,
            scale: 1,
          });
          staggerIdx += 1;
        } else {
          kept.push(u);
        }
      });
      if (removedAny) {
        h.units = kept;
        h.shiftTimer = BINARY_FEEL_CONSTANTS.READY_SHIFT_DURATION;
        this.revealFrontPairIfNeeded(h);
      }
    }

    this.notifyColorGroupCleared(colorId);
  }

  // ==================== SpeedUp & 失败后 5 档“复活+车位” ====================

  activateSpeedBoost(durationSec = this.feel.speedUpDurationSec): void {
    this.speedBoostRemainingSec += durationSec;
  }

  getCurrentEndGameOfferTier() {
    const idx = Math.min(END_GAME_OFFERS.length - 1, Math.max(0, this.endGameFailCount - 1));
    return END_GAME_OFFERS[idx];
  }

  applyCurrentEndGameOffer(): boolean {
    if (this.status !== 'failed') return false;
    const tier = this.getCurrentEndGameOfferTier();

    let addedCapacity = tier.bonusCapacity;
    if (tier.bonusHolder > 0) {
      const extra = this.holders.find((h) => h.holderType === HolderType.ExtraHolder);
      if (extra) {
        if (!extra.active) {
          extra.active = true;
          extra.capacity = tier.bonusHolder;
          extra.expandTimer = BINARY_FEEL_CONSTANTS.EXTRA_HOLDER_EXPAND_DURATION;
        } else {
          extra.capacity = Math.min(8, extra.capacity + tier.bonusHolder);
          extra.expandTimer = BINARY_FEEL_CONSTANTS.EXTRA_HOLDER_EXPAND_DURATION;
        }
        // 把公路上的滞留车立即吸纳到开启的 ExtraHolder（最多填满同一颜色或腾出空间）
        this.pullRoadUnitsIntoExtraHolder(extra);
      } else {
        // 前 4 关没有预埋 ExtraHolder 时，转为等价路容扩容兜底
        addedCapacity += tier.bonusHolder;
      }
    }

    if (addedCapacity > 0) {
      this.expandConveyorCapacity(addedCapacity);
    }

    this.status = 'playing';
    this.events.push({ type: 'endgame_offer' });
    this.updateWarningAndStatus();
    return true;
  }

  private pullRoadUnitsIntoExtraHolder(extra: HolderRuntime): void {
    const cruising = this.conveyorVehicles.filter((v) => v.state === 'cruising');
    if (cruising.length === 0) return;

    // 选择公路上数量最多、且 ExtraHolder 能承接的颜色
    let targetColor: number | null = null;
    if (extra.units.length > 0) {
      targetColor = extra.units[extra.units.length - 1].colorId;
    } else {
      const counts = new Map<number, number>();
      for (const c of cruising) {
        counts.set(c.colorId, (counts.get(c.colorId) ?? 0) + 1);
      }
      let bestCnt = 0;
      for (const [cid, cnt] of counts.entries()) {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          targetColor = cid;
        }
      }
    }

    if (targetColor === null) return;
    for (const car of cruising) {
      if (car.colorId !== targetColor) continue;
      if (this.getHolderUsedSlots(extra) >= extra.capacity) break;
      this.beginEnterHolder(car, extra);
    }
  }

  /**
   * 获取当前关卡原版配表中的传送带最大容量指示牌世界坐标（兼容第30关省略 y=0 等字段缺省）
   */
  getCapacityIndicatorWorldPos(): { x: number; y: number } {
    const raw = this.levelData.capacityTextPosition;
    if (raw) {
      const fbX =
        this.spline.points.length > 0
          ? this.spline.points.reduce((acc, p) => acc + p.x, 0) / this.spline.points.length
          : 0;
      const fbY =
        this.spline.points.length > 0
          ? Math.max(...this.spline.points.map((p) => p.y)) + 3.2
          : 0;
      return {
        x: typeof raw.x === 'number' && Number.isFinite(raw.x) ? raw.x : fbX,
        y: typeof raw.y === 'number' && Number.isFinite(raw.y) ? raw.y : 0,
      };
    }

    if (this.spline.points.length > 0) {
      const avgX = this.spline.points.reduce((acc, p) => acc + p.x, 0) / this.spline.points.length;
      const maxY = Math.max(...this.spline.points.map((p) => p.y));
      return { x: avgX, y: maxY + 3.2 };
    }
    return { x: 0, y: 0 };
  }
}
