import * as THREE from 'three';
import { BINARY_FEEL_CONSTANTS } from '../../config/feel';

export interface CapacityBoard3D {
  group: THREE.Group;
  update(
    used: number,
    max: number,
    isWarning: boolean,
    speedTag: '' | 'boost' | 'fast',
    timeSec: number,
    dtSec: number
  ): void;
  dispose(): void;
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

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function paintScreenCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  used: number,
  max: number,
  isWarning: boolean
): void {
  ctx.clearRect(0, 0, w, h);

  // LED 屏幕深蓝底色（危急状态切换暗红警报底）
  drawRoundedRectPath(ctx, 4, 4, w - 8, h - 8, 28);
  ctx.fillStyle = isWarning ? '#3B121D' : '#1B2238';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = isWarning ? '#FF4D5E' : '#4A5880';
  ctx.stroke();

  const safeMax = Math.max(1, max);
  const ratio = Math.max(0, Math.min(1, used / safeMax));
  const isAmber = !isWarning && ratio >= 0.65;

  // 中央超大实数 + 最大容量读数 (e.g. 6/16)
  const mainText = `${used}/${max}`;
  ctx.save();
  ctx.font = '900 122px "Arial Black", "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = isWarning ? '#FF5263' : isAmber ? '#FFE047' : '#FFFFFF';
  ctx.fillText(mainText, w / 2, 108, w - 56);
  ctx.restore();

  // 底部圆角容量进度条
  const barX = 44;
  const barY = 194;
  const barW = w - 88;
  const barH = 28;
  drawRoundedRectPath(ctx, barX, barY, barW, barH, barH / 2);
  ctx.fillStyle = '#2B3554';
  ctx.fill();

  const fillW = used > 0 ? Math.max(barH, Math.round(barW * ratio)) : 0;
  if (fillW > 0) {
    drawRoundedRectPath(ctx, barX, barY, Math.min(barW, fillW), barH, barH / 2);
    ctx.fillStyle = isWarning ? '#FF3B4E' : isAmber ? '#FFB214' : '#34DA5C';
    ctx.fill();
  }
}

/**
 * 构建带双支柱、倾斜 LED 指示牌与交通状态信号灯的 3D 传送带最大容量看板
 */
