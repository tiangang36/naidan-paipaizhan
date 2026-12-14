import * as THREE from 'three';
import {
  getEggPreset,
  MYSTERY_RAINBOW_PRESET,
  type EggAccessoryType,
  type EggExpressionType,
  type EggPreset,
  type EggShadeProfile,
} from './eggCatalog';

export interface EggModelOptions {
  preset?: EggPreset;
  colorId?: number;
  hidden?: boolean;
  bodyColor?: string;
  irisColor?: string;
  mouthColor?: string;
  sheenColor?: string;
  shadeProfile?: EggShadeProfile;
  expression?: EggExpressionType;
  accessory?: EggAccessoryType;
  accentColor?: string;
  accentSecondaryColor?: string;
  cheekColor?: string;
  cheekOpacity?: number;
  radialSegments?: number;
  heightSegments?: number;
  includeContactShadow?: boolean;
  useSharedResources?: boolean;
  eyeTextureSize?: number;
  outlineEnabled?: boolean;
  outlineThickness?: number;
  outlineColor?: string;
}

export interface EggCharacterRig {
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  leftEye: THREE.Group;
  rightEye: THREE.Group;
  mouthMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  setBodyColor(hex: string): void;
  setWireframe(enabled: boolean): void;
  updateIdle(elapsedSec: number, dtSec: number): void;
  dispose(): void;
}

const EGG_HEIGHT = 2.224;
const EGG_BASE_RADIUS = 1.0;
const EGG_DEPTH_SCALE = 0.94;

const EYE_H = 0.778;
const EYE_TARGET_X = 0.286;
const EYE_RADIUS = 0.12;

const MOUTH_HALF_W = 0.172;
const MOUTH_BASE_Y = 0.688 * EGG_HEIGHT;
const MOUTH_CURVE_LIFT = 0.022;

// 经去噪平滑的轮廓控制点 (r/R, h/H)，首尾附加对称镜像点保证顶底极点切线完全水平无尖顶
const PROFILE_POINTS: Array<[number, number]> = [
  [-0.32, 0.004],
  [0.0, 0.0],
  [0.32, 0.004],
  [0.56, 0.025],
  [0.765, 0.095],
  [0.925, 0.2],
  [0.996, 0.38],
  [0.974, 0.52],
  [0.892, 0.65],
  [0.768, 0.775],
  [0.585, 0.885],
  [0.36, 0.955],
  [0.18, 0.989],
  [0.0, 1.0],
  [-0.18, 0.989],
];

const PROFILE_T0 = 1 / (PROFILE_POINTS.length - 1);
const PROFILE_T1 = (PROFILE_POINTS.length - 2) / (PROFILE_POINTS.length - 1);

const profileCurve = new THREE.CatmullRomCurve3(
  PROFILE_POINTS.map(([rn, hn]) => new THREE.Vector3(rn * EGG_BASE_RADIUS, hn * EGG_HEIGHT, 0)),
  false,
  'centripetal',
  0.5
);

// 模块级共享资源缓存，避免同屏数十只蛋重复生成大尺寸贴图与网格
let sharedRoughnessMap: THREE.CanvasTexture | null | undefined;
let sharedShadowTex: THREE.CanvasTexture | null | undefined;
const questionTexCache = new Map<string, THREE.CanvasTexture | null>();
let sharedEyeGeo: THREE.BufferGeometry | null = null;
let sharedShadowGeo: THREE.BufferGeometry | null = null;
const eyeTextureCache = new Map<string, THREE.CanvasTexture>();
const bodyGeoCache = new Map<string, THREE.BufferGeometry>();
const outlineGeoCache = new Map<string, THREE.BufferGeometry>();
const mouthGeoCache = new Map<string, THREE.BufferGeometry>();

// 复用的帧级临时向量，避免神秘蛋问号广告牌每帧产生 GC 分配
const _billboardEggCenter = new THREE.Vector3();
const _billboardCamDir = new THREE.Vector3();
const _billboardColVec = new THREE.Vector3();

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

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

interface EggProfileSample {
  y: number;
  r: number;
  u: number;
}

function curveTFromU(u: number): number {
  return PROFILE_T0 + clamp(u, 0, 1) * (PROFILE_T1 - PROFILE_T0);
}

function evalEggRadiusAndY(u: number): EggProfileSample {
  const clampedU = clamp(u, 0, 1);
  const pt = profileCurve.getPoint(curveTFromU(clampedU));
  return {
    y: clamp(pt.y, 0, EGG_HEIGHT),
    r: Math.max(0, pt.x),
    u: clampedU,
  };
}

function findCurveUForHeight(targetY: number): number {
  const yClamped = clamp(targetY, 0, EGG_HEIGHT);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) * 0.5;
    const py = profileCurve.getPoint(curveTFromU(mid)).y;
    if (py < yClamped) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) * 0.5;
}

interface EggSurfaceSample {
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  u: number;
}

/**
 * 基础蛋形参数采样（u ∈ [0, 1] 从底到顶，phi = 0 朝向 +Z 正面）
 */
function sampleEggBase(
  curveU: number,
  phi: number,
  cachedProf?: EggProfileSample,
  cachedTang?: THREE.Vector3
): EggSurfaceSample {
  const { y, r, u } = cachedProf ?? evalEggRadiusAndY(curveU);
  const x = r * Math.sin(phi);
  const z = r * Math.cos(phi) * EGG_DEPTH_SCALE;
  const pos = new THREE.Vector3(x, y, z);

  let normal: THREE.Vector3;
  if (u <= 1e-4) {
    normal = new THREE.Vector3(0, -1, 0);
  } else if (u >= 1 - 1e-4) {
    normal = new THREE.Vector3(0, 1, 0);
  } else {
    const tang = cachedTang ?? profileCurve.getTangent(curveTFromU(u));
    const dr = tang.x;
    const dy = tang.y;
    const dCurve = new THREE.Vector3(
      dr * Math.sin(phi),
      dy,
      dr * Math.cos(phi) * EGG_DEPTH_SCALE
    );
    const dPhi = new THREE.Vector3(
      r * Math.cos(phi),
      0,
      -r * Math.sin(phi) * EGG_DEPTH_SCALE
    );
    normal = new THREE.Vector3().crossVectors(dPhi, dCurve).normalize();
    if (normal.lengthSq() < 1e-6) {
      normal.set(Math.sin(phi), 0, Math.cos(phi)).normalize();
    }
  }

  return { pos, normal, u };
}

function projectPointToEggFront(x: number, y: number, offset = 0.006): EggSurfaceSample {
  const curveU = findCurveUForHeight(y);
  const prof = evalEggRadiusAndY(curveU);
  const exactPhi = Math.asin(clamp(x / Math.max(1e-4, prof.r), -0.95, 0.95));
  const baseSample = sampleEggBase(curveU, exactPhi);
  if (offset !== 0) {
    baseSample.pos.addScaledVector(baseSample.normal, offset);
  }
  return baseSample;
}

function smileY(x: number, halfW = MOUTH_HALF_W, lift = MOUTH_CURVE_LIFT): number {
  const u = x / halfW;
  return MOUTH_BASE_Y + lift * u * u;
}

interface SculptEval {
  pos: THREE.Vector3;
  eyeSocketWeight: number;
  underLipShadow: number;
  chinShadow: number;
}

/**
 * 在基础蛋形表面叠加眼窝凹陷、上唇微凸、微笑唇槽及面部柔和阴影权重
 */
