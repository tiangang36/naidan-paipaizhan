import type { AssetManager } from '../assets/assetManager';
import { getCarColor } from '../config/colors';
import { BINARY_FEEL_CONSTANTS } from '../config/feel';
import type { CarSortSimulation } from '../core/simulation';
import { SplinePath } from '../core/splinePath';
import { HolderType, type HolderRuntime } from '../core/types';
import {
  drawNineSlice,
  fillRoundRect,
  roundRectPath,
  strokeRoundRect,
  type Rect,
} from './canvasUtils';

export interface CameraTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  minX: number;
  maxY: number;
}

export function computeBoardCamera(
  sim: CarSortSimulation,
  boardRect: Rect
): CameraTransform {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const pt of sim.spline.points) {
    minX = Math.min(minX, pt.x - 1.8);
    maxX = Math.max(maxX, pt.x + 1.8);
    minY = Math.min(minY, pt.y - 1.8);
    maxY = Math.max(maxY, pt.y + 1.8);
  }

  for (const h of sim.holders) {
    const box = sim.getHolderWorldBox(h);
    const isHoriz = Math.abs(box.dirX) > Math.abs(box.dirY);
    const halfX = (isHoriz ? box.length : box.width) / 2 + 0.35;
    const halfY = (isHoriz ? box.width : box.length) / 2 + 0.35;
    minX = Math.min(minX, box.centerX - halfX);
    maxX = Math.max(maxX, box.centerX + halfX);
    minY = Math.min(minY, box.centerY - halfY);
    maxY = Math.max(maxY, box.centerY + halfY);
  }

  const capPos = sim.getCapacityIndicatorWorldPos();
  minX = Math.min(minX, capPos.x - 2);
  maxX = Math.max(maxX, capPos.x + 2);
  minY = Math.min(minY, capPos.y - 1.5);
  maxY = Math.max(maxY, capPos.y + 1.5);

  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 20;
    minY = 0;
    maxY = 20;
  }

  const worldW = Math.max(8, maxX - minX);
  const worldH = Math.max(8, maxY - minY);
  const pad = 8;
  const availW = Math.max(80, boardRect.w - pad * 2);
  const availH = Math.max(80, boardRect.h - pad * 2);
  const scale = Math.min(availW / worldW, availH / worldH);

  const usedW = worldW * scale;
  const usedH = worldH * scale;
  const offsetX = boardRect.x + (boardRect.w - usedW) / 2;
  const offsetY = boardRect.y + (boardRect.h - usedH) / 2;

  return { scale, offsetX, offsetY, minX, maxY };
}

export function worldToScreen(
  cam: CameraTransform,
  wx: number,
  wy: number
): { x: number; y: number } {
  return {
    x: cam.offsetX + (wx - cam.minX) * cam.scale,
    y: cam.offsetY + (cam.maxY - wy) * cam.scale,
  };
}

export function getHolderScreenRect(
  sim: CarSortSimulation,
  cam: CameraTransform,
  h: HolderRuntime
): Rect {
  const box = sim.getHolderWorldBox(h);
  const center = worldToScreen(cam, box.centerX, box.centerY);
  const isHorizontal = Math.abs(box.dirX) > Math.abs(box.dirY);
  const wWorld = isHorizontal ? box.length : box.width;
  const hWorld = isHorizontal ? box.width : box.length;
  const w = Math.max(24, wWorld * cam.scale);
  const hPx = Math.max(24, hWorld * cam.scale);
  return {
    x: center.x - w / 2,
    y: center.y - hPx / 2,
    w,
    h: hPx,
  };
}

