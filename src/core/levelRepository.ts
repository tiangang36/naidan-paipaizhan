import levelsAllRaw from '../data/levelsAll.json';
import { createShowcaseLevelData, SHOWCASE_LEVEL_ID } from './showcaseLevel';
import type {
  LevelRank,
  RawGameUnit,
  RawHolderData,
  RawHolderState,
  RawLevelData,
  RawLevelPoint,
  RawUnitState,
} from './types';

type PackedStateTuple = [number, Record<string, unknown>?];
type PackedUnit = number | [number, PackedStateTuple[]];
type PackedHolder = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  PackedStateTuple[],
  PackedUnit[],
];
type PackedLevel = [
  number,
  number,
  number,
  [number, number],
  number,
  number,
  number,
  number[],
  PackedHolder[],
];

export const MAX_VISIBLE_PLAY_LEVEL = 300;

const PACKED_LEVELS = levelsAllRaw as PackedLevel[];
const decodedCache = new Map<number, RawLevelData>();
const sourceIdToPlayLevel = new Map<number, number>();
let cachedShowcase: RawLevelData | null = null;

for (let i = 0; i < PACKED_LEVELS.length; i++) {
  sourceIdToPlayLevel.set(PACKED_LEVELS[i][0], i + 1);
}

export interface MechanicMilestoneEntry {
  playLevel: number;
  label: string;
}

export const MECHANIC_MILESTONE_LEVELS: MechanicMilestoneEntry[] = [
  { playLevel: 0, label: '🎨 机制展示关 (全机制审查)' },
  { playLevel: 1, label: 'Lv 1 · 经典入门' },
  { playLevel: 5, label: 'Lv 5 · VIP预留位' },
  { playLevel: 7, label: 'Lv 7 · 未知黑问号' },
  { playLevel: 20, label: 'Lv 20 · 指定色计数锁' },
  { playLevel: 41, label: 'Lv 41 · 通用计数锁' },
  { playLevel: 61, label: 'Lv 61 · 限定色车位' },
  { playLevel: 100, label: 'Lv 100 · 封闭隧道' },
  { playLevel: 131, label: 'Lv 131 · 钥匙与挂锁' },
  { playLevel: 161, label: 'Lv 161 · 冰冻蛋' },
  { playLevel: 201, label: 'Lv 201 · 扩容大车位' },
  { playLevel: 251, label: 'Lv 251 · 螺丝固定蛋' },
  { playLevel: 301, label: 'Lv 301 · 玻璃罩车位' },
  { playLevel: 401, label: 'Lv 401 · 惊喜礼盒蛋' },
  { playLevel: 451, label: 'Lv 451 · 粘连双蛋' },
  { playLevel: 501, label: 'Lv 501 · 传送带路障' },
  { playLevel: 551, label: 'Lv 551 · 闪光速消蛋' },
  { playLevel: 601, label: 'Lv 601 · 开放箭头隧道' },
  { playLevel: 651, label: 'Lv 651 · 彩色锤子与石头' },
  { playLevel: 701, label: 'Lv 701 · 联动解锁车位' },
  { playLevel: 751, label: 'Lv 751 · 变色翻转蛋' },
  { playLevel: 801, label: 'Lv 801 · 炫彩神秘蛋' },
  { playLevel: 851, label: 'Lv 851 · 隧道联动锁' },
  { playLevel: 901, label: 'Lv 901 · 母舰载具蛋' },
  { playLevel: 951, label: 'Lv 951 · 金属卷帘门' },
  { playLevel: 1001, label: 'Lv 1001 · 彩色路障' },
  { playLevel: 1051, label: 'Lv 1051 · 秘密顶盖车位' },
  { playLevel: 1101, label: 'Lv 1101 · 彩色道闸栏杆' },
];

function resolveMilestonePlayLevel(entry: MechanicMilestoneEntry): number {
  if (entry.playLevel === 0) return 0;
  // PACKED_LEVELS 的 sourceId 与 playLevel 映射（46/58/60 在原包缺省，100 后顺延 3 关）
  const targetSrc = entry.playLevel;
  const bySrc = sourceIdToPlayLevel.get(targetSrc);
  if (bySrc !== undefined) return bySrc;
  return Math.max(1, Math.min(PACKED_LEVELS.length, targetSrc));
}

export function getResolvedMilestoneLevels(): MechanicMilestoneEntry[] {
  const maxLv = getTotalLevelsCount();
  return MECHANIC_MILESTONE_LEVELS.map((m) => ({
    playLevel: resolveMilestonePlayLevel(m),
    label: m.label,
  })).filter((m) => m.playLevel <= maxLv);
}

