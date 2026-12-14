import type { AssetManager } from '../assets/assetManager';
import { BOOSTERS_CONFIG, END_GAME_OFFERS, type BoosterId } from '../config/ads';
import { BRAND } from '../config/brand';
import type { CarSortSimulation } from '../core/simulation';
import type { PlayerSaveData } from '../core/storage';
import { drawWrappedText, roundRectPath, type Rect } from './canvasUtils';
import type { GameHudLayout } from './layout';
import {
  BTN,
  FONT,
  INK,
  NUM_FONT,
  darken,
  drawBigStar,
  drawCartoonButton,
  drawCartoonPanel,
  drawCartoonText,
  drawChip,
  drawCloseButton,
  drawCountBadge,
  drawEggMascot,
  drawGhostButton,
  drawMeadowBackground,
  drawModalBackdrop,
  drawPlainText,
  drawProgressBar,
  drawRibbon,
  drawRoundIconButton,
  drawSparkle,
  drawSunburst,
  drawToggle,
  easeOutBack,
  fillEllipse,
  iconArrowLeft,
  iconArrowRight,
  iconBeltPlus,
  iconBolt,
  iconEgg,
  iconFlame,
  iconGear,
  iconHome,
  iconLock,
  iconMusic,
  iconPalette,
  iconRestart,
  iconShare,
  iconShuffle,
  iconSound,
  iconTrophy,
  iconUndo,
  iconVibrate,
  iconVideo,
  iconWand,
  lighten,
  withScale,
  type CartoonStyle,
  type IconFn,
} from './ui/cartoonKit';

export type ScreenMode = 'splash' | 'home' | 'playing';
export type ActiveModal =
  | 'none'
  | 'win'
  | 'fail'
  | 'speedup'
  | 'levels'
  | 'settings'
  | 'privacy'
  | 'age12';

export interface HitZone {
  id: string;
  rect: Rect;
}

export interface UiState {
  screen: ScreenMode;
  modal: ActiveModal;
  splashProgress: number;
  save: PlayerSaveData;
  sim: CarSortSimulation;
  layout: GameHudLayout;
  assets: AssetManager;
  timeSec: number;
  totalLevels: number;
  levelPage: number;
  /** 当前弹窗已打开的秒数（用于弹出动画） */
  modalAge?: number;
  /** 正处于按下反馈中的热区 id */
  pressedId?: string | null;
  /** 第 1 关新手手势引导屏幕坐标 */
  tutorialHintPos?: { x: number; y: number } | null;
}

const RANK_META: Record<number, { text: string; style: CartoonStyle } | undefined> = {
  1: { text: '困难', style: BTN.orange },
  2: { text: '极难', style: BTN.red },
};

const MASCOT_COLORS = ['#FF9EC4', '#FCD95B', '#7FD6FF', '#9BE15D', '#C7A6FF'];

const BOOSTER_STYLE: Record<BoosterId, { style: CartoonStyle; icon: IconFn; label: string }> = {
  undo: { style: BTN.blue, icon: iconUndo, label: '撤销' },
  shuffle: { style: BTN.purple, icon: iconShuffle, label: '洗牌' },
  extra_capacity: { style: BTN.green, icon: iconBeltPlus, label: '扩容' },
  remove_color: { style: BTN.pink, icon: iconWand, label: '归纳' },
};

function pressed(ui: UiState, id: string): boolean {
  return ui.pressedId === id;
}

function blinkAt(t: number, seed: number): boolean {
  return (t + seed * 1.37) % 3.4 < 0.13;
}

// ====================================================================
// 标题 Logo
// ====================================================================

function drawTitleLogo(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, t: number): void {
  const chars = Array.from(BRAND.title);
  const charW = size * 1.0;
  const total = charW * chars.length;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.font = `900 ${size}px ${FONT}`;

  chars.forEach((ch, i) => {
    const x = cx - total / 2 + charW * (i + 0.5);
    const bob = Math.sin(t * 3 + i * 0.75) * size * 0.05;
    const y = cy + bob;
    const rot = (i % 2 === 0 ? -1 : 1) * 0.07;
    const color = BRAND.titleColors[i % BRAND.titleColors.length];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.lineWidth = size * 0.4;
    ctx.strokeStyle = INK;
    ctx.strokeText(ch, 0, size * 0.09);
    ctx.strokeText(ch, 0, 0);
    ctx.lineWidth = size * 0.2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeText(ch, 0, 0);
    const g = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
    g.addColorStop(0, lighten(color, 0.35));
    g.addColorStop(0.55, color);
    g.addColorStop(1, darken(color, 0.12));
    ctx.fillStyle = g;
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  });
}

function drawLogoBlock(ctx: CanvasRenderingContext2D, cx: number, cy: number, width: number, t: number): void {
  const n = Math.max(4, Array.from(BRAND.title).length);
  const size = Math.min(48, (width - 56) / n);
  drawEggMascot(ctx, cx - size * (n / 2 + 0.25), cy - size * 0.6, size * 0.75, '#FCD95B', {
    mood: 'wink',
    shadow: false,
  });
  drawEggMascot(ctx, cx + size * (n / 2 + 0.25), cy - size * 0.55, size * 0.68, '#FF9EC4', {
    mood: 'happy',
    blink: blinkAt(t, 2),
    shadow: false,
  });
  drawTitleLogo(ctx, cx, cy, size, t);
  ctx.font = `900 14px ${FONT}`;
  const rw = Math.max(180, ctx.measureText(BRAND.slogan).width + 60);
  drawRibbon(ctx, cx, cy + size * 0.98, rw, 30, '#FF8A3D', BRAND.slogan, 14);
}

// ====================================================================
// 启动页
// ====================================================================