export function renderBoard(
  ctx: CanvasRenderingContext2D,
  sim: CarSortSimulation,
  cam: CameraTransform,
  boardRect: Rect,
  assets: AssetManager,
  timeSec: number
): void {
  const { scale } = cam;

  // 1. 吉卜力暖阳草地棋盘底板（柔和大面积低对比底）
  const boardGrad = ctx.createLinearGradient(
    boardRect.x,
    boardRect.y,
    boardRect.x,
    boardRect.y + boardRect.h
  );
  boardGrad.addColorStop(0, '#EAF2CD');
  boardGrad.addColorStop(1, '#DCE8B6');
  fillRoundRect(ctx, boardRect.x, boardRect.y, boardRect.w, boardRect.h, 20, boardGrad);
  strokeRoundRect(ctx, boardRect.x, boardRect.y, boardRect.w, boardRect.h, 20, '#B88E5A', 2.5);
  drawMeadowTufts(ctx, boardRect);

  // 2. 车位前端与轨道之间的严格横平竖直短接驳口（holderConnect）
  ctx.save();
  ctx.strokeStyle = sim.isWarningActive ? '#8C434B' : '#607288';
  ctx.lineCap = 'butt';
  for (const h of sim.holders) {
    if (!h.active && h.holderType === HolderType.ExtraHolder) continue;
    const box = sim.getHolderWorldBox(h);
    const front = worldToScreen(cam, box.frontX, box.frontY);
    const attach = worldToScreen(cam, h.attachPoint.x, h.attachPoint.y);
    ctx.lineWidth = Math.max(12, box.width * 0.56 * scale);
    ctx.beginPath();
    ctx.moveTo(front.x, front.y);
    ctx.lineTo(attach.x, attach.y);
    ctx.stroke();
  }
  ctx.restore();

  // 3. 环形/传送门主干道
  drawConveyorRoad(ctx, sim, cam, timeSec);

  // 4. 停车位底座与车位内部车辆
  const eligibleShuffleIds = sim.shuffleSelecting
    ? new Set(sim.getShuffleEligibleHolders().map((h) => h.id))
    : null;

  for (const h of sim.holders) {
    drawHolderAndUnits(ctx, sim, h, cam, assets, timeSec, eligibleShuffleIds);
  }

  // 5. 公路上行驶/入库/撤销/消色中的车辆（加长加宽以便清晰辨认颜色与车型）
  const roadW = Math.max(22, scale * 2.85);
  const cellLenPx = sim.getConveyorCellLength() * scale;
  const maxCarW = Math.max(16, cellLenPx * 0.84);
  const baseCarW = Math.min(Math.max(22, scale * 2.45), maxCarW);
  const baseCarH = Math.min(roadW * 0.76, baseCarW * 0.74);
  for (const car of sim.conveyorVehicles) {
    const pos = worldToScreen(cam, car.x, car.y);
    const screenAngle = -car.angle;
    const carW = baseCarW * car.scale;
    const carH = baseCarH * car.scale;
    drawSimple2DCar(
      ctx,
      pos.x,
      pos.y,
      carW,
      carH,
      screenAngle,
      car.colorId,
      false,
      assets,
      sim.feel.showColorNumbers
    );
  }

  // 6. 道路容量徽章
  drawCapacityBadge(ctx, sim, cam, boardRect);
}

