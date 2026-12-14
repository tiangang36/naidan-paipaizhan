export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function pointInRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill: string | CanvasGradient
): void {
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function strokeRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  stroke: string,
  lineWidth = 2
): void {
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

export function drawGlossyButton(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  opts: {
    topColor: string;
    bottomColor: string;
    shadowColor: string;
    label: string;
    subLabel?: string;
    textColor?: string;
    fontSize?: number;
    radius?: number;
    disabled?: boolean;
  }
): void {
  const { x, y, w, h } = rect;
  const radius = opts.radius ?? Math.min(20, h / 2);

  ctx.save();
  if (opts.disabled) {
    ctx.globalAlpha = 0.55;
  }

  // 底部 2.5D 立体投影厚度
  fillRoundRect(ctx, x, y + 4, w, h, radius, opts.shadowColor);

  // 主体渐变
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, opts.topColor);
  grad.addColorStop(1, opts.bottomColor);
  fillRoundRect(ctx, x, y, w, h, radius, grad);

  // 顶部高光条
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  roundRectPath(ctx, x + 6, y + 3, w - 12, Math.max(6, h * 0.28), radius * 0.6);
  ctx.fill();

  // 文字
  ctx.fillStyle = opts.textColor ?? '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const mainSize = opts.fontSize ?? Math.max(13, Math.round(h * 0.36));
  ctx.font = `800 ${mainSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;

  if (opts.subLabel) {
    ctx.fillText(opts.label, x + w / 2, y + h * 0.4);
    ctx.font = `700 ${Math.max(10, Math.round(mainSize * 0.66))}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(opts.subLabel, x + w / 2, y + h * 0.72);
  } else {
    ctx.fillText(opts.label, x + w / 2, y + h / 2 + 1);
  }

  ctx.restore();
}

export function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const chars = Array.from(text);
  let line = '';
  let curY = y;
  for (const ch of chars) {
    if (ch === '\n') {
      ctx.fillText(line, x, curY);
      line = '';
      curY += lineHeight;
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      ctx.fillText(line, x, curY);
      line = ch;
      curY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line.length > 0) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

export function drawNineSlice(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  destSlice = 14,
  srcSlice = 28
): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (iw <= 0 || ih <= 0) return;

  const s = Math.min(srcSlice, Math.floor(iw * 0.45), Math.floor(ih * 0.45));
  const d = Math.min(destSlice, w * 0.45, h * 0.45);
  const swMid = Math.max(1, iw - s * 2);
  const shMid = Math.max(1, ih - s * 2);
  const dwMid = Math.max(0, w - d * 2);
  const dhMid = Math.max(0, h - d * 2);

  const sx = [0, s, iw - s];
  const sw = [s, swMid, s];
  const sy = [0, s, ih - s];
  const sh = [s, shMid, s];

  const dx = [x, x + d, x + d + dwMid];
  const dw = [d, dwMid, d];
  const dy = [y, y + d, y + d + dhMid];
  const dh = [d, dhMid, d];

  for (let row = 0; row < 3; row++) {
    if (dh[row] <= 0.1) continue;
    for (let col = 0; col < 3; col++) {
      if (dw[col] <= 0.1) continue;
      ctx.drawImage(img, sx[col], sy[row], sw[col], sh[row], dx[col], dy[row], dw[col], dh[row]);
    }
  }
}