function evaluateSculptedPoint(
  base: EggSurfaceSample,
  leftEyeAnchor: THREE.Vector3,
  rightEyeAnchor: THREE.Vector3,
  skipFaceSculpt = false
): SculptEval {
  const p = base.pos.clone();
  if (skipFaceSculpt) {
    return { pos: p, eyeSocketWeight: 0, underLipShadow: 0, chinShadow: 0 };
  }

  const n = base.normal;

  // 1. 双眼浅眼窝凹陷
  const dL = p.distanceTo(leftEyeAnchor);
  const dR = p.distanceTo(rightEyeAnchor);
  const sockL = Math.exp(-(dL * dL) / (2 * 0.115 * 0.115));
  const sockR = Math.exp(-(dR * dR) / (2 * 0.115 * 0.115));
  const sock = Math.max(sockL, sockR);
  const eyeIndent = -0.036 * sock;

  // 2. 嘴部上方微凸小嘴唇丘 & 微笑唇线浅槽（仅作用于正面 z > 0）
  let mouthDisp = 0;
  let underLipShadow = 0;
  let chinShadow = 0;
  if (p.z > 0.05) {
    const frontFade = smoothstep(0.05, 0.35, p.z);
    const bx = p.x / 0.155;
    const by = (p.y - 0.718 * EGG_HEIGHT) / 0.042;
    const upperBump = 0.046 * Math.exp(-(bx * bx + by * by)) * frontFade;

    const sy = smileY(p.x);
    const creaseY = (p.y - sy) / 0.022;
    const creaseX = p.x / 0.175;
    const smileCrease =
      -0.015 * Math.exp(-(creaseY * creaseY)) * Math.exp(-(creaseX * creaseX)) * frontFade;

    mouthDisp = upperBump + smileCrease;

    // 唇槽及正下方柔和杏仁状暖棕唇影
    const shY = (p.y - (sy + 0.005)) / 0.024;
    const shX = p.x / 0.165;
    underLipShadow = Math.exp(-(shY * shY + shX * shX)) * frontFade;

    // 嘴下极柔和暖金下巴腮影
    const chY = (p.y - 0.645 * EGG_HEIGHT) / 0.09;
    const chX = p.x / 0.19;
    chinShadow = Math.exp(-(chY * chY + chX * chX)) * frontFade;
  }

  // 眼窝紧邻边缘极柔和暖暗环
  const rimL = Math.exp(-Math.pow((dL - 0.128) / 0.028, 2));
  const rimR = Math.exp(-Math.pow((dR - 0.128) / 0.028, 2));
  const eyeSocketWeight = clamp(Math.max(sock * 0.4, rimL * 0.78, rimR * 0.78), 0, 1);

  p.addScaledVector(n, eyeIndent + mouthDisp);
  return { pos: p, eyeSocketWeight, underLipShadow, chinShadow };
}

/**
 * 生成 512x512 细腻软陶哑光微粒粗糙度贴图
 */