function drawMeadowTufts(ctx: CanvasRenderingContext2D, boardRect: Rect): void {
  const spots = [
    [0.06, 0.08],
    [0.92, 0.1],
    [0.08, 0.91],
    [0.91, 0.89],
    [0.5, 0.06],
    [0.18, 0.52],
    [0.83, 0.56],
  ];
  ctx.save();
  ctx.strokeStyle = 'rgba(116, 152, 74, 0.35)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  for (const [rx, ry] of spots) {
    const gx = boardRect.x + boardRect.w * rx;
    const gy = boardRect.y + boardRect.h * ry;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx - 3, gy - 6);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + 1, gy - 7);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + 4, gy - 5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawConveyorRoad(
  ctx: CanvasRenderingContext2D,
  sim: CarSortSimulation,
  cam: CameraTransform,
  timeSec: number
): void {
  const pts = sim.spline.points.map((p) => worldToScreen(cam, p.x, p.y));
  if (pts.length < 2) return;

  const roadW = Math.max(22, cam.scale * 2.85);
  const pulse = 0.5 + 0.5 * Math.sin((timeSec / BINARY_FEEL_CONSTANTS.WARNING_PULSE_HALF_DURATION) * Math.PI);

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const traceRoad = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    if (sim.spline.isClosed) ctx.closePath();
  };

  // 外缘路肩（危急时红警脉冲！）
  traceRoad();
  ctx.strokeStyle = sim.isWarningActive
    ? `rgba(239, 68, 68, ${0.45 + pulse * 0.55})`
    : '#94A3B8';
  ctx.lineWidth = roadW + (sim.isWarningActive ? 8 : 5);
  ctx.stroke();

  // 吉卜力石板蓝主路面
  traceRoad();
  ctx.strokeStyle = sim.isWarningActive ? '#6A3238' : '#51637A';
  ctx.lineWidth = roadW;
  ctx.stroke();

  // 中心静态虚线（仅蛋仔运动，路面标记静止）
  traceRoad();
  ctx.strokeStyle = sim.isWarningActive ? '#FCA5A5' : '#E2E8F0';
  ctx.lineWidth = Math.max(1.5, roadW * 0.12);
  ctx.setLineDash([8, 10]);
  ctx.lineDashOffset = 0;
  ctx.stroke();
  ctx.setLineDash([]);
  void timeSec;

  // 开放式传送门出入口光环
  if (!sim.spline.isClosed) {
    const startPt = pts[0];
    const endPt = pts[pts.length - 1];
    drawPortalGate(ctx, startPt.x, startPt.y, roadW * 0.58, '#22C55E', 'IN');
    drawPortalGate(ctx, endPt.x, endPt.y, roadW * 0.58, '#F97316', 'OUT');
  }

  // 沿公路中段绘制小方向箭头
  for (let i = 0; i < sim.spline.segments.length; i++) {
    const seg = sim.spline.segments[i];
    if (seg.len < 2.2) continue;
    const mid = worldToScreen(
      cam,
      (seg.ax + seg.bx) / 2,
      (seg.ay + seg.by) / 2
    );
    ctx.save();
    ctx.translate(mid.x, mid.y);
    ctx.rotate(-seg.angle);
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    const s = Math.max(4, roadW * 0.24);
    ctx.beginPath();
    ctx.moveTo(s, 0);
    ctx.lineTo(-s * 0.6, -s * 0.65);
    ctx.lineTo(-s * 0.6, s * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawPortalGate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  tag: string
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 ${Math.max(8, Math.round(r * 0.65))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, x, y + 0.5);
  ctx.restore();
}

function drawHolderAndUnits(
  ctx: CanvasRenderingContext2D,
  sim: CarSortSimulation,
  h: HolderRuntime,
  cam: CameraTransform,
  assets: AssetManager,
  timeSec: number,
  eligibleShuffleIds: Set<number> | null
): void {
  const rect = getHolderScreenRect(sim, cam, h);
  const isLocked = sim.isHolderLocked(h);

  // Q 弹缩放（0.25s, 7.5%）
  let bounceScale = 1;
  if (h.bounceTimer > 0) {
    const p = h.bounceTimer / BINARY_FEEL_CONSTANTS.BOUNCE_DURATION;
    bounceScale = 1 + Math.sin(p * Math.PI) * BINARY_FEEL_CONSTANTS.BOUNCE_INTENSITY;
  }

  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(bounceScale, bounceScale);
  ctx.translate(-cx, -cy);

  if (eligibleShuffleIds && !eligibleShuffleIds.has(h.id)) {
    ctx.globalAlpha = 0.35;
  }

  // ExtraHolder 未激活态：仅隐藏占位提示框，保留完整复活开启功能
  if (h.holderType === HolderType.ExtraHolder && !h.active) {
    ctx.restore();
    return;
  }

  // 车位底座图片或极简几何
  const holderKey =
    h.holderType === HolderType.Tunnel
      ? 'holder_tunnel'
      : h.holderType === HolderType.ExtraHolder
        ? 'holder_extra'
        : 'holder_default';
  const holderImg = assets.getSprite(holderKey);

  if (holderImg) {
    fillRoundRect(ctx, rect.x, rect.y + 2.5, rect.w, rect.h, 8, 'rgba(65,45,25,0.2)');
    const borderSlice = Math.max(8, Math.min(11, cam.scale * 0.85));
    drawNineSlice(ctx, holderImg, rect.x, rect.y, rect.w, rect.h, borderSlice, 28);
    if (h.completed) {
      fillRoundRect(ctx, rect.x + 2, rect.y + 2, rect.w - 4, rect.h - 4, 6, 'rgba(16, 185, 129, 0.16)');
      strokeRoundRect(ctx, rect.x, rect.y, rect.w, rect.h, 8, '#10B981', 2.6);
    } else if (h.customColorId !== null) {
      const spec = getCarColor(h.customColorId);
      strokeRoundRect(ctx, rect.x, rect.y, rect.w, rect.h, 8, spec.fill, 2.6);
    }
  } else {
    let fill = '#FFFFFF';
    let border = '#C7B8A8';

    if (h.completed) {
      fill = '#ECFDF5';
      border = '#10B981';
    } else if (h.holderType === HolderType.Tunnel) {
      fill = '#DCE4F0';
      border = '#64748B';
    } else if (h.holderType === HolderType.ExtraHolder) {
      fill = '#FEF3C7';
      border = '#F59E0B';
    } else if (h.customColorId !== null) {
      const spec = getCarColor(h.customColorId);
      fill = `${spec.light}44`;
      border = spec.fill;
    }

    if (eligibleShuffleIds && eligibleShuffleIds.has(h.id)) {
      border = '#3B82F6';
    }

    fillRoundRect(ctx, rect.x, rect.y + 2, rect.w, rect.h, 8, 'rgba(60,40,25,0.14)');
    fillRoundRect(ctx, rect.x, rect.y, rect.w, rect.h, 8, fill);
    strokeRoundRect(
      ctx,
      rect.x,
      rect.y,
      rect.w,
      rect.h,
      8,
      border,
      h.completed || h.customColorId !== null ? 2.8 : 1.8
    );
  }

  // Shuffle 呼吸高亮边框
  if (eligibleShuffleIds && eligibleShuffleIds.has(h.id)) {
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 8);
    strokeRoundRect(ctx, rect.x - 2, rect.y - 2, rect.w + 4, rect.h + 4, 10, '#2563EB', 2 + pulse * 1.5);
  }

  // 朝向出口提示小圆点（已完成锁定车位隐藏出口点）
  const dir = SplinePath.directionVector(h.directionValue);
  if (!h.completed) {
    const exitX = cx + dir.dx * (rect.w * 0.45);
    const exitY = cy - dir.dy * (rect.h * 0.45);
    ctx.fillStyle = h.holderType === HolderType.Tunnel ? '#475569' : '#10B981';
    ctx.beginPath();
    ctx.arc(exitX, exitY, Math.max(2.5, Math.min(rect.w, rect.h) * 0.08), 0, Math.PI * 2);
    ctx.fill();
  }

  // 绘制车位内的车辆（按加长加宽后的槽位尺寸自适应填充，保持高可读性）
  const box = sim.getHolderWorldBox(h);
  const cols = Math.max(1, h.width);
  const rows = Math.max(1, Math.ceil(h.capacity / cols));
  const slotLenPx = ((box.length * 0.84) / rows) * cam.scale;
  const slotWidPx = ((box.width * 0.78) / cols) * cam.scale;
  const carW = Math.max(16, Math.min(cam.scale * 1.92, slotLenPx * 0.94));
  const carH = Math.max(12, Math.min(carW * 0.76, slotWidPx * 0.84));
  // 车在车位内车头朝向出口（Unity direction -> 屏幕旋转角）
  const dirAngleScreen = Math.atan2(-dir.dy, dir.dx);

  let shuffleOffsetX = 0;
  let shuffleOffsetY = 0;
  if (sim.shuffleAnim && sim.shuffleAnim.holderId === h.id) {
    const p = sim.shuffleAnim.elapsed / sim.shuffleAnim.totalDuration;
    shuffleOffsetY = -Math.sin(p * Math.PI) * cam.scale * 0.6;
  }

  const visibleUnits = sim.getVisibleHolderUnits(h);
  for (const item of visibleUnits) {
    const u = item.unit;
    const wPos = sim.getSlotWorldPos(h, item.slotIndex);
    const sPos = worldToScreen(cam, wPos.x, wPos.y);
    // 若车辆已触发发车但入口轨道暂时被占用，在原地呈现轻微“准备向前起步”的微颤提示，绝不凭空消失
    let waitNudgeX = 0;
    let waitNudgeY = 0;
    if (item.isNextToExit) {
      const nudge = Math.sin(timeSec * 18) * 1.4;
      waitNudgeX = dir.dx * nudge;
      waitNudgeY = -dir.dy * nudge;
    }
    drawSimple2DCar(
      ctx,
      sPos.x + shuffleOffsetX + waitNudgeX,
      sPos.y + shuffleOffsetY + waitNudgeY,
      carW,
      carH,
      dirAngleScreen,
      u.colorId,
      u.hidden,
      assets,
      sim.feel.showColorNumbers
    );
  }

  // 隧道顶部标记
  if (h.holderType === HolderType.Tunnel) {
    const remainTunnelCount = h.units.length + h.dispatchQueue.length;
    fillRoundRect(ctx, rect.x + 2, rect.y + 2, rect.w - 4, 13, 5, 'rgba(51,65,85,0.85)');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 8px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`隧道(${remainTunnelCount})`, cx, rect.y + 8.5);
  }

  // 限定色车位标记
  if (h.customColorId !== null) {
    const spec = getCarColor(h.customColorId);
    fillRoundRect(ctx, cx - 16, rect.y - 7, 32, 14, 7, spec.fill);
    ctx.fillStyle = spec.text;
    ctx.font = '800 8px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`仅${spec.id}号`, cx, rect.y);
  }

  // 归位完成锁定角标（保留车位内 8 辆车清晰可见）
  if (h.completed) {
    const badgeR = 8;
    const bx = rect.x + rect.w - 4;
    const by = rect.y + 4;
    ctx.fillStyle = '#10B981';
    ctx.beginPath();
    ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✓', bx, by + 0.5);
  }

  // 锁定蒙版（LockedHolder / ColorLockedHolder）
  if (isLocked) {
    fillRoundRect(ctx, rect.x, rect.y, rect.w, rect.h, 8, 'rgba(30, 27, 38, 0.62)');
    const lockColor =
      h.lockedByColorId !== null ? getCarColor(h.lockedByColorId).fill : '#64748B';
    const lockText =
      h.lockedByColorId !== null
        ? '🔒'
        : `🔒×${h.lockedByCount}`;
    const pillW = Math.max(24, rect.w - 6);
    fillRoundRect(ctx, cx - pillW / 2, cy - 9, pillW, 18, 9, lockColor);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.max(8, Math.min(10, Math.round(rect.w * 0.22)))}px "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lockText, cx, cy);
  }

  ctx.restore();
}

