export type LevelRank = 0 | 1 | 2; // 0=Normal, 1=Hard, 2=VeryHard

export enum HolderType {
  Default = 0,
  Tunnel = 1,
  ExtraHolder = 2,
  ExpandableHolder = 3,
  OpenTunnel = 4,
  SecretPark = 5,
  ShrinkingHolder = 6,
}

export enum StateType {
  None = 0,
  HiddenUnit = 1,
  LockedHolder = 2,
  ColorLockedHolder = 3,
  CustomColoredHolder = 4,
  KeyHolderUnit = 5,
  PadlockHolder = 6,
  FrozenUnit = 7,
  ScrewedUnit = 8,
  CoveredLockedHolder = 9,
  SurpriseUnit = 10,
  StickyUnit = 11,
  ConveyorBlockedHolder = 12,
  ClearableUnits = 13,
  ColoredHammer = 14,
  ColoredStone = 15,
  LinkedUnlockerHolder = 16,
  LinkedLockedHolder = 17,
  ColorSwapUnit = 18,
  MysteryUnit = 19,
  TunnelLockedHolder = 20,
  TunnelUnlockerHolder = 21,
  CarrierUnit = 22,
  RollingParkCoverHolderState = 23,
  RollingParkCoveredUnitState = 24,
  ConveyorColorBlockedHolder = 25,
  SecretParkCoveredHolderState = 26,
  SecretParkCoverHolderState = 27,
  BarrierCoverHolderState = 28,
  BarrierCoveredUnitState = 29,
}

export interface RawLevelPoint {
  x: number;
  y: number;
  pathIndex: number;
}

export interface RawHolderState {
  type: number;
  colorType?: number | null;
  durability?: number | null;
  groupId?: number | null;
  channelInfo?: { start: number; end: number; count: number } | null;
  linkId?: number | null;
  unlockerIds?: number[] | null;
  stateId?: number | null;
  coveredRowCount?: number | null;
  startRowIndex?: number | null;
}

export interface RawUnitState {
  type: number;
  connectedBack?: boolean;
  colorType?: number | null;
  durability?: number | null;
  direction?: number | null;
  wrappedColor?: number | null;
  pairId?: number | null;
  childColors?: number[] | null;
  carrierType?: number | null;
  enterDurationMultiplier?: number | null;
}

export interface RawGameUnit {
  color: number;
  states: RawUnitState[];
}

export interface RawHolderData {
  x: number;
  y: number;
  width: number;
  height: number;
  direction: number;
  directionValue: number;
  holderType: number;
  slot: number;
  states: RawHolderState[];
  gameUnits: RawGameUnit[];
  showcaseTag?: string;
}

export interface RawLevelData {
  playLevel: number;
  sourceId: number;
  rank: LevelRank;
  capacity: number;
  capacityTextPosition?: { x?: number; y?: number };
  gridSizeX: number;
  gridSizeY: number;
  isCloseConveyor: boolean;
  gridData: RawLevelPoint[];
  holders: RawHolderData[];
  isShowcase?: boolean;
  showcaseLabel?: string;
}

export interface VehicleUnit {
  uid: string;
  colorId: number;
  hidden: boolean;
  keyColorId?: number | null;
  frozenDurability?: number;
  screwed?: boolean;
  wrappedColorId?: number | null;
  stickyDir?: number | null;
  isClearable?: boolean;
  hammerColorId?: number | null;
  stoneColorId?: number | null;
  swapColorId?: number | null;
  isMystery?: boolean;
  carrierChildColors?: number[] | null;
  rollingCovered?: boolean;
  barrierCovered?: boolean;
}