const HEALTH_NOTICE_LINES = [
  '抵制不良游戏，拒绝盗版游戏。',
  '注意自我保护，谨防受骗上当。',
  '适度游戏益脑，沉迷游戏伤身。',
  '合理安排时间，享受健康生活。',
] as const;

function drawOfficialCadpa12Badge(
  ctx: CanvasRenderingContext2D,
  assets: AssetManager,
  rect: Rect,
  isPressed = false
): void {
  const img = assets.getSprite('cadpa_12plus');
  ctx.save();
  if (isPressed) {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    ctx.translate(cx, cy);
    ctx.scale(0.94, 0.94);
    ctx.translate(-cx, -cy);
  }
  if (img) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h);
  } else {
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, Math.max(4, rect.w * 0.14));
    ctx.fillStyle = '#00A0E9';
    ctx.fill();
  }
  ctx.restore();
}

export function renderSplashScreen(ctx: CanvasRenderingContext2D, ui: UiState): void {
  const { width, height, safeTop, safeBottom } = ui.layout.viewport;
  const t = ui.timeSec;
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#FFE58A');
  grad.addColorStop(1, '#FFB65C');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  drawSunburst(ctx, width / 2, height * 0.36, Math.max(width, height), t, 'rgba(255,255,255,0.22)', 20);

  // 官方 CADPA 12+ 适龄提示标识（放大至 66×85 保证高清晰可辨识，保持原比例）
  drawOfficialCadpa12Badge(ctx, ui.assets, {
    x: 16,
    y: Math.max(20, safeTop + 14),
    w: 66,
    h: 85,
  });

  drawLogoBlock(ctx, width / 2, height * 0.28, width, t);

  // 跳跳蛋队列
  const n = 5;
  const gap = 46;
  const baseY = height * 0.51;
  for (let i = 0; i < n; i++) {
    const phase = (((t * 2.4 - i * 0.22) % 1) + 1) % 1;
    const jump = phase < 0.5 ? Math.sin(phase * 2 * Math.PI) * 18 : 0;
    const squash = phase > 0.5 && phase < 0.62 ? 0.88 : 1;
    const x = width / 2 - ((n - 1) * gap) / 2 + i * gap;
    fillEllipse(ctx, x, baseY + 21, Math.max(6, 15 - jump * 0.3), 4, 'rgba(120,60,10,0.22)');
    drawEggMascot(ctx, x, baseY - jump, 40, MASCOT_COLORS[i], {
      mood: i % 2 ? 'happy' : 'wow',
      blink: blinkAt(t, i),
      shadow: false,
      squash,
    });
  }

  const panelW = Math.min(344, width - 24);
  const panelH = 92;
  const panelX = width / 2 - panelW / 2;
  const panelY = height - Math.max(safeBottom, 12) - panelH - 12;

  const barW = Math.min(250, width * 0.7);
  const barY = Math.min(height * 0.65, panelY - 64);
  drawProgressBar(ctx, { x: width / 2 - barW / 2, y: barY, w: barW, h: 22 }, ui.splashProgress, t, '#FF7A3D');
  drawCartoonText(ctx, `奶蛋集合中… ${Math.round(ui.splashProgress * 100)}%`, width / 2, barY + 40, {
    size: 13,
    stroke: '#C76A12',
    strokeWidth: 3.5,
  });

  // 底部高对比度《健康游戏忠告》卡片
  ctx.save();
  roundRectPath(ctx, panelX, panelY, panelW, panelH, 16);
  ctx.fillStyle = 'rgba(255, 251, 240, 0.92)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(91, 58, 30, 0.35)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.font = `900 12px ${FONT}`;
  ctx.fillText('健康游戏忠告', width / 2, panelY + 20);

  ctx.fillStyle = '#5B3A1E';
  ctx.font = `700 11.5px ${FONT}`;
  ctx.fillText(`${HEALTH_NOTICE_LINES[0]}${HEALTH_NOTICE_LINES[1]}`, width / 2, panelY + 46);
  ctx.fillText(`${HEALTH_NOTICE_LINES[2]}${HEALTH_NOTICE_LINES[3]}`, width / 2, panelY + 68);
  ctx.restore();
}

// ====================================================================
// 主页
// ====================================================================

