/**
 * 卡通风 UI 绘制工具集（纯 Canvas 2D 矢量绘制，兼容 Web 与 wx.createCanvas()）
 *
 * 设计语言：
 * - 暖棕色粗描边（INK）+ 2.5D 厚底投影 + 顶部果冻高光
 * - 白字 + 同色系深色描边的“糖果字”
 * - 不依赖 emoji（微信真机字体差异大），全部图标为矢量绘制
 */
import { roundRectPath, type Rect } from '../canvasUtils';

export const INK = '#5B3A1E';
export const INK_SOFT = 'rgba(91, 58, 30, 0.22)';
export const FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
export const NUM_FONT = '"Arial Rounded MT Bold", "Arial Black", "PingFang SC", sans-serif';

export const CREAM = '#FFF8EA';
export const CREAM_DEEP = '#FFE9C2';

export interface CartoonStyle {
  top: string;
  bottom: string;
  base: string;
  /** 文字描边色（默认 base） */
  textStroke?: string;
  textColor?: string;
}

export const BTN: Record<
  'green' | 'orange' | 'blue' | 'pink' | 'purple' | 'red' | 'yellow' | 'cream' | 'grey',
  CartoonStyle
> = {
  green: { top: '#9BEA5A', bottom: '#4DBB2C', base: '#2E8A1C' },
  orange: { top: '#FFC94D', bottom: '#FF9520', base: '#D0680C' },
  blue: { top: '#7DD5FF', bottom: '#389DF2', base: '#2168BF' },
  pink: { top: '#FFA9CB', bottom: '#FF6BA4', base: '#CF4682' },
  purple: { top: '#CDA8FF', bottom: '#9A68F2', base: '#6A40C0' },
  red: { top: '#FF9A86', bottom: '#F2544F', base: '#B8302F' },
  yellow: { top: '#FFF07A', bottom: '#FFD02E', base: '#C99A06', textColor: '#7A4A06', textStroke: '#FFF7C2' },
  cream: { top: '#FFFDF6', bottom: '#FFEACB', base: '#D9A867', textColor: '#7A4A22', textStroke: '#FFFFFF' },
  grey: { top: '#EDEAE6', bottom: '#CFC9C2', base: '#9A928A', textColor: '#7A726A', textStroke: '#FFFFFF' },
};

// ============================== 基础工具 ==============================

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp01(t) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
}

export function easeOutCubic(t: number): number {
  const x = 1 - clamp01(t);
  return 1 - x * x * x;
}

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixColor(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const bl = Math.round(b1 + (b2 - b1) * t);
  return `rgb(${r},${g},${bl})`;
}

export function lighten(hex: string, t: number): string {
  return mixColor(hex, '#FFFFFF', t);
}

export function darken(hex: string, t: number): string {
  return mixColor(hex, '#000000', t);
}

export function ellipsePath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(rx, ry);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.restore();
}

export function fillEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string
): void {
  ellipsePath(ctx, cx, cy, rx, ry);
  ctx.fillStyle = fill;
  ctx.fill();
}

function circle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(0.1, r), 0, Math.PI * 2);
}

/** 缩放变换：以 (cx, cy) 为中心 */
export function withScale(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  fn: () => void
): void {
  if (Math.abs(s - 1) < 0.001) {
    fn();
    return;
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.translate(-cx, -cy);
  fn();
  ctx.restore();
}

// ============================== 糖果字 ==============================

export interface CartoonTextOpts {
  size: number;
  color?: string;
  stroke?: string;
  strokeWidth?: number;
  weight?: number;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  shadow?: boolean;
  maxWidth?: number;
  font?: string;
}

/** 白字 + 粗描边 + 底部投影的卡通字，返回实际字号 */
export function drawCartoonText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: CartoonTextOpts
): number {
  let size = opts.size;
  const weight = opts.weight ?? 900;
  const family = opts.font ?? FONT;
  ctx.font = `${weight} ${size}px ${family}`;
  if (opts.maxWidth) {
    let w = ctx.measureText(text).width;
    while (w > opts.maxWidth && size > 8) {
      size -= 1;
      ctx.font = `${weight} ${size}px ${family}`;
      w = ctx.measureText(text).width;
    }
  }
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = opts.baseline ?? 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  const stroke = opts.stroke ?? INK;
  const sw = opts.strokeWidth ?? Math.max(2, size * 0.26);
  if (opts.shadow !== false && sw > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = sw;
    ctx.strokeText(text, x, y + Math.max(1.5, size * 0.09));
    ctx.fillStyle = stroke;
    ctx.fillText(text, x, y + Math.max(1.5, size * 0.09));
  }
  if (sw > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = sw;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = opts.color ?? '#FFFFFF';
  ctx.fillText(text, x, y);
  return size;
}

/** 普通实色字（不描边） */
export function drawPlainText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  weight = 800,
  align: CanvasTextAlign = 'center'
): void {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

// ============================== 按钮 ==============================

export type IconFn = (ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) => void;

export interface CartoonButtonOpts {
  label?: string;
  subLabel?: string;
  fontSize?: number;
  icon?: IconFn;
  iconSize?: number;
  pressed?: boolean;
  radius?: number;
  disabled?: boolean;
  /** 呼吸放大幅度（0 关闭），传入当前秒数驱动 */
  breathe?: number;
  timeSec?: number;
}

export function drawCartoonButton(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  style: CartoonStyle,
  opts: CartoonButtonOpts = {}
): void {
  const { x, y, w, h } = rect;
  const radius = opts.radius ?? Math.min(h / 2, 22);
  const depth = Math.max(3, Math.min(7, h * 0.13));
  const press = opts.pressed ? depth * 0.65 : 0;
  const breatheScale =
    opts.breathe && opts.timeSec !== undefined ? 1 + Math.sin(opts.timeSec * 4.2) * opts.breathe : 1;

  ctx.save();
  if (opts.disabled) ctx.globalAlpha = 0.6;
  withScale(ctx, x + w / 2, y + h / 2, breatheScale, () => {
    // 落地投影
    roundRectPath(ctx, x + 2, y + depth + 3, w - 4, h, radius);
    ctx.fillStyle = 'rgba(70, 40, 15, 0.20)';
    ctx.fill();

    // 2.5D 厚底
    roundRectPath(ctx, x, y + depth, w, h, radius);
    ctx.fillStyle = style.base;
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // 主体
    const by = y + press;
    const grad = ctx.createLinearGradient(0, by, 0, by + h);
    grad.addColorStop(0, style.top);
    grad.addColorStop(1, style.bottom);
    roundRectPath(ctx, x, by, w, h, radius);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // 果冻高光
    ctx.save();
    roundRectPath(ctx, x, by, w, h, radius);
    ctx.clip();
    roundRectPath(ctx, x + 5, by + 3, w - 10, h * 0.42, Math.max(4, radius * 0.7));
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.fill();
    // 底部内阴影
    roundRectPath(ctx, x - 2, by + h - Math.max(4, h * 0.14), w + 4, h, radius);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fill();
    ctx.restore();

    // 左上角亮点
    const dotR = Math.max(1.6, Math.min(4, h * 0.075));
    if (w > h * 0.9) {
      fillEllipse(ctx, x + radius * 0.75 + 2, by + h * 0.26, dotR * 1.6, dotR, 'rgba(255,255,255,0.9)');
      circle(ctx, x + radius * 0.75 + 2 + dotR * 2.8, by + h * 0.24, dotR * 0.6);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fill();
    }

    // 内容
    const fontSize = opts.fontSize ?? Math.max(12, Math.round(h * 0.36));
    const iconSize = opts.icon ? opts.iconSize ?? Math.round(h * 0.56) : 0;
    const textColor = style.textColor ?? '#FFFFFF';
    const textStroke = style.textStroke ?? style.base;
    const cy = by + h / 2;

    if (opts.label) {
      ctx.font = `900 ${fontSize}px ${FONT}`;
      const tw = Math.min(ctx.measureText(opts.label).width, w - iconSize - 20);
      const gap = opts.icon ? 6 : 0;
      const total = iconSize + gap + tw;
      const startX = x + w / 2 - total / 2;
      const labelY = opts.subLabel ? by + h * 0.4 : cy + 1;
      if (opts.icon) opts.icon(ctx, startX + iconSize / 2, labelY, iconSize);
      drawCartoonText(ctx, opts.label, startX + iconSize + gap + tw / 2, labelY, {
        size: fontSize,
        color: textColor,
        stroke: textStroke,
        maxWidth: w - iconSize - 20,
      });
      if (opts.subLabel) {
        drawCartoonText(ctx, opts.subLabel, x + w / 2, by + h * 0.74, {
          size: Math.max(10, Math.round(fontSize * 0.6)),
          color: textColor,
          stroke: textStroke,
          strokeWidth: 3,
          shadow: false,
          maxWidth: w - 20,
        });
      }
    } else if (opts.icon) {
      opts.icon(ctx, x + w / 2, cy, iconSize);
    }
  });
  ctx.restore();
}

/** 圆形图标按钮 */
export function drawRoundIconButton(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  style: CartoonStyle,
  icon: IconFn,
  pressed = false
): void {
  drawCartoonButton(ctx, rect, style, {
    icon,
    iconSize: Math.round(Math.min(rect.w, rect.h) * 0.62),
    radius: Math.min(rect.w, rect.h) / 2,
    pressed,
  });
}

/** 文字链接型次要按钮（浅色描边胶囊） */
export function drawGhostButton(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  label: string,
  color = '#9C7A55'
): void {
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.h / 2);
  ctx.fillStyle = 'rgba(255, 236, 205, 0.7)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(156, 122, 85, 0.45)';
  ctx.stroke();
  drawPlainText(ctx, label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 0.5, 13, color, 800);
}