function createClayRoughnessTexture(): THREE.CanvasTexture | null {
  const size = 512;
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  let seed = 1337;
  for (let i = 0; i < size * size; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n1 = (seed >>> 24) / 255;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n2 = (seed >>> 24) / 255;
    const val = Math.round(236 + ((n1 + n2) * 0.5) * 18);
    const idx = i * 4;
    data[idx] = val;
    data[idx + 1] = val;
    data[idx + 2] = val;
    data[idx + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function getSharedClayRoughnessTexture(): THREE.CanvasTexture | null {
  if (sharedRoughnessMap === undefined) {
    sharedRoughnessMap = createClayRoughnessTexture();
  }
  return sharedRoughnessMap;
}

/**
 * 按给定虹膜基色生成柔和哑光虹膜 + 纯黑圆瞳孔纹理
 */
function createEyeTexture(irisHex: string, size = 512): THREE.CanvasTexture | null {
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  const rMax = size * 0.49;

  const isDefaultOlive = irisHex.toLowerCase() === '#8eb363';
  const irisBase = new THREE.Color(irisHex);
  const irisLight = isDefaultOlive
    ? new THREE.Color('#ACCE82')
    : irisBase.clone().lerp(new THREE.Color('#FFFFFF'), 0.28);
  const irisRim = isDefaultOlive
    ? new THREE.Color('#698842')
    : irisBase.clone().multiplyScalar(0.68);
  const irisOuter = isDefaultOlive
    ? new THREE.Color('#516632')
    : irisBase.clone().multiplyScalar(0.5);
  const glowColor = isDefaultOlive
    ? new THREE.Color('#EBF6DA')
    : irisBase.clone().lerp(new THREE.Color('#FFFFFF'), 0.72);

  ctx.fillStyle = `#${irisRim.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  const irisGrad = ctx.createRadialGradient(
    cx - rMax * 0.16,
    cy - rMax * 0.16,
    rMax * 0.2,
    cx,
    cy,
    rMax
  );
  irisGrad.addColorStop(0, `#${irisLight.getHexString()}`);
  irisGrad.addColorStop(0.58, `#${irisBase.getHexString()}`);
  irisGrad.addColorStop(0.92, `#${irisRim.getHexString()}`);
  irisGrad.addColorStop(1, `#${irisOuter.getHexString()}`);

  ctx.beginPath();
  ctx.arc(cx, cy, rMax, 0, Math.PI * 2);
  ctx.fillStyle = irisGrad;
  ctx.fill();

  const gr = Math.round(glowColor.r * 255);
  const gg = Math.round(glowColor.g * 255);
  const gb = Math.round(glowColor.b * 255);
  const glowX = cx - rMax * 0.24;
  const glowY = cy - rMax * 0.26;
  const glowGrad = ctx.createRadialGradient(glowX, glowY, 2, glowX, glowY, rMax * 0.34);
  glowGrad.addColorStop(0, `rgba(${gr}, ${gg}, ${gb}, 0.44)`);
  glowGrad.addColorStop(0.6, `rgba(${gr}, ${gg}, ${gb}, 0.14)`);
  glowGrad.addColorStop(1, `rgba(${gr}, ${gg}, ${gb}, 0)`);
  ctx.beginPath();
  ctx.arc(glowX, glowY, rMax * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = glowGrad;
  ctx.fill();

  const pupilCy = cy + rMax * 0.04;
  const pupilR = rMax * 0.415;
  const pupilEdge = ctx.createRadialGradient(
    cx,
    pupilCy,
    pupilR * 0.86,
    cx,
    pupilCy,
    pupilR * 1.06
  );
  pupilEdge.addColorStop(0, '#030403');
  pupilEdge.addColorStop(0.75, '#030403');
  pupilEdge.addColorStop(1, 'rgba(3, 4, 3, 0)');
  ctx.beginPath();
  ctx.arc(cx, pupilCy, pupilR * 1.06, 0, Math.PI * 2);
  ctx.fillStyle = pupilEdge;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, pupilCy, pupilR * 0.92, 0, Math.PI * 2);
  ctx.fillStyle = '#030403';
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getCachedEyeTexture(irisHex: string, size: number): THREE.CanvasTexture | null {
  const key = `${irisHex.toLowerCase()}_${size}`;
  const existing = eyeTextureCache.get(key);
  if (existing) return existing;
  const created = createEyeTexture(irisHex, size);
  if (created) {
    eyeTextureCache.set(key, created);
  }
  return created;
}

/**
 * 生成 256x256 宽平底部柔和暖灰接触阴影纹理
 */
function createContactShadowTexture(): THREE.CanvasTexture | null {
  const size = 256;
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  const grad = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, size * 0.48);
  grad.addColorStop(0, 'rgba(82, 74, 62, 0.54)');
  grad.addColorStop(0.52, 'rgba(82, 74, 62, 0.48)');
  grad.addColorStop(0.76, 'rgba(92, 84, 70, 0.18)');
  grad.addColorStop(1, 'rgba(92, 84, 70, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getSharedContactShadowTexture(): THREE.CanvasTexture | null {
  if (sharedShadowTex === undefined) {
    sharedShadowTex = createContactShadowTexture();
  }
  return sharedShadowTex;
}

function getSharedQuestionTexture(strokeHex = '#FFFFFF'): THREE.CanvasTexture | null {
  if (questionTexCache.has(strokeHex)) {
    return questionTexCache.get(strokeHex) ?? null;
  }
  const size = 256;
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) {
    questionTexCache.set(strokeHex, null);
    return null;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    questionTexCache.set(strokeHex, null);
    return null;
  }

  const cx = size / 2;
  const cy = size / 2;
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.font = '900 206px "Arial Black", "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 深色投影保证与蛋体形成鲜明锐利轮廓
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 5;

  ctx.strokeStyle = strokeHex;
  ctx.lineWidth = 24;
  ctx.strokeText('?', cx, cy + 10);

  ctx.shadowColor = 'transparent';
  const fillGrad = ctx.createLinearGradient(0, cy - 86, 0, cy + 92);
  fillGrad.addColorStop(0, '#FFF8B8');
  fillGrad.addColorStop(0.5, '#FFE047');
  fillGrad.addColorStop(1, '#FF9E00');
  ctx.fillStyle = fillGrad;
  ctx.fillText('?', cx, cy + 10);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  questionTexCache.set(strokeHex, tex);
  return tex;
}

const SHADE_PARAMS: Record<
  EggShadeProfile,
  {
    bottom: [number, number, number];
    chin: [number, number, number];
    minClamp: [number, number, number];
  }
> = {
  warm: {
    bottom: [0.22, 0.30, 0.42],
    chin: [0.03, 0.06, 0.10],
    minClamp: [0.72, 0.64, 0.52],
  },
  cool: {
    bottom: [0.28, 0.20, 0.14],
    chin: [0.06, 0.04, 0.02],
    minClamp: [0.62, 0.68, 0.76],
  },
  berry: {
    bottom: [0.18, 0.32, 0.22],
    chin: [0.04, 0.08, 0.05],
    minClamp: [0.70, 0.58, 0.66],
  },
  neutral: {
    bottom: [0.22, 0.22, 0.24],
    chin: [0.03, 0.03, 0.04],
    minClamp: [0.66, 0.66, 0.68],
  },
};

function createEggBodyGeometry(
  radialSegments: number,
  heightSegments: number,
  leftEyeAnchor: THREE.Vector3,
  rightEyeAnchor: THREE.Vector3,
  shadeProfile: EggShadeProfile = 'warm',
  skipFaceSculpt = false
): THREE.BufferGeometry {
  const cols = radialSegments + 1;
  const rows = heightSegments + 1;
  const vertCount = cols * rows;

  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const shadeCfg = SHADE_PARAMS[shadeProfile] ?? SHADE_PARAMS.warm;

  // phi 范围 [-PI, PI] 使接缝落在背面 -Z，保证正面脸部零接缝
  for (let iy = 0; iy < rows; iy++) {
    const curveU = iy / heightSegments;
    const rowProf = evalEggRadiusAndY(curveU);
    const rowTang =
      curveU > 1e-4 && curveU < 1 - 1e-4
        ? profileCurve.getTangent(curveTFromU(curveU))
        : undefined;

    for (let ix = 0; ix < cols; ix++) {
      const uRatio = ix / radialSegments;
      const phi = (uRatio - 0.5) * Math.PI * 2;

      const base = sampleEggBase(curveU, phi, rowProf, rowTang);
      const sculpted = evaluateSculptedPoint(base, leftEyeAnchor, rightEyeAnchor, skipFaceSculpt);

      const idx = iy * cols + ix;
      positions[idx * 3] = sculpted.pos.x;
      positions[idx * 3 + 1] = sculpted.pos.y;
      positions[idx * 3 + 2] = sculpted.pos.z;

      uvs[idx * 2] = uRatio;
      uvs[idx * 2 + 1] = curveU;

      // 按色系配比纵向明暗与底部柔暗过渡
      const hRatio = clamp(base.pos.y / EGG_HEIGHT, 0, 1);
      const topHighlight = smoothstep(0.65, 1.0, hRatio);
      const bottomShade = 1.0 - smoothstep(0.0, 0.28, hRatio);

      let cr = 1.0 + 0.04 * topHighlight - shadeCfg.bottom[0] * bottomShade;
      let cg = 1.0 + 0.04 * topHighlight - shadeCfg.bottom[1] * bottomShade;
      let cb = 1.0 + 0.06 * topHighlight - shadeCfg.bottom[2] * bottomShade;

      // 面部局部柔和 AO（眼窝边缘、唇槽阴影、下巴柔影）
      const eyeAo = 1.0 - 0.14 * sculpted.eyeSocketWeight;
      const lipAo = 1.0 - 0.22 * sculpted.underLipShadow;
      cr *= eyeAo * lipAo * (1.0 - shadeCfg.chin[0] * sculpted.chinShadow);
      cg *= eyeAo * lipAo * (1.0 - shadeCfg.chin[1] * sculpted.chinShadow);
      cb *= eyeAo * lipAo * (1.0 - shadeCfg.chin[2] * sculpted.chinShadow);

      colors[idx * 3] = clamp(cr, shadeCfg.minClamp[0], 1.06);
      colors[idx * 3 + 1] = clamp(cg, shadeCfg.minClamp[1], 1.06);
      colors[idx * 3 + 2] = clamp(cb, shadeCfg.minClamp[2], 1.06);
    }
  }

  const indices: number[] = [];
  for (let iy = 0; iy < heightSegments; iy++) {
    for (let ix = 0; ix < radialSegments; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = (iy + 1) * cols + ix;
      const d = c + 1;

      if (iy > 0) {
        indices.push(a, b, d);
      }
      if (iy < heightSegments - 1) {
        indices.push(a, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // 平滑背面接缝法线
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let iy = 0; iy < rows; iy++) {
    const i0 = iy * cols;
    const iLast = iy * cols + radialSegments;
    const nx = normAttr.getX(i0) + normAttr.getX(iLast);
    const ny = normAttr.getY(i0) + normAttr.getY(iLast);
    const nz = normAttr.getZ(i0) + normAttr.getZ(iLast);
    const len = Math.hypot(nx, ny, nz) || 1;
    normAttr.setXYZ(i0, nx / len, ny / len, nz / len);
    normAttr.setXYZ(iLast, nx / len, ny / len, nz / len);
  }
  normAttr.needsUpdate = true;

  return geo;
}

/**
 * 基于光滑蛋体轮廓沿法线外扩生成反面描边外壳几何（避免面部凹槽出现黑斑）
 */
function createEggOutlineGeometry(
  radialSegments: number,
  heightSegments: number,
  thickness: number
): THREE.BufferGeometry {
  const cols = radialSegments + 1;
  const rows = heightSegments + 1;
  const vertCount = cols * rows;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  for (let iy = 0; iy < rows; iy++) {
    const curveU = iy / heightSegments;
    const rowProf = evalEggRadiusAndY(curveU);
    const rowTang =
      curveU > 1e-4 && curveU < 1 - 1e-4
        ? profileCurve.getTangent(curveTFromU(curveU))
        : undefined;

    for (let ix = 0; ix < cols; ix++) {
      const uRatio = ix / radialSegments;
      const phi = (uRatio - 0.5) * Math.PI * 2;
      const base = sampleEggBase(curveU, phi, rowProf, rowTang);

      const idx = iy * cols + ix;
      positions[idx * 3] = base.pos.x + base.normal.x * thickness;
      positions[idx * 3 + 1] = Math.max(0.004, base.pos.y + base.normal.y * thickness);
      positions[idx * 3 + 2] = base.pos.z + base.normal.z * thickness;
    }
  }

  for (let iy = 0; iy < heightSegments; iy++) {
    for (let ix = 0; ix < radialSegments; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = (iy + 1) * cols + ix;
      const d = c + 1;
      if (iy > 0) {
        indices.push(a, b, d);
      }
      if (iy < heightSegments - 1) {
        indices.push(a, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

function computeEggOutlineColor(bodyHex: string, isMystery: boolean): THREE.Color {
  if (isMystery) {
    const low = bodyHex.toLowerCase();
    if (low === '#b58df7' || low === '#4c1d95') {
      return new THREE.Color('#4C1D95');
    }
    return new THREE.Color('#64708F');
  }
  return new THREE.Color(bodyHex).multiplyScalar(0.24).lerp(new THREE.Color('#1B1F2E'), 0.68);
}

/**
 * 构建无极点畸变的正面映射眼球几何
 */
function createEyeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(EYE_RADIUS, 32, 24);
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;

    if (nz >= 0) {
      uvAttr.setXY(i, 0.5 + nx * 0.48, 0.5 + ny * 0.48);
    } else {
      const rimLen = Math.hypot(nx, ny) || 1;
      uvAttr.setXY(i, 0.5 + (nx / rimLen) * 0.48, 0.5 + (ny / rimLen) * 0.48);
    }
  }
  uvAttr.needsUpdate = true;
  return geo;
}

function buildTubeAlongCenters(
  centers: THREE.Vector3[],
  radii: number[],
  radialSegments = 10,
  closed = false
): THREE.BufferGeometry {
  const pathSegments = centers.length - 1;
  const ringStride = radialSegments + 1;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= pathSegments; i++) {
    const pPrev = closed
      ? centers[(i - 1 + centers.length) % centers.length]
      : centers[Math.max(0, i - 1)];
    const pNext = closed ? centers[(i + 1) % centers.length] : centers[Math.min(pathSegments, i + 1)];
    const tangent = new THREE.Vector3().subVectors(pNext, pPrev).normalize();

    const refUp = Math.abs(tangent.y) > 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const binormal = new THREE.Vector3().crossVectors(tangent, refUp).normalize();
    if (binormal.lengthSq() < 1e-5) {
      binormal.set(0, 0, 1);
    }
    const normal = new THREE.Vector3().crossVectors(binormal, tangent).normalize();
    const r = radii[i];

    for (let j = 0; j <= radialSegments; j++) {
      const angle = (j / radialSegments) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const dir = new THREE.Vector3()
        .addScaledVector(normal, cosA)
        .addScaledVector(binormal, sinA)
        .normalize();

      positions.push(
        centers[i].x + dir.x * r,
        centers[i].y + dir.y * r,
        centers[i].z + dir.z * r
      );
      normals.push(dir.x, dir.y, dir.z);
    }
  }

  for (let i = 0; i < pathSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);

      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * 沿不同表情弧线生成贴合蛋面凹槽的柔和变半径嘴缝几何
 */
function createMouthGeometryForExpression(
  expression: EggExpressionType,
  leftEyeAnchor: THREE.Vector3,
  rightEyeAnchor: THREE.Vector3
): THREE.BufferGeometry {
  if (expression === 'mystery') {
    return new THREE.BufferGeometry();
  }

  if (expression === 'curious') {
    const segs = 24;
    const centers: THREE.Vector3[] = [];
    const radii: number[] = [];
    const rx = 0.044;
    const ry = 0.048;
    const cy = MOUTH_BASE_Y + 0.015;

    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const x = Math.cos(a) * rx;
      const y = cy + Math.sin(a) * ry;
      const baseSample = projectPointToEggFront(x, y, 0);
      const sculpted = evaluateSculptedPoint(baseSample, leftEyeAnchor, rightEyeAnchor);
      centers.push(sculpted.pos.clone().addScaledVector(baseSample.normal, 0.009));
      radii.push(0.0082);
    }
    return buildTubeAlongCenters(centers, radii, 10, true);
  }

  const pathSegments = expression === 'cat' ? 28 : 21;
  const halfW =
    expression === 'happy'
      ? MOUTH_HALF_W * 1.15
      : expression === 'calm'
        ? MOUTH_HALF_W * 0.74
        : expression === 'cat'
          ? MOUTH_HALF_W * 1.05
          : MOUTH_HALF_W;
  const lift =
    expression === 'happy'
      ? MOUTH_CURVE_LIFT * 1.65
      : expression === 'calm'
        ? MOUTH_CURVE_LIFT * 0.75
        : MOUTH_CURVE_LIFT;

  const centers: THREE.Vector3[] = [];
  const radii: number[] = [];

  for (let i = 0; i <= pathSegments; i++) {
    const u = (i / pathSegments) * 2 - 1;
    const x = u * halfW;
    let y: number;
    if (expression === 'cat') {
      const wave = 1 - Math.cos(Math.abs(u) * Math.PI * 2);
      y = MOUTH_BASE_Y + 0.012 + 0.016 * (1 - wave) - 0.01 * (1 - u * u);
    } else {
      y = smileY(x, halfW, lift);
    }

    const curveU = findCurveUForHeight(y);
    const prof = evalEggRadiusAndY(curveU);
    const exactPhi = Math.asin(clamp(x / Math.max(1e-4, prof.r), -0.95, 0.95));

    const baseSample = sampleEggBase(curveU, exactPhi);
    const sculpted = evaluateSculptedPoint(baseSample, leftEyeAnchor, rightEyeAnchor);
    centers.push(sculpted.pos.clone().addScaledVector(baseSample.normal, 0.006));

    const taper = Math.pow(Math.max(0, 1 - u * u), 0.72);
    radii.push(0.002 + (0.0085 - 0.002) * taper);
  }

  return buildTubeAlongCenters(centers, radii, 10, false);
}

/**
 * 生成贴合蛋面顶部或中腰的包裹软陶片层（如蜂蜜淋酱、盲盒十字丝带）
 */
function createHoneyDripGeometry(): THREE.BufferGeometry {
  const radSeg = 48;
  const hSeg = 14;
  const cols = radSeg + 1;
  const rows = hSeg + 1;
  const positions = new Float32Array(cols * rows * 3);
  const indices: number[] = [];

  for (let iy = 0; iy < rows; iy++) {
    const t = iy / hSeg;
    for (let ix = 0; ix < cols; ix++) {
      const phi = (ix / radSeg - 0.5) * Math.PI * 2;
      const uMin =
        0.75 + 0.048 * Math.sin(phi * 5 + 0.4) + 0.024 * Math.cos(phi * 3 - 0.6);
      const curveU = uMin + (1 - uMin) * t;
      const base = sampleEggBase(curveU, phi);
      const edgeRim = Math.exp(-Math.pow(t / 0.14, 2)) * 0.022;
      const offset = 0.026 + edgeRim;
      const p = base.pos.clone().addScaledVector(base.normal, offset);
      const idx = iy * cols + ix;
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;
    }
  }

  for (let iy = 0; iy < hSeg; iy++) {
    for (let ix = 0; ix < radSeg; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = (iy + 1) * cols + ix;
      const d = c + 1;
      indices.push(a, b, d);
      if (iy < hSeg - 1) indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createMysteryBandsGeometry(): {
  eqBand: THREE.BufferGeometry;
  vertBand: THREE.BufferGeometry;
} {
  // 横向腰带
  const radSeg = 48;
  const eqBandH = 4;
  const cols = radSeg + 1;
  const rows = eqBandH + 1;
  const eqPos = new Float32Array(cols * rows * 3);
  const eqIdx: number[] = [];

  for (let iy = 0; iy < rows; iy++) {
    const v = iy / eqBandH;
    const curveU = 0.45 + v * 0.11;
    const bulge = Math.sin(v * Math.PI) * 0.014;
    for (let ix = 0; ix < cols; ix++) {
      const phi = (ix / radSeg - 0.5) * Math.PI * 2;
      const base = sampleEggBase(curveU, phi);
      const p = base.pos.clone().addScaledVector(base.normal, 0.022 + bulge);
      const idx = iy * cols + ix;
      eqPos[idx * 3] = p.x;
      eqPos[idx * 3 + 1] = p.y;
      eqPos[idx * 3 + 2] = p.z;
    }
  }
  for (let iy = 0; iy < eqBandH; iy++) {
    for (let ix = 0; ix < radSeg; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = (iy + 1) * cols + ix;
      const d = c + 1;
      eqIdx.push(a, b, d, a, d, c);
    }
  }
  const eqBand = new THREE.BufferGeometry();
  eqBand.setAttribute('position', new THREE.BufferAttribute(eqPos, 3));
  eqBand.setIndex(eqIdx);
  eqBand.computeVertexNormals();

  // 纵向过顶丝带（围绕 Z 轴平面跨过顶底）
  const loopSeg = 48;
  const bandPts: THREE.Vector3[] = [];
  const bandRadii: number[] = [];
  for (let i = 0; i <= loopSeg; i++) {
    const t = i / loopSeg;
    const theta = t * Math.PI * 2;
    const s = (Math.sin(theta) + 1) * 0.5;
    const curveU = 0.08 + s * 0.92;
    const phi = Math.cos(theta) >= 0 ? 0 : Math.PI;
    const base = sampleEggBase(curveU, phi);
    bandPts.push(base.pos.clone().addScaledVector(base.normal, 0.032));
    bandRadii.push(0.056);
  }
  const vertBand = buildTubeAlongCenters(bandPts, bandRadii, 8, true);

  return { eqBand, vertBand };
}

function createStarShapeGeometry(outerR: number, innerR: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.35,
    bevelSize: outerR * 0.12,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

interface AccessoryBuildResult {
  group: THREE.Group;
  haloRing: THREE.Mesh | null;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
}

function buildEggAccessory(
  accessory: EggAccessoryType,
  accentHex: string,
  accentSecondaryHex: string,
  sheenHex: string,
  roughnessMap: THREE.CanvasTexture | null
): AccessoryBuildResult {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  let haloRing: THREE.Mesh | null = null;

  if (accessory === 'none') {
    return { group, haloRing, materials, geometries };
  }

  const makeClayMat = (hex: string, roughness = 0.62): THREE.MeshPhysicalMaterial => {
    const c = new THREE.Color(hex);
    const mat = new THREE.MeshPhysicalMaterial({
      color: c,
      roughness: Math.max(0.42, roughness - 0.14),
      roughnessMap: roughnessMap ?? undefined,
      metalness: 0.0,
      envMapIntensity: 0.22,
      sheen: 0.18,
      sheenRoughness: 0.58,
      sheenColor: new THREE.Color(sheenHex).lerp(c, 0.4),
    });
    materials.push(mat);
    return mat;
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const primaryMat = makeClayMat(accentHex);
  const secondaryMat = makeClayMat(accentSecondaryHex);

  if (accessory === 'cloud') {
    const puffs: Array<[number, number, number, number]> = [
      [0, 2.28, 0.02, 0.28],
      [-0.26, 2.21, 0.0, 0.21],
      [0.25, 2.22, -0.01, 0.22],
      [-0.08, 2.38, -0.05, 0.2],
    ];
    for (const [px, py, pz, r] of puffs) {
      const m = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(r, 18, 14)), primaryMat);
      m.position.set(px, py, pz);
      m.scale.set(1.06, 0.86, 0.96);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
  } else if (accessory === 'bear_ears') {
    const outerGeo = trackGeo(new THREE.SphereGeometry(0.24, 18, 14));
    const innerGeo = trackGeo(new THREE.SphereGeometry(0.14, 14, 12));
    for (const s of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(s * 0.46, 2.08, 0.0);
      ear.rotation.z = -s * 0.36;
      const outer = new THREE.Mesh(outerGeo, primaryMat);
      outer.scale.set(1.0, 0.95, 0.62);
      outer.castShadow = true;
      ear.add(outer);

      const inner = new THREE.Mesh(innerGeo, secondaryMat);
      inner.position.set(0, 0, 0.065);
      inner.scale.set(0.95, 0.9, 0.45);
      ear.add(inner);
      group.add(ear);
    }
  } else if (accessory === 'sprout') {
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 2.17, 0),
      new THREE.Vector3(0.02, 2.34, 0.02),
      new THREE.Vector3(0.05, 2.48, 0.0),
    ]);
    const stem = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(stemCurve, 10, 0.036, 8, false)),
      primaryMat
    );
    stem.castShadow = true;
    group.add(stem);

    const leafGeo = trackGeo(new THREE.SphereGeometry(0.16, 16, 12));
    const leafL = new THREE.Mesh(leafGeo, secondaryMat);
    leafL.position.set(-0.15, 2.52, 0.0);
    leafL.rotation.z = 0.55;
    leafL.scale.set(1.35, 0.62, 0.78);
    leafL.castShadow = true;
    group.add(leafL);

    const leafR = new THREE.Mesh(leafGeo, primaryMat);
    leafR.position.set(0.21, 2.48, 0.02);
    leafR.rotation.z = -0.45;
    leafR.scale.set(1.25, 0.58, 0.75);
    leafR.castShadow = true;
    group.add(leafR);
  } else if (accessory === 'tangerine_leaf') {
    const calyx = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.12, 0.16, 0.05, 10)),
      primaryMat
    );
    calyx.position.set(0, 2.21, 0);
    group.add(calyx);

    const stem = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.028, 0.038, 0.18, 8)),
      secondaryMat
    );
    stem.position.set(0, 2.29, 0);
    stem.rotation.z = -0.14;
    stem.castShadow = true;
    group.add(stem);

    const leaf = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.19, 16, 12)), primaryMat);
    leaf.position.set(0.2, 2.34, 0.03);
    leaf.rotation.set(0.18, 0.12, -0.38);
    leaf.scale.set(1.45, 0.44, 0.85);
    leaf.castShadow = true;
    group.add(leaf);
  } else if (accessory === 'wave_tuft') {
    const orbs: Array<[number, number, number, number]> = [
      [0.0, 2.24, 0.05, 0.19],
      [0.14, 2.38, 0.04, 0.14],
      [0.27, 2.45, 0.02, 0.095],
      [0.34, 2.43, 0.0, 0.06],
    ];
    for (const [ox, oy, oz, r] of orbs) {
      const m = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(r, 16, 12)), primaryMat);
      m.position.set(ox, oy, oz);
      m.castShadow = true;
      group.add(m);
    }
    const foam = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 14, 10)), secondaryMat);
    foam.position.set(-0.14, 2.24, 0.09);
    group.add(foam);
  } else if (accessory === 'beret') {
    const beretGroup = new THREE.Group();
    beretGroup.position.set(-0.08, 2.13, -0.02);
    beretGroup.rotation.set(0.08, 0, 0.24);

    const cap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.56, 22, 16)), primaryMat);
    cap.scale.set(1.04, 0.34, 1.0);
    cap.castShadow = true;
    cap.receiveShadow = true;
    beretGroup.add(cap);

    const band = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.42, 0.045, 10, 24)), secondaryMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = -0.08;
    beretGroup.add(band);

    const nub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.032, 0.12, 8)), primaryMat);
    nub.position.y = 0.2;
    beretGroup.add(nub);
    group.add(beretGroup);
  } else if (accessory === 'strawberry_cap') {
    const sepalGeo = trackGeo(new THREE.SphereGeometry(0.22, 14, 10));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const sepal = new THREE.Mesh(sepalGeo, primaryMat);
      sepal.position.set(Math.cos(a) * 0.24, 2.16, Math.sin(a) * 0.22);
      sepal.rotation.y = -a;
      sepal.rotation.z = -0.35;
      sepal.scale.set(1.3, 0.28, 0.72);
      sepal.castShadow = true;
      group.add(sepal);
    }
    const stem = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.04, 0.055, 0.16, 8)),
      primaryMat
    );
    stem.position.set(0, 2.26, 0);
    group.add(stem);

    // 侧面点缀几颗浅奶油草莓籽粒
    const seedGeo = trackGeo(new THREE.SphereGeometry(0.032, 8, 8));
    const seedSpots: Array<[number, number]> = [
      [0.36, -0.58],
      [0.32, 0.56],
      [0.48, -0.82],
      [0.48, 0.82],
      [0.26, 0.0],
      [0.44, Math.PI],
    ];
    for (const [cu, phi] of seedSpots) {
      const s = sampleEggBase(cu, phi);
      const seed = new THREE.Mesh(seedGeo, secondaryMat);
      seed.position.copy(s.pos).addScaledVector(s.normal, 0.008);
      seed.scale.set(0.85, 1.25, 0.75);
      group.add(seed);
    }
  } else if (accessory === 'crown') {
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 2.18, 0);

    const baseRing = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.32, 0.27, 0.16, 16)),
      primaryMat
    );
    baseRing.castShadow = true;
    crownGroup.add(baseRing);

    const spikeGeo = trackGeo(new THREE.ConeGeometry(0.1, 0.2, 10));
    const pearlGeo = trackGeo(new THREE.SphereGeometry(0.052, 10, 8));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const sx = Math.cos(a) * 0.24;
      const sz = Math.sin(a) * 0.24;
      const spike = new THREE.Mesh(spikeGeo, primaryMat);
      spike.position.set(sx, 0.15, sz);
      spike.castShadow = true;
      crownGroup.add(spike);

      const pearl = new THREE.Mesh(pearlGeo, secondaryMat);
      pearl.position.set(sx, 0.26, sz);
      crownGroup.add(pearl);
    }
    group.add(crownGroup);
  } else if (accessory === 'bow_clip') {
    const bowGroup = new THREE.Group();
    bowGroup.position.set(0.28, 2.14, 0.06);
    bowGroup.rotation.set(0.18, 0.16, -0.36);

    const loopGeo = trackGeo(new THREE.SphereGeometry(0.19, 16, 12));
    for (const s of [-1, 1]) {
      const loop = new THREE.Mesh(loopGeo, secondaryMat);
      loop.position.set(s * 0.18, 0.03, 0);
      loop.scale.set(1.25, 0.88, 0.56);
      loop.rotation.z = s * 0.22;
      loop.castShadow = true;
      bowGroup.add(loop);
    }
    const knot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.095, 14, 10)), primaryMat);
    knot.scale.set(1.0, 1.0, 0.72);
    bowGroup.add(knot);
    group.add(bowGroup);
  } else if (accessory === 'devil_horns') {
    const hornGeo = trackGeo(new THREE.ConeGeometry(0.135, 0.34, 14));
    const tipGeo = trackGeo(new THREE.SphereGeometry(0.042, 10, 8));
    for (const s of [-1, 1]) {
      const horn = new THREE.Group();
      horn.position.set(s * 0.34, 2.13, 0.02);
      horn.rotation.z = -s * 0.36;

      const cone = new THREE.Mesh(hornGeo, primaryMat);
      cone.position.y = 0.13;
      cone.castShadow = true;
      horn.add(cone);

      const tip = new THREE.Mesh(tipGeo, secondaryMat);
      tip.position.y = 0.28;
      horn.add(tip);
      group.add(horn);
    }
  } else if (accessory === 'honey_drip') {
    const dripGeo = trackGeo(createHoneyDripGeometry());
    const dripMat = makeClayMat(accentHex, 0.52);
    dripMat.side = THREE.DoubleSide;
    const dripMesh = new THREE.Mesh(dripGeo, dripMat);
    dripMesh.castShadow = true;
    dripMesh.receiveShadow = true;
    group.add(dripMesh);

    const topDrop = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 12, 10)), secondaryMat);
    topDrop.position.set(0.14, 2.23, 0.08);
    topDrop.scale.set(1.0, 0.75, 1.0);
    group.add(topDrop);
  } else if (accessory === 'beanie') {
    const beanieGroup = new THREE.Group();
    beanieGroup.position.set(0, 2.02, 0);
    beanieGroup.rotation.set(-0.08, 0, -0.1);

    const dome = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.55, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.54)),
      primaryMat
    );
    dome.scale.set(1.0, 0.74, 0.96);
    dome.castShadow = true;
    beanieGroup.add(dome);

    const cuff = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.49, 0.085, 12, 26)), secondaryMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = 0.02;
    cuff.scale.set(1.02, 0.96, 1.0);
    cuff.castShadow = true;
    beanieGroup.add(cuff);

    const pom = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.15, 14, 12)), secondaryMat);
    pom.position.y = 0.44;
    pom.castShadow = true;
    beanieGroup.add(pom);
    group.add(beanieGroup);
  } else if (accessory === 'halo') {
    const ringMat = makeClayMat(accentHex, 0.48);
    ringMat.emissive = new THREE.Color(accentSecondaryHex);
    ringMat.emissiveIntensity = 0.25;
    haloRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.39, 0.062, 14, 30)), ringMat);
    haloRing.rotation.x = Math.PI / 2;
    haloRing.position.set(0, 2.48, 0);
    haloRing.castShadow = true;
    group.add(haloRing);
  } else if (accessory === 'star_band') {
    const band = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.46, 0.048, 10, 28)), secondaryMat);
    band.rotation.set(Math.PI / 2 - 0.14, 0, 0);
    band.position.set(0, 2.08, 0.02);
    group.add(band);

    const starMat = makeClayMat(accentHex, 0.56);
    starMat.emissive = new THREE.Color(accentHex);
    starMat.emissiveIntensity = 0.14;
    const star = new THREE.Mesh(trackGeo(createStarShapeGeometry(0.2, 0.095, 0.065)), starMat);
    star.position.set(0.28, 2.26, 0.16);
    star.rotation.set(-0.2, 0.26, -0.22);
    star.castShadow = true;
    group.add(star);
  } else if (accessory === 'bunny_ears') {
    const outerGeo = trackGeo(new THREE.CapsuleGeometry(0.115, 0.36, 8, 14));
    const innerGeo = trackGeo(new THREE.CapsuleGeometry(0.062, 0.26, 6, 12));
    for (const s of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(s * 0.26, 2.26, -0.02);
      ear.rotation.z = -s * 0.24;
      ear.rotation.x = 0.06;

      const outer = new THREE.Mesh(outerGeo, primaryMat);
      outer.position.y = 0.16;
      outer.scale.set(1.0, 1.0, 0.65);
      outer.castShadow = true;
      ear.add(outer);

      const inner = new THREE.Mesh(innerGeo, secondaryMat);
      inner.position.set(0, 0.15, 0.048);
      inner.scale.set(1.0, 1.0, 0.5);
      ear.add(inner);
      group.add(ear);
    }
  } else if (accessory === 'mystery_wrap') {
    const qStroke =
      accentSecondaryHex.toLowerCase() === '#3b1e78' ? '#242671' : '#FFFFFF';
    const qTex = getSharedQuestionTexture(qStroke);
    const spriteMat = new THREE.SpriteMaterial({
      map: qTex ?? undefined,
      color: '#FFFFFF',
      transparent: true,
      alphaTest: 0.05,
      depthTest: true,
      depthWrite: false,
    });
    materials.push(spriteMat);

    const questionSprite = new THREE.Sprite(spriteMat);
    questionSprite.position.set(0, 1.16, 0);
    questionSprite.scale.set(1.62, 1.62, 1);
    questionSprite.raycast = () => {};

    // 始终贴着黑蛋正面朝向玩家相机悬停，杜绝任一视角下问号穿模进蛋体
    questionSprite.onBeforeRender = (_renderer, _scene, camera) => {
      const anchorRoot = questionSprite.parent?.parent ?? questionSprite.parent;
      if (!anchorRoot) return;
      _billboardEggCenter.set(0, 1.16, 0).applyMatrix4(anchorRoot.matrixWorld);
      const scaleLen = _billboardColVec.setFromMatrixColumn(anchorRoot.matrixWorld, 0).length();
      if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
        camera.getWorldDirection(_billboardCamDir).negate();
      } else {
        _billboardCamDir.copy(camera.position).sub(_billboardEggCenter).normalize();
      }
      _billboardEggCenter.addScaledVector(_billboardCamDir, 1.18 * scaleLen);
      questionSprite.matrixWorld.setPosition(_billboardEggCenter);
    };
    group.add(questionSprite);
  }

  return { group, haloRing, materials, geometries };
}