function decodeHolderState(tuple: PackedStateTuple): RawHolderState {
  const [type, meta] = tuple;
  if (!meta) return { type };
  const chArr = meta.ch as [number, number, number] | undefined;
  return {
    type,
    durability: typeof meta.d === 'number' ? meta.d : null,
    colorType: typeof meta.c === 'number' ? meta.c : null,
    groupId: typeof meta.g === 'number' ? meta.g : null,
    channelInfo: chArr ? { start: chArr[0], end: chArr[1], count: chArr[2] } : null,
    linkId: typeof meta.lk === 'number' ? meta.lk : null,
    unlockerIds: Array.isArray(meta.uk) ? (meta.uk as number[]) : null,
    stateId: typeof meta.id === 'number' ? meta.id : null,
    coveredRowCount: typeof meta.cr === 'number' ? meta.cr : null,
    startRowIndex: typeof meta.sr === 'number' ? meta.sr : null,
  };
}

function decodeUnitState(tuple: PackedStateTuple): RawUnitState {
  const [type, meta] = tuple;
  if (!meta) return { type };
  return {
    type,
    durability: typeof meta.d === 'number' ? meta.d : null,
    colorType: typeof meta.c === 'number' ? meta.c : null,
    direction: typeof meta.dir === 'number' ? meta.dir : null,
    wrappedColor: typeof meta.wc === 'number' ? meta.wc : null,
    pairId: typeof meta.pid === 'number' ? meta.pid : null,
    childColors: Array.isArray(meta.cc) ? (meta.cc as number[]) : null,
    carrierType: typeof meta.ct === 'number' ? meta.ct : null,
    enterDurationMultiplier: typeof meta.hm === 'number' ? meta.hm : null,
  };
}

function decodeUnit(raw: PackedUnit): RawGameUnit {
  if (typeof raw === 'number') {
    if (raw < 0) {
      return { color: -raw, states: [{ type: 1 }] };
    }
    return { color: raw, states: [] };
  }
  const [color, rawStates] = raw;
  return {
    color,
    states: rawStates.map(decodeHolderUnitStateSafe),
  };
}

function decodeHolderUnitStateSafe(tuple: PackedStateTuple): RawUnitState {
  return decodeUnitState(tuple);
}

function decodeLevel(idx: number): RawLevelData {
  const playLevel = idx + 1;
  const cached = decodedCache.get(playLevel);
  if (cached) return cached;

  const p = PACKED_LEVELS[idx];
  const flatPts = p[7];
  const gridData: RawLevelPoint[] = [];
  for (let i = 0, pi = 0; i + 1 < flatPts.length; i += 2, pi++) {
    gridData.push({ x: flatPts[i], y: flatPts[i + 1], pathIndex: pi });
  }

  const holders: RawHolderData[] = p[8].map((h) => ({
    x: h[0],
    y: h[1],
    width: h[2],
    height: h[3],
    direction: h[4],
    directionValue: h[5],
    holderType: h[6],
    slot: h[7],
    states: h[8].map(decodeHolderState),
    gameUnits: h[9].map(decodeUnit),
  }));

  const decoded: RawLevelData = {
    playLevel,
    sourceId: p[0],
    rank: (p[1] as LevelRank) ?? 0,
    capacity: p[2],
    capacityTextPosition: { x: p[3][0], y: p[3][1] },
    gridSizeX: p[4],
    gridSizeY: p[5],
    isCloseConveyor: p[6] === 1,
    gridData,
    holders,
  };
  decodedCache.set(playLevel, decoded);
  return decoded;
}

export function getTotalLevelsCount(): number {
  return Math.min(MAX_VISIBLE_PLAY_LEVEL, PACKED_LEVELS.length);
}

export function getShowcaseLevelData(): RawLevelData {
  if (!cachedShowcase) {
    cachedShowcase = createShowcaseLevelData();
  }
  return cachedShowcase;
}

export function getLevelData(playLevel: number): RawLevelData {
  if (Math.floor(playLevel) === SHOWCASE_LEVEL_ID) {
    return getShowcaseLevelData();
  }
  const maxLv = getTotalLevelsCount();
  const idx = Math.max(0, Math.min(maxLv - 1, Math.floor(playLevel) - 1));
  return decodeLevel(idx);
}

export function getLevelBySourceId(sourceId: number): RawLevelData {
  const lv = sourceIdToPlayLevel.get(sourceId);
  if (lv !== undefined) return decodeLevel(lv - 1);
  return decodeLevel(0);
}

export function getAllLevelsData(): RawLevelData[] {
  const count = getTotalLevelsCount();
  const out: RawLevelData[] = new Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = decodeLevel(i);
  }
  return out;
}