// ============================== 面板 & 缎带 ==============================

export function drawRibbon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  color: string,
  text: string,
  fontSize = 18
): void {
  const dark = darken(color, 0.32);
  const tailW = h * 0.75;
  const drop = h * 0.32;
  const left = cx - w / 2;
  const right = cx + w / 2;

  // 尾翼
  const drawTail = (dir: -1 | 1) => {
    const ex = dir < 0 ? left : right;
    ctx.beginPath();
    ctx.moveTo(ex - dir * tailW * 0.2, cy - h / 2 + drop);
    ctx.lineTo(ex + dir * tailW, cy - h / 2 + drop);
    ctx.lineTo(ex + dir * tailW * 0.62, cy + drop * 0.5);
    ctx.lineTo(ex + dir * tailW, cy + h / 2 + drop);
    ctx.lineTo(ex - dir * tailW * 0.2, cy + h / 2 + drop);
    ctx.closePath();
    ctx.fillStyle = dark;
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.stroke();
    // 折角
    ctx.beginPath();
    ctx.moveTo(ex, cy + h / 2);
    ctx.lineTo(ex - dir * tailW * 0.2, cy + h / 2 + drop);
    ctx.lineTo(ex, cy + h / 2 + drop);
    ctx.closePath();
    ctx.fillStyle = darken(color, 0.55);
    ctx.fill();
  };
  drawTail(-1);
  drawTail(1);

  // 主带
  const grad = ctx.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
  grad.addColorStop(0, lighten(color, 0.18));
  grad.addColorStop(1, color);
  roundRectPath(ctx, left, cy - h / 2, w, h, 9);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = INK;
  ctx.stroke();
  roundRectPath(ctx, left + 6, cy - h / 2 + 3, w - 12, h * 0.32, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fill();
  // 缝线
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.4;
  roundRectPath(ctx, left + 4, cy - h / 2 + 4, w - 8, h - 8, 6);
  ctx.stroke();
  ctx.restore();

  drawCartoonText(ctx, text, cx, cy + 1, {
    size: fontSize,
    stroke: dark,
    maxWidth: w - 24,
  });
}

export interface PanelOpts {
  title?: string;
  ribbonColor?: string;
  ribbonWidth?: number;
}

/** 奶油色卡通面板 + 顶部缎带标题 */
export function drawCartoonPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: PanelOpts = {}
): void {
  const r = 26;
  // 投影
  roundRectPath(ctx, x + 3, y + 9, w - 6, h, r);
  ctx.fillStyle = 'rgba(40, 20, 5, 0.28)';
  ctx.fill();

  // 外框（焦糖饼干边）
  const rim = ctx.createLinearGradient(0, y, 0, y + h);
  rim.addColorStop(0, '#FFE2A8');
  rim.addColorStop(1, '#F6BE6E');
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = rim;
  ctx.fill();
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // 内芯（奶油）
  const inset = 8;
  roundRectPath(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2, r - 7);
  ctx.fillStyle = CREAM;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(214, 160, 90, 0.75)';
  ctx.stroke();

  // 波点底纹
  ctx.save();
  roundRectPath(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2, r - 7);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 214, 150, 0.28)';
  const step = 26;
  for (let yy = y + inset + 10, row = 0; yy < y + h; yy += step, row++) {
    for (let xx = x + inset + (row % 2 ? step / 2 : 0); xx < x + w; xx += step) {
      circle(ctx, xx, yy, 3.2);
      ctx.fill();
    }
  }
  ctx.restore();

  // 顶部高光弧
  roundRectPath(ctx, x + 14, y + 3, w - 28, 5, 3);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fill();

  if (opts.title) {
    ctx.font = `900 19px ${FONT}`;
    const tw = ctx.measureText(opts.title).width;
    const rw = opts.ribbonWidth ?? Math.min(w - 30, Math.max(170, tw + 70));
    drawRibbon(ctx, x + w / 2, y + 2, rw, 44, opts.ribbonColor ?? '#FF8A3D', opts.title, 19);
  }
}

