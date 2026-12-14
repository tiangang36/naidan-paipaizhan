/**
 * 逆向提取的手感与动画常量 + 可热调速度参数
 * 二进制实锤常量参考 docs/carsort-apk-reverse-engineering.md 第四章
 */
export interface TunableFeelConfig {
  /** 传送带恒定世界线速度（单位/秒，对应 CELL_WORLD_SIZE = 1.0；所有关卡统一按 cellLength 归一化以保持等速） */
  baseStepsPerSecond: number;
  /** SpeedUp 主动限时加速倍率 */
  speedUpMultiplier: number;
  /** SpeedUp 单次激活时长（秒） */
  speedUpDurationSec: number;
  /** FastGame 终局自动冲刺加速倍率 */
  fastGameMultiplier: number;
  /** 派发连续同色车辆上路的间隔（秒） */
  dispatchStaggerSec: number;
  /** 是否在车体上绘制调试色号小角标 */
  showColorNumbers: boolean;
}

export const DEFAULT_TUNABLE_FEEL: TunableFeelConfig = {
  baseStepsPerSecond: 11.0,
  speedUpMultiplier: 1.8,
  speedUpDurationSec: 180,
  fastGameMultiplier: 2.8,
  dispatchStaggerSec: 0.14,
  showColorNumbers: false,
};

export const BINARY_FEEL_CONSTANTS = {
  CELL_WORLD_SIZE: 1.0,
  /** CustomSplineFollower 序列化基准值 */
  FOLLOWER_BASE_FACTOR: 1.875,
  /** 车位内后排向前补位平滑耗时（秒） */
  READY_SHIFT_DURATION: 0.2,
  /** 点击车位 / 车辆入库 Q 弹动画时长与缩放振幅 */
  BOUNCE_DURATION: 0.25,
  BOUNCE_INTENSITY: 0.075,
  /** 额外车位展开与排队时长（秒） */
  EXTRA_HOLDER_EXPAND_DURATION: 0.2,
  EXTRA_HOLDER_LINE_MOVE_DURATION: 0.3,
  /** 传送门缩放下限 */
  PORTAL_MIN_LENGTH_SCALE: 0.4,
  /** 主干道危急红色预警阈值 */
  WARNING_FILL_THRESHOLD: 0.85,
  WARNING_REMAINING_CELLS: 4,
  WARNING_PULSE_HALF_DURATION: 0.4,
  WARNING_FADE_OUT_DURATION: 0.5,
  /** FastGame 检测 tick 周期 */
  FAST_GAME_CHECK_INTERVAL: 6,
  /** SpeedUp 按钮呼吸提示周期 */
  SPEEDUP_HINT_INTERVAL: 1.2,
  SPEEDUP_HINT_DURATION: 0.4,
  SPEEDUP_HINT_PUNCH: 0.07,
  /** 4 款局内道具精准动画时长 */
  UNDO_PER_PIECE_DELAY: 0.08,
  UNDO_JUMP_DURATION: 0.5,
  UNDO_ROTATE_DURATION: 0.3,
  SHUFFLE_SIDE_DURATION: 0.25,
  SHUFFLE_VERTICAL_DURATION: 0.2,
  SHUFFLE_SETTLE_DURATION: 0.25,
  REMOVE_COLOR_REVEAL_WAIT: 0.25,
  REMOVE_COLOR_STAGGER: 0.06,
  REMOVE_COLOR_FLY_DURATION: 0.6,
  REMOVE_COLOR_SCALE_DOWN: 0.15,
} as const;
