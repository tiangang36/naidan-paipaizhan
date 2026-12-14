import * as THREE from 'three';
import { getCarColor } from '../../config/colors';
import { HolderType, type HolderRuntime, type VehicleUnit } from '../../core/types';

// ==================== 微信/Web 双端离屏画布与程序纹理缓存 ====================

function createOffscreenCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof wx !== 'undefined' && wx.createCanvas) {
    const c = wx.createCanvas();
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

const textureCache = new Map<string, THREE.CanvasTexture | null>();

function buildCachedTexture(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  options: {
    repeatX?: number;
    repeatY?: number;
    wrap?: THREE.Wrapping;
    rotation?: number;
  } = {}
): THREE.CanvasTexture | null {
  if (textureCache.has(key)) {
    return textureCache.get(key) ?? null;
  }
  const canvas = createOffscreenCanvas(w, h);
  if (!canvas) {
    textureCache.set(key, null);
    return null;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    textureCache.set(key, null);
    return null;
  }
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (options.wrap) {
    tex.wrapS = options.wrap;
    tex.wrapT = options.wrap;
  }
  if (options.repeatX !== undefined || options.repeatY !== undefined) {
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  if (options.rotation !== undefined) {
    tex.center.set(0.5, 0.5);
    tex.rotation = options.rotation;
  }
  textureCache.set(key, tex);
  return tex;
}

function getHazardStripeTexture(
  bgHex: string,
  stripeHex: string,
  repeatX = 2.5
): THREE.CanvasTexture | null {
  const key = `stripe_${bgHex}_${stripeHex}_${repeatX.toFixed(1)}`;
  return buildCachedTexture(
    key,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = stripeHex;
      const step = 64;
      for (let x = -h; x < w + h; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + step * 0.48, h);
        ctx.lineTo(x + h + step * 0.48, 0);
        ctx.lineTo(x + h, 0);
        ctx.closePath();
        ctx.fill();
      }
      // 顶部柔和光泽高光，营造软陶质感
      const shine = ctx.createLinearGradient(0, 0, 0, h);
      shine.addColorStop(0, 'rgba(255,255,255,0.22)');
      shine.addColorStop(0.5, 'rgba(255,255,255,0.0)');
      shine.addColorStop(1, 'rgba(0,0,0,0.12)');
      ctx.fillStyle = shine;
      ctx.fillRect(0, 0, w, h);
    },
    { wrap: THREE.RepeatWrapping, repeatX, repeatY: 1 }
  );
}

function getVaultGlassTexture(): THREE.CanvasTexture | null {
  return buildCachedTexture('vault_glass', 256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, 'rgba(232, 247, 255, 0.85)');
    grad.addColorStop(0.45, 'rgba(155, 214, 255, 0.65)');
    grad.addColorStop(1, 'rgba(143, 150, 225, 0.78)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 斜向高光条纹（Glass_Texture 经典斜反射光）
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
    ctx.fillRect(-160, -54, 340, 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.fillRect(-160, -14, 340, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(-160, 42, 340, 18);
    ctx.restore();

    // 亮白内倒角框线
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);
  });
}

function getShutterTexture(): THREE.CanvasTexture | null {
  return buildCachedTexture('shutter_rib', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(0, 0, w, h);
    const slats = 8;
    const sh = h / slats;
    for (let i = 0; i < slats; i++) {
      const y = i * sh;
      const g = ctx.createLinearGradient(0, y, 0, y + sh);
      g.addColorStop(0, '#F8FAFC');
      g.addColorStop(0.28, '#DCE4EF');
      g.addColorStop(0.75, '#A7B4C9');
      g.addColorStop(0.92, '#475569');
      g.addColorStop(1, '#221A3B');
      ctx.fillStyle = g;
      ctx.fillRect(0, y, w, sh);
    }
    // 两侧铆钉导轨压痕
    ctx.fillStyle = 'rgba(30, 41, 59, 0.22)';
    ctx.fillRect(0, 0, 14, h);
    ctx.fillRect(w - 14, 0, 14, h);
  });
}

function getIceCrystalTexture(cracked: boolean): THREE.CanvasTexture | null {
  return buildCachedTexture(`ice_crystal_${cracked ? 'crack' : 'solid'}`, 256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);

    // 1. 中央高透冰晶底，外缘略加深海冰蓝折射，完整保留内部蛋仔鲜艳色彩与表情
    const rad = ctx.createRadialGradient(w / 2, h / 2, w * 0.14, w / 2, h / 2, w * 0.68);
    rad.addColorStop(0, 'rgba(205, 248, 255, 0.14)');
    rad.addColorStop(0.58, 'rgba(125, 227, 252, 0.34)');
    rad.addColorStop(1, 'rgba(56, 189, 248, 0.72)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    // 2. 四角雪霜结晶晕
    for (const [cx, cy] of [
      [18, 18],
      [w - 18, 18],
      [18, h - 18],
      [w - 18, h - 18],
    ]) {
      const frost = ctx.createRadialGradient(cx, cy, 4, cx, cy, 74);
      frost.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
      frost.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = frost;
      ctx.fillRect(0, 0, w, h);
    }

    // 3. 锐利冰面斜向玻璃反光带
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
    ctx.fillRect(-180, -82, 360, 20);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.fillRect(-180, -48, 360, 10);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(-180, 44, 360, 14);
    ctx.restore();

    // 4. 若剩余 1 层耐久，刻画锋利冰裂纹警示即将破冰
    if (cracked) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      const cracks = [
        [
          [22, 46],
          [66, 74],
          [82, 106],
          [116, 122],
        ],
        [
          [82, 106],
          [64, 148],
        ],
        [
          [232, 198],
          [184, 174],
          [166, 142],
        ],
      ];
      for (const path of cracks) {
        ctx.beginPath();
        path.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.stroke();
      }
    }

    // 5. 厚实亮白倒角冰框描边（确保 62° 俯视角轮廓极其醒目）
    ctx.strokeStyle = 'rgba(240, 253, 255, 0.95)';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, w - 14, h - 14);
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(16, 16, w - 32, h - 32);
  });
}

function getFrostSparkleTexture(): THREE.CanvasTexture | null {
  return buildCachedTexture('frost_sparkle', 128, 128, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const rad = ctx.createRadialGradient(cx, cy, 2, cx, cy, w * 0.45);
    rad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    rad.addColorStop(0.35, 'rgba(186, 243, 255, 0.72)');
    rad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    // 4 芒冰晶星辉
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(cx, 6);
    ctx.quadraticCurveTo(cx + 8, cy - 8, w - 6, cy);
    ctx.quadraticCurveTo(cx + 8, cy + 8, cx, h - 6);
    ctx.quadraticCurveTo(cx - 8, cy + 8, 6, cy);
    ctx.quadraticCurveTo(cx - 8, cy - 8, cx, 6);
    ctx.closePath();
    ctx.fill();
  });
}

function getIceBadgeTexture(durability: number): THREE.CanvasTexture | null {
  const safeDur = Math.max(1, Math.floor(durability));
  return buildCachedTexture(`ice_badge_${safeDur}`, 128, 128, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.clearRect(0, 0, w, h);

    // 晶莹圆角冰蓝徽章底
    ctx.beginPath();
    ctx.arc(cx, cy, 50, 0, Math.PI * 2);
    const bg = ctx.createLinearGradient(0, 14, 0, h - 14);
    bg.addColorStop(0, '#38BDF8');
    bg.addColorStop(1, '#0284C7');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    if (safeDur <= 1) {
      // 单层冰冻绘制清晰雪花标志
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineCap = 'round';
      ctx.lineWidth = 7;
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI) / 3;
        const dx = Math.cos(ang) * 26;
        const dy = Math.sin(ang) * 26;
        ctx.beginPath();
        ctx.moveTo(cx - dx, cy - dy);
        ctx.lineTo(cx + dx, cy + dy);
        ctx.stroke();
      }
      ctx.fillStyle = '#E0F7FF';
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 多层冰冻醒目显示剩余破冰次数数字
      ctx.font = '900 58px "Arial Black", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 9;
      ctx.strokeStyle = '#0C4A6E';
      ctx.strokeText(String(safeDur), cx, cy + 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(String(safeDur), cx, cy + 2);
    }
  });
}

function getScrewHeadTexture(): THREE.CanvasTexture | null {
  return buildCachedTexture('screw_head', 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const rad = ctx.createRadialGradient(cx - 26, cy - 26, 12, cx, cy, w * 0.5);
    rad.addColorStop(0, '#FFFFFF');
    rad.addColorStop(0.45, '#E2E8F0');
    rad.addColorStop(0.84, '#94A3B8');
    rad.addColorStop(1, '#475569');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    // 金属内环槽
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.55)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.38, 0, Math.PI * 2);
    ctx.stroke();

    // 十字深槽纹理
    ctx.fillStyle = '#1E293B';
    const armLen = w * 0.54;
    const armThick = w * 0.14;
    ctx.fillRect(cx - armLen / 2, cy - armThick / 2, armLen, armThick);
    ctx.fillRect(cx - armThick / 2, cy - armLen / 2, armThick, armLen);
  });
}

function getStoneCrackTexture(accentHex: string): THREE.CanvasTexture | null {
  return buildCachedTexture(`stone_${accentHex}`, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#6B7280';
    ctx.fillRect(0, 0, w, h);

    // 柔和岩石暗斑块
    const spots = [
      [40, 48, 36, '#525866'],
      [175, 64, 42, '#4B5260'],
      [96, 168, 48, '#555C6B'],
      [212, 198, 34, '#848C9C'],
      [56, 210, 28, '#818999'],
    ] as const;
    for (const [sx, sy, sr, col] of spots) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // 对应颜色发光晶脉 + 深色岩石裂纹
    const crackPaths = [
      [
        [24, 28],
        [78, 72],
        [128, 64],
        [176, 118],
        [226, 98],
      ],
      [
        [128, 64],
        [114, 134],
        [148, 186],
        [124, 238],
      ],
      [
        [114, 134],
        [54, 154],
        [20, 196],
      ],
    ];
    for (const pts of crackPaths) {
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();

      ctx.strokeStyle = '#1E2430';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  });
}