export function drawSimple2DCar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  angleRad: number,
  colorId: number,
  hidden: boolean,
  assets: AssetManager,
  showColorNumber: boolean
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);

  if (hidden) {
    const hiddenImg = assets.getSprite('unit_hidden');
    if (hiddenImg) {
      ctx.drawImage(hiddenImg, -w / 2, -h / 2, w, h);
    } else {
      fillRoundRect(ctx, -w / 2, -h / 2, w, h, 4, '#64748B');
      strokeRoundRect(ctx, -w / 2, -h / 2, w, h, 4, '#FFFFFF', 1.2);
      ctx.rotate(-angleRad);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = `900 ${Math.max(8, Math.round(h * 0.72))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 0.5);
    }
    ctx.restore();
    return;
  }

  const carImg = assets.getSprite(`car_color_${colorId}`);
  if (carImg) {
    ctx.drawImage(carImg, -w / 2, -h / 2, w, h);
    ctx.restore();
    return;
  }

  const spec = getCarColor(colorId);
  // 极简清晰 2D 俯视小车（车头朝右 +X）
  fillRoundRect(ctx, -w / 2, -h / 2 + 1.5, w, h, 4, spec.dark);
  fillRoundRect(ctx, -w / 2, -h / 2, w, h - 1, 4, spec.fill);

  // 挡风玻璃（靠近车头右侧）
  ctx.fillStyle = 'rgba(224, 247, 255, 0.9)';
  roundRectPath(ctx, w * 0.1, -h * 0.34, w * 0.24, h * 0.64, 2);
  ctx.fill();

  // 车前大灯
  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(w * 0.42, -h * 0.32, Math.max(1.5, w * 0.08), Math.max(1.5, h * 0.22));
  ctx.fillRect(w * 0.42, h * 0.1, Math.max(1.5, w * 0.08), Math.max(1.5, h * 0.22));

  if (showColorNumber) {
    ctx.rotate(-angleRad);
    ctx.fillStyle = spec.text;
    ctx.font = `900 ${Math.max(7, Math.round(h * 0.55))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(colorId), 0, 0);
  }

  ctx.restore();
}

