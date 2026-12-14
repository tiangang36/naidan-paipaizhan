import { getCarColor } from '../config/colors';
import type { CarSortSimulation } from '../core/simulation';
import { HolderType } from '../core/types';
import type { ViewportMetrics } from '../platform/types';
import { fillRoundRect, strokeRoundRect, type Rect } from './canvasUtils';
import type { BoardRenderer3D } from './three/boardRenderer3D';
import { FONT, INK, NUM_FONT, fillEllipse } from './ui/cartoonKit';

function drawMiniPill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  bg: string,
  fg: string,
  label: string,
  font: string,
  borderColor = INK,
  dashed = false
): void {
  const x = cx - w / 2;
  const y = cy - h / 2;
  const r = h / 2;
  fillRoundRect(ctx, x, y + 1.8, w, h, r, 'rgba(70, 40, 15, 0.22)');
  fillRoundRect(ctx, x, y, w, h, r, bg);
  if (dashed) {
    ctx.save();
    ctx.setLineDash([4, 3]);
    strokeRoundRect(ctx, x, y, w, h, r, borderColor, 1.8);
    ctx.restore();
  } else {
    fillRoundRect(ctx, x + 3, y + 2, w - 6, h * 0.34, r * 0.5, 'rgba(255, 255, 255, 0.32)');
    strokeRoundRect(ctx, x, y, w, h, r, borderColor, 1.8);
  }
  ctx.fillStyle = fg;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 0.5);
}

function drawMiniCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  bg: string,
  fg: string,
  label: string,
  font: string,
  borderColor = INK
): void {
  ctx.fillStyle = 'rgba(70, 40, 15, 0.22)';
  ctx.beginPath();
  ctx.arc(cx, cy + 1.8, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  fillEllipse(ctx, cx - radius * 0.26, cy - radius * 0.42, radius * 0.36, radius * 0.18, 'rgba(255, 255, 255, 0.48)');

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 0.5);
}

function drawColorLockBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  fillHex: string
): void {
  const u = size / 24;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 金属锁梁（先描暖棕边，再描银白高亮）
  const drawShackle = () => {
    ctx.beginPath();
    ctx.arc(cx, cy - 3 * u, 5.4 * u, Math.PI, Math.PI * 2);
  };
  drawShackle();
  ctx.lineWidth = 4.6 * u;
  ctx.strokeStyle = INK;
  ctx.stroke();
  drawShackle();
  ctx.lineWidth = 2.2 * u;
  ctx.strokeStyle = '#F1F5F9';
  ctx.stroke();

  // 锁体底投影 + 目标色锁身 + 高光 + 暖棕描边
  const bw = 16.5 * u;
  const bh = 12.5 * u;
  const bx = cx - bw / 2;
  const by = cy - 2.5 * u;
  fillRoundRect(ctx, bx, by + 1.8 * u, bw, bh, 3.6 * u, 'rgba(70, 40, 15, 0.24)');
  fillRoundRect(ctx, bx, by, bw, bh, 3.6 * u, fillHex);
  fillRoundRect(ctx, bx + 2 * u, by + 1.6 * u, bw - 4 * u, 3.2 * u, 1.8 * u, 'rgba(255, 255, 255, 0.36)');
  strokeRoundRect(ctx, bx, by, bw, bh, 3.6 * u, INK, 2);

  // 中心锁孔（无数字）
  const ky = by + bh * 0.45;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(cx, ky, 2.0 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - 1.1 * u, ky + 0.5 * u);
  ctx.lineTo(cx + 1.1 * u, ky + 0.5 * u);
  ctx.lineTo(cx + 1.5 * u, ky + 4.3 * u);
  ctx.lineTo(cx - 1.5 * u, ky + 4.3 * u);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderBoardOverlays2D(
  ctx: CanvasRenderingContext2D,
  sim: CarSortSimulation,
  board3D: BoardRenderer3D,
  viewport: ViewportMetrics,
  boardRect: Rect
): void {
  // 1. 仅保留必要的极简数字/状态角标，避免文字胶囊遮挡 3D 原版机关道具造型
  for (const h of sim.holders) {
    const box = sim.getHolderWorldBox(h);

    if (h.holderType === HolderType.ExtraHolder && !h.active) {
      // 未激活额外蛋窝保持隐藏提示，复活后照常显示与承接奶蛋
      continue;
    }

    if (h.holderType === HolderType.Tunnel) {
      const remain = h.units.length + h.dispatchQueue.length;
      const p = board3D.projectWorldToScreen(box.centerX, box.centerY, 2.72, viewport);
      const label = `${remain}`;
      const font = `900 11px ${NUM_FONT}`;
      ctx.font = font;
      const pw = Math.max(24, ctx.measureText(label).width + 12);
      drawMiniPill(ctx, p.x, p.y, pw, 18, '#3B425E', '#FFFFFF', label, font);
    } else if (h.holderType === HolderType.OpenTunnel) {
      const remain = h.units.length + h.dispatchQueue.length;
      const rx = box.backX + box.dirX * 0.7;
      const ry = box.backY + box.dirY * 0.7;
      const p = board3D.projectWorldToScreen(rx, ry, 2.12, viewport);
      const label = `${remain}`;
      const font = `900 11px ${NUM_FONT}`;
      ctx.font = font;
      const pw = Math.max(24, ctx.measureText(label).width + 12);
      drawMiniPill(ctx, p.x, p.y, pw, 18, '#389DF2', '#FFFFFF', label, font);
    }

    if (h.customColorId !== null) {
      const spec = getCarColor(h.customColorId);
      const rx = box.backX + box.dirX * 0.7;
      const ry = box.backY + box.dirY * 0.7;
      const p = board3D.projectWorldToScreen(rx, ry, 0.72, viewport);
      const label = `#${spec.id}`;
      const font = `900 10px ${NUM_FONT}`;
      ctx.font = font;
      const pw = Math.max(26, ctx.measureText(label).width + 10);
      drawMiniPill(ctx, p.x, p.y, pw, 17, spec.fill, spec.text, label, font);
    }

    if (h.completed) {
      const p = board3D.projectWorldToScreen(box.centerX, box.centerY, 1.9, viewport);
      drawMiniCircle(ctx, p.x, p.y, 10.5, '#4DBB2C', '#FFFFFF', '✓', `900 11px ${FONT}`);
    }

    // 仅对带计数耐久度的锁具渲染极简数字角标，其余全靠 3D 机关模型直观表达
    if (h.lockedByCount > 0) {
      const p = board3D.projectWorldToScreen(box.frontX, box.frontY, 0.96, viewport);
      const label = `×${h.lockedByCount}`;
      const font = `900 10px ${NUM_FONT}`;
      ctx.font = font;
      const pw = Math.max(26, ctx.measureText(label).width + 10);
      drawMiniPill(ctx, p.x, p.y, pw, 18, '#3B425E', '#FFFFFF', label, font);
    } else if (h.lockedByColorCount > 0 && h.lockedByColorId !== null) {
      const spec = getCarColor(h.lockedByColorId);
      const p = board3D.projectWorldToScreen(box.frontX, box.frontY, 0.96, viewport);
      drawColorLockBadge(ctx, p.x, p.y, 22, spec.fill);
    } else if (h.coveredDurability > 0) {
      const p = board3D.projectWorldToScreen(box.centerX, box.centerY, 2.48, viewport);
      drawMiniCircle(ctx, p.x, p.y, 10.5, '#389DF2', '#FFFFFF', `${h.coveredDurability}`, `900 11px ${NUM_FONT}`);
    } else if (h.conveyorBlockedDurability > 0) {
      const p = board3D.projectWorldToScreen(box.frontX, box.frontY, 2.02, viewport);
      drawMiniCircle(ctx, p.x, p.y, 10.5, '#FFD02E', INK, `${h.conveyorBlockedDurability}`, `900 10px ${NUM_FONT}`);
    }

    if (sim.levelData.isShowcase && h.showcaseTag) {
      const isInnerBay =
        box.centerX >= 12 && box.centerX <= 30 && box.centerY >= 16 && box.centerY <= 36;
      const labelX = isInnerBay ? box.centerX : box.backX - box.dirX * 1.55;
      const labelY = isInnerBay
        ? box.centerY > 26
          ? box.centerY + 2.45
          : box.centerY - 2.45
        : box.backY - box.dirY * 1.55;
      const p = board3D.projectWorldToScreen(labelX, labelY, 0.2, viewport);
      const font = `800 9px ${FONT}`;
      ctx.font = font;
      const pw = Math.ceil(ctx.measureText(h.showcaseTag).width + 12);
      drawMiniPill(ctx, p.x, p.y, pw, 16, '#FFF8EA', INK, h.showcaseTag, font, INK);
    }
  }

  void boardRect;
}