function getSwapArrowTexture(hexA: string, hexB: string): THREE.CanvasTexture | null {
  return buildCachedTexture(`swap_${hexA}_${hexB}`, 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(0, 0, w, h);

    ctx.beginPath();
    ctx.arc(cx, cy, 116, 0, Math.PI * 2);
    ctx.fillStyle = '#1E293B';
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    const drawCurvedArrow = (startAng: number, endAng: number, color: string) => {
      const r = 68;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 24;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, r, startAng, endAng);
      ctx.stroke();

      const tipAngle = endAng + Math.PI * 0.5;
      const tx = cx + Math.cos(endAng) * r;
      const ty = cy + Math.sin(endAng) * r;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(tipAngle);
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(24, 16);
      ctx.lineTo(-24, 16);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    drawCurvedArrow(-Math.PI * 0.85, -Math.PI * 0.12, hexA);
    drawCurvedArrow(Math.PI * 0.15, Math.PI * 0.88, hexB);
  });
}

function getOpenTunnelArrowTexture(): THREE.CanvasTexture | null {
  return buildCachedTexture(
    'open_tunnel_arrows',
    256,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#1D2138';
      ctx.fillRect(0, 0, w, h);

      // 两侧微弱电蓝轨道边线
      ctx.fillStyle = '#327BCA';
      ctx.fillRect(0, 6, w, 8);
      ctx.fillRect(0, h - 14, w, 8);

      // 3 个清晰向 +X (右方出口) 流动的高亮箭头
      const count = 3;
      const step = w / count;
      for (let i = 0; i < count; i++) {
        const bx = i * step + 18;
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.moveTo(bx, 24);
        ctx.lineTo(bx + 26, 24);
        ctx.lineTo(bx + 58, h / 2);
        ctx.lineTo(bx + 26, h - 24);
        ctx.lineTo(bx, h - 24);
        ctx.lineTo(bx + 32, h / 2);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#E0F2FE';
        ctx.beginPath();
        ctx.moveTo(bx + 8, 34);
        ctx.lineTo(bx + 22, 34);
        ctx.lineTo(bx + 46, h / 2);
        ctx.lineTo(bx + 22, h - 34);
        ctx.lineTo(bx + 8, h - 34);
        ctx.lineTo(bx + 32, h / 2);
        ctx.closePath();
        ctx.fill();
      }
    },
    { wrap: THREE.RepeatWrapping, repeatX: 2.2, repeatY: 1 }
  );
}