export interface HolderRuntime {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  direction: number;
  directionValue: number;
  holderType: HolderType;
  slot: number;
  capacity: number;
  units: VehicleUnit[];
  /** ExtraHolder 初始为 false，复活激活后变为 true */
  active: boolean;
  /** LockedHolder 剩余需消除组数 */
  lockedByCount: number;
  /** ColorLockedHolder 需消除指定颜色 */
  lockedByColorId: number | null;
  lockedByColorCount: number;
  /** CustomColoredHolder 限定接收颜色 */
  customColorId: number | null;
  /** PadlockHolder (6) 挂锁 */
  padlockColorId: number | null;
  padlockDurability: number;
  /** CoveredLockedHolder (9) 玻璃罩 */
  coveredDurability: number;
  /** ConveyorBlockedHolder (12) / ConveyorColorBlockedHolder (25) */
  conveyorBlockedDurability: number;
  conveyorColorBlockedId: number | null;
  conveyorBlockChannel: { start: number; end: number; count: number } | null;
  /** LinkedUnlockerHolder (16) / LinkedLockedHolder (17) */
  linkUnlockerId: number | null;
  linkUnlockerColorId: number | null;
  linkedLockedByIds: number[];
  /** TunnelLockedHolder (20) / TunnelUnlockerHolder (21) */
  tunnelLockedById: number | null;
  tunnelUnlockerId: number | null;
  /** RollingParkCoverHolderState (23) */
  rollingCoveredRows: number;
  /** SecretParkCoveredHolderState (26) / SecretParkCoverHolderState (27) */
  secretCoveredId: number | null;
  secretCoverTriggerId: number | null;
  /** BarrierCoverHolderState (28) */
  barrierColorId: number | null;
  barrierStartRow: number;
  barrierCoveredRows: number;
  /** 机制展示关卡标签 */
  showcaseTag?: string;
  /** 在公路样条上的挂载距离、所属固定离散网格索引、路口坐标与正交距离 */
  attachDist: number;
  splineOutGridIndex: number;
  attachPoint: { x: number; y: number };
  rayDist: number;
  /** 正在分批向外吐车 */
  dispatchQueue: VehicleUnit[];
  dispatchTimer: number;
  /** 动画视觉状态 */
  bounceTimer: number;
  shiftTimer: number;
  expandTimer: number;
  rejectShakeTimer: number;
  /** 本局是否已完成整列匹配并锁定 */
  completed: boolean;
  /** 本局是否已完成整列匹配消除过（供 UI/统计参考） */
  matchedTimes: number;
}

export type ConveyorVehicleState =
  | 'exiting_holder'
  | 'cruising'
  | 'entering_holder'
  | 'undoing'
  | 'removing';

export interface ConveyorVehicle {
  uid: string;
  colorId: number;
  originHolderId: number;
  state: ConveyorVehicleState;
  cellIndex: number;
  prevCellIndex: number;
  stepFromDist: number;
  stepElapsed: number;
  stepDuration: number;
  isYielding: boolean;
  distOnPath: number;
  totalTraveled: number;
  skipOriginDistLeft: number;
  hasMovedFromOrigin: boolean;
  /** 离位/入库/撤销/消色插值起点与终点 */
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  animElapsed: number;
  animDelay: number;
  animDuration: number;
  targetHolderId: number | null;
  reservedSlot: boolean;
  /** 当前渲染坐标与角度（弧度） */
  x: number;
  y: number;
  angle: number;
  scale: number;
}

export interface UndoBatchRecord {
  fromHolderId: number;
  unitIds: string[];
  revealedUnitIds: string[];
}

export type SimulationStatus = 'playing' | 'won' | 'failed';

export interface SimulationEvent {
  type:
    | 'dispatch'
    | 'reject'
    | 'park'
    | 'reveal'
    | 'match'
    | 'unlock_holder'
    | 'warning_start'
    | 'fast_game'
    | 'win'
    | 'fail'
    | 'booster_undo'
    | 'booster_shuffle'
    | 'booster_capacity'
    | 'booster_remove_color'
    | 'endgame_offer';
  x?: number;
  y?: number;
  colorId?: number;
  holderId?: number;
}
