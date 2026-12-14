import { BOOSTERS_CONFIG, IAA_STRATEGY, type BoosterId } from '../config/ads';
import type { MenuRect, ViewportMetrics } from '../platform/types';
import type { Rect } from './canvasUtils';

export interface GameHudLayout {
  viewport: ViewportMetrics;
  topBarRect: Rect;
  levelBadgeRect: Rect;
  speedUpBtnRect: Rect;
  settingsBtnRect: Rect;
  homeBtnRect: Rect;
  levelsBtnRect: Rect;
  boardRect: Rect;
  toolbarRect: Rect;
  boosterButtons: Array<{ id: BoosterId; rect: Rect }>;
  bannerReserveY: number;
}

export function computeGameHudLayout(
  viewport: ViewportMetrics,
  menuRect: MenuRect | null
): GameHudLayout {
  const { width, height, safeTop, safeBottom } = viewport;
  const padX = Math.max(10, Math.round(width * 0.032));

  const topStart = Math.max(safeTop + 8, menuRect ? menuRect.top : 12);
  const topHeight = menuRect ? Math.max(38, menuRect.height + 6) : 44;
  const hudSafeRight = menuRect ? width - menuRect.left + 8 : padX;

  const topBarRect: Rect = {
    x: padX,
    y: topStart,
    w: width - padX - hudSafeRight,
    h: topHeight,
  };

  const levelBadgeRect: Rect = {
    x: topBarRect.x,
    y: topBarRect.y,
    w: Math.min(186, topBarRect.w),
    h: topHeight,
  };

  // 第二行功能条：圆形 主页 / 选关 按钮 + 右侧 加速胶囊 / 圆形设置
  const subY = topStart + topHeight + 10;
  const subH = 40;
  const homeBtnRect: Rect = { x: padX, y: subY, w: subH, h: subH };
  const levelsBtnRect: Rect = { x: padX + subH + 10, y: subY, w: subH, h: subH };
  const settingsBtnRect: Rect = { x: width - padX - subH, y: subY, w: subH, h: subH };
  const speedUpBtnRect: Rect = {
    x: settingsBtnRect.x - 106,
    y: subY,
    w: 96,
    h: subH,
  };

  const bannerReserveH = IAA_STRATEGY.BANNER_SAFE_HEIGHT + safeBottom;
  const bannerReserveY = height - bannerReserveH;

  const toolbarH = 76;
  const toolbarY = bannerReserveY - toolbarH - 4;
  const toolbarRect: Rect = {
    x: padX,
    y: toolbarY,
    w: width - padX * 2,
    h: toolbarH,
  };

  // 道具托盘内 4 个方形糖果按钮
  const gap = 10;
  const innerPad = 10;
  const btnH = toolbarH - 22;
  const btnW = Math.min(76, (toolbarRect.w - innerPad * 2 - gap * 3) / 4);
  const rowW = btnW * 4 + gap * 3;
  const rowX = toolbarRect.x + (toolbarRect.w - rowW) / 2;
  const boosterButtons = BOOSTERS_CONFIG.map((b, i) => ({
    id: b.id,
    rect: {
      x: rowX + i * (btnW + gap),
      y: toolbarRect.y + 8,
      w: btnW,
      h: btnH,
    },
  }));

  const boardTop = subY + subH + 10;
  const boardBottom = toolbarY - 6;
  const boardRect: Rect = {
    x: padX,
    y: boardTop,
    w: width - padX * 2,
    h: Math.max(240, boardBottom - boardTop),
  };

  return {
    viewport,
    topBarRect,
    levelBadgeRect,
    speedUpBtnRect,
    settingsBtnRect,
    homeBtnRect,
    levelsBtnRect,
    boardRect,
    toolbarRect,
    boosterButtons,
    bannerReserveY,
  };
}