/** 红色圆形关闭按钮（右上角） */
export function drawCloseButton(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): Rect {
  drawRoundIconButton(ctx, { x: cx - r, y: cy - r, w: r * 2, h: r * 2 }, BTN.red, iconClose);
  return { x: cx - r - 6, y: cy - r - 6, w: r * 2 + 12, h: r * 2 + 12 };
}

/** 卡通胶囊标签 */
export function drawChip(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  bg: string,
  text: string,
  opts: { color?: string; stroke?: string; icon?: IconFn; fontSize?: number; outline?: string } = {}
): void {
  const { x, y, w, h } = rect;
  roundRectPath(ctx, x, y + 2.5, w, h, h / 2);
  ctx.fillStyle = 'rgba(70,40,15,0.18)';
  ctx.fill();
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = opts.outline ?? INK;
  ctx.stroke();
  roundRectPath(ctx, x + 4, y + 2, w - 8, h * 0.36, h * 0.2);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fill();

  const fs = opts.fontSize ?? Math.round(h * 0.46);
  const iconS = opts.icon ? Math.round(h * 0.7) : 0;
  ctx.font = `900 ${fs}px ${FONT}`;
  const tw = ctx.measureText(text).width;
  const gap = opts.icon && text ? 4 : 0;
  const sx = x + w / 2 - (iconS + gap + tw) / 2;
  if (opts.icon) opts.icon(ctx, sx + iconS / 2, y + h / 2, iconS);
  if (text) {
    drawCartoonText(ctx, text, sx + iconS + gap + tw / 2, y + h / 2 + 0.5, {
      size: fs,
      color: opts.color ?? '#FFFFFF',
      stroke: opts.stroke ?? INK,
      strokeWidth: Math.max(2.5, fs * 0.28),
      shadow: false,
    });
  }
}

/** 圆形数字角标 */
export function drawCountBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  text: string,
  bg = '#FF5A5A'
): void {
  circle(ctx, cx, cy + 1.5, r);
  ctx.fillStyle = 'rgba(70,40,15,0.25)';
  ctx.fill();
  circle(ctx, cx, cy, r);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  fillEllipse(ctx, cx - r * 0.3, cy - r * 0.45, r * 0.38, r * 0.2, 'rgba(255,255,255,0.6)');
  drawCartoonText(ctx, text, cx, cy + 0.5, {
    size: Math.round(r * 1.15),
    stroke: darken(bg, 0.4),
    strokeWidth: 2.4,
    shadow: false,
    font: NUM_FONT,
  });
}

/** 卡通开关 */
export function drawToggle(ctx: CanvasRenderingContext2D, rect: Rect, on: boolean): void {
  const { x, y, w, h } = rect;
  roundRectPath(ctx, x, y + 2, w, h, h / 2);
  ctx.fillStyle = 'rgba(70,40,15,0.18)';
  ctx.fill();
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, on ? '#9BEA5A' : '#E2DCD5');
  grad.addColorStop(1, on ? '#4DBB2C' : '#C4BBB1');
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = INK;
  ctx.stroke();
  drawPlainText(ctx, on ? 'ON' : 'OFF', on ? x + w * 0.36 : x + w * 0.64, y + h / 2 + 0.5, 10, on ? '#FFFFFF' : '#8A8178', 900);
  const kr = h / 2 - 3;
  const kx = on ? x + w - h / 2 : x + h / 2;
  circle(ctx, kx, y + h / 2 + 1.5, kr);
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.fill();
  circle(ctx, kx, y + h / 2, kr);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  fillEllipse(ctx, kx - kr * 0.3, y + h / 2 - kr * 0.4, kr * 0.35, kr * 0.2, 'rgba(255,230,190,0.9)');
}

/** 卡通进度条（斜纹流动） */
export function drawProgressBar(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  progress: number,
  timeSec: number,
  color = '#FF9520'
): void {
  const { x, y, w, h } = rect;
  roundRectPath(ctx, x, y + 3, w, h, h / 2);
  ctx.fillStyle = 'rgba(70,40,15,0.18)';
  ctx.fill();
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = '#FFF3DC';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();

  const pad = 3.5;
  const fw = Math.max(h - pad * 2, (w - pad * 2) * clamp01(progress));
  ctx.save();
  roundRectPath(ctx, x + pad, y + pad, fw, h - pad * 2, (h - pad * 2) / 2);
  ctx.clip();
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, lighten(color, 0.35));
  grad.addColorStop(1, color);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  const sw = 10;
  const off = (timeSec * 30) % (sw * 2);
  for (let sx = x - h - sw * 2 + off; sx < x + w + h; sx += sw * 2) {
    ctx.beginPath();
    ctx.moveTo(sx, y + h);
    ctx.lineTo(sx + sw, y + h);
    ctx.lineTo(sx + sw + h, y);
    ctx.lineTo(sx + h, y);
    ctx.closePath();
    ctx.fill();
  }
  roundRectPath(ctx, x + pad + 3, y + pad + 1.5, Math.max(0, fw - 6), (h - pad * 2) * 0.32, 3);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fill();
  ctx.restore();
}

// ============================== 背景 ==============================

export function drawCloud(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  const puffs: Array<[number, number, number]> = [
    [-0.55, 0.12, 0.42],
    [-0.15, -0.18, 0.55],
    [0.35, -0.05, 0.48],
    [0.7, 0.18, 0.34],
  ];
  ctx.fillStyle = 'rgba(120, 180, 220, 0.35)';
  for (const [dx, dy, r] of puffs) {
    circle(ctx, cx + dx * s, cy + dy * s + s * 0.08, r * s);
    ctx.fill();
  }
  ctx.fillStyle = '#FFFFFF';
  for (const [dx, dy, r] of puffs) {
    circle(ctx, cx + dx * s, cy + dy * s, r * s);
    ctx.fill();
  }
  ctx.fillRect(cx - 0.55 * s, cy + 0.05 * s, 1.25 * s, 0.38 * s);
  ctx.restore();
}