export function renderHomeScreen(ctx: CanvasRenderingContext2D, ui: UiState, hits: HitZone[]): void {
  const { width, height, safeTop, safeBottom } = ui.layout.viewport;
  const t = ui.timeSec;
  const cx = width / 2;
  const hillY = height * 0.47;
  drawMeadowBackground(ctx, width, height, t, hillY);

  // 顶部：进度胶囊 + 设置（严控左上区域简洁，把适龄提示移至下方合规信息卡放大展示）
  const topY = Math.max(safeTop + 12, 16);
  drawChip(ctx, { x: 14, y: topY, w: 108, h: 34 }, '#FFC93C', `${ui.save.maxUnlockedLevel}/${ui.totalLevels}`, {
    icon: iconTrophy,
    stroke: '#B66E06',
    fontSize: 13.5,
  });
  const setR: Rect = { x: 128, y: topY - 2, w: 36, h: 36 };
  drawRoundIconButton(ctx, setR, BTN.cream, iconGear, pressed(ui, 'home_settings'));
  hits.push({ id: 'home_settings', rect: setR });

  drawLogoBlock(ctx, cx, height * 0.2, width, t);

  // 草坡上的奶蛋小队
  const crew = [
    { dx: -86, h: 50, c: MASCOT_COLORS[2], mood: 'happy' as const },
    { dx: -32, h: 62, c: MASCOT_COLORS[0], mood: 'wow' as const },
    { dx: 28, h: 66, c: MASCOT_COLORS[1], mood: 'happy' as const },
    { dx: 86, h: 52, c: MASCOT_COLORS[3], mood: 'wink' as const },
  ];
  crew.forEach((m, i) => {
    const phase = (t * 1.6 + i * 0.27) % 1;
    const hop = phase < 0.35 ? Math.sin((phase / 0.35) * Math.PI) * 10 : 0;
    const groundY = hillY - 6 + Math.abs(m.dx) * 0.06;
    fillEllipse(ctx, cx + m.dx, groundY, Math.max(6, m.h * 0.34 - hop * 0.4), m.h * 0.07, 'rgba(40,90,20,0.28)');
    drawEggMascot(ctx, cx + m.dx, groundY - m.h / 2 - hop, m.h, m.c, {
      mood: m.mood,
      blink: blinkAt(t, i + 3),
      shadow: false,
    });
  });

  // 底部隐私链接 + 合规信息卡片（含放大 66×85 CADPA 12+ 徽章 + 完整《健康游戏忠告》）
  const privY = height - Math.max(safeBottom, 8) - 24;
  const privRect: Rect = { x: cx - 105, y: privY, w: 210, h: 22 };

  const panelW = Math.min(346, width - 24);
  const panelH = 104;
  const panelX = cx - panelW / 2;
  const panelY = privY - panelH - 10;

  // 主按钮放在合规信息卡上方
  const btnW = Math.min(260, width - 60);
  const playY = Math.min(height * 0.56, panelY - 82);
  const playRect: Rect = { x: cx - btnW / 2, y: playY, w: btnW, h: 68 };
  drawCartoonButton(ctx, playRect, BTN.green, {
    label: `开始 第${ui.save.level}关`,
    subLabel: BRAND.howToPlay,
    fontSize: 22,
    radius: 26,
    breathe: 0.025,
    timeSec: t,
    pressed: pressed(ui, 'home_play'),
  });
  hits.push({ id: 'home_play', rect: playRect });

  ctx.save();
  roundRectPath(ctx, panelX, panelY + 3, panelW, panelH, 18);
  ctx.fillStyle = 'rgba(40, 80, 20, 0.18)';
  ctx.fill();

  roundRectPath(ctx, panelX, panelY, panelW, panelH, 18);
  ctx.fillStyle = 'rgba(255, 251, 240, 0.92)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(91, 58, 30, 0.35)';
  ctx.stroke();

  const badgeW = 66;
  const badgeH = 85;
  const ageR: Rect = {
    x: panelX + 12,
    y: panelY + (panelH - badgeH) / 2,
    w: badgeW,
    h: badgeH,
  };
  drawOfficialCadpa12Badge(ctx, ui.assets, ageR, pressed(ui, 'home_age12'));
  hits.push({ id: 'home_age12', rect: ageR });

  const textX = ageR.x + ageR.w + 14;
  const availTextW = panelX + panelW - textX - 10;
  const bodyFontSize = Math.min(12, Math.max(10, Math.floor(availTextW / 14.5)));
  const lineH = 16.5;
  const blockTop = panelY + (panelH - (18 + lineH * 3)) / 2;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.font = `900 12px ${FONT}`;
  ctx.fillText('健康游戏忠告', textX, blockTop);

  ctx.fillStyle = '#5B3A1E';
  ctx.font = `700 ${bodyFontSize}px ${FONT}`;
  HEALTH_NOTICE_LINES.forEach((line, idx) => {
    ctx.fillText(line, textX, blockTop + 18 + idx * lineH);
  });
  ctx.restore();

  drawCartoonText(ctx, '《用户协议与隐私保护指引》', cx, privRect.y + 11, {
    size: 11,
    stroke: '#3F8A1F',
    strokeWidth: 3,
    shadow: false,
  });
  hits.push({ id: 'home_privacy', rect: privRect });
}

// ====================================================================
// 局内 HUD + 道具栏
// ====================================================================