function drawCapacityBadge(
  ctx: CanvasRenderingContext2D,
  sim: CarSortSimulation,
  cam: CameraTransform,
  boardRect: Rect
): void {
  const rawPos = sim.getCapacityIndicatorWorldPos();
  const p = worldToScreen(cam, rawPos.x, rawPos.y);
  // 限制在 boardRect 安全范围内避免越界到 HUD
  const sx = Math.max(boardRect.x + 48, Math.min(boardRect.x + boardRect.w - 48, p.x));
  const sy = Math.max(boardRect.y + 16, Math.min(boardRect.y + boardRect.h - 16, p.y));

  const w = 88;
  const h = 24;
  fillRoundRect(
    ctx,
    sx - w / 2,
    sy - h / 2,
    w,
    h,
    12,
    sim.isWarningActive ? '#EF4444' : 'rgba(30, 41, 59, 0.88)'
  );
  strokeRoundRect(ctx, sx - w / 2, sy - h / 2, w, h, 12, '#FFFFFF', 1.5);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 11px "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const speedTag = sim.isFastGame ? ' ⚡终局' : sim.speedBoostRemainingSec > 0 ? ' ⚡加速' : '';
  ctx.fillText(`路容 ${sim.usedConveyorCapacity}/${sim.maxConveyorCapacity}${speedTag}`, sx, sy);
}
