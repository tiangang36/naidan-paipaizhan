import * as THREE from 'three';
import { getCarColor } from '../../config/colors';
import { createEggCharacterForGame, type EggCharacterRig } from './eggModel';

// 与 2D 着色保持一致的 4 种车顶辨识特征：0=光面, 1=木质行李架, 2=双条纹, 3=全景天窗
const VARIANT_FOR_COLOR: Record<number, number> = {
  1: 0,
  17: 2,
  3: 0,
  7: 1,
  12: 3,
  4: 1,
  14: 3,
  8: 2,
  9: 0,
  18: 3,
  10: 2,
  15: 1,
  2: 1,
  5: 3,
  13: 2,
  16: 0,
};

const sharedGeo = {
  bodyLower: new THREE.BoxGeometry(1.0, 0.23, 0.64),
  bodyCabin: new THREE.BoxGeometry(0.58, 0.19, 0.54),
  hoodSlope: new THREE.BoxGeometry(0.24, 0.14, 0.56),
  windshieldF: new THREE.BoxGeometry(0.06, 0.16, 0.46),
  windshieldR: new THREE.BoxGeometry(0.06, 0.15, 0.44),
  sideWindow: new THREE.BoxGeometry(0.42, 0.13, 0.555),
  wheel: new THREE.CylinderGeometry(0.115, 0.115, 0.08, 14),
  hubcap: new THREE.CylinderGeometry(0.062, 0.062, 0.088, 12),
  headlight: new THREE.BoxGeometry(0.05, 0.075, 0.11),
  bumper: new THREE.BoxGeometry(0.07, 0.07, 0.66),
  rackRail: new THREE.BoxGeometry(0.42, 0.035, 0.045),
  rackSlat: new THREE.BoxGeometry(0.045, 0.028, 0.42),
  stripe: new THREE.BoxGeometry(0.96, 0.014, 0.075),
  sunroof: new THREE.BoxGeometry(0.24, 0.02, 0.34),
  tarpBody: new THREE.BoxGeometry(0.98, 0.44, 0.66),
  tarpRopeLong: new THREE.BoxGeometry(1.01, 0.04, 0.05),
  tarpRopeCross: new THREE.BoxGeometry(0.05, 0.04, 0.69),
  tarpTopSign: new THREE.PlaneGeometry(0.46, 0.46),
};

sharedGeo.wheel.rotateX(Math.PI / 2);
sharedGeo.hubcap.rotateX(Math.PI / 2);

const sharedMat = {
  glass: new THREE.MeshStandardMaterial({
    color: '#A9DDF4',
    roughness: 0.18,
    metalness: 0.25,
  }),
  tire: new THREE.MeshStandardMaterial({
    color: '#2F2824',
    roughness: 0.85,
  }),
  hubcap: new THREE.MeshStandardMaterial({
    color: '#F6EEDF',
    roughness: 0.4,
  }),
  chrome: new THREE.MeshStandardMaterial({
    color: '#EDE7DB',
    roughness: 0.28,
    metalness: 0.35,
  }),
  headlight: new THREE.MeshStandardMaterial({
    color: '#FDE047',
    emissive: '#FACC15',
    emissiveIntensity: 0.45,
    roughness: 0.25,
  }),
  taillight: new THREE.MeshStandardMaterial({
    color: '#DC2626',
    emissive: '#B91C1C',
    emissiveIntensity: 0.3,
    roughness: 0.35,
  }),
  wood: new THREE.MeshStandardMaterial({
    color: '#8D5524',
    roughness: 0.65,
  }),
  stripeWhite: new THREE.MeshStandardMaterial({
    color: '#FFFDF7',
    roughness: 0.4,
  }),
  tarpCanvas: new THREE.MeshStandardMaterial({
    color: '#D7BC8D',
    roughness: 0.82,
  }),
  tarpRope: new THREE.MeshStandardMaterial({
    color: '#7D5A36',
    roughness: 0.88,
  }),
};

const paintMatCache = new Map<
  number,
  { body: THREE.MeshStandardMaterial; roof: THREE.MeshStandardMaterial }
>();

let hiddenQuestionMat: THREE.MeshBasicMaterial | null = null;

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

function getHiddenQuestionMaterial(): THREE.MeshBasicMaterial {
  if (hiddenQuestionMat) return hiddenQuestionMat;
  const c = createOffscreenCanvas(128, 128);
  if (c) {
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#5C3A16';
      ctx.lineWidth = 10;
      ctx.font = '900 94px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeText('?', 64, 68);
      ctx.fillText('?', 64, 68);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    hiddenQuestionMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
  } else {
    hiddenQuestionMat = new THREE.MeshBasicMaterial({ color: '#F59E0B' });
  }
  return hiddenQuestionMat;
}