export function renderHudAndBoosters(ctx: CanvasRenderingContext2D, ui: UiState, hits: HitZone[]): void {
  const { layout, sim, save } = ui;
  const t = ui.timeSec;
  const lvInfo = sim.levelData;
  const vp = layout.viewport;

  // 顶部渐隐奶油带 + 底部托盘底色
  const topFadeEnd = layout.boardRect.y + 18;
  const topGrad = ctx.createLinearGradient(0, 0, 0, topFadeEnd);
  topGrad.addColorStop(0, 'rgba(255, 246, 225, 0.95)');
  topGrad.addColorStop(0.72, 'rgba(255, 246, 225, 0.7)');
  topGrad.addColorStop(1, 'rgba(255, 246, 225, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, vp.width, topFadeEnd);

  const tb = layout.toolbarRect;
  const bottomStart = tb.y - 16;
  const botGrad = ctx.createLinearGradient(0, bottomStart, 0, vp.height);
  botGrad.addColorStop(0, 'rgba(255, 246, 225, 0)');
  botGrad.addColorStop(0.25, 'rgba(255, 246, 225, 0.8)');
  botGrad.addColorStop(1, 'rgba(255, 240, 210, 0.96)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, bottomStart, vp.width, vp.height - bottomStart);

  drawLevelBadge(ctx, ui);

  drawRoundIconButton(ctx, layout.homeBtnRect, BTN.cream, iconHome, pressed(ui, 'btn_home'));
  hits.push({ id: 'btn_home', rect: layout.homeBtnRect });

  const isSpeedActive = sim.speedBoostRemainingSec > 0;
  drawCartoonButton(ctx, layout.speedUpBtnRect, isSpeedActive ? BTN.green : BTN.yellow, {
    label: isSpeedActive ? `${Math.ceil(sim.speedBoostRemainingSec)}s` : '加速',
    icon: iconBolt,
    iconSize: 24,
    fontSize: 15,
    breathe: isSpeedActive ? 0 : 0.03,
    timeSec: t,
    pressed: pressed(ui, 'btn_speedup'),
  });
  hits.push({ id: 'btn_speedup', rect: layout.speedUpBtnRect });

  drawRoundIconButton(ctx, layout.settingsBtnRect, BTN.cream, iconGear, pressed(ui, 'btn_settings'));
  hits.push({ id: 'btn_settings', rect: layout.settingsBtnRect });

  // 洗牌选区提示缎带
  if (sim.shuffleSelecting) {
    const bw = Math.min(290, vp.width - 60);
    const s = 1 + Math.sin(t * 5) * 0.03;
    withScale(ctx, vp.width / 2, layout.boardRect.y + 24, s, () => {
      drawRibbon(ctx, vp.width / 2, layout.boardRect.y + 24, bw, 32, '#8A5CF0', '点一下发光的蛋窝 · 智能重排', 14);
    });
  }

  // 底部道具托盘
  roundRectPath(ctx, tb.x, tb.y + 4, tb.w, tb.h, 24);
  ctx.fillStyle = 'rgba(70,40,15,0.18)';
  ctx.fill();
  const trayGrad = ctx.createLinearGradient(0, tb.y, 0, tb.y + tb.h);
  trayGrad.addColorStop(0, '#FFE6B5');
  trayGrad.addColorStop(1, '#F6C67C');
  roundRectPath(ctx, tb.x, tb.y, tb.w, tb.h, 24);
  ctx.fillStyle = trayGrad;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  roundRectPath(ctx, tb.x + 5, tb.y + 4, tb.w - 10, tb.h - 8, 20);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.stroke();

  for (const btn of layout.boosterButtons) {
    const meta = BOOSTERS_CONFIG.find((b) => b.id === btn.id)!;
    const look = BOOSTER_STYLE[btn.id];
    const unlocked = save.maxUnlockedLevel >= meta.unlockLevel || lvInfo.playLevel >= meta.unlockLevel;
    const count = save.boosters[btn.id] ?? 0;
    const r = btn.rect;
    const hitId = `booster_${btn.id}`;
    const isPressed = pressed(ui, hitId);
    const isShuffleActive = sim.shuffleSelecting && btn.id === 'shuffle';
    const depth = Math.max(3, Math.min(7, r.h * 0.13));
    const off = isPressed ? depth * 0.65 : 0;
    const scale = isShuffleActive ? 1 + Math.sin(t * 6) * 0.05 : 1;

    withScale(ctx, r.x + r.w / 2, r.y + r.h / 2, scale, () => {
      drawCartoonButton(ctx, r, unlocked ? look.style : BTN.grey, { radius: 16, pressed: isPressed });
      const iconY = r.y + off + r.h * 0.4;
      const labelY = r.y + off + r.h * 0.8;
      if (!unlocked) {
        iconLock(ctx, r.x + r.w / 2, iconY, 24);
        drawCartoonText(ctx, `${meta.unlockLevel}关`, r.x + r.w / 2, labelY, {
          size: 11,
          stroke: '#8A8178',
          strokeWidth: 3,
          shadow: false,
        });
      } else {
        look.icon(ctx, r.x + r.w / 2, iconY, 28);
        drawCartoonText(ctx, look.label, r.x + r.w / 2, labelY, {
          size: 12,
          stroke: look.style.base,
          strokeWidth: 3.2,
          shadow: false,
        });
      }
    });

    if (unlocked) {
      if (count > 0) {
        drawCountBadge(ctx, r.x + r.w - 4, r.y - 2, 10, String(count));
      } else {
        const isShare = meta.obtainMethod === 'share';
        const cw = 48;
        const cxChip = Math.min(vp.width - cw - 6, r.x + r.w - cw + 6);
        drawChip(
          ctx,
          { x: cxChip, y: r.y - 10, w: cw, h: 18 },
          isShare ? '#22C55E' : '#FF8A3D',
          isShare ? '分享' : '视频',
          { fontSize: 10, icon: isShare ? iconShare : iconVideo, stroke: isShare ? '#137A3A' : '#B4500E' }
        );
      }
    }

    hits.push({ id: hitId, rect: r });
  }

  // 第 1 关手势引导（直到玩家发出第一批奶蛋为止）
  if (ui.tutorialHintPos) {
    drawTutorialGuide(ctx, ui.tutorialHintPos.x, ui.tutorialHintPos.y, t, vp.width);
  }
}

function drawTutorialGuide(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  vpWidth: number
): void {
  const pulse = (t * 1.4) % 1;
  const ringR = 16 + pulse * 22;
  ctx.save();
  ctx.globalAlpha = 1 - pulse;
  ctx.beginPath();
  ctx.arc(x, y, ringR, 0, Math.PI * 2);
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = '#FFE34D';
  ctx.stroke();
  ctx.restore();

  const bounce = Math.sin(t * 6.0) * 6;
  const tipX = x;
  const tipY = y + 8 + bounce;

  // 卡通指路箭头（竖直指向上方目标蛋窝，避免依赖系统 emoji 手势字体差异）
  ctx.save();
  ctx.translate(tipX, tipY + 18);
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(13, -1);
  ctx.lineTo(5.5, -1);
  ctx.lineTo(5.5, 13);
  ctx.lineTo(-5.5, 13);
  ctx.lineTo(-5.5, -1);
  ctx.lineTo(-13, -1);
  ctx.closePath();
  ctx.fillStyle = 'rgba(70,40,15,0.28)';
  ctx.fill();
  ctx.translate(0, -2.5);
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(13, -1);
  ctx.lineTo(5.5, -1);
  ctx.lineTo(5.5, 13);
  ctx.lineTo(-5.5, 13);
  ctx.lineTo(-5.5, -1);
  ctx.lineTo(-13, -1);
  ctx.closePath();
  ctx.fillStyle = '#FFE34D';
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();

  const pillW = 108;
  const pillX = Math.max(12, Math.min(vpWidth - pillW - 12, tipX - pillW / 2));
  const pillY = tipY + 38;
  drawChip(ctx, { x: pillX, y: pillY, w: pillW, h: 26 }, '#FF9520', '点这里发车！', {
    fontSize: 12,
    stroke: '#B4500E',
  });
}

function drawLevelBadge(ctx: CanvasRenderingContext2D, ui: UiState): void {
  const lb = ui.layout.levelBadgeRect;
  const lvInfo = ui.sim.levelData;
  const h = Math.min(lb.h, 42);
  const y = lb.y + (lb.h - h) / 2;
  const cr = h / 2 - 1;
  const lvText = `第${lvInfo.playLevel}关`;
  ctx.font = `900 16px ${FONT}`;
  const tw = ctx.measureText(lvText).width;
  const rank = RANK_META[lvInfo.rank];
  const badgeW = lvInfo.isShowcase
    ? Math.min(lb.w, 152)
    : Math.min(lb.w, Math.max(122, cr * 2 + 10 + tw + (rank ? 72 : 18)));

  roundRectPath(ctx, lb.x, y + 4, badgeW, h, h / 2);
  ctx.fillStyle = 'rgba(70,40,15,0.2)';
  ctx.fill();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#FFFDF6');
  g.addColorStop(1, '#FFE6BF');
  roundRectPath(ctx, lb.x, y, badgeW, h, h / 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // 左侧圆形蛋徽
  const ccx = lb.x + cr + 1;
  const ccy = y + h / 2;
  ctx.beginPath();
  ctx.arc(ccx, ccy, cr, 0, Math.PI * 2);
  ctx.fillStyle = lvInfo.isShowcase ? '#9A68F2' : '#FF9520';
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = INK;
  ctx.stroke();
  if (lvInfo.isShowcase) iconPalette(ctx, ccx, ccy, cr * 1.3);
  else iconEgg(ctx, ccx, ccy + 1, cr * 1.25);

  const textX = ccx + cr + 8;
  if (lvInfo.isShowcase) {
    drawCartoonText(ctx, '机制展示关', textX, ccy + 1, {
      size: 15,
      color: '#7A4A22',
      stroke: '#FFFFFF',
      strokeWidth: 4,
      shadow: false,
      align: 'left',
      maxWidth: lb.x + badgeW - textX - 10,
    });
    return;
  }

  drawCartoonText(ctx, lvText, textX, ccy + 1, {
    size: 16,
    color: '#7A4A22',
    stroke: '#FFFFFF',
    strokeWidth: 4,
    shadow: false,
    align: 'left',
  });

  const chipX = textX + tw + 6;
  const chipW = lb.x + badgeW - chipX - 7;
  if (rank && chipW >= 46) {
    drawChip(ctx, { x: chipX, y: ccy - 10, w: Math.min(58, chipW), h: 20 }, rank.style.bottom, rank.text, {
      icon: iconFlame,
      fontSize: 11,
      stroke: rank.style.base,
    });
  }
}

// ====================================================================
// 弹窗
// ====================================================================

type BeginFn = (cardY: number, cardH: number) => void;

export function renderActiveModal(ctx: CanvasRenderingContext2D, ui: UiState, hits: HitZone[]): void {
  if (ui.modal === 'none') return;
  const { width, height } = ui.layout.viewport;
  const age = ui.modalAge ?? 1;
  const t = ui.timeSec;

  ctx.save();
  drawModalBackdrop(ctx, width, height, age / 0.18);

  const cardW = Math.min(330, width - 32);
  const cx = width / 2;
  const cardX = cx - cardW / 2;
  const pop = 0.55 + 0.45 * easeOutBack(age / 0.32);

  const begin: BeginFn = (cardY, cardH) => {
    ctx.save();
    ctx.translate(cx, cardY + cardH / 2);
    ctx.scale(pop, pop);
    ctx.translate(-cx, -(cardY + cardH / 2));
  };

  if (ui.modal === 'win') {
    const cardH = 330;
    const cardY = height / 2 - cardH / 2 + 8;
    begin(cardY, cardH);
    drawSunburst(ctx, cx, cardY + 70, cardW * 0.95, t, 'rgba(255, 230, 120, 0.28)', 16);
    drawCartoonPanel(ctx, cardX, cardY, cardW, cardH, { title: '过关啦！', ribbonColor: '#4DBB2C' });

    // 三颗星依次弹出
    const starY = cardY + 74;
    const stars: Array<[number, number, number, number]> = [
      [-70, 10, 24, 0.22],
      [0, -4, 32, 0.38],
      [70, 10, 24, 0.54],
    ];
    for (const [dx, dy, r, delay] of stars) {
      if (age < delay) {
        drawBigStar(ctx, cx + dx, starY + dy, r, true, dx * 0.004);
      } else {
        const k = easeOutBack((age - delay) / 0.3);
        withScale(ctx, cx + dx, starY + dy, Math.max(0.01, k), () => {
          drawBigStar(ctx, cx + dx, starY + dy, r, false, dx * 0.004);
        });
      }
    }
    drawSparkle(ctx, cx - 112, starY - 18, 3 + Math.sin(t * 6) * 1.2, '#FFFFFF');
    drawSparkle(ctx, cx + 108, starY - 24, 3 + Math.cos(t * 5) * 1.2, '#FFFFFF');

    drawEggMascot(ctx, cx - 54, cardY + 156 - Math.abs(Math.sin(t * 4.5)) * 8, 50, '#FFD84D', {
      mood: 'happy',
      blink: blinkAt(t, 1),
    });
    drawEggMascot(ctx, cx, cardY + 152 - Math.abs(Math.sin(t * 4.5 + 1)) * 8, 58, '#FF9EC4', { mood: 'wow' });
    drawEggMascot(ctx, cx + 54, cardY + 156 - Math.abs(Math.sin(t * 4.5 + 2)) * 8, 50, '#7FD6FF', { mood: 'wink' });

    drawCartoonText(
      ctx,
      ui.sim.levelData.isShowcase ? '全部奶蛋都归窝啦！' : `第 ${ui.sim.levelData.playLevel} 关 全部归窝！`,
      cx,
      cardY + 208,
      { size: 17, color: '#7A4A22', stroke: '#FFFFFF', strokeWidth: 4.5, shadow: false }
    );

    const nxt: Rect = { x: cardX + 28, y: cardY + 230, w: cardW - 56, h: 54 };
    drawCartoonButton(ctx, nxt, BTN.green, {
      label: ui.sim.levelData.playLevel > 0 ? '下一关' : '继续',
      icon: iconArrowRight,
      fontSize: 20,
      breathe: 0.025,
      timeSec: t,
      pressed: pressed(ui, 'win_next'),
    });
    hits.push({ id: 'win_next', rect: nxt });

    const homeBtn: Rect = { x: cx - 60, y: cardY + 294, w: 120, h: 26 };
    drawGhostButton(ctx, homeBtn, '返回主页');
    hits.push({ id: 'btn_home', rect: homeBtn });
    ctx.restore();
  } else if (ui.modal === 'fail') {
    const offer = ui.sim.getCurrentEndGameOfferTier();
    const tier = Math.min(Math.max(1, ui.sim.endGameFailCount), END_GAME_OFFERS.length);
    const cardH = 360;
    const cardY = height / 2 - cardH / 2 + 8;
    begin(cardY, cardH);
    drawCartoonPanel(ctx, cardX, cardY, cardW, cardH, { title: '奶蛋堵住啦！', ribbonColor: '#F2544F' });

    // 挤成一团的奶蛋
    const wob = Math.sin(t * 10) * 1.5;
    drawEggMascot(ctx, cx - 40 + wob, cardY + 84, 46, '#7FD6FF', { mood: 'sad', squash: 0.94 });
    drawEggMascot(ctx, cx + 40 - wob, cardY + 84, 46, '#9BE15D', { mood: 'sad', squash: 0.94 });
    drawEggMascot(ctx, cx, cardY + 80, 54, '#FF9EC4', { mood: 'sad', blink: blinkAt(t, 4) });

    drawCartoonText(ctx, offer.title, cx, cardY + 132, {
      size: 16,
      color: '#7A4A22',
      stroke: '#FFFFFF',
      strokeWidth: 4.5,
      shadow: false,
      maxWidth: cardW - 40,
    });
    ctx.fillStyle = '#9C7A55';
    ctx.font = `700 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawWrappedText(ctx, offer.subtitle, cx, cardY + 156, cardW - 48, 17);

    // 奖励内容
    const chips: Array<{ text: string; bg: string; stroke: string; icon: IconFn }> = [];
    if (offer.bonusHolder > 0) {
      chips.push({ text: `蛋窝 +${offer.bonusHolder}`, bg: '#FF9520', stroke: '#B4500E', icon: iconEgg });
    }
    if (offer.bonusCapacity > 0) {
      chips.push({ text: `传送带 +${offer.bonusCapacity}`, bg: '#389DF2', stroke: '#1D5DA8', icon: iconBeltPlus });
    }
    const chipW = 112;
    const chipGap = 12;
    const rowW = chips.length * chipW + Math.max(0, chips.length - 1) * chipGap;
    chips.forEach((c, i) => {
      drawChip(ctx, { x: cx - rowW / 2 + i * (chipW + chipGap), y: cardY + 186, w: chipW, h: 30 }, c.bg, c.text, {
        icon: c.icon,
        fontSize: 13,
        stroke: c.stroke,
      });
    });

    // 档位进度点
    for (let i = 0; i < END_GAME_OFFERS.length; i++) {
      const dx = cx + (i - 2) * 20;
      const dy = cardY + 234;
      ctx.beginPath();
      ctx.arc(dx, dy, 6, 0, Math.PI * 2);
      ctx.fillStyle = i < tier ? '#FF9520' : '#EADBC8';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }

    const adRevive: Rect = { x: cardX + 26, y: cardY + 254, w: cardW - 52, h: 54 };
    drawCartoonButton(ctx, adRevive, BTN.green, {
      label: '免费复活',
      icon: iconVideo,
      iconSize: 30,
      fontSize: 20,
      breathe: 0.03,
      timeSec: t,
      pressed: pressed(ui, 'fail_ad_revive'),
    });
    hits.push({ id: 'fail_ad_revive', rect: adRevive });

    const giveUp: Rect = { x: cx - 78, y: cardY + 320, w: 156, h: 26 };
    drawGhostButton(ctx, giveUp, '放弃，重新挑战');
    hits.push({ id: 'fail_restart', rect: giveUp });
    ctx.restore();
  } else if (ui.modal === 'speedup') {
    const cardH = 288;
    const cardY = height / 2 - cardH / 2 + 8;
    begin(cardY, cardH);
    drawCartoonPanel(ctx, cardX, cardY, cardW, cardH, { title: '极速模式', ribbonColor: '#FF9520' });
    hits.push({ id: 'modal_close', rect: drawCloseButton(ctx, cardX + cardW - 14, cardY + 14, 17) });

    const iy = cardY + 96;
    drawSunburst(ctx, cx, iy, 70, t, 'rgba(255, 200, 60, 0.3)', 12);
    ctx.beginPath();
    ctx.arc(cx, iy, 38, 0, Math.PI * 2);
    ctx.fillStyle = '#FFC93C';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    withScale(ctx, cx, iy, 1 + Math.sin(t * 5) * 0.06, () => iconBolt(ctx, cx, iy, 54));

    drawCartoonText(
      ctx,
      `${ui.sim.feel.speedUpMultiplier}倍速 · 持续 ${Math.round(ui.sim.feel.speedUpDurationSec / 60)} 分钟`,
      cx,
      cardY + 160,
      { size: 16, color: '#7A4A22', stroke: '#FFFFFF', strokeWidth: 4.5, shadow: false }
    );
    drawPlainText(ctx, '奶蛋们跑得飞快，分拣更爽快！', cx, cardY + 184, 12, '#9C7A55', 700);

    const adBtn: Rect = { x: cardX + 28, y: cardY + 202, w: cardW - 56, h: 52 };
    drawCartoonButton(ctx, adBtn, BTN.green, {
      label: '免费开启',
      icon: iconVideo,
      iconSize: 28,
      fontSize: 19,
      pressed: pressed(ui, 'speed_ad'),
    });
    hits.push({ id: 'speed_ad', rect: adBtn });
    ctx.restore();
  } else if (ui.modal === 'levels') {
    renderLevelsModal(ctx, ui, hits, cardX, cardW, begin);
  } else if (ui.modal === 'settings') {
    const showRestart = ui.screen === 'playing';
    const cardH = showRestart ? 352 : 292;
    const cardY = height / 2 - cardH / 2 + 8;
    begin(cardY, cardH);
    drawCartoonPanel(ctx, cardX, cardY, cardW, cardH, { title: '设置', ribbonColor: '#389DF2' });
    hits.push({ id: 'modal_close', rect: drawCloseButton(ctx, cardX + cardW - 14, cardY + 14, 17) });

    const toggles: Array<{ id: string; label: string; on: boolean; icon: IconFn; color: string }> = [
      { id: 'set_sfx', label: '游戏音效', on: ui.save.settings.sfx, icon: iconSound, color: '#FF9520' },
      { id: 'set_bgm', label: '背景音乐', on: ui.save.settings.bgm, icon: iconMusic, color: '#FF6BA4' },
      { id: 'set_vibrate', label: '触感震动', on: ui.save.settings.vibrate, icon: iconVibrate, color: '#389DF2' },
    ];
    toggles.forEach((tg, idx) => {
      const ry = cardY + 50 + idx * 56;
      const rowX = cardX + 22;
      const rowW = cardW - 44;
      roundRectPath(ctx, rowX, ry, rowW, 46, 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(214, 160, 90, 0.8)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(rowX + 24, ry + 23, 15, 0, Math.PI * 2);
      ctx.fillStyle = tg.color;
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = INK;
      ctx.stroke();
      tg.icon(ctx, rowX + 24, ry + 23, 20);

      drawPlainText(ctx, tg.label, rowX + 48, ry + 23.5, 15, '#7A4A22', 900, 'left');
      const sw: Rect = { x: rowX + rowW - 72, y: ry + 10, w: 60, h: 26 };
      drawToggle(ctx, sw, tg.on);
      hits.push({ id: tg.id, rect: { x: sw.x - 8, y: ry, w: sw.w + 16, h: 46 } });
    });

    if (showRestart) {
      const restartBtn: Rect = { x: cardX + 28, y: cardY + 228, w: cardW - 56, h: 48 };
      drawCartoonButton(ctx, restartBtn, BTN.blue, {
        label: '重新挑战本关',
        icon: iconRestart,
        fontSize: 16,
        pressed: pressed(ui, 'set_restart'),
      });
      hits.push({ id: 'set_restart', rect: restartBtn });
    }

    const okBtn: Rect = { x: cx - 70, y: showRestart ? cardY + 290 : cardY + 230, w: 140, h: 40 };
    drawCartoonButton(ctx, okBtn, BTN.orange, { label: '好 的', fontSize: 16, pressed: pressed(ui, 'modal_close') });
    hits.push({ id: 'modal_close', rect: okBtn });
    ctx.restore();
  } else if (ui.modal === 'privacy') {
    const cardH = 320;
    const cardY = height / 2 - cardH / 2 + 8;
    begin(cardY, cardH);
    drawCartoonPanel(ctx, cardX, cardY, cardW, cardH, { title: '隐私保护指引', ribbonColor: '#4DBB2C' });

    const boxX = cardX + 22;
    const boxW = cardW - 44;
    roundRectPath(ctx, boxX, cardY + 46, boxW, 186, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(214, 160, 90, 0.8)';
    ctx.stroke();
    ctx.fillStyle = '#7A5A3A';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 12.5px ${FONT}`;
    drawWrappedText(
      ctx,
      '1. 关卡进度与道具数据仅保存在本机。\n2. 激励视频广告仅在您主动点击复活、加速或领取道具时展示；好友分享仅用于战绩分享，不强制要求。\n3. 适龄提示：适合 12 周岁及以上玩家，请合理安排游戏时间。',
      boxX + 14,
      cardY + 68,
      boxW - 28,
      21
    );

    const okBtn: Rect = { x: cx - 85, y: cardY + 248, w: 170, h: 48 };
    drawCartoonButton(ctx, okBtn, BTN.green, { label: '我已知晓', fontSize: 17, pressed: pressed(ui, 'privacy_accept') });
    hits.push({ id: 'privacy_accept', rect: okBtn });
    ctx.restore();
  } else if (ui.modal === 'age12') {
    const cardH = Math.min(436, height - 48);
    const cardY = height / 2 - cardH / 2 + 8;
    begin(cardY, cardH);
    drawCartoonPanel(ctx, cardX, cardY, cardW, cardH, { title: '适龄提示 12+', ribbonColor: '#2994E8' });

    const badgeW = 66;
    const badgeH = 85;
    drawOfficialCadpa12Badge(ctx, ui.assets, {
      x: cx - badgeW / 2,
      y: cardY + 34,
      w: badgeW,
      h: badgeH,
    });

    const boxX = cardX + 22;
    const boxW = cardW - 44;
    const boxY = cardY + 128;
    const boxH = Math.max(190, cardH - 208);
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(214, 160, 90, 0.8)';
    ctx.stroke();
    ctx.fillStyle = '#7A5A3A';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 11.5px ${FONT}`;
    drawWrappedText(
      ctx,
      '1. 本游戏为颜色归纳休闲益智小游戏，适用于年满 12 周岁及以上的用户，建议未成年人在家长监护下合理安排游戏时间。\n2. 本游戏无任何付费充值与陌生人社交功能，激励视频广告仅在您主动点击时展示。\n3. 健康游戏忠告：抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。',
      boxX + 14,
      boxY + 20,
      boxW - 28,
      19
    );

    const okBtn: Rect = { x: cx - 85, y: cardY + cardH - 66, w: 170, h: 48 };
    drawCartoonButton(ctx, okBtn, BTN.green, { label: '我已知晓', fontSize: 17, pressed: pressed(ui, 'modal_close') });
    hits.push({ id: 'modal_close', rect: okBtn });
    ctx.restore();
  }

  ctx.restore();
}

function renderLevelsModal(
  ctx: CanvasRenderingContext2D,
  ui: UiState,
  hits: HitZone[],
  cardX: number,
  cardW: number,
  begin: BeginFn
): void {
  const { height } = ui.layout.viewport;
  const cx = cardX + cardW / 2;
  const t = ui.timeSec;
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(ui.totalLevels / pageSize));
  const curPage = Math.max(0, Math.min(totalPages - 1, ui.levelPage));
  const startLv = curPage * pageSize + 1;
  const endLv = Math.min(ui.totalLevels, startLv + pageSize - 1);

  const cols = 5;
  const gap = 9;
  const cellW = (cardW - 44 - gap * (cols - 1)) / cols;
  const cellH = Math.min(46, cellW * 0.86);
  const rowStep = cellH + gap + 4;
  const gridH = 4 * rowStep - gap;
  const cardH = 98 + gridH + 70;
  const cardY = Math.max(24, height / 2 - cardH / 2 + 8);
  begin(cardY, cardH);
  drawCartoonPanel(ctx, cardX, cardY, cardW, cardH, { title: '关卡地图', ribbonColor: '#389DF2' });
  hits.push({ id: 'modal_close', rect: drawCloseButton(ctx, cardX + cardW - 14, cardY + 14, 17) });

  const showcaseBtn: Rect = { x: cardX + 22, y: cardY + 40, w: cardW - 44, h: 38 };
  drawCartoonButton(ctx, showcaseBtn, BTN.purple, {
    label: '机制展示关',
    icon: iconPalette,
    fontSize: 15,
    pressed: pressed(ui, 'pick_lv_0'),
  });
  hits.push({ id: 'pick_lv_0', rect: showcaseBtn });

  const gridY = cardY + 98;
  for (let idx = 0; idx < endLv - startLv + 1; idx++) {
    const lv = startLv + idx;
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = cardX + 22 + c * (cellW + gap);
    const y = gridY + r * rowStep;
    const rect: Rect = { x, y, w: cellW, h: cellH };
    const isCur = lv === ui.sim.levelData.playLevel;
    const cleared = lv < ui.save.maxUnlockedLevel;
    const reachable = lv <= ui.save.maxUnlockedLevel;
    const style = isCur ? BTN.orange : cleared ? BTN.green : reachable ? BTN.yellow : BTN.cream;
    const id = `pick_lv_${lv}`;
    const isPressed = pressed(ui, id);
    const depth = Math.max(3, Math.min(7, cellH * 0.13));
    drawCartoonButton(ctx, rect, style, {
      radius: 14,
      pressed: isPressed,
      breathe: isCur ? 0.04 : 0,
      timeSec: t,
    });
    drawCartoonText(ctx, String(lv), x + cellW / 2, y + cellH / 2 + 1 + (isPressed ? depth * 0.65 : 0), {
      size: lv >= 1000 ? 13 : 16,
      color: style.textColor ?? '#FFFFFF',
      stroke: style.textStroke ?? style.base,
      strokeWidth: 3.6,
      shadow: false,
      font: NUM_FONT,
    });
    if (cleared && !isCur) {
      drawBigStar(ctx, x + cellW - 5, y + 3, 7);
    }
    hits.push({ id, rect });
  }

  // 分页
  const navY = gridY + gridH + 16;
  const nb = 36;
  const prev10: Rect = { x: cardX + 22, y: navY, w: nb + 10, h: nb };
  const prev1: Rect = { x: prev10.x + prev10.w + 8, y: navY, w: nb, h: nb };
  const next10: Rect = { x: cardX + cardW - 22 - nb - 10, y: navY, w: nb + 10, h: nb };
  const next1: Rect = { x: next10.x - 8 - nb, y: navY, w: nb, h: nb };
  drawCartoonButton(ctx, prev10, BTN.blue, { label: '-10', fontSize: 13, radius: 14, pressed: pressed(ui, 'levels_prev10') });
  drawRoundIconButton(ctx, prev1, BTN.blue, iconArrowLeft, pressed(ui, 'levels_prev'));
  drawRoundIconButton(ctx, next1, BTN.blue, iconArrowRight, pressed(ui, 'levels_next'));
  drawCartoonButton(ctx, next10, BTN.blue, { label: '+10', fontSize: 13, radius: 14, pressed: pressed(ui, 'levels_next10') });
  hits.push({ id: 'levels_prev10', rect: prev10 });
  hits.push({ id: 'levels_prev', rect: prev1 });
  hits.push({ id: 'levels_next', rect: next1 });
  hits.push({ id: 'levels_next10', rect: next10 });

  roundRectPath(ctx, cx - 36, navY + 5, 72, 26, 13);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(214, 160, 90, 0.9)';
  ctx.stroke();
  drawPlainText(ctx, `${curPage + 1} / ${totalPages}`, cx, navY + 18.5, 13, '#7A4A22', 900);

  ctx.restore();
}