function getSecretDoorTexture(): THREE.CanvasTexture | null {
  return buildCachedTexture('secret_door', 256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#EDF0FA');
    grad.addColorStop(0.6, '#CBD2E8');
    grad.addColorStop(1, '#9F97B5');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 装甲门内凹框线
    ctx.strokeStyle = '#6E668A';
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 4;
    ctx.strokeRect(26, 26, w - 52, h - 52);

    // 4 颗角钢铆钉
    for (const [rx, ry] of [
      [38, 38],
      [w - 38, 38],
      [38, h - 38],
      [w - 38, h - 38],
    ]) {
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(rx, ry, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.arc(rx - 2, ry - 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function getKeyGlowTexture(hex: string): THREE.CanvasTexture | null {
  return buildCachedTexture(`glow_${hex}`, 128, 128, (ctx, w, h) => {
    const c = new THREE.Color(hex);
    const r = Math.round(c.r * 255);
    const g = Math.round(c.g * 255);
    const b = Math.round(c.b * 255);
    const rad = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w * 0.48);
    rad.addColorStop(0, `rgba(255, 255, 255, 0.92)`);
    rad.addColorStop(0.28, `rgba(${r}, ${g}, ${b}, 0.72)`);
    rad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.0)`);
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  });
}

// ==================== 共享倒角造型与基础几何 ====================

function createRoundedBoxGeometry(
  w: number,
  h: number,
  d: number,
  radius: number
): THREE.BufferGeometry {
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.min(radius, hw * 0.45, hh * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const depth = Math.max(0.04, d - r * 0.6);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: r * 0.3,
    bevelSize: r * 0.3,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.center();
  return geo;
}

function createNormalizedIceCubeGeometry(
  w: number,
  h: number,
  d: number,
  radius: number
): THREE.BufferGeometry {
  const geo = createRoundedBoxGeometry(w, h, d, radius);
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    let u: number;
    let v: number;
    if (ny >= nx && ny >= nz) {
      u = 0.5 + x / w;
      v = 0.5 + z / d;
    } else if (nx >= ny && nx >= nz) {
      u = 0.5 + z / d;
      v = 0.5 + y / h;
    } else {
      u = 0.5 + x / w;
      v = 0.5 + y / h;
    }
    uv.setXY(i, Math.max(0.01, Math.min(0.99, u)), Math.max(0.01, Math.min(0.99, v)));
  }
  uv.needsUpdate = true;
  return geo;
}

const unitPropsGeo = {
  // Key (5): 放大加粗，确保 62° 俯视角清晰可见
  keyBow: new THREE.TorusGeometry(0.56, 0.18, 12, 24),
  keyBowInner: new THREE.TorusGeometry(0.37, 0.055, 8, 20),
  keyCollar: new THREE.TorusGeometry(0.24, 0.08, 8, 14),
  keyShaft: new THREE.CylinderGeometry(0.15, 0.14, 1.12, 12),
  keyTooth: createRoundedBoxGeometry(0.46, 0.20, 0.18, 0.05),
  // Frozen (7): 圆角水晶冰块 + 顶部霜边框架 + 底部雪霜裙边 + 侧角冰棱
  iceCrystalCube: createNormalizedIceCubeGeometry(2.06, 2.24, 1.94, 0.24),
  iceRimBarX: new THREE.CylinderGeometry(0.058, 0.058, 1.88, 8),
  iceRimBarZ: new THREE.CylinderGeometry(0.058, 0.058, 1.76, 8),
  iceBaseCollar: createRoundedBoxGeometry(2.14, 2.02, 0.18, 0.22),
  iceShard: new THREE.ConeGeometry(0.24, 0.56, 5),
  // Screwed (8)
  screwWasher: new THREE.CylinderGeometry(0.52, 0.56, 0.07, 20),
  screwHeadCap: new THREE.CylinderGeometry(0.46, 0.48, 0.19, 20),
  screwSlotA: new THREE.BoxGeometry(0.58, 0.08, 0.13),
  screwSlotB: new THREE.BoxGeometry(0.13, 0.08, 0.58),
  // Surprise (10)
  ribbonWaist: new THREE.CylinderGeometry(1.045, 1.07, 0.28, 24, 1, true),
  ribbonTrim: new THREE.TorusGeometry(1.055, 0.028, 8, 28),
  ribbonCross: new THREE.TorusGeometry(1.05, 0.085, 8, 24),
  ribbonLoop: new THREE.TorusGeometry(0.19, 0.065, 8, 16),
  ribbonKnot: new THREE.SphereGeometry(0.14, 10, 8),
  // Sticky (11)
  stickyStrand: new THREE.CylinderGeometry(0.11, 0.18, 0.92, 10),
  stickyDrop: new THREE.SphereGeometry(0.22, 12, 10),
  // Clearable (13)
  clearRing: new THREE.TorusGeometry(1.12, 0.082, 8, 28),
  clearWing: createRoundedBoxGeometry(0.42, 0.24, 0.08, 0.04),
  clearStar: new THREE.OctahedronGeometry(0.28, 0),
  // Hammer (14)
  hammerHead: new THREE.CylinderGeometry(0.29, 0.29, 0.64, 8),
  hammerCap: new THREE.CylinderGeometry(0.31, 0.31, 0.07, 8),
  hammerCollar: new THREE.CylinderGeometry(0.11, 0.11, 0.14, 10),
  hammerHandle: new THREE.CylinderGeometry(0.068, 0.09, 0.88, 10),
  // Stone (15)
  stoneRock: new THREE.DodecahedronGeometry(1.18, 0),
  stoneChunk: new THREE.DodecahedronGeometry(0.38, 0),
  stoneBadge: createRoundedBoxGeometry(0.54, 0.62, 0.18, 0.12),
  // ColorSwap (18)
  swapCoin: new THREE.CylinderGeometry(0.45, 0.45, 0.12, 24),
  swapBezel: new THREE.TorusGeometry(0.46, 0.055, 8, 24),
  // Carrier (22)
  carrierDeck: createRoundedBoxGeometry(1.86, 0.18, 1.94, 0.08),
  carrierRail: new THREE.CylinderGeometry(0.055, 0.055, 1.76, 8),
  carrierWheel: new THREE.CylinderGeometry(0.19, 0.19, 0.12, 14),
  carrierHub: new THREE.CylinderGeometry(0.10, 0.10, 0.135, 10),
  miniEgg: new THREE.SphereGeometry(0.35, 14, 12),
  miniEye: new THREE.SphereGeometry(0.055, 8, 6),
};
unitPropsGeo.carrierWheel.rotateX(Math.PI / 2);
unitPropsGeo.carrierHub.rotateX(Math.PI / 2);
unitPropsGeo.clearWing.rotateX(Math.PI / 4);

const holderPropGeo = {
  // Padlock & Chain Locks (2, 3, 6)
  bollard: new THREE.CylinderGeometry(0.13, 0.16, 1.05, 12),
  bollardCap: new THREE.SphereGeometry(0.15, 12, 10),
  chainLink: new THREE.TorusGeometry(0.13, 0.042, 7, 12),
  lockBody: createRoundedBoxGeometry(0.92, 0.84, 0.38, 0.16),
  lockBand: createRoundedBoxGeometry(0.96, 0.18, 0.41, 0.05),
  lockShackle: new THREE.TorusGeometry(0.30, 0.082, 8, 18, Math.PI),
  lockHoleTop: new THREE.CylinderGeometry(0.11, 0.11, 0.42, 12),
  lockHoleSlot: new THREE.BoxGeometry(0.10, 0.22, 0.42),
  // Linked & Tunnel Beacons (16, 17, 20, 21)
  crystal: new THREE.OctahedronGeometry(0.42, 0),
  socketPad: new THREE.CylinderGeometry(0.44, 0.50, 0.14, 16),
  clampEnd: createRoundedBoxGeometry(0.28, 0.46, 0.34, 0.07),
  energyOrb: new THREE.SphereGeometry(0.27, 14, 12),
  orbRing: new THREE.TorusGeometry(0.36, 0.06, 8, 20),
  // Expandable / Extra corners (2, 3)
  cornerBracket: createRoundedBoxGeometry(0.38, 0.44, 0.38, 0.08),
  goldenFinial: new THREE.SphereGeometry(0.18, 12, 10),
  // Barrier / Secret / Glass rivets
  rivetCap: new THREE.CylinderGeometry(0.11, 0.12, 0.08, 10),
  beaconDome: new THREE.SphereGeometry(0.16, 12, 10),
  starSeal: createRoundedBoxGeometry(0.62, 0.16, 0.62, 0.12),
};

function createSharedMat() {
  return {
    vaultGlassTop: new THREE.MeshPhysicalMaterial({
      color: '#E6F5FF',
      map: getVaultGlassTexture() ?? undefined,
      transparent: true,
      opacity: 0.62,
      roughness: 0.12,
      metalness: 0.05,
      depthWrite: false,
    }),
  vaultGlassSide: new THREE.MeshStandardMaterial({
    color: '#9BD5FF',
    transparent: true,
    opacity: 0.24,
    roughness: 0.15,
    depthWrite: false,
  }),
  vaultFrame: new THREE.MeshStandardMaterial({
    color: '#E2E8F0',
    roughness: 0.3,
    metalness: 0.25,
  }),
  iceCrystalSolid: new THREE.MeshPhysicalMaterial({
    color: '#D4F7FF',
    map: getIceCrystalTexture(false) ?? undefined,
    emissive: '#38BDF8',
    emissiveIntensity: 0.14,
    transparent: true,
    opacity: 0.78,
    roughness: 0.08,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    depthWrite: false,
  }),
  iceCrystalCracked: new THREE.MeshPhysicalMaterial({
    color: '#DCF8FF',
    map: getIceCrystalTexture(true) ?? undefined,
    emissive: '#38BDF8',
    emissiveIntensity: 0.16,
    transparent: true,
    opacity: 0.78,
    roughness: 0.08,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    depthWrite: false,
  }),
  iceRimFrame: new THREE.MeshStandardMaterial({
    color: '#ECFCFF',
    emissive: '#7DD3FC',
    emissiveIntensity: 0.45,
    roughness: 0.18,
  }),
  iceSnowCollar: new THREE.MeshStandardMaterial({
    color: '#D8F5FF',
    emissive: '#BAE6FD',
    emissiveIntensity: 0.25,
    transparent: true,
    opacity: 0.72,
    roughness: 0.42,
    depthWrite: false,
  }),
  iceShardCrystal: new THREE.MeshPhysicalMaterial({
    color: '#A5F3FC',
    emissive: '#7DD3FC',
    emissiveIntensity: 0.28,
    transparent: true,
    opacity: 0.74,
    roughness: 0.08,
    depthWrite: false,
  }),
  chrome: new THREE.MeshStandardMaterial({
    color: '#E2E8F0',
    roughness: 0.22,
    metalness: 0.65,
  }),
  screwTop: new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: getScrewHeadTexture() ?? undefined,
    roughness: 0.22,
    metalness: 0.62,
  }),
  darkSlot: new THREE.MeshStandardMaterial({ color: '#111326', roughness: 0.65 }),
  wood: new THREE.MeshStandardMaterial({ color: '#B45309', roughness: 0.72 }),
  gold: new THREE.MeshStandardMaterial({
    color: '#FACC15',
    emissive: '#D97706',
    emissiveIntensity: 0.28,
    roughness: 0.22,
    metalness: 0.42,
  }),
  goldTrim: new THREE.MeshStandardMaterial({
    color: '#EAB308',
    roughness: 0.28,
    metalness: 0.45,
  }),
  stickyGum: new THREE.MeshPhysicalMaterial({
    color: '#EC4899',
    emissive: '#DB2777',
    emissiveIntensity: 0.18,
    roughness: 0.16,
    clearcoat: 0.6,
  }),
  hazardStripe: new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: getHazardStripeTexture('#FACC15', '#1E293B', 2.4) ?? undefined,
    roughness: 0.38,
  }),
  steelDark: new THREE.MeshStandardMaterial({
    color: '#3B435E',
    roughness: 0.46,
    metalness: 0.32,
  }),
  steelLight: new THREE.MeshStandardMaterial({
    color: '#94A3B8',
    roughness: 0.36,
    metalness: 0.38,
  }),
  shutterDeck: new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: getShutterTexture() ?? undefined,
    roughness: 0.34,
    metalness: 0.32,
  }),
  openTunnelWall: new THREE.MeshStandardMaterial({
    color: '#327BCA',
    roughness: 0.38,
  }),
  openTunnelNavy: new THREE.MeshStandardMaterial({
    color: '#1D2138',
    roughness: 0.55,
  }),
  openTunnelBelt: new THREE.MeshBasicMaterial({
    color: '#FFFFFF',
    map: getOpenTunnelArrowTexture() ?? undefined,
  }),
  secretDoorPanel: new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: getSecretDoorTexture() ?? undefined,
    roughness: 0.36,
    metalness: 0.18,
  }),
  secretBunkerRim: new THREE.MeshStandardMaterial({
    color: '#4C5278',
    roughness: 0.48,
    metalness: 0.2,
  }),
  secretSeam: new THREE.MeshStandardMaterial({
    color: '#818CF8',
    emissive: '#6366F1',
    emissiveIntensity: 0.55,
    roughness: 0.25,
  }),
  redBar: new THREE.MeshStandardMaterial({
    color: '#EF4444',
    emissive: '#DC2626',
    emissiveIntensity: 0.24,
    roughness: 0.3,
  }),
  greenBeacon: new THREE.MeshStandardMaterial({
    color: '#22C55E',
    emissive: '#16A34A',
    emissiveIntensity: 0.65,
    roughness: 0.24,
  }),
  linkedClamp: new THREE.MeshStandardMaterial({
    color: '#64677B',
    roughness: 0.38,
    metalness: 0.4,
  }),
  linkedOrb: new THREE.MeshStandardMaterial({
    color: '#A5B4FC',
    emissive: '#818DFF',
    emissiveIntensity: 0.75,
    roughness: 0.18,
  }),
  whiteGloss: new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.28,
  }),
  tireBlack: new THREE.MeshStandardMaterial({
    color: '#1E293B',
    roughness: 0.82,
  }),
    deckSilver: new THREE.MeshStandardMaterial({
      color: '#E2E8F0',
      roughness: 0.38,
      metalness: 0.15,
    }),
  };
}

let cachedSharedMat: ReturnType<typeof createSharedMat> | null = null;
function getSharedMat(): ReturnType<typeof createSharedMat> {
  if (!cachedSharedMat) {
    cachedSharedMat = createSharedMat();
  }
  return cachedSharedMat;
}

const colorMatCache = new Map<string, THREE.MeshStandardMaterial>();
function getColoredMat(hex: string, roughness = 0.38, flat = false): THREE.MeshStandardMaterial {
  const key = `${hex}_${roughness.toFixed(2)}_${flat ? 'f' : 's'}`;
  const existing = colorMatCache.get(key);
  if (existing) return existing;
  const mat = new THREE.MeshStandardMaterial({
    color: hex,
    roughness,
    flatShading: flat,
  });
  colorMatCache.set(key, mat);
  return mat;
}

const KEY_LOCK_PALETTE = [
  '#FF2E4D', // 鲜红
  '#1D8CFF', // 宝蓝
  '#FFD819', // 亮金黄
  '#A044FF', // 亮紫
  '#18D65A', // 翠绿
  '#FF7A14', // 活力橙
  '#FF4DB8', // 玫粉
  '#00DCEB', // 电光青
] as const;

export function buildKeyLockColorMap(holders: HolderRuntime[]): Map<number, string> {
  const ids = new Set<number>();
  for (const h of holders) {
    if (h.padlockDurability > 0 && h.padlockColorId !== null) {
      ids.add(h.padlockColorId);
    }
    for (const u of h.units) {
      if (u.keyColorId !== null && u.keyColorId !== undefined) {
        ids.add(u.keyColorId);
      }
    }
    for (const u of h.dispatchQueue) {
      if (u.keyColorId !== null && u.keyColorId !== undefined) {
        ids.add(u.keyColorId);
      }
    }
  }
  const sorted = Array.from(ids).sort((a, b) => a - b);
  const map = new Map<number, string>();
  sorted.forEach((id, idx) => {
    map.set(id, KEY_LOCK_PALETTE[idx % KEY_LOCK_PALETTE.length]);
  });
  return map;
}

const keyLockMatCache = new Map<string, THREE.MeshStandardMaterial>();
function getKeyLockMat(hex: string): THREE.MeshStandardMaterial {
  const existing = keyLockMatCache.get(hex);
  if (existing) return existing;
  const mat = new THREE.MeshStandardMaterial({
    color: hex,
    roughness: 0.24,
    metalness: 0.14,
    emissive: hex,
    emissiveIntensity: 0.20,
  });
  keyLockMatCache.set(hex, mat);
  return mat;
}

const iceBadgeMatCache = new Map<number, THREE.SpriteMaterial>();
let iceSparkleMatCached: THREE.SpriteMaterial | null | undefined;

function getIceSparkleMat(): THREE.SpriteMaterial | null {
  if (iceSparkleMatCached !== undefined) return iceSparkleMatCached;
  const tex = getFrostSparkleTexture();
  if (!tex) {
    iceSparkleMatCached = null;
    return null;
  }
  iceSparkleMatCached = new THREE.SpriteMaterial({
    map: tex,
    color: '#FFFFFF',
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return iceSparkleMatCached;
}

function getIceBadgeMat(durability: number): THREE.SpriteMaterial | null {
  const safeDur = Math.max(1, Math.floor(durability));
  const hit = iceBadgeMatCache.get(safeDur);
  if (hit) return hit;
  const tex = getIceBadgeTexture(safeDur);
  if (!tex) return null;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    color: '#FFFFFF',
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  iceBadgeMatCache.set(safeDur, mat);
  return mat;
}

const texturedMatCache = new Map<string, THREE.MeshStandardMaterial>();
function getTexturedMat(key: string, factory: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const existing = texturedMatCache.get(key);
  if (existing) return existing;
  const mat = factory();
  texturedMatCache.set(key, mat);
  return mat;
}

function createGlowSprite(hex: string, scale: number): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: getKeyGlowTexture(hex) ?? undefined,
    color: '#FFFFFF',
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  sprite.raycast = () => {};
  return sprite;
}

function buildDrapedChainSpan(
  group: THREE.Group,
  x: number,
  widthZ: number,
  yEnds: number,
  ySag: number,
  mat: THREE.Material
): void {
  const links = 7;
  const halfSpan = Math.max(0.4, widthZ / 2 - 0.16);
  for (let i = 0; i < links; i++) {
    const t = i / (links - 1);
    const z = -halfSpan + t * halfSpan * 2;
    const sag = Math.sin(t * Math.PI) * (yEnds - ySag);
    const link = new THREE.Mesh(holderPropGeo.chainLink, mat);
    link.position.set(x, yEnds - sag, z);
    link.rotation.y = Math.PI / 2;
    link.rotation.x = i % 2 === 0 ? 0.35 : -0.35;
    group.add(link);
  }
}

function buildDiagonalChainSpan(
  group: THREE.Group,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  yEnds: number,
  ySag: number,
  mat: THREE.Material
): void {
  const links = 9;
  const yaw = Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2;
  for (let i = 0; i < links; i++) {
    const t = i / (links - 1);
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    const sag = Math.sin(t * Math.PI) * (yEnds - ySag);
    const link = new THREE.Mesh(holderPropGeo.chainLink, mat);
    link.position.set(x, yEnds - sag, z);
    link.rotation.y = yaw;
    link.rotation.x = i % 2 === 0 ? 0.35 : -0.35;
    group.add(link);
  }
}

// ==================== Holder 机关 3D 组件 ====================

export interface HolderMechanicRef {
  update(simHolder: HolderRuntime, timeSec: number): void;
}

export function attachHolderMechanicVisuals(
  root: THREE.Group,
  h: HolderRuntime,
  box: { length: number; width: number },
  keyLockColors?: Map<number, string>
): HolderMechanicRef {
  const sharedMat = getSharedMat();
  let chainLockGroup: THREE.Group | null = null;
  let padlockGroup: THREE.Group | null = null;
  let padlockCharm: THREE.Group | null = null;
  let glassDomeGroup: THREE.Group | null = null;
  let barrierGroup: THREE.Group | null = null;
  let linkedLockGroup: THREE.Group | null = null;
  let linkedUnlockerGroup: THREE.Group | null = null;
  let linkedCrystal: THREE.Mesh | null = null;
  let tunnelLockGroup: THREE.Group | null = null;
  let tunnelUnlockerGroup: THREE.Group | null = null;
  let tunnelCrystal: THREE.Mesh | null = null;
  let rollingShutterGroup: THREE.Group | null = null;
  let secretCoverGroup: THREE.Group | null = null;
  let boomGateGroup: THREE.Group | null = null;
  let hasOpenTunnel = false;

  // 1. OpenTunnel (4): 钴蓝深靛边轨 + 流动荧光双色人字箭头带
  if (h.holderType === HolderType.OpenTunnel) {
    hasOpenTunnel = true;
    for (const zSign of [-1, 1]) {
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(box.length * 0.96, 0.14, 0.28),
        sharedMat.openTunnelNavy
      );
      plinth.position.set(0, 0.44, zSign * (box.width * 0.48));
      root.add(plinth);

      const rail = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, box.length * 0.94, 10),
        sharedMat.openTunnelWall
      );
      rail.rotation.z = Math.PI / 2;
      rail.position.set(0, 0.56, zSign * (box.width * 0.48));
      root.add(rail);
    }

    const belt = new THREE.Mesh(
      new THREE.PlaneGeometry(box.length * 0.86, box.width * 0.56),
      sharedMat.openTunnelBelt
    );
    belt.rotation.x = -Math.PI / 2;
    belt.position.set(0, 0.155, 0);
    root.add(belt);
  }

  // 2. ExpandableHolder (3): 伸缩滑轨 + 金色倒角角标
  if (h.holderType === HolderType.ExpandableHolder) {
    const railMat = getColoredMat('#0284C7', 0.34);
    for (const zSign of [-1, 1]) {
      const track = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, box.length * 0.88, 10),
        railMat
      );
      track.rotation.z = Math.PI / 2;
      track.position.set(0, 0.47, zSign * (box.width * 0.48));
      root.add(track);
    }
    for (const xSign of [-1, 1]) {
      for (const zSign of [-1, 1]) {
        const corner = new THREE.Mesh(holderPropGeo.cornerBracket, sharedMat.gold);
        corner.position.set(xSign * (box.length / 2 - 0.18), 0.34, zSign * (box.width / 2 - 0.18));
        root.add(corner);
      }
    }
  }

  // 3. ExtraHolder (2): 豪华黄金 VIP 护栏顶盖与角球柱头
  if (h.holderType === HolderType.ExtraHolder) {
    for (const zSign of [-1, 1]) {
      const topRail = new THREE.Mesh(
        new THREE.BoxGeometry(box.length * 0.98, 0.12, 0.28),
        sharedMat.goldTrim
      );
      topRail.position.set(0, 0.46, zSign * (box.width / 2 - 0.12));
      root.add(topRail);
    }
    const backRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.12, box.width * 0.98),
      sharedMat.goldTrim
    );
    backRail.position.set(-box.length / 2 + 0.12, 0.46, 0);
    root.add(backRail);

    for (const xSign of [-1, 1]) {
      for (const zSign of [-1, 1]) {
        const finial = new THREE.Mesh(holderPropGeo.goldenFinial, sharedMat.gold);
        finial.position.set(xSign * (box.length / 2 - 0.14), 0.56, zSign * (box.width / 2 - 0.14));
        root.add(finial);
      }
    }
  }

  // 4. LockedHolder (2) & ColorLockedHolder (3): 双柱 + 铁链 + 倒角锁牌盾
  if (h.lockedByCount > 0 || h.lockedByColorCount > 0) {
    chainLockGroup = new THREE.Group();
    const gateX = box.length / 2 - 0.12;
    const isColorLock = h.lockedByColorCount > 0 && h.lockedByColorId !== null;
    const lockHex = isColorLock ? getCarColor(h.lockedByColorId!).fill : '#334155';

    for (const zSign of [-1, 1]) {
      const post = new THREE.Mesh(holderPropGeo.bollard, sharedMat.steelDark);
      post.position.set(gateX, 0.62, zSign * (box.width / 2 - 0.18));
      post.castShadow = true;
      chainLockGroup.add(post);

      const cap = new THREE.Mesh(
        holderPropGeo.bollardCap,
        isColorLock ? getColoredMat(lockHex, 0.32) : sharedMat.steelLight
      );
      cap.position.set(gateX, 1.15, zSign * (box.width / 2 - 0.18));
      chainLockGroup.add(cap);
    }

    buildDrapedChainSpan(chainLockGroup, gateX + 0.03, box.width, 1.05, 0.80, sharedMat.chrome);
    buildDrapedChainSpan(chainLockGroup, gateX - 0.03, box.width, 0.72, 0.96, sharedMat.steelLight);

    const shield = new THREE.Group();
    shield.position.set(gateX + 0.14, 0.96, 0);
    shield.rotation.y = Math.PI / 2;

    const shieldMat = getColoredMat(lockHex, 0.32);
    const body = new THREE.Mesh(holderPropGeo.lockBody, shieldMat);
    body.scale.set(0.95, 0.95, 0.85);
    body.castShadow = true;
    shield.add(body);

    const rimBand = new THREE.Mesh(holderPropGeo.lockBand, sharedMat.chrome);
    rimBand.position.y = 0.22;
    rimBand.scale.set(0.96, 0.85, 0.9);
    shield.add(rimBand);

    if (isColorLock) {
      const shackle = new THREE.Mesh(holderPropGeo.lockShackle, sharedMat.chrome);
      shackle.position.y = 0.40;
      shackle.scale.set(0.92, 0.92, 0.92);
      shield.add(shackle);
    }

    const holeTop = new THREE.Mesh(holderPropGeo.lockHoleTop, sharedMat.darkSlot);
    holeTop.rotation.x = Math.PI / 2;
    holeTop.position.set(0, -0.02, 0.02);
    shield.add(holeTop);
    const holeSlot = new THREE.Mesh(holderPropGeo.lockHoleSlot, sharedMat.darkSlot);
    holeSlot.position.set(0, -0.15, 0.02);
    shield.add(holeSlot);

    chainLockGroup.add(shield);
    root.add(chainLockGroup);
  }

  // 5. PadlockHolder (6): 中央大挂锁横跨中间四只奶蛋上方，随所属颜色区分对比色
  if (h.padlockDurability > 0) {
    padlockGroup = new THREE.Group();
    const padHex =
      (h.padlockColorId !== null ? keyLockColors?.get(h.padlockColorId) : undefined) ??
      (h.padlockColorId !== null ? getCarColor(h.padlockColorId).fill : '#FF2E4D');

    // 交叉细金属链条固定在中间四只奶蛋区域
    const spanX = box.length * 0.22;
    const spanZ = box.width * 0.44;
    buildDiagonalChainSpan(padlockGroup, -spanX, -spanZ, spanX, spanZ, 2.28, 2.18, sharedMat.chrome);
    buildDiagonalChainSpan(padlockGroup, -spanX, spanZ, spanX, -spanZ, 2.28, 2.18, sharedMat.goldTrim);

    // 世界正对向锚点（抵消车位朝向旋转，保证大锁始终正向朝向镜头）
    const padlockAnchor = new THREE.Group();
    padlockAnchor.position.set(0, 2.58, 0);
    padlockAnchor.rotation.y = -root.rotation.y;

    padlockCharm = new THREE.Group();
    padlockCharm.rotation.x = -Math.PI * 0.34;
    const lockScale = Math.min(box.width * 0.92, box.length * 0.54) / 1.75;
    padlockCharm.scale.setScalar(lockScale);

    const body = new THREE.Mesh(holderPropGeo.lockBody, getKeyLockMat(padHex));
    body.scale.set(1.12, 1.0, 1.15);
    body.castShadow = true;
    padlockCharm.add(body);

    const band = new THREE.Mesh(holderPropGeo.lockBand, sharedMat.chrome);
    band.position.y = -0.22;
    band.scale.set(1.14, 0.95, 1.18);
    padlockCharm.add(band);

    const shackle = new THREE.Mesh(holderPropGeo.lockShackle, sharedMat.chrome);
    shackle.position.y = 0.44;
    shackle.scale.set(1.15, 1.15, 1.2);
    shackle.castShadow = true;
    padlockCharm.add(shackle);

    const hTop = new THREE.Mesh(holderPropGeo.lockHoleTop, sharedMat.darkSlot);
    hTop.rotation.x = Math.PI / 2;
    hTop.position.set(0, 0.12, 0.08);
    hTop.scale.set(1.22, 1.22, 1.22);
    padlockCharm.add(hTop);

    const hSlot = new THREE.Mesh(holderPropGeo.lockHoleSlot, sharedMat.darkSlot);
    hSlot.position.set(0, -0.04, 0.08);
    hSlot.scale.set(1.22, 1.22, 1.22);
    padlockCharm.add(hSlot);

    padlockAnchor.add(padlockCharm);
    padlockGroup.add(padlockAnchor);
    root.add(padlockGroup);
  }

  // 6. CoveredLockedHolder (9): FBX_Feature_Vault_Glass 带高光天窗玻璃 + 四角铆钉钢框
  if (h.coveredDurability > 0) {
    glassDomeGroup = new THREE.Group();
    const topY = 2.40;
    const fw = box.width * 0.96;
    const fl = box.length * 0.98;

    // 4 根细钢角柱（不遮挡视线）
    for (const xSign of [-1, 1]) {
      for (const zSign of [-1, 1]) {
        const px = xSign * (fl / 2 - 0.14);
        const pz = zSign * (fw / 2 - 0.14);
        const leg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.065, 0.065, topY - 0.14, 8),
          sharedMat.vaultFrame
        );
        leg.position.set(px, (topY + 0.14) / 2, pz);
        glassDomeGroup.add(leg);

        const rivet = new THREE.Mesh(holderPropGeo.rivetCap, sharedMat.steelDark);
        rivet.position.set(px, topY + 0.11, pz);
        glassDomeGroup.add(rivet);
      }
    }

    // 柔和倒角白银外框边条
    for (const zSign of [-1, 1]) {
      const sideBar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, fl, 10),
        sharedMat.vaultFrame
      );
      sideBar.rotation.z = Math.PI / 2;
      sideBar.position.set(0, topY + 0.05, zSign * (fw / 2 - 0.12));
      glassDomeGroup.add(sideBar);
    }
    for (const xSign of [-1, 1]) {
      const endBar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, fw, 10),
        sharedMat.vaultFrame
      );
      endBar.rotation.x = Math.PI / 2;
      endBar.position.set(xSign * (fl / 2 - 0.12), topY + 0.05, 0);
      glassDomeGroup.add(endBar);
    }

    // 斜反射高光顶玻璃板（透视清晰看见下方蛋仔）
    const topGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(fl - 0.18, fw - 0.18),
      sharedMat.vaultGlassTop
    );
    topGlass.rotation.x = -Math.PI / 2;
    topGlass.position.set(0, topY + 0.06, 0);
    glassDomeGroup.add(topGlass);

    // 淡蓝玻璃前幕（表现全封闭保险玻璃罩）
    const frontGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(fw - 0.24, topY - 0.3),
      sharedMat.vaultGlassSide
    );
    frontGlass.rotation.y = Math.PI / 2;
    frontGlass.position.set(fl / 2 - 0.11, (topY + 0.15) / 2, 0);
    glassDomeGroup.add(frontGlass);

    root.add(glassDomeGroup);
  }

  // 7. ConveyorBlockedHolder (12) & ConveyorColorBlockedHolder (25): Sorting_Door_Vault 入口闸门拱
  if (h.conveyorBlockedDurability > 0 || h.conveyorColorBlockedId !== null) {
    barrierGroup = new THREE.Group();
    const archX = box.length / 2 - 0.14;
    barrierGroup.position.set(archX, 0, 0);

    const isColorDoor = h.conveyorColorBlockedId !== null;
    const doorColorHex = isColorDoor ? getCarColor(h.conveyorColorBlockedId!).fill : '#3B435E';
    const pierMat = getColoredMat(doorColorHex, 0.42);

    // 两侧立柱闸墩
    for (const zSign of [-1, 1]) {
      const pier = new THREE.Mesh(
        createRoundedBoxGeometry(0.42, 1.56, 0.34, 0.08),
        pierMat
      );
      pier.position.set(0, 0.86, zSign * (box.width / 2 - 0.14));
      pier.castShadow = true;
      barrierGroup.add(pier);

      const topBulb = new THREE.Mesh(
        holderPropGeo.beaconDome,
        isColorDoor ? getColoredMat(doorColorHex, 0.22) : sharedMat.gold
      );
      topBulb.position.set(0, 1.72, zSign * (box.width / 2 - 0.14));
      barrierGroup.add(topBulb);
    }

    // 拱门顶梁（带青蓝观察窗条）
    const lintel = new THREE.Mesh(
      createRoundedBoxGeometry(0.46, 0.42, box.width + 0.14, 0.1),
      pierMat
    );
    lintel.position.set(0, 1.74, 0);
    lintel.castShadow = true;
    barrierGroup.add(lintel);

    const glassWindow = new THREE.Mesh(
      new THREE.BoxGeometry(0.50, 0.14, box.width * 0.62),
      sharedMat.vaultGlassTop
    );
    glassWindow.position.set(0, 1.76, 0);
    barrierGroup.add(glassWindow);

    // 斜条纹闸栏横杆
    const stripeMat = isColorDoor
      ? getTexturedMat(`door_stripe_${doorColorHex}`, () =>
          new THREE.MeshStandardMaterial({
            color: '#FFFFFF',
            map: getHazardStripeTexture(doorColorHex, '#FFFFFF', 2.4) ?? undefined,
            roughness: 0.34,
          })
        )
      : sharedMat.hazardStripe;

    const gateBeam = new THREE.Mesh(
      createRoundedBoxGeometry(0.26, 0.36, box.width * 0.9, 0.08),
      stripeMat
    );
    gateBeam.position.set(0, 1.02, 0);
    gateBeam.castShadow = true;
    barrierGroup.add(gateBeam);

    root.add(barrierGroup);
  }

  // 8. LinkedUnlockerHolder (16) & LinkedLockedHolder (17): 联动能量钳夹 + 能量核心晶座
  if (h.linkUnlockerId !== null) {
    linkedUnlockerGroup = new THREE.Group();
    const lc = h.linkUnlockerColorId !== null ? getCarColor(h.linkUnlockerColorId).fill : '#A855F7';
    const px = -box.length / 2 + 0.42;

    const pad = new THREE.Mesh(holderPropGeo.socketPad, sharedMat.steelDark);
    pad.position.set(px, 0.20, 0);
    linkedUnlockerGroup.add(pad);

    const mat = new THREE.MeshStandardMaterial({
      color: lc,
      emissive: lc,
      emissiveIntensity: 0.72,
      roughness: 0.18,
    });
    linkedCrystal = new THREE.Mesh(holderPropGeo.crystal, mat);
    linkedCrystal.position.set(px, 1.62, 0);
    linkedUnlockerGroup.add(linkedCrystal);

    const glow = createGlowSprite(lc, 1.45);
    glow.position.set(px, 1.62, 0);
    linkedUnlockerGroup.add(glow);

    root.add(linkedUnlockerGroup);
  }

  if (h.linkedLockedByIds.length > 0) {
    linkedLockGroup = new THREE.Group();
    const lockX = box.length / 2 + 0.04;

    const clampBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, box.width * 0.94, 12),
      sharedMat.linkedClamp
    );
    clampBar.rotation.x = Math.PI / 2;
    clampBar.position.set(lockX, 0.96, 0);
    linkedLockGroup.add(clampBar);

    for (const zSign of [-1, 1]) {
      const endClamp = new THREE.Mesh(holderPropGeo.clampEnd, sharedMat.linkedClamp);
      endClamp.position.set(lockX, 0.96, zSign * (box.width / 2 - 0.14));
      linkedLockGroup.add(endClamp);
    }

    const coreOrb = new THREE.Mesh(holderPropGeo.energyOrb, sharedMat.linkedOrb);
    coreOrb.position.set(lockX + 0.06, 0.96, 0);
    linkedLockGroup.add(coreOrb);

    const coreRing = new THREE.Mesh(holderPropGeo.orbRing, sharedMat.chrome);
    coreRing.rotation.y = Math.PI / 2;
    coreRing.position.set(lockX + 0.06, 0.96, 0);
    linkedLockGroup.add(coreRing);

    const glow = createGlowSprite('#818DFF', 1.35);
    glow.position.set(lockX + 0.12, 0.96, 0);
    linkedLockGroup.add(glow);

    root.add(linkedLockGroup);
  }

  // 9. TunnelLockedHolder (20) & TunnelUnlockerHolder (21): 隧道重型机械闸门 + 翡翠解封柱
  if (h.tunnelLockedById !== null) {
    tunnelLockGroup = new THREE.Group();
    const gx = box.length / 2 - 0.10;

    // 顶梁与横栓
    const topBar = new THREE.Mesh(
      createRoundedBoxGeometry(0.24, 0.24, box.width * 0.92, 0.06),
      sharedMat.steelDark
    );
    topBar.position.set(gx, 2.02, 0);
    tunnelLockGroup.add(topBar);

    const crossBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, box.width * 0.88, 10),
      sharedMat.chrome
    );
    crossBar.rotation.x = Math.PI / 2;
    crossBar.position.set(gx, 1.08, 0);
    tunnelLockGroup.add(crossBar);

    for (let i = -2; i <= 2; i++) {
      const bar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.075, 1.85, 10),
        sharedMat.redBar
      );
      bar.position.set(gx, 1.06, i * (box.width * 0.165));
      tunnelLockGroup.add(bar);
    }

    const alarm = new THREE.Mesh(holderPropGeo.beaconDome, sharedMat.redBar);
    alarm.position.set(gx, 2.22, 0);
    tunnelLockGroup.add(alarm);

    root.add(tunnelLockGroup);
  }

  if (h.tunnelUnlockerId !== null) {
    tunnelUnlockerGroup = new THREE.Group();
    const ux = -box.length / 2 + 0.42;
    const uz = box.width * 0.28;

    const pad = new THREE.Mesh(holderPropGeo.socketPad, sharedMat.steelDark);
    pad.position.set(ux, 0.20, uz);
    pad.scale.setScalar(0.8);
    tunnelUnlockerGroup.add(pad);

    tunnelCrystal = new THREE.Mesh(holderPropGeo.crystal, sharedMat.greenBeacon);
    tunnelCrystal.position.set(ux, 1.62, uz);
    tunnelUnlockerGroup.add(tunnelCrystal);

    const glow = createGlowSprite('#22C55E', 1.35);
    glow.position.set(ux, 1.62, uz);
    tunnelUnlockerGroup.add(glow);

    root.add(tunnelUnlockerGroup);
  }

  // 10. RollingParkCoverHolderState (23): 真实滚筒卷帘门 + 金属波纹帘 + 警示拉手底梁
  if (h.rollingCoveredRows > 0) {
    rollingShutterGroup = new THREE.Group();
    const shutterLen = box.length * 0.58;
    const deckW = box.width * 0.92;
    const deckY = 2.40;
    const drumX = -box.length / 2 + 0.34;
    const frontLipX = drumX + shutterLen;

    // 后端卷帘滚筒仓
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.26, box.width * 0.98, 16),
      sharedMat.steelDark
    );
    drum.rotation.x = Math.PI / 2;
    drum.position.set(drumX, deckY + 0.14, 0);
    drum.castShadow = true;
    rollingShutterGroup.add(drum);

    // 两侧小支撑脚，令滚筒自然落地于车位后端墙面
    for (const zSign of [-1, 1]) {
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.3, 0.14, 16),
        sharedMat.steelLight
      );
      cap.rotation.x = Math.PI / 2;
      cap.position.set(drumX, deckY + 0.14, zSign * (box.width * 0.49));
      rollingShutterGroup.add(cap);

      const guide = new THREE.Mesh(
        new THREE.BoxGeometry(shutterLen + 0.1, 0.12, 0.12),
        sharedMat.steelDark
      );
      guide.position.set((drumX + frontLipX) / 2, deckY + 0.02, zSign * (deckW / 2));
      rollingShutterGroup.add(guide);
    }

    // 金属波纹帘片顶盖（清晰横条纹）
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(shutterLen, 0.14, deckW - 0.12),
      sharedMat.shutterDeck
    );
    deck.position.set((drumX + frontLipX) / 2, deckY + 0.04, 0);
    deck.castShadow = true;
    rollingShutterGroup.add(deck);

    // 卷帘前端斜条纹警示拉手梁
    const frontHandle = new THREE.Mesh(
      createRoundedBoxGeometry(0.24, 0.2, box.width * 0.94, 0.05),
      sharedMat.hazardStripe
    );
    frontHandle.position.set(frontLipX, deckY + 0.04, 0);
    frontHandle.castShadow = true;
    rollingShutterGroup.add(frontHandle);

    root.add(rollingShutterGroup);
  }

  // 11. SecretPark (5) / SecretParkCovered (26): 装甲银紫对开地库门 + 发光中缝 + 星形金扣
  if (h.holderType === HolderType.SecretPark || h.secretCoveredId !== null) {
    secretCoverGroup = new THREE.Group();
    const doorY = 2.40;
    const doorLen = box.length * 0.94;
    const halfW = box.width * 0.44;

    // 外框底圈 + 四角保险杠
    for (const xSign of [-1, 1]) {
      for (const zSign of [-1, 1]) {
        const bumper = new THREE.Mesh(holderPropGeo.cornerBracket, sharedMat.secretBunkerRim);
        bumper.position.set(xSign * (doorLen / 2 - 0.16), doorY - 0.08, zSign * (box.width / 2 - 0.18));
        secretCoverGroup.add(bumper);
      }
    }

    for (const zSign of [-1, 1]) {
      const door = new THREE.Mesh(
        createRoundedBoxGeometry(doorLen, 0.18, halfW, 0.06),
        sharedMat.secretDoorPanel
      );
      door.position.set(0, doorY + 0.02, zSign * (halfW * 0.5 + 0.04));
      door.castShadow = true;
      secretCoverGroup.add(door);
    }

    const seam = new THREE.Mesh(
      new THREE.BoxGeometry(doorLen * 0.92, 0.12, 0.08),
      sharedMat.secretSeam
    );
    seam.position.set(0, doorY + 0.06, 0);
    secretCoverGroup.add(seam);

    const clasp = new THREE.Mesh(holderPropGeo.starSeal, sharedMat.gold);
    clasp.position.set(0, doorY + 0.16, 0);
    clasp.rotation.y = Math.PI / 4;
    secretCoverGroup.add(clasp);

    root.add(secretCoverGroup);
  }

  // 12. BarrierCoverHolderState (28): 圆润收费站彩色机箱 + 虎斑斜纹圆柱道闸杆 + 对侧卡扣立柱
  if (h.barrierColorId !== null) {
    boomGateGroup = new THREE.Group();
    boomGateGroup.position.set(0.22, 0, 0);
    const bHex = getCarColor(h.barrierColorId).fill;
    const pedMat = getColoredMat(bHex, 0.34);

    // 电机机箱底座与圆角机柱（Z- 侧）
    const plinth = new THREE.Mesh(
      createRoundedBoxGeometry(0.66, 0.34, 0.66, 0.1),
      sharedMat.steelDark
    );
    plinth.position.set(0, 0.25, -box.width / 2 + 0.12);
    boomGateGroup.add(plinth);

    const pedestal = new THREE.Mesh(
      createRoundedBoxGeometry(0.54, 1.96, 0.54, 0.14),
      pedMat
    );
    pedestal.position.set(0, 1.38, -box.width / 2 + 0.12);
    pedestal.castShadow = true;
    boomGateGroup.add(pedestal);

    const topBeacon = new THREE.Mesh(holderPropGeo.beaconDome, sharedMat.gold);
    topBeacon.position.set(0, 2.48, -box.width / 2 + 0.12);
    boomGateGroup.add(topBeacon);

    // 对侧接杆卡叉小立柱（Z+ 侧）
    const catchPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.15, 2.34, 12),
      sharedMat.steelDark
    );
    catchPost.position.set(0, 1.24, box.width / 2 - 0.16);
    catchPost.castShadow = true;
    boomGateGroup.add(catchPost);

    // 横跨于蛋仔上方的圆润彩色斜纹栏杆柱（y = 2.40，完整避开下方蛋头）
    const armMat = getTexturedMat(`boom_stripe_${bHex}`, () =>
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        map: getHazardStripeTexture(bHex, '#FFFFFF', 3.0) ?? undefined,
        roughness: 0.32,
      })
    );
    const poleLen = box.width * 0.94;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.145, poleLen, 14),
      armMat
    );
    pole.rotation.x = Math.PI / 2;
    pole.position.set(0, 2.38, 0.02);
    pole.castShadow = true;
    boomGateGroup.add(pole);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.22, 14),
      sharedMat.chrome
    );
    hub.rotation.z = Math.PI / 2;
    hub.position.set(0, 2.38, -box.width / 2 + 0.18);
    boomGateGroup.add(hub);

    root.add(boomGateGroup);
  }

  return {
    update(simH: HolderRuntime, timeSec: number): void {
      if (chainLockGroup) {
        chainLockGroup.visible = simH.lockedByCount > 0 || simH.lockedByColorCount > 0;
        if (chainLockGroup.visible) {
          const sway = Math.sin(timeSec * 3.0) * 0.03;
          chainLockGroup.children[chainLockGroup.children.length - 1].position.y = 0.96 + sway;
        }
      }
      if (padlockGroup && padlockCharm) {
        padlockGroup.visible = simH.padlockDurability > 0;
        if (padlockGroup.visible) {
          padlockCharm.position.y = Math.sin(timeSec * 3.2) * 0.05;
          padlockCharm.rotation.z = Math.sin(timeSec * 2.2) * 0.04;
        }
      }
      if (glassDomeGroup) {
        glassDomeGroup.visible = simH.coveredDurability > 0;
      }
      if (barrierGroup) {
        barrierGroup.visible =
          simH.conveyorBlockedDurability > 0 || simH.conveyorColorBlockedId !== null;
      }
      if (linkedLockGroup) {
        linkedLockGroup.visible = simH.linkedLockedByIds.length > 0;
        if (linkedLockGroup.visible) {
          linkedLockGroup.position.y = Math.sin(timeSec * 4.0) * 0.04;
        }
      }
      if (linkedUnlockerGroup && linkedCrystal) {
        linkedUnlockerGroup.visible = simH.units.length > 0;
        linkedCrystal.rotation.y = timeSec * 2.2;
        linkedCrystal.position.y = 1.62 + Math.sin(timeSec * 3.2) * 0.06;
      }
      if (tunnelLockGroup) {
        tunnelLockGroup.visible = simH.tunnelLockedById !== null;
      }
      if (tunnelUnlockerGroup && tunnelCrystal) {
        tunnelUnlockerGroup.visible = simH.units.length > 0;
        tunnelCrystal.rotation.y = -timeSec * 2.4;
        tunnelCrystal.position.y = 1.62 + Math.sin(timeSec * 3.2) * 0.06;
      }
      if (rollingShutterGroup) {
        rollingShutterGroup.visible = simH.rollingCoveredRows > 0;
      }
      if (secretCoverGroup) {
        secretCoverGroup.visible = simH.secretCoveredId !== null;
      }
      if (boomGateGroup) {
        boomGateGroup.visible = simH.barrierColorId !== null;
      }
      if (hasOpenTunnel && sharedMat.openTunnelBelt.map) {
        sharedMat.openTunnelBelt.map.offset.x = -((timeSec * 0.95) % 1);
      }
    },
  };
}

// ==================== Unit 机关 3D 挂件 ====================

function computeUnitPropSignature(
  u: VehicleUnit | undefined,
  keyLockColors?: Map<number, string>
): string {
  if (!u) return '';
  const keyHex =
    u.keyColorId !== null && u.keyColorId !== undefined
      ? keyLockColors?.get(u.keyColorId) ?? String(u.keyColorId)
      : '';
  return [
    keyHex,
    u.frozenDurability ?? 0,
    u.screwed ? 1 : 0,
    u.wrappedColorId ?? '',
    u.stickyDir ?? '',
    u.isClearable ? 1 : 0,
    u.hammerColorId ?? '',
    u.stoneColorId ?? '',
    u.swapColorId ?? '',
    u.carrierChildColors ? u.carrierChildColors.join(',') : '',
  ].join('|');
}

export function syncUnitMechanicVisuals(
  eggGroup: THREE.Group,
  unit: VehicleUnit | undefined,
  primaryColorId: number,
  timeSec: number,
  phaseOffset: number,
  keyLockColors?: Map<number, string>
): void {
  const sig = computeUnitPropSignature(unit, keyLockColors);
  let propGroup = eggGroup.getObjectByName('mech_props') as THREE.Group | undefined;

  if (eggGroup.userData.mechSig !== sig) {
    if (propGroup) {
      eggGroup.remove(propGroup);
    }
    eggGroup.userData.mechSig = sig;
    if (!sig || !unit) return;

    propGroup = new THREE.Group();
    propGroup.name = 'mech_props';
    eggGroup.add(propGroup);
    const sharedMat = getSharedMat();

    // 1. KeyHolderUnit (5): 加大加粗高对比斜角钥匙（始终正面朝向镜头）
    if (unit.keyColorId !== null && unit.keyColorId !== undefined) {
      const kHex = keyLockColors?.get(unit.keyColorId) ?? getCarColor(unit.keyColorId).fill;
      const kMat = getKeyLockMat(kHex);
      const keyWrap = new THREE.Group();
      keyWrap.name = 'key_prop';
      keyWrap.position.set(0, 3.05, 0);

      const keyInner = new THREE.Group();
      keyInner.name = 'key_inner';
      keyInner.rotation.x = -Math.PI * 0.30;
      keyInner.rotation.z = -0.52;

      const bow = new THREE.Mesh(unitPropsGeo.keyBow, kMat);
      bow.position.y = 0.56;
      bow.castShadow = true;
      keyInner.add(bow);

      const bowInner = new THREE.Mesh(unitPropsGeo.keyBowInner, sharedMat.whiteGloss);
      bowInner.position.y = 0.56;
      keyInner.add(bowInner);

      const collar = new THREE.Mesh(unitPropsGeo.keyCollar, sharedMat.chrome);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = -0.02;
      keyInner.add(collar);

      const shaft = new THREE.Mesh(unitPropsGeo.keyShaft, kMat);
      shaft.position.y = -0.52;
      shaft.castShadow = true;
      keyInner.add(shaft);

      const toothA = new THREE.Mesh(unitPropsGeo.keyTooth, kMat);
      toothA.position.set(0.26, -0.78, 0);
      keyInner.add(toothA);
      const toothB = new THREE.Mesh(unitPropsGeo.keyTooth, kMat);
      toothB.position.set(0.21, -1.04, 0);
      toothB.scale.set(0.76, 0.92, 1);
      keyInner.add(toothB);

      const glow = createGlowSprite(kHex, 2.4);
      glow.position.set(0, 0.08, -0.18);
      keyInner.add(glow);

      keyWrap.add(keyInner);
      propGroup.add(keyWrap);
    }

    // 2. FrozenUnit (7): 重绘通透圆角冰晶立方体 + 亮白顶框边棱 + 底部霜裙 + 晶棱 + 星芒与耐久徽章
    if ((unit.frozenDurability ?? 0) > 0) {
      const dur = Math.max(1, unit.frozenDurability ?? 1);
      const cubeMat = dur <= 1 ? sharedMat.iceCrystalCracked : sharedMat.iceCrystalSolid;
      const iceCube = new THREE.Mesh(unitPropsGeo.iceCrystalCube, cubeMat);
      iceCube.position.y = 1.15;
      iceCube.renderOrder = 2;
      propGroup.add(iceCube);

      // 顶部四边亮白霜框棱条，强化俯视冰块造型辨识度
      for (const zSign of [-1, 1]) {
        const barX = new THREE.Mesh(unitPropsGeo.iceRimBarX, sharedMat.iceRimFrame);
        barX.rotation.z = Math.PI / 2;
        barX.position.set(0, 2.24, zSign * 0.90);
        barX.renderOrder = 3;
        propGroup.add(barX);
      }
      for (const xSign of [-1, 1]) {
        const barZ = new THREE.Mesh(unitPropsGeo.iceRimBarZ, sharedMat.iceRimFrame);
        barZ.rotation.x = Math.PI / 2;
        barZ.position.set(xSign * 0.96, 2.24, 0);
        barZ.renderOrder = 3;
        propGroup.add(barZ);
      }

      // 底部一圈凝霜雪裙
      const baseCollar = new THREE.Mesh(unitPropsGeo.iceBaseCollar, sharedMat.iceSnowCollar);
      baseCollar.rotation.x = Math.PI / 2;
      baseCollar.position.y = 0.13;
      baseCollar.renderOrder = 2;
      propGroup.add(baseCollar);

      // 后方双侧斜出结晶冰棱（不遮挡蛋仔正面萌脸）
      const shardCfg: Array<[number, number, number, number, number]> = [
        [-0.78, 2.22, -0.62, -0.34, 0.36],
        [0.74, 2.18, -0.66, -0.28, -0.38],
      ];
      for (const [sx, sy, sz, rx, rz] of shardCfg) {
        const shard = new THREE.Mesh(unitPropsGeo.iceShard, sharedMat.iceShardCrystal);
        shard.position.set(sx, sy, sz);
        shard.rotation.set(rx, 0, rz);
        shard.renderOrder = 3;
        propGroup.add(shard);
      }

      // 左上角动态闪烁冰晶星芒
      const sparkleMat = getIceSparkleMat();
      if (sparkleMat) {
        const sparkle = new THREE.Sprite(sparkleMat);
        sparkle.name = 'ice_sparkle';
        sparkle.position.set(-0.78, 2.26, 0.62);
        sparkle.scale.setScalar(0.74);
        sparkle.renderOrder = 4;
        sparkle.raycast = () => {};
        propGroup.add(sparkle);
      }

      // 右上角冰霜耐久徽章（1=雪花，>=2=数字）
      const badgeMat = getIceBadgeMat(dur);
      if (badgeMat) {
        const badge = new THREE.Sprite(badgeMat);
        badge.position.set(0.76, 2.46, 0.56);
        badge.scale.setScalar(0.76);
        badge.renderOrder = 5;
        badge.raycast = () => {};
        propGroup.add(badge);
      }
    }

    // 3. ScrewedUnit (8): 金属垫圈 + 拉丝大十字圆头螺丝
    if (unit.screwed) {
      const screw = new THREE.Group();
      screw.position.set(0, 2.24, 0);

      const washer = new THREE.Mesh(unitPropsGeo.screwWasher, sharedMat.steelLight);
      washer.position.y = -0.06;
      screw.add(washer);

      const head = new THREE.Mesh(unitPropsGeo.screwHeadCap, sharedMat.screwTop);
      head.position.y = 0.06;
      screw.add(head);

      const slotA = new THREE.Mesh(unitPropsGeo.screwSlotA, sharedMat.darkSlot);
      slotA.position.y = 0.14;
      screw.add(slotA);
      const slotB = new THREE.Mesh(unitPropsGeo.screwSlotB, sharedMat.darkSlot);
      slotB.position.y = 0.14;
      screw.add(slotB);

      propGroup.add(screw);
    }

    // 4. SurpriseUnit (10): 缎面礼盒十字丝带 + 金边装饰 + 立体蝴蝶结
    if (unit.wrappedColorId !== null && unit.wrappedColorId !== undefined) {
      const rMat = getColoredMat(getCarColor(unit.wrappedColorId).fill, 0.30);

      const belly = new THREE.Mesh(unitPropsGeo.ribbonWaist, rMat);
      belly.position.y = 0.96;
      propGroup.add(belly);

      for (const yOff of [0.83, 1.09]) {
        const trim = new THREE.Mesh(unitPropsGeo.ribbonTrim, sharedMat.gold);
        trim.rotation.x = Math.PI / 2;
        trim.position.y = yOff;
        propGroup.add(trim);
      }

      const crossBand = new THREE.Mesh(unitPropsGeo.ribbonCross, rMat);
      crossBand.position.y = 1.12;
      crossBand.scale.set(0.95, 1.06, 0.94);
      propGroup.add(crossBand);

      const knot = new THREE.Mesh(unitPropsGeo.ribbonKnot, rMat);
      knot.position.set(0, 2.30, 0);
      propGroup.add(knot);

      for (const [zSign, yaw] of [
        [-1, 0.25],
        [1, -0.25],
      ] as const) {
        const loop = new THREE.Mesh(unitPropsGeo.ribbonLoop, rMat);
        loop.position.set(0, 2.40, zSign * 0.22);
        loop.rotation.set(0, yaw, Math.PI / 2);
        loop.scale.set(1.0, 1.15, 0.72);
        propGroup.add(loop);
      }
    }

    // 5. StickyUnit (11): 光泽软泥胶质拉丝粘液团（MAT_Linked_Cars_Substance）
    if (unit.stickyDir !== null && unit.stickyDir !== undefined) {
      const zSign = unit.stickyDir >= 2 ? -1 : 1;
      for (const [xOff, sY, sScale] of [
        [0, 1.05, 1.0],
        [-0.36, 0.92, 0.76],
        [0.36, 1.14, 0.72],
      ] as const) {
        const strand = new THREE.Mesh(unitPropsGeo.stickyStrand, sharedMat.stickyGum);
        strand.position.set(xOff, sY, zSign * 0.92);
        strand.rotation.x = Math.PI / 2;
        strand.scale.set(sScale, 1.0, sScale);
        propGroup.add(strand);

        const blob = new THREE.Mesh(unitPropsGeo.stickyDrop, sharedMat.stickyGum);
        blob.position.set(xOff, sY, zSign * 1.16);
        blob.scale.setScalar(sScale * 1.05);
        propGroup.add(blob);
      }
    }

    // 6. ClearableUnits (13): 疾速金光底环 + 侧翼尾鳍 + 旋转四芒星
    if (unit.isClearable) {
      const ring = new THREE.Mesh(unitPropsGeo.clearRing, sharedMat.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.16;
      propGroup.add(ring);

      for (const xSign of [-1, 1]) {
        const wing = new THREE.Mesh(unitPropsGeo.clearWing, sharedMat.gold);
        wing.position.set(xSign * 1.02, 1.08, -0.15);
        wing.rotation.z = xSign * -0.45;
        wing.rotation.y = xSign * 0.25;
        propGroup.add(wing);
      }

      const star = new THREE.Mesh(unitPropsGeo.clearStar, sharedMat.gold);
      star.name = 'spin_prop';
      star.position.set(0, 2.62, 0);
      propGroup.add(star);
    }

    // 7. ColoredHammer (14): 铁匠圆角方木槌（彩色锤头 + 镀铬撞击环 + 暖木柄）
    if (unit.hammerColorId !== null && unit.hammerColorId !== undefined) {
      const hMat = getColoredMat(getCarColor(unit.hammerColorId).fill, 0.30);
      const hammer = new THREE.Group();
      hammer.name = 'bob_prop';
      hammer.position.set(0, 2.60, 0);
      hammer.rotation.z = -0.38;

      const head = new THREE.Mesh(unitPropsGeo.hammerHead, hMat);
      head.rotation.z = Math.PI / 2;
      head.position.y = 0.24;
      hammer.add(head);

      for (const xSign of [-1, 1]) {
        const cap = new THREE.Mesh(unitPropsGeo.hammerCap, sharedMat.chrome);
        cap.rotation.z = Math.PI / 2;
        cap.position.set(xSign * 0.34, 0.24, 0);
        hammer.add(cap);
      }

      const collar = new THREE.Mesh(unitPropsGeo.hammerCollar, sharedMat.chrome);
      collar.position.y = 0.02;
      hammer.add(collar);

      const handle = new THREE.Mesh(unitPropsGeo.hammerHandle, sharedMat.wood);
      handle.position.y = -0.22;
      hammer.add(handle);

      propGroup.add(hammer);
    }

    // 8. ColoredStone (15): 裂纹岩块包裹 + 石锤锁徽章（Stone_Hammer_Blocker_Lock）
    if (unit.stoneColorId !== null && unit.stoneColorId !== undefined) {
      const sHex = getCarColor(unit.stoneColorId).fill;
      const rockMat = getTexturedMat(`stone_rock_${sHex}`, () =>
        new THREE.MeshStandardMaterial({
          color: '#FFFFFF',
          map: getStoneCrackTexture(sHex) ?? undefined,
          roughness: 0.78,
          flatShading: true,
        })
      );
      const rock = new THREE.Mesh(unitPropsGeo.stoneRock, rockMat);
      rock.position.y = 1.12;
      rock.scale.set(1.06, 1.14, 1.04);
      propGroup.add(rock);

      const chunkPos: Array<[number, number, number]> = [
        [-0.78, 0.56, 0.72],
        [0.82, 0.62, -0.68],
        [0.64, 1.88, 0.66],
      ];
      for (const [cx, cy, cz] of chunkPos) {
        const chunk = new THREE.Mesh(unitPropsGeo.stoneChunk, rockMat);
        chunk.position.set(cx, cy, cz);
        chunk.rotation.set(cx, cy, cz);
        propGroup.add(chunk);
      }

      const lockBadge = new THREE.Group();
      lockBadge.name = 'spin_prop';
      lockBadge.position.set(0, 2.52, 0);
      const shield = new THREE.Mesh(unitPropsGeo.stoneBadge, getColoredMat(sHex, 0.28));
      lockBadge.add(shield);
      const rim = new THREE.Mesh(unitPropsGeo.stoneBadge, sharedMat.whiteGloss);
      rim.scale.set(1.12, 1.12, 0.72);
      lockBadge.add(rim);
      propGroup.add(lockBadge);
    }

    // 9. ColorSwapUnit (18): 圆形双色循环切换徽章（MAT_Flip_Arrow_*）
    if (unit.swapColorId !== null && unit.swapColorId !== undefined) {
      const hexA = getCarColor(primaryColorId).fill;
      const hexB = getCarColor(unit.swapColorId).fill;
      const coinMat = getTexturedMat(`swap_coin_${hexA}_${hexB}`, () =>
        new THREE.MeshStandardMaterial({
          color: '#FFFFFF',
          map: getSwapArrowTexture(hexA, hexB) ?? undefined,
          roughness: 0.28,
        })
      );

      const swap = new THREE.Group();
      swap.name = 'spin_prop';
      swap.position.set(0, 2.62, 0);

      const coin = new THREE.Mesh(unitPropsGeo.swapCoin, coinMat);
      coin.rotation.x = Math.PI / 2;
      swap.add(coin);

      const bezel = new THREE.Mesh(unitPropsGeo.swapBezel, sharedMat.whiteGloss);
      swap.add(bezel);

      propGroup.add(swap);
    }

    // 10. CarrierUnit (22): 四轮平板母舰托盘 + 顶部双萌系小蛋仔
    if (unit.carrierChildColors && unit.carrierChildColors.length > 0) {
      const deck = new THREE.Mesh(unitPropsGeo.carrierDeck, sharedMat.deckSilver);
      deck.position.y = 0.22;
      deck.castShadow = true;
      propGroup.add(deck);

      for (const xSign of [-1, 1]) {
        const rail = new THREE.Mesh(unitPropsGeo.carrierRail, sharedMat.steelDark);
        rail.rotation.x = Math.PI / 2;
        rail.position.set(xSign * 0.90, 0.34, 0);
        propGroup.add(rail);

        for (const zSign of [-1, 1]) {
          const wheel = new THREE.Mesh(unitPropsGeo.carrierWheel, sharedMat.tireBlack);
          wheel.position.set(xSign * 0.76, 0.16, zSign * 0.94);
          propGroup.add(wheel);

          const hub = new THREE.Mesh(unitPropsGeo.carrierHub, sharedMat.chrome);
          hub.position.set(xSign * 0.76, 0.16, zSign * 0.95);
          propGroup.add(hub);
        }
      }

      const kids = unit.carrierChildColors;
      kids.slice(0, 2).forEach((kidColor, idx) => {
        const kHex = getCarColor(kidColor).fill;
        const miniGroup = new THREE.Group();
        const zOff = kids.length > 1 ? (idx === 0 ? -0.38 : 0.38) : 0;
        miniGroup.position.set(0, 2.38, zOff);

        const miniBody = new THREE.Mesh(
          unitPropsGeo.miniEgg,
          getColoredMat(kHex, 0.36)
        );
        miniBody.scale.set(1.0, 1.24, 0.95);
        miniBody.castShadow = true;
        miniGroup.add(miniBody);

        // Q版大眼萌点
        for (const eSign of [-1, 1]) {
          const eye = new THREE.Mesh(unitPropsGeo.miniEye, sharedMat.darkSlot);
          eye.position.set(eSign * 0.12, 0.08, 0.31);
          miniGroup.add(eye);
        }

        propGroup!.add(miniGroup);
      });
    }
  }

  // 每帧轻动画更新
  if (propGroup) {
    const keyWrap = propGroup.getObjectByName('key_prop');
    if (keyWrap) {
      keyWrap.rotation.y = -eggGroup.rotation.y;
      keyWrap.position.y = 3.05 + Math.sin(timeSec * 3.8 + phaseOffset) * 0.08;
      const keyInner = keyWrap.getObjectByName('key_inner');
      if (keyInner) {
        keyInner.rotation.z = -0.52 + Math.sin(timeSec * 3.0 + phaseOffset) * 0.10;
      }
    }
    const spinObj = propGroup.getObjectByName('spin_prop');
    if (spinObj) {
      spinObj.rotation.y = timeSec * 2.1 + phaseOffset;
    }
    const bobObj = propGroup.getObjectByName('bob_prop');
    if (bobObj) {
      bobObj.position.y = 2.60 + Math.sin(timeSec * 4.2 + phaseOffset) * 0.07;
      bobObj.rotation.z = -0.35 + Math.sin(timeSec * 5.2 + phaseOffset) * 0.24;
    }
    const sparkleObj = propGroup.getObjectByName('ice_sparkle');
    if (sparkleObj) {
      const pulse = 0.58 + 0.34 * Math.sin(timeSec * 3.8 + phaseOffset);
      sparkleObj.scale.setScalar(pulse);
    }
  }
}