/** 旋转放射光芒 */
export function drawSunburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  timeSec: number,
  color = 'rgba(255,255,255,0.35)',
  rays = 14
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(timeSec * 0.25);
  ctx.fillStyle = color;
  const step = (Math.PI * 2) / rays;
  for (let i = 0; i < rays; i++) {
    const a = i * step;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, a, a + step * 0.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** 蓝天白云 + 起伏草地的主场景背景 */
export function drawMeadowBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  hillY = height * 0.7
): void {
  const sky = ctx.createLinearGradient(0, 0, 0, hillY);
  sky.addColorStop(0, '#6FCBFF');
  sky.addColorStop(0.65, '#B6E8FF');
  sky.addColorStop(1, '#E6F8FF');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // 太阳光芒
  drawSunburst(ctx, width * 0.5, height * 0.2, Math.max(width, height) * 0.75, timeSec, 'rgba(255,255,255,0.13)', 18);

  // 飘云
  const clouds: Array<[number, number, number, number]> = [
    [0.12, 0.1, 30, 7],
    [0.78, 0.16, 38, 5],
    [0.42, 0.06, 22, 9],
    [0.9, 0.38, 26, 6],
    [0.05, 0.44, 24, 8],
  ];
  for (const [fx, fy, s, speed] of clouds) {
    const span = width + s * 4;
    const cx = ((fx * span + timeSec * speed) % span) - s * 2;
    drawCloud(ctx, cx, height * fy, s);
  }

  // 远山丘
  ctx.fillStyle = '#B5EB7E';
  ctx.beginPath();
  ctx.moveTo(0, hillY);
  for (let x = 0; x <= width; x += 8) {
    ctx.lineTo(x, hillY - 18 - Math.sin(x / width * Math.PI * 2.2 + 0.6) * 16);
  }
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  // 近草地
  const gy = hillY + 22;
  const grass = ctx.createLinearGradient(0, gy, 0, height);
  grass.addColorStop(0, '#93DB55');
  grass.addColorStop(1, '#6FC23A');
  ctx.fillStyle = grass;
  ctx.beginPath();
  ctx.moveTo(0, gy);
  for (let x = 0; x <= width; x += 8) {
    ctx.lineTo(x, gy - Math.sin(x / width * Math.PI * 1.4 + 2) * 14);
  }
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(60, 130, 30, 0.35)';
  ctx.stroke();

  // 小花点缀
  const flowers: Array<[number, number, string]> = [
    [0.08, 0.06, '#FF8FB8'],
    [0.22, 0.14, '#FFF59A'],
    [0.7, 0.05, '#FFFFFF'],
    [0.86, 0.12, '#FF8FB8'],
    [0.5, 0.2, '#FFFFFF'],
    [0.35, 0.3, '#FFF59A'],
    [0.93, 0.32, '#FFFFFF'],
  ];
  for (const [fx, fy, col] of flowers) {
    const fx2 = fx * width;
    const fy2 = gy + 12 + fy * (height - gy);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      circle(ctx, fx2 + Math.cos(a) * 3.2, fy2 + Math.sin(a) * 3.2, 2.6);
      ctx.fillStyle = col;
      ctx.fill();
    }
    circle(ctx, fx2, fy2, 2);
    ctx.fillStyle = '#FFC93C';
    ctx.fill();
  }
}

// ============================== 奶蛋吉祥物 ==============================

export type EggMood = 'happy' | 'sad' | 'wow' | 'wink' | 'calm';

export function eggPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, h: number, wRatio = 0.86): void {
  const w = h * wRatio;
  const top = cy - h / 2;
  const bottom = cy + h / 2;
  ctx.beginPath();
  ctx.moveTo(cx, top);
  ctx.bezierCurveTo(cx + w * 0.28, top, cx + w * 0.44, cy - h * 0.26, cx + w * 0.495, cy + h * 0.04);
  ctx.bezierCurveTo(cx + w * 0.52, cy + h * 0.32, cx + w * 0.34, bottom, cx, bottom);
  ctx.bezierCurveTo(cx - w * 0.34, bottom, cx - w * 0.52, cy + h * 0.32, cx - w * 0.495, cy + h * 0.04);
  ctx.bezierCurveTo(cx - w * 0.44, cy - h * 0.26, cx - w * 0.28, top, cx, top);
  ctx.closePath();
}