function getCarPaintMaterials(colorId: number) {
  const existing = paintMatCache.get(colorId);
  if (existing) return existing;
  const spec = getCarColor(colorId);
  const body = new THREE.MeshStandardMaterial({
    color: spec.fill,
    roughness: 0.32,
    metalness: 0.08,
  });
  const roof = new THREE.MeshStandardMaterial({
    color: spec.light,
    roughness: 0.36,
    metalness: 0.06,
  });
  const entry = { body, roof };
  paintMatCache.set(colorId, entry);
  return entry;
}

/**
 * 构建沿 +X 朝前、长度 1.0、宽度 0.66、贴地 (y=0) 的吉卜力 3D Q 版小车模型
 */
export function create3DCarGroup(colorId: number, hidden: boolean): THREE.Group {
  const root = new THREE.Group();

  if (hidden) {
    const tarp = new THREE.Mesh(sharedGeo.tarpBody, sharedMat.tarpCanvas);
    tarp.position.y = 0.25;
    tarp.castShadow = true;
    tarp.receiveShadow = true;
    root.add(tarp);

    const ropeL1 = new THREE.Mesh(sharedGeo.tarpRopeLong, sharedMat.tarpRope);
    ropeL1.position.set(0, 0.475, -0.17);
    root.add(ropeL1);

    const ropeL2 = new THREE.Mesh(sharedGeo.tarpRopeLong, sharedMat.tarpRope);
    ropeL2.position.set(0, 0.475, 0.17);
    root.add(ropeL2);

    const ropeC1 = new THREE.Mesh(sharedGeo.tarpRopeCross, sharedMat.tarpRope);
    ropeC1.position.set(-0.24, 0.478, 0);
    root.add(ropeC1);

    const ropeC2 = new THREE.Mesh(sharedGeo.tarpRopeCross, sharedMat.tarpRope);
    ropeC2.position.set(0.24, 0.478, 0);
    root.add(ropeC2);

    const sign = new THREE.Mesh(sharedGeo.tarpTopSign, getHiddenQuestionMaterial());
    sign.rotation.x = -Math.PI / 2;
    sign.position.y = 0.49;
    root.add(sign);

    // 露出四个轮子轮廓
    const wheelOffsets: Array<[number, number]> = [
      [0.3, 0.3],
      [0.3, -0.3],
      [-0.3, 0.3],
      [-0.3, -0.3],
    ];
    for (const [wx, wz] of wheelOffsets) {
      const w = new THREE.Mesh(sharedGeo.wheel, sharedMat.tire);
      w.position.set(wx, 0.115, wz);
      w.castShadow = true;
      root.add(w);
    }
    return root;
  }

  const mats = getCarPaintMaterials(colorId);

  // 下车身底座
  const lower = new THREE.Mesh(sharedGeo.bodyLower, mats.body);
  lower.position.y = 0.205;
  lower.castShadow = true;
  lower.receiveShadow = true;
  root.add(lower);

  // 引擎盖前斜坡（朝 +X）
  const hood = new THREE.Mesh(sharedGeo.hoodSlope, mats.body);
  hood.position.set(0.32, 0.27, 0);
  hood.rotation.z = -0.24;
  hood.castShadow = true;
  root.add(hood);

  // 上部驾驶舱
  const cabin = new THREE.Mesh(sharedGeo.bodyCabin, mats.roof);
  cabin.position.set(-0.04, 0.405, 0);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  root.add(cabin);

  // 前后挡风玻璃与侧窗
  const wf = new THREE.Mesh(sharedGeo.windshieldF, sharedMat.glass);
  wf.position.set(0.245, 0.385, 0);
  wf.rotation.z = 0.34;
  root.add(wf);

  const wr = new THREE.Mesh(sharedGeo.windshieldR, sharedMat.glass);
  wr.position.set(-0.325, 0.385, 0);
  wr.rotation.z = -0.28;
  root.add(wr);

  const sw = new THREE.Mesh(sharedGeo.sideWindow, sharedMat.glass);
  sw.position.set(-0.04, 0.4, 0);
  root.add(sw);

  // 前后镀铬保险杠
  const frontBumper = new THREE.Mesh(sharedGeo.bumper, sharedMat.chrome);
  frontBumper.position.set(0.51, 0.145, 0);
  root.add(frontBumper);

  const rearBumper = new THREE.Mesh(sharedGeo.bumper, sharedMat.chrome);
  rearBumper.position.set(-0.51, 0.145, 0);
  root.add(rearBumper);

  // 前大灯（+X 黄亮）与尾灯（-X 红）
  for (const zSign of [-1, 1]) {
    const hl = new THREE.Mesh(sharedGeo.headlight, sharedMat.headlight);
    hl.position.set(0.495, 0.23, zSign * 0.21);
    root.add(hl);

    const tl = new THREE.Mesh(sharedGeo.headlight, sharedMat.taillight);
    tl.position.set(-0.495, 0.23, zSign * 0.21);
    root.add(tl);
  }

  // 四轮 + 奶油色轮毂盖
  const wheelCoords: Array<[number, number]> = [
    [0.31, 0.32],
    [0.31, -0.32],
    [-0.31, 0.32],
    [-0.31, -0.32],
  ];
  for (const [wx, wz] of wheelCoords) {
    const tire = new THREE.Mesh(sharedGeo.wheel, sharedMat.tire);
    tire.position.set(wx, 0.115, wz);
    tire.castShadow = true;
    root.add(tire);

    const cap = new THREE.Mesh(sharedGeo.hubcap, sharedMat.hubcap);
    cap.position.set(wx, 0.115, wz);
    root.add(cap);
  }

  // 4 种色弱友好的 3D 车顶特征
  const variant = VARIANT_FOR_COLOR[colorId] ?? 0;
  if (variant === 1) {
    // 1 = 棕木屋顶行李架
    for (const zOff of [-0.19, 0.19]) {
      const rail = new THREE.Mesh(sharedGeo.rackRail, sharedMat.wood);
      rail.position.set(-0.04, 0.515, zOff);
      rail.castShadow = true;
      root.add(rail);
    }
    for (const xOff of [-0.18, -0.04, 0.1]) {
      const slat = new THREE.Mesh(sharedGeo.rackSlat, sharedMat.wood);
      slat.position.set(xOff, 0.535, 0);
      slat.castShadow = true;
      root.add(slat);
    }
  } else if (variant === 2) {
    // 2 = 双白赛车条纹
    for (const zOff of [-0.09, 0.09]) {
      const st = new THREE.Mesh(sharedGeo.stripe, sharedMat.stripeWhite);
      st.position.set(-0.04, 0.506, zOff);
      st.scale.x = 0.56;
      root.add(st);
    }
  } else if (variant === 3) {
    // 3 = 车顶天窗
    const sr = new THREE.Mesh(sharedGeo.sunroof, sharedMat.glass);
    sr.position.set(-0.03, 0.506, 0);
    root.add(sr);
  }

  return root;
}