export function create3DCapacityBoard(maxAnisotropy = 4): CapacityBoard3D {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const legMat = trackMat(new THREE.MeshStandardMaterial({ color: '#5B6380', roughness: 0.65 }));
  const chassisMat = trackMat(new THREE.MeshStandardMaterial({ color: '#7C819A', roughness: 0.48 }));
  const bezelMat = trackMat(new THREE.MeshStandardMaterial({ color: '#D4DCEB', roughness: 0.36 }));
  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#22E564',
      emissive: '#22E564',
      emissiveIntensity: 0.85,
      roughness: 0.25,
    })
  );

  // 1. 落地双脚座与立柱
  const footGeo = trackGeo(new THREE.BoxGeometry(0.62, 0.1, 0.62));
  const legGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.56, 0.32));
  for (const xSign of [-1, 1]) {
    const foot = new THREE.Mesh(footGeo, legMat);
    foot.position.set(xSign * 1.45, 0.05, 0);
    foot.castShadow = true;
    foot.receiveShadow = true;
    group.add(foot);

    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(xSign * 1.45, 0.33, 0);
    leg.castShadow = true;
    leg.receiveShadow = true;
    group.add(leg);
  }

  // 2. 倾斜 LED 看板主体（-50° 仰角正对 62° 正交游戏相机，保留立体边框与投影）
  const displayPivot = new THREE.Group();
  displayPivot.position.set(0, 1.08, 0);
  displayPivot.rotation.x = -(50 * Math.PI) / 180;
  group.add(displayPivot);

  const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.75, 2.28, 0.42)), chassisMat);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  displayPivot.add(chassis);

  const bezel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.56, 2.08, 0.08)), bezelMat);
  bezel.position.set(0, 0, 0.2);
  displayPivot.add(bezel);

  // 3. 顶部双侧迷你路况信号灯（绿 / 琥珀 / 红闪警报）
  const beaconGeo = trackGeo(new THREE.SphereGeometry(0.18, 12, 10));
  for (const xSign of [-1, 1]) {
    const dome = new THREE.Mesh(beaconGeo, beaconMat);
    dome.position.set(xSign * 1.95, 1.2, 0.04);
    dome.castShadow = true;
    displayPivot.add(dome);
  }

  // 4. 512×256 高清 LED 屏幕贴图
  const canvasW = 512;
  const canvasH = 256;
  const canvas = createOffscreenCanvas(canvasW, canvasH);
  const ctx = canvas ? canvas.getContext('2d') : null;
  let screenTex: THREE.CanvasTexture | null = null;
  if (canvas && ctx) {
    paintScreenCanvas(ctx, canvasW, canvasH, 0, 16, false);
    screenTex = new THREE.CanvasTexture(canvas);
    screenTex.colorSpace = THREE.SRGBColorSpace;
    screenTex.minFilter = THREE.LinearFilter;
    screenTex.magFilter = THREE.LinearFilter;
    screenTex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  }

  const screenMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: screenTex ?? undefined,
      color: '#FFFFFF',
    })
  );
  const screenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.32, 1.88)), screenMat);
  screenMesh.position.set(0, 0, 0.255);
  displayPivot.add(screenMesh);

  let initialized = false;
  let lastUsed = -1;
  let lastMax = -1;
  let lastWarning = false;
  let popTimer = 0;
  let expandTimer = 0;

  return {
    group,

    update(
      used: number,
      max: number,
      isWarning: boolean,
      _speedTag: '' | 'boost' | 'fast',
      timeSec: number,
      dtSec: number
    ): void {
      if (initialized) {
        if (max > lastMax) {
          expandTimer = 0.42;
        } else if (used !== lastUsed) {
          popTimer = 0.18;
        }
      }

      if (
        !initialized ||
        used !== lastUsed ||
        max !== lastMax ||
        isWarning !== lastWarning
      ) {
        initialized = true;
        lastUsed = used;
        lastMax = max;
        lastWarning = isWarning;

        if (ctx && screenTex) {
          paintScreenCanvas(ctx, canvasW, canvasH, used, max, isWarning);
          screenTex.needsUpdate = true;
        }
      }

      let bounceScale = 1.0;
      if (expandTimer > 0) {
        expandTimer = Math.max(0, expandTimer - dtSec);
        const p = expandTimer / 0.42;
        bounceScale = 1.0 + Math.sin(p * Math.PI) * 0.24;
      } else if (popTimer > 0) {
        popTimer = Math.max(0, popTimer - dtSec);
        const p = popTimer / 0.18;
        bounceScale = 1.0 + Math.sin(p * Math.PI) * 0.09;
      }
      displayPivot.scale.setScalar(bounceScale);

      const safeMax = Math.max(1, max);
      const ratio = used / safeMax;
      if (expandTimer > 0) {
        bezelMat.color.set('#FACC15');
        beaconMat.color.set('#FACC15');
        beaconMat.emissive.set('#FACC15');
        beaconMat.emissiveIntensity = 1.25;
      } else if (isWarning) {
        const pulse =
          0.5 + 0.5 * Math.sin((timeSec / BINARY_FEEL_CONSTANTS.WARNING_PULSE_HALF_DURATION) * Math.PI);
        bezelMat.color.setRGB(0.96, 0.24 + pulse * 0.14, 0.28);
        beaconMat.color.set('#FF2E43');
        beaconMat.emissive.set('#FF2E43');
        beaconMat.emissiveIntensity = 0.65 + pulse * 0.85;
      } else if (ratio >= 0.65) {
        bezelMat.color.set('#E2E8F5');
        beaconMat.color.set('#FFB81C');
        beaconMat.emissive.set('#FFB81C');
        beaconMat.emissiveIntensity = 0.85;
      } else {
        bezelMat.color.set('#D4DCEB');
        beaconMat.color.set('#22E564');
        beaconMat.emissive.set('#22E564');
        beaconMat.emissiveIntensity = 0.8;
      }
    },

    dispose(): void {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      screenTex?.dispose();
    },
  };
}