export function drawEggMascot(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  h: number,
  color: string,
  opts: { mood?: EggMood; blink?: boolean; shadow?: boolean; squash?: number; irisColor?: string } = {}
): void {
  const mood = opts.mood ?? 'happy';
  const squash = opts.squash ?? 1;
  const iris = opts.irisColor ?? '#6BA34F';
  const w = h * 0.86;

  ctx.save();
  if (opts.shadow !== false) {
    fillEllipse(ctx, cx, cy + h / 2 + 2, w * 0.46, h * 0.075, 'rgba(60,35,15,0.22)');
  }
  ctx.translate(cx, cy + h / 2);
  ctx.scale(1 / Math.sqrt(squash), squash);
  ctx.translate(-cx, -(cy + h / 2));

  // 1. 软陶哑光底色与柔和渐变
  eggPath(ctx, cx, cy, h, 0.86);
  const grad = ctx.createRadialGradient(cx, cy - h * 0.24, h * 0.06, cx, cy + h * 0.04, h * 0.64);
  grad.addColorStop(0, lighten(color, 0.36));
  grad.addColorStop(0.58, color);
  grad.addColorStop(1, darken(color, 0.2));
  ctx.fillStyle = grad;
  ctx.fill();

  // 2. 顶部漫反射软光晕与底部贴地暗部
  ctx.save();
  eggPath(ctx, cx, cy, h, 0.86);
  ctx.clip();
  fillEllipse(ctx, cx, cy - h * 0.34, w * 0.28, h * 0.14, 'rgba(255, 255, 255, 0.22)');
  fillEllipse(ctx, cx, cy + h * 0.46, w * 0.45, h * 0.14, 'rgba(91, 58, 30, 0.14)');
  ctx.restore();

  // 3. 暖棕外描边
  eggPath(ctx, cx, cy, h, 0.86);
  ctx.lineWidth = Math.max(1.8, h * 0.036);
  ctx.strokeStyle = INK;
  ctx.stroke();

  // 4. 高位彩色虹膜双眼（贴合参考图比例）
  const eyeY = cy - h * 0.22;
  const eyeDx = w * 0.175;
  const eyeR = h * 0.072;
  const drawEye = (ex: number, closed: boolean) => {
    // 浅眼窝软凹陷阴影
    circle(ctx, ex, eyeY + h * 0.008, eyeR * 1.18);
    ctx.fillStyle = 'rgba(91, 58, 30, 0.13)';
    ctx.fill();

    if (closed) {
      ctx.beginPath();
      ctx.arc(ex, eyeY + eyeR * 0.12, eyeR * 0.85, Math.PI * 1.12, Math.PI * 1.88);
      ctx.lineWidth = Math.max(1.5, h * 0.032);
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#3B2814';
      ctx.stroke();
      return;
    }

    const irisGrad = ctx.createRadialGradient(
      ex - eyeR * 0.24,
      eyeY - eyeR * 0.24,
      eyeR * 0.08,
      ex,
      eyeY,
      eyeR
    );
    irisGrad.addColorStop(0, lighten(iris, 0.32));
    irisGrad.addColorStop(0.7, iris);
    irisGrad.addColorStop(1, darken(iris, 0.28));
    circle(ctx, ex, eyeY, eyeR);
    ctx.fillStyle = irisGrad;
    ctx.fill();
    ctx.lineWidth = Math.max(1, h * 0.016);
    ctx.strokeStyle = 'rgba(40, 56, 28, 0.55)';
    ctx.stroke();

    // 圆润纯黑瞳孔 + 柔和微小高光
    circle(ctx, ex, eyeY, eyeR * 0.58);
    ctx.fillStyle = '#121212';
    ctx.fill();
    circle(ctx, ex - eyeR * 0.24, eyeY - eyeR * 0.28, eyeR * 0.22);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fill();
  };

  if (mood === 'happy' && opts.blink) {
    drawEye(cx - eyeDx, true);
    drawEye(cx + eyeDx, true);
  } else if (mood === 'wink') {
    drawEye(cx - eyeDx, false);
    drawEye(cx + eyeDx, true);
  } else if (mood === 'sad') {
    ctx.lineWidth = Math.max(1.4, h * 0.028);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#4A3018';
    ctx.beginPath();
    ctx.moveTo(cx - eyeDx - eyeR * 0.9, eyeY - eyeR * 1.35);
    ctx.lineTo(cx - eyeDx + eyeR * 0.85, eyeY - eyeR * 1.9);
    ctx.moveTo(cx + eyeDx + eyeR * 0.9, eyeY - eyeR * 1.35);
    ctx.lineTo(cx + eyeDx - eyeR * 0.85, eyeY - eyeR * 1.9);
    ctx.stroke();
    drawEye(cx - eyeDx, !!opts.blink);
    drawEye(cx + eyeDx, !!opts.blink);
  } else {
    drawEye(cx - eyeDx, !!opts.blink);
    drawEye(cx + eyeDx, !!opts.blink);
  }

  // 5. 微凸上唇 + 微笑弧线（无浓重腮红，保留纯真软陶质感）
  const my = eyeY + h * 0.105;
  fillEllipse(ctx, cx, my - h * 0.022, w * 0.085, h * 0.022, 'rgba(255, 255, 255, 0.35)');
  fillEllipse(ctx, cx, my + h * 0.028, w * 0.09, h * 0.018, 'rgba(91, 58, 30, 0.14)');

  ctx.lineWidth = Math.max(1.4, h * 0.028);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#6A4D2A';
  if (mood === 'sad') {
    ctx.beginPath();
    ctx.arc(cx, my + h * 0.042, w * 0.08, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
    const sx = cx + w * 0.34;
    const sy = cy - h * 0.25;
    ctx.beginPath();
    ctx.moveTo(sx, sy - h * 0.075);
    ctx.quadraticCurveTo(sx + h * 0.048, sy, sx, sy + h * 0.03);
    ctx.quadraticCurveTo(sx - h * 0.048, sy, sx, sy - h * 0.075);
    ctx.fillStyle = '#8FD8FF';
    ctx.fill();
    ctx.lineWidth = Math.max(1.1, h * 0.02);
    ctx.strokeStyle = INK;
    ctx.stroke();
  } else if (mood === 'wow') {
    fillEllipse(ctx, cx, my + h * 0.008, w * 0.052, h * 0.042, '#5B3A1E');
  } else {
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.115, my - h * 0.006);
    ctx.quadraticCurveTo(cx, my + h * 0.036, cx + w * 0.115, my - h * 0.006);
    ctx.stroke();
  }
  ctx.restore();
}

// ============================== 矢量图标 ==============================
// 统一约定：(cx, cy) 为中心，size 为外接正方形边长；白色主体 + INK 描边，适合放在彩色按钮上

function outlinedStroke(
  ctx: CanvasRenderingContext2D,
  build: () => void,
  width: number,
  color = '#FFFFFF'
): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  build();
  ctx.lineWidth = width + 3.4;
  ctx.strokeStyle = INK;
  ctx.stroke();
  build();
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function fillOutlined(ctx: CanvasRenderingContext2D, fill: string, lw = 2.2): void {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.stroke();
}

export const iconHome: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 10 * u);
  ctx.lineTo(cx + 10.5 * u, cy - 0.5 * u);
  ctx.lineTo(cx + 7.5 * u, cy - 0.5 * u);
  ctx.lineTo(cx + 7.5 * u, cy + 9 * u);
  ctx.lineTo(cx - 7.5 * u, cy + 9 * u);
  ctx.lineTo(cx - 7.5 * u, cy - 0.5 * u);
  ctx.lineTo(cx - 10.5 * u, cy - 0.5 * u);
  ctx.closePath();
  fillOutlined(ctx, '#FFFFFF');
  roundRectPath(ctx, cx - 2.6 * u, cy + 2.5 * u, 5.2 * u, 6.5 * u, 2 * u);
  fillOutlined(ctx, '#FFB347', 1.6);
};

export const iconGrid: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  const cell = 8.4 * u;
  const gap = 2.4 * u;
  const colors = ['#FFFFFF', '#FFE17A', '#FFE17A', '#FFFFFF'];
  for (let i = 0; i < 4; i++) {
    const x = cx - cell - gap / 2 + (i % 2) * (cell + gap);
    const y = cy - cell - gap / 2 + Math.floor(i / 2) * (cell + gap);
    roundRectPath(ctx, x, y, cell, cell, 2.6 * u);
    fillOutlined(ctx, colors[i], 1.8);
  }
};