/**
 * 构建 Q 版蛋形 3D 角色模型（兼容单色参数或完整 EggPreset）
 */
export function createEggCharacter(options: EggModelOptions = {}): EggCharacterRig {
  const preset =
    options.preset ??
    (options.colorId !== undefined || options.hidden
      ? getEggPreset(options.colorId ?? 8, Boolean(options.hidden))
      : undefined);

  const bodyColor = options.bodyColor ?? preset?.bodyColor ?? '#FCE075';
  const irisColor = options.irisColor ?? preset?.irisColor ?? '#8EB363';
  const mouthColor = options.mouthColor ?? preset?.mouthColor ?? '#7D643D';
  const sheenColor = options.sheenColor ?? preset?.sheenTint ?? '#FFEBA0';
  const shadeProfile = options.shadeProfile ?? preset?.shadeProfile ?? 'warm';
  const expression = options.expression ?? preset?.expression ?? 'smile';
  const accessory = options.accessory ?? preset?.accessory ?? 'none';
  const accentColor = options.accentColor ?? preset?.accentColor ?? '#FFFDF5';
  const accentSecondaryColor =
    options.accentSecondaryColor ?? preset?.accentSecondaryColor ?? '#FFEBA0';
  const cheekColor = options.cheekColor ?? preset?.cheekColor;
  const cheekOpacity = options.cheekOpacity ?? preset?.cheekOpacity ?? 0.36;

  const radialSegments = options.radialSegments ?? 96;
  const heightSegments = options.heightSegments ?? 72;
  const includeContactShadow = options.includeContactShadow ?? true;
  const useShared = options.useSharedResources ?? false;
  const eyeTexSize = options.eyeTextureSize ?? (useShared ? 256 : 512);
  const outlineEnabled = options.outlineEnabled ?? true;
  const outlineThickness = options.outlineThickness ?? 0.048;

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedTexes: THREE.Texture[] = [];
  const ownedMats: THREE.Material[] = [];

  const group = new THREE.Group();
  const rigRoot = new THREE.Group();
  group.add(rigRoot);

  const eyeY = EYE_H * EGG_HEIGHT;
  const eyeCurveU = findCurveUForHeight(eyeY);
  const eyeProf = evalEggRadiusAndY(eyeCurveU);
  const eyePhi = Math.asin(clamp(EYE_TARGET_X / Math.max(1e-4, eyeProf.r), -0.92, 0.92));

  const leftBase = sampleEggBase(eyeCurveU, -eyePhi);
  const rightBase = sampleEggBase(eyeCurveU, eyePhi);
  const isMystery = expression === 'mystery';

  // 1. 蛋形主体
  const bodyKey = `${radialSegments}_${heightSegments}_${shadeProfile}_${isMystery ? 'plain' : 'face'}`;
  let bodyGeo: THREE.BufferGeometry;
  if (useShared) {
    const cached = bodyGeoCache.get(bodyKey);
    if (cached) {
      bodyGeo = cached;
    } else {
      bodyGeo = createEggBodyGeometry(
        radialSegments,
        heightSegments,
        leftBase.pos,
        rightBase.pos,
        shadeProfile,
        isMystery
      );
      bodyGeoCache.set(bodyKey, bodyGeo);
    }
  } else {
    bodyGeo = createEggBodyGeometry(
      radialSegments,
      heightSegments,
      leftBase.pos,
      rightBase.pos,
      shadeProfile,
      isMystery
    );
    ownedGeos.push(bodyGeo);
  }

  const roughnessMap = useShared
    ? getSharedClayRoughnessTexture()
    : createClayRoughnessTexture();
  if (!useShared && roughnessMap) {
    ownedTexes.push(roughnessMap);
  }

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(bodyColor),
    roughness: isMystery ? 0.62 : 0.58,
    roughnessMap: roughnessMap ?? undefined,
    metalness: 0.0,
    envMapIntensity: isMystery ? 0.28 : 0.22,
    sheen: isMystery ? 0.28 : 0.20,
    sheenRoughness: isMystery ? 0.52 : 0.58,
    sheenColor: new THREE.Color(sheenColor),
    vertexColors: true,
  });
  ownedMats.push(bodyMat);

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  rigRoot.add(bodyMesh);

  // 1.5 外扩卡通描边（BackSide 反转壳体）
  const outlineKey = `${radialSegments}_${heightSegments}_${outlineThickness.toFixed(3)}`;
  let outlineGeo: THREE.BufferGeometry;
  if (useShared) {
    const cachedOutline = outlineGeoCache.get(outlineKey);
    if (cachedOutline) {
      outlineGeo = cachedOutline;
    } else {
      outlineGeo = createEggOutlineGeometry(radialSegments, heightSegments, outlineThickness);
      outlineGeoCache.set(outlineKey, outlineGeo);
    }
  } else {
    outlineGeo = createEggOutlineGeometry(radialSegments, heightSegments, outlineThickness);
    ownedGeos.push(outlineGeo);
  }

  const outlineMat = new THREE.MeshBasicMaterial({
    color: options.outlineColor
      ? new THREE.Color(options.outlineColor)
      : computeEggOutlineColor(bodyColor, isMystery),
    side: THREE.BackSide,
    depthWrite: true,
  });
  ownedMats.push(outlineMat);

  const outlineMesh = new THREE.Mesh(outlineGeo, outlineMat);
  outlineMesh.visible = outlineEnabled;
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  outlineMesh.raycast = () => {};
  rigRoot.add(outlineMesh);

  // 2. 双眼（柔哑光软陶质感）
  let eyeGeo: THREE.BufferGeometry;
  if (useShared) {
    if (!sharedEyeGeo) {
      sharedEyeGeo = createEyeGeometry();
    }
    eyeGeo = sharedEyeGeo;
  } else {
    eyeGeo = createEyeGeometry();
    ownedGeos.push(eyeGeo);
  }

  const eyeTex = useShared
    ? getCachedEyeTexture(irisColor, eyeTexSize)
    : createEyeTexture(irisColor, eyeTexSize);
  if (!useShared && eyeTex) {
    ownedTexes.push(eyeTex);
  }

  const eyeMat = new THREE.MeshStandardMaterial({
    map: eyeTex ?? undefined,
    color: eyeTex ? '#FFFFFF' : irisColor,
    roughness: 0.68,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
  ownedMats.push(eyeMat);

  const buildEye = (base: EggSurfaceSample): THREE.Group => {
    const eyeGroup = new THREE.Group();
    const sculpted = evaluateSculptedPoint(base, leftBase.pos, rightBase.pos, isMystery);
    const eyePos = sculpted.pos.clone().addScaledVector(base.normal, 0.002);
    eyeGroup.position.copy(eyePos);

    const forward = base.normal.clone().lerp(new THREE.Vector3(0, 0, 1), 0.9);
    forward.y *= 0.25;
    forward.normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      forward
    );
    eyeGroup.quaternion.copy(quat);

    const eyeball = new THREE.Mesh(eyeGeo, eyeMat);
    eyeball.scale.set(0.92, 1.1, 0.74);
    eyeball.castShadow = false;
    eyeball.receiveShadow = true;
    eyeGroup.add(eyeball);
    return eyeGroup;
  };

  const leftEye = buildEye(leftBase);
  const rightEye = buildEye(rightBase);
  if (isMystery) {
    leftEye.visible = false;
    rightEye.visible = false;
  }
  rigRoot.add(leftEye);
  rigRoot.add(rightEye);

  // 3. 表情小嘴
  let mouthGeo: THREE.BufferGeometry;
  if (useShared) {
    const cachedMouth = mouthGeoCache.get(expression);
    if (cachedMouth) {
      mouthGeo = cachedMouth;
    } else {
      mouthGeo = createMouthGeometryForExpression(expression, leftBase.pos, rightBase.pos);
      mouthGeoCache.set(expression, mouthGeo);
    }
  } else {
    mouthGeo = createMouthGeometryForExpression(expression, leftBase.pos, rightBase.pos);
    ownedGeos.push(mouthGeo);
  }

  const mouthMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(mouthColor),
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.1,
  });
  ownedMats.push(mouthMat);

  const mouthMesh = new THREE.Mesh(mouthGeo, mouthMat);
  if (isMystery) {
    mouthMesh.visible = false;
  }
  rigRoot.add(mouthMesh);

  // 3.5 可选柔粉脸颊腮红
  if (cheekColor && !isMystery) {
    const cheekGeo = new THREE.SphereGeometry(0.088, 12, 10);
    ownedGeos.push(cheekGeo);
    const cheekMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cheekColor),
      transparent: true,
      opacity: cheekOpacity,
      roughness: 0.95,
      metalness: 0.0,
    });
    ownedMats.push(cheekMat);

    for (const s of [-1, 1]) {
      const sample = projectPointToEggFront(s * 0.43, 0.708 * EGG_HEIGHT, 0.002);
      const cheek = new THREE.Mesh(cheekGeo, cheekMat);
      cheek.position.copy(sample.pos);
      cheek.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), sample.normal);
      cheek.scale.set(1.22, 0.76, 0.16);
      rigRoot.add(cheek);
    }
  }

  // 3.8 角色专属头饰 / 软陶特征
  const accResult = buildEggAccessory(
    accessory,
    accentColor,
    accentSecondaryColor,
    sheenColor,
    roughnessMap
  );
  rigRoot.add(accResult.group);
  ownedMats.push(...accResult.materials);
  ownedGeos.push(...accResult.geometries);

  // 4. 宽平底部柔和接触阴影
  let shadowGeo: THREE.BufferGeometry;
  if (useShared) {
    if (!sharedShadowGeo) {
      sharedShadowGeo = new THREE.PlaneGeometry(2.55, 1.55);
    }
    shadowGeo = sharedShadowGeo;
  } else {
    shadowGeo = new THREE.PlaneGeometry(2.55, 1.55);
    ownedGeos.push(shadowGeo);
  }

  const shadowTex = useShared
    ? getSharedContactShadowTexture()
    : createContactShadowTexture();
  if (!useShared && shadowTex) {
    ownedTexes.push(shadowTex);
  }

  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex ?? undefined,
    color: shadowTex ? '#FFFFFF' : '#524A3E',
    transparent: true,
    opacity: shadowTex ? 0.95 : 0.28,
    depthWrite: false,
  });
  ownedMats.push(shadowMat);

  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.003;
  shadowMesh.visible = includeContactShadow;
  group.add(shadowMesh);

  // 待机动画状态
  let nextBlinkTime = 2.6;
  let blinkElapsed = -1;
  const BLINK_DURATION = 0.16;

  return {
    group,
    bodyMesh,
    leftEye,
    rightEye,
    mouthMesh,
    shadowMesh,

    setBodyColor(hex: string) {
      const c = new THREE.Color(hex);
      bodyMat.color.copy(c);
      bodyMat.sheenColor.copy(c).lerp(new THREE.Color('#FFF5C8'), 0.45);
      if (!options.outlineColor) {
        outlineMat.color.copy(computeEggOutlineColor(hex, isMystery));
      }
    },

    setWireframe(enabled: boolean) {
      for (const m of ownedMats) {
        if ('wireframe' in m) {
          (m as THREE.MeshStandardMaterial).wireframe = enabled;
        }
      }
      outlineMesh.visible = outlineEnabled && !enabled;
    },

    updateIdle(elapsedSec: number, dtSec: number) {
      const breath = Math.sin(elapsedSec * 2.1);
      const sy = 1.0 + breath * 0.014;
      const sxz = 1.0 / Math.sqrt(sy);
      rigRoot.scale.set(sxz, sy, sxz);

      if (accResult.haloRing) {
        accResult.haloRing.position.y = 2.48 + Math.sin(elapsedSec * 2.4) * 0.035;
      }

      if (includeContactShadow) {
        const shadowScale = 1.0 - breath * 0.018;
        shadowMesh.scale.set(shadowScale, shadowScale, 1);
      }

      if (isMystery) return;

      if (blinkElapsed < 0 && elapsedSec >= nextBlinkTime) {
        blinkElapsed = 0;
        nextBlinkTime = elapsedSec + 2.8 + (Math.sin(elapsedSec * 7.3) + 1) * 0.9;
      }

      let eyeScaleY = 1.0;
      if (blinkElapsed >= 0) {
        blinkElapsed += dtSec;
        const p = blinkElapsed / BLINK_DURATION;
        if (p >= 1) {
          blinkElapsed = -1;
        } else {
          eyeScaleY = 1.0 - Math.sin(p * Math.PI) * 0.88;
        }
      }
      leftEye.scale.y = eyeScaleY;
      rightEye.scale.y = eyeScaleY;
    },

    dispose() {
      for (const g of ownedGeos) g.dispose();
      for (const t of ownedTexes) t.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

/**
 * 为 3D 游戏棋盘创建轻量共享资源的蛋形角色实例
 */
export function createEggCharacterForGame(
  colorId: number,
  hidden: boolean,
  isMysteryUnit = false
): EggCharacterRig {
  const preset = hidden
    ? getEggPreset(colorId, true)
    : isMysteryUnit
      ? MYSTERY_RAINBOW_PRESET
      : getEggPreset(colorId, false);
  return createEggCharacter({
    preset,
    radialSegments: 28,
    heightSegments: 22,
    eyeTextureSize: 256,
    includeContactShadow: false,
    useSharedResources: true,
    outlineEnabled: true,
    outlineThickness: 0.068,
  });
}