/**
 * 构建朝向 +X（沿车位出口/道路行进方向）、贴地 (y=0) 的 3D 软陶蛋形角色
 */
export function create3DEggUnit(
  colorId: number,
  hidden: boolean,
  isMysteryUnit = false
): { group: THREE.Group; rig: EggCharacterRig } {
  const root = new THREE.Group();
  const rig = createEggCharacterForGame(colorId, hidden, isMysteryUnit);
  // eggModel 正面脸朝 +Z，旋转 +90° 使脸朝 +X（对齐游戏实体方向角）
  rig.group.rotation.y = Math.PI / 2;
  root.add(rig.group);
  return { group: root, rig };
}

export function create3DPortalGate(glowHex: string): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', roughness: 0.78 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: glowHex,
    emissive: glowHex,
    emissiveIntensity: 0.75,
    transparent: true,
    opacity: 0.86,
    roughness: 0.25,
  });

  const pillarGeo = new THREE.BoxGeometry(0.45, 2.0, 0.45);
  const leftP = new THREE.Mesh(pillarGeo, stoneMat);
  leftP.position.set(0, 1.0, -1.25);
  leftP.castShadow = true;
  group.add(leftP);

  const rightP = new THREE.Mesh(pillarGeo, stoneMat);
  rightP.position.set(0, 1.0, 1.25);
  rightP.castShadow = true;
  group.add(rightP);

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 3.1), stoneMat);
  lintel.position.set(0, 2.15, 0);
  lintel.castShadow = true;
  group.add(lintel);

  const core = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.8, 2.05), glowMat);
  core.position.set(0, 0.95, 0);
  group.add(core);

  return group;
}

const treeGeo = {
  trunk: new THREE.CylinderGeometry(0.22, 0.3, 1.05, 8),
  crownMain: new THREE.IcosahedronGeometry(1.05, 1),
  crownTop: new THREE.IcosahedronGeometry(0.75, 1),
};

const treeMat = {
  trunk: new THREE.MeshStandardMaterial({ color: '#8E582C', roughness: 0.86 }),
  leafA: new THREE.MeshStandardMaterial({ color: '#49C952', roughness: 0.72 }),
  leafB: new THREE.MeshStandardMaterial({ color: '#7CE858', roughness: 0.7 }),
};

export function create3DTreeDecoration(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(treeGeo.trunk, treeMat.trunk);
  trunk.position.y = 0.52;
  trunk.castShadow = true;
  g.add(trunk);

  const c1 = new THREE.Mesh(treeGeo.crownMain, treeMat.leafA);
  c1.position.y = 1.55;
  c1.castShadow = true;
  c1.receiveShadow = true;
  g.add(c1);

  const c2 = new THREE.Mesh(treeGeo.crownTop, treeMat.leafB);
  c2.position.set(0.28, 2.1, -0.18);
  c2.castShadow = true;
  g.add(c2);

  g.scale.setScalar(scale);
  return g;
}