export const iconGear: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  const teeth = 8;
  const rOut = 10.5 * u;
  const rIn = 7.6 * u;
  ctx.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a0 = (i / (teeth * 2)) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 1) / (teeth * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? rOut : rIn;
    ctx.lineTo(cx + Math.cos(a0 + 0.06) * r, cy + Math.sin(a0 + 0.06) * r);
    ctx.lineTo(cx + Math.cos(a1 - 0.06) * r, cy + Math.sin(a1 - 0.06) * r);
  }
  ctx.closePath();
  fillOutlined(ctx, '#FFFFFF');
  circle(ctx, cx, cy, 3.6 * u);
  fillOutlined(ctx, '#B9A28A', 1.8);
};

export const iconBolt: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  ctx.beginPath();
  ctx.moveTo(cx + 2.5 * u, cy - 11 * u);
  ctx.lineTo(cx - 7 * u, cy + 1.5 * u);
  ctx.lineTo(cx - 0.5 * u, cy + 1.5 * u);
  ctx.lineTo(cx - 2.5 * u, cy + 11 * u);
  ctx.lineTo(cx + 7.5 * u, cy - 2 * u);
  ctx.lineTo(cx + 0.8 * u, cy - 2 * u);
  ctx.closePath();
  fillOutlined(ctx, '#FFE34D');
  ctx.beginPath();
  ctx.moveTo(cx + 1 * u, cy - 7 * u);
  ctx.lineTo(cx - 3.6 * u, cy - 0.5 * u);
  ctx.lineWidth = 1.6 * u;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.stroke();
};

export const iconUndo: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  outlinedStroke(
    ctx,
    () => {
      ctx.beginPath();
      ctx.arc(cx + 1 * u, cy + 1.5 * u, 7 * u, Math.PI * 1.05, Math.PI * 2.75);
    },
    3.6 * u
  );
  ctx.beginPath();
  ctx.moveTo(cx - 10.5 * u, cy - 0.5 * u);
  ctx.lineTo(cx - 3 * u, cy - 1.5 * u);
  ctx.lineTo(cx - 6.5 * u, cy - 8.5 * u);
  ctx.closePath();
  fillOutlined(ctx, '#FFFFFF', 2);
};

export const iconShuffle: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  const path1 = () => {
    ctx.beginPath();
    ctx.moveTo(cx - 10 * u, cy + 6 * u);
    ctx.bezierCurveTo(cx - 2 * u, cy + 6 * u, cx + 0 * u, cy - 6 * u, cx + 7 * u, cy - 6 * u);
  };
  const path2 = () => {
    ctx.beginPath();
    ctx.moveTo(cx - 10 * u, cy - 6 * u);
    ctx.bezierCurveTo(cx - 2 * u, cy - 6 * u, cx + 0 * u, cy + 6 * u, cx + 7 * u, cy + 6 * u);
  };
  outlinedStroke(ctx, path2, 3.2 * u, '#FFE17A');
  outlinedStroke(ctx, path1, 3.2 * u);
  const head = (y: number, fill: string) => {
    ctx.beginPath();
    ctx.moveTo(cx + 11 * u, cy + y);
    ctx.lineTo(cx + 5 * u, cy + y - 4.5 * u);
    ctx.lineTo(cx + 5 * u, cy + y + 4.5 * u);
    ctx.closePath();
    fillOutlined(ctx, fill, 1.8);
  };
  head(-6 * u, '#FFFFFF');
  head(6 * u, '#FFE17A');
};

export const iconBeltPlus: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  // 传送带
  roundRectPath(ctx, cx - 11 * u, cy + 2 * u, 22 * u, 8 * u, 4 * u);
  fillOutlined(ctx, '#FFFFFF', 2);
  for (const dx of [-6.5, 0, 6.5]) {
    circle(ctx, cx + dx * u, cy + 6 * u, 2 * u);
    fillOutlined(ctx, '#9EA9C4', 1.4);
  }
  // 小蛋
  eggPath(ctx, cx - 4.5 * u, cy - 2.6 * u, 8 * u);
  fillOutlined(ctx, '#FFE17A', 1.6);
  // +2
  drawCartoonText(ctx, '+2', cx + 5.5 * u, cy - 4.5 * u, {
    size: Math.round(10 * u),
    color: '#FFFFFF',
    stroke: INK,
    strokeWidth: 3,
    shadow: false,
    font: NUM_FONT,
  });
};

export const iconWand: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  ctx.save();
  ctx.translate(cx - 1 * u, cy + 1 * u);
  ctx.rotate(-Math.PI / 4);
  roundRectPath(ctx, -2 * u, -2 * u, 4 * u, 16 * u, 2 * u);
  fillOutlined(ctx, '#6B4BB5', 1.8);
  roundRectPath(ctx, -2 * u, -2 * u, 4 * u, 4 * u, 2 * u);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();
  drawStarShape(ctx, cx + 4 * u, cy - 4 * u, 6.8 * u, '#FFE34D', 1.8);
  drawSparkle(ctx, cx - 7 * u, cy - 7 * u, 2.6 * u, '#FFFFFF');
  drawSparkle(ctx, cx + 9 * u, cy + 5 * u, 2.2 * u, '#FFFFFF');
};

export const iconLock: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  outlinedStroke(
    ctx,
    () => {
      ctx.beginPath();
      ctx.arc(cx, cy - 2 * u, 5.5 * u, Math.PI, Math.PI * 2);
    },
    2.6 * u,
    '#D8DEE9'
  );
  roundRectPath(ctx, cx - 8 * u, cy - 2 * u, 16 * u, 12 * u, 3.5 * u);
  fillOutlined(ctx, '#FFC93C', 2);
  circle(ctx, cx, cy + 3.2 * u, 1.8 * u);
  ctx.fillStyle = INK;
  ctx.fill();
};

export const iconPlay: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  ctx.beginPath();
  ctx.moveTo(cx - 5 * u, cy - 8 * u);
  ctx.lineTo(cx + 8.5 * u, cy);
  ctx.lineTo(cx - 5 * u, cy + 8 * u);
  ctx.closePath();
  fillOutlined(ctx, '#FFFFFF', 2);
};

/** 视频图标：圆角“电视”+ 播放三角 */
export const iconVideo: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  roundRectPath(ctx, cx - 10 * u, cy - 7.5 * u, 20 * u, 15 * u, 4 * u);
  fillOutlined(ctx, '#FFFFFF', 2);
  ctx.beginPath();
  ctx.moveTo(cx - 2.8 * u, cy - 4.2 * u);
  ctx.lineTo(cx + 4.5 * u, cy);
  ctx.lineTo(cx - 2.8 * u, cy + 4.2 * u);
  ctx.closePath();
  ctx.fillStyle = '#FF6B6B';
  ctx.fill();
};

export const iconShare: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  ctx.beginPath();
  ctx.moveTo(cx + 10 * u, cy - 3 * u);
  ctx.lineTo(cx + 2 * u, cy - 10 * u);
  ctx.lineTo(cx + 2 * u, cy - 6 * u);
  ctx.bezierCurveTo(cx - 6 * u, cy - 5 * u, cx - 10 * u, cy + 1 * u, cx - 10 * u, cy + 9 * u);
  ctx.bezierCurveTo(cx - 6 * u, cy + 3 * u, cx - 2 * u, cy + 1 * u, cx + 2 * u, cy + 1 * u);
  ctx.lineTo(cx + 2 * u, cy + 4.5 * u);
  ctx.closePath();
  fillOutlined(ctx, '#FFFFFF', 2);
};

export const iconClose: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  outlinedStroke(
    ctx,
    () => {
      ctx.beginPath();
      ctx.moveTo(cx - 6 * u, cy - 6 * u);
      ctx.lineTo(cx + 6 * u, cy + 6 * u);
      ctx.moveTo(cx + 6 * u, cy - 6 * u);
      ctx.lineTo(cx - 6 * u, cy + 6 * u);
    },
    4 * u
  );
};

export const iconCheck: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  outlinedStroke(
    ctx,
    () => {
      ctx.beginPath();
      ctx.moveTo(cx - 7 * u, cy);
      ctx.lineTo(cx - 2 * u, cy + 5.5 * u);
      ctx.lineTo(cx + 8 * u, cy - 6 * u);
    },
    4 * u
  );
};

export const iconRestart: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  outlinedStroke(
    ctx,
    () => {
      ctx.beginPath();
      ctx.arc(cx, cy, 7.5 * u, -Math.PI * 0.35, Math.PI * 1.45);
    },
    3.4 * u
  );
  ctx.beginPath();
  ctx.moveTo(cx + 9.5 * u, cy - 10 * u);
  ctx.lineTo(cx + 9.8 * u, cy - 2 * u);
  ctx.lineTo(cx + 2.2 * u, cy - 4.5 * u);
  ctx.closePath();
  fillOutlined(ctx, '#FFFFFF', 2);
};

export const iconSound: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  ctx.beginPath();
  ctx.moveTo(cx - 9 * u, cy - 3.5 * u);
  ctx.lineTo(cx - 4.5 * u, cy - 3.5 * u);
  ctx.lineTo(cx + 1 * u, cy - 8.5 * u);
  ctx.lineTo(cx + 1 * u, cy + 8.5 * u);
  ctx.lineTo(cx - 4.5 * u, cy + 3.5 * u);
  ctx.lineTo(cx - 9 * u, cy + 3.5 * u);
  ctx.closePath();
  fillOutlined(ctx, '#FFFFFF', 2);
  outlinedStroke(
    ctx,
    () => {
      ctx.beginPath();
      ctx.arc(cx + 2 * u, cy, 6 * u, -Math.PI * 0.3, Math.PI * 0.3);
    },
    2 * u
  );
};

export const iconMusic: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  outlinedStroke(
    ctx,
    () => {
      ctx.beginPath();
      ctx.moveTo(cx - 2.5 * u, cy + 5 * u);
      ctx.lineTo(cx - 2.5 * u, cy - 8 * u);
      ctx.lineTo(cx + 7.5 * u, cy - 10 * u);
      ctx.lineTo(cx + 7.5 * u, cy + 3 * u);
    },
    2.4 * u
  );
  fillEllipse(ctx, cx - 5.5 * u, cy + 6 * u, 3.6 * u, 2.8 * u, '#FFFFFF');
  ellipsePath(ctx, cx - 5.5 * u, cy + 6 * u, 3.6 * u, 2.8 * u);
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ellipsePath(ctx, cx + 4.5 * u, cy + 4 * u, 3.6 * u, 2.8 * u);
  fillOutlined(ctx, '#FFFFFF', 1.8);
};

export const iconVibrate: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  roundRectPath(ctx, cx - 4.5 * u, cy - 9 * u, 9 * u, 18 * u, 2.5 * u);
  fillOutlined(ctx, '#FFFFFF', 2);
  roundRectPath(ctx, cx - 2.6 * u, cy - 6.5 * u, 5.2 * u, 11 * u, 1 * u);
  ctx.fillStyle = '#8FD8FF';
  ctx.fill();
  outlinedStroke(
    ctx,
    () => {
      ctx.beginPath();
      ctx.moveTo(cx - 8 * u, cy - 4 * u);
      ctx.lineTo(cx - 9.5 * u, cy);
      ctx.lineTo(cx - 8 * u, cy + 4 * u);
      ctx.moveTo(cx + 8 * u, cy - 4 * u);
      ctx.lineTo(cx + 9.5 * u, cy);
      ctx.lineTo(cx + 8 * u, cy + 4 * u);
    },
    1.6 * u
  );
};

export const iconTrophy: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  outlinedStroke(
    ctx,
    () => {
      ctx.beginPath();
      ctx.arc(cx - 7 * u, cy - 4 * u, 3.4 * u, Math.PI * 0.5, Math.PI * 1.5);
      ctx.moveTo(cx + 7 * u, cy - 7.4 * u);
      ctx.arc(cx + 7 * u, cy - 4 * u, 3.4 * u, -Math.PI * 0.5, Math.PI * 0.5);
    },
    1.8 * u,
    '#FFC93C'
  );
  ctx.beginPath();
  ctx.moveTo(cx - 7 * u, cy - 9 * u);
  ctx.lineTo(cx + 7 * u, cy - 9 * u);
  ctx.quadraticCurveTo(cx + 7 * u, cy + 3 * u, cx, cy + 3 * u);
  ctx.quadraticCurveTo(cx - 7 * u, cy + 3 * u, cx - 7 * u, cy - 9 * u);
  ctx.closePath();
  fillOutlined(ctx, '#FFD43B', 2);
  roundRectPath(ctx, cx - 5 * u, cy + 6 * u, 10 * u, 4 * u, 1.5 * u);
  fillOutlined(ctx, '#E8A53A', 1.8);
  ctx.fillStyle = '#E8A53A';
  ctx.fillRect(cx - 1.4 * u, cy + 3 * u, 2.8 * u, 3 * u);
};

export const iconEgg: IconFn = (ctx, cx, cy, s) => {
  const h = s * 0.92;
  const w = h * 0.86;
  eggPath(ctx, cx, cy, h, 0.86);
  const g = ctx.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
  g.addColorStop(0, '#FFF0A6');
  g.addColorStop(0.55, '#FCD95B');
  g.addColorStop(1, '#E6B02E');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = Math.max(1.8, s * 0.08);
  ctx.strokeStyle = INK;
  ctx.stroke();

  const eyeY = cy - h * 0.2;
  const eyeDx = w * 0.175;
  const eyeR = Math.max(1.6, h * 0.075);
  for (const ex of [cx - eyeDx, cx + eyeDx]) {
    circle(ctx, ex, eyeY, eyeR);
    ctx.fillStyle = '#6BA34F';
    ctx.fill();
    circle(ctx, ex, eyeY, eyeR * 0.56);
    ctx.fillStyle = '#121212';
    ctx.fill();
  }
  const my = eyeY + h * 0.11;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.11, my);
  ctx.quadraticCurveTo(cx, my + h * 0.038, cx + w * 0.11, my);
  ctx.lineWidth = Math.max(1.2, s * 0.05);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#6A4D2A';
  ctx.stroke();
};

export const iconFlame: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 11 * u);
  ctx.bezierCurveTo(cx + 3 * u, cy - 5 * u, cx + 9 * u, cy - 2 * u, cx + 8 * u, cy + 4 * u);
  ctx.bezierCurveTo(cx + 7 * u, cy + 10 * u, cx - 7 * u, cy + 10 * u, cx - 8 * u, cy + 4 * u);
  ctx.bezierCurveTo(cx - 9 * u, cy - 2 * u, cx - 4 * u, cy - 3 * u, cx, cy - 11 * u);
  ctx.closePath();
  fillOutlined(ctx, '#FF7A3D', 2);
  ctx.beginPath();
  ctx.moveTo(cx, cy - 2 * u);
  ctx.bezierCurveTo(cx + 2 * u, cy + 1 * u, cx + 4.5 * u, cy + 3 * u, cx + 3.5 * u, cy + 6 * u);
  ctx.bezierCurveTo(cx + 2 * u, cy + 8.5 * u, cx - 2 * u, cy + 8.5 * u, cx - 3.5 * u, cy + 6 * u);
  ctx.bezierCurveTo(cx - 4.5 * u, cy + 3 * u, cx - 2 * u, cy + 1 * u, cx, cy - 2 * u);
  ctx.closePath();
  ctx.fillStyle = '#FFE34D';
  ctx.fill();
};

export const iconArrowLeft: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  ctx.beginPath();
  ctx.moveTo(cx - 8 * u, cy);
  ctx.lineTo(cx + 4 * u, cy - 9 * u);
  ctx.lineTo(cx + 4 * u, cy - 4 * u);
  ctx.lineTo(cx + 9 * u, cy - 4 * u);
  ctx.lineTo(cx + 9 * u, cy + 4 * u);
  ctx.lineTo(cx + 4 * u, cy + 4 * u);
  ctx.lineTo(cx + 4 * u, cy + 9 * u);
  ctx.closePath();
  fillOutlined(ctx, '#FFFFFF', 2);
};

export const iconArrowRight: IconFn = (ctx, cx, cy, s) => {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(-1, 1);
  iconArrowLeft(ctx, 0, 0, s);
  ctx.restore();
};

export const iconPalette: IconFn = (ctx, cx, cy, s) => {
  const u = s / 24;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 10 * u);
  ctx.bezierCurveTo(cx + 9 * u, cy - 10 * u, cx + 11 * u, cy - 2 * u, cx + 10 * u, cy + 2 * u);
  ctx.bezierCurveTo(cx + 9 * u, cy + 6 * u, cx + 4 * u, cy + 3 * u, cx + 3 * u, cy + 6 * u);
  ctx.bezierCurveTo(cx + 2 * u, cy + 10 * u, cx - 3 * u, cy + 10 * u, cx - 6 * u, cy + 8 * u);
  ctx.bezierCurveTo(cx - 11 * u, cy + 4 * u, cx - 11 * u, cy - 10 * u, cx, cy - 10 * u);
  ctx.closePath();
  fillOutlined(ctx, '#FFF2D6', 2);
  const dots: Array<[number, number, string]> = [
    [-4.5, -4, '#FF6B8B'],
    [1, -6, '#FFD43B'],
    [5.5, -2.5, '#5CC8FF'],
    [-5.5, 2.5, '#7BD94A'],
  ];
  for (const [dx, dy, col] of dots) {
    circle(ctx, cx + dx * u, cy + dy * u, 2.2 * u);
    fillOutlined(ctx, col, 1.2);
  }
};

// ============================== 装饰形状 ==============================

export function drawStarShape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  lineWidth = 2.6,
  rot = 0
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.5;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();
}

/** 大号金星（含高光），empty=true 时绘制灰色空星 */
export function drawBigStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  empty = false,
  rot = 0
): void {
  ctx.save();
  ctx.translate(cx, cy + r * 0.08);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.52;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(70,40,15,0.25)';
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.52;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, empty ? '#EDE6DE' : '#FFF07A');
  g.addColorStop(1, empty ? '#C9BFB4' : '#FFB300');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = Math.max(2.4, r * 0.11);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.stroke();
  if (!empty) {
    ctx.save();
    ctx.translate(-r * 0.22, -r * 0.2);
    ctx.rotate(-0.6);
    fillEllipse(ctx, 0, 0, r * 0.22, r * 0.11, 'rgba(255,255,255,0.85)');
    ctx.restore();
  }
  ctx.restore();
}

export function drawSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 2);
  ctx.quadraticCurveTo(cx, cy, cx + r * 2, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + r * 2);
  ctx.quadraticCurveTo(cx, cy, cx - r * 2, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - r * 2);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** 背景压暗遮罩（带中心微光晕） */
export function drawModalBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  const g = ctx.createRadialGradient(width / 2, height * 0.45, 20, width / 2, height * 0.45, Math.max(width, height) * 0.75);
  g.addColorStop(0, 'rgba(60, 35, 20, 0.45)');
  g.addColorStop(1, 'rgba(25, 12, 5, 0.78)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}
