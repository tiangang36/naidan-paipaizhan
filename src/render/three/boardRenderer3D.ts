import * as THREE from 'three';
import { getCarColor } from '../../config/colors';
import { BINARY_FEEL_CONSTANTS } from '../../config/feel';
import type { CarSortSimulation } from '../../core/simulation';
import { SplinePath } from '../../core/splinePath';
import { HolderType, type HolderRuntime } from '../../core/types';
import type { ViewportMetrics } from '../../platform/types';
import type { Rect } from '../canvasUtils';
import {
  create3DEggUnit,
  create3DPortalGate,
  create3DTreeDecoration,
} from './meshFactory';
import { create3DCapacityBoard, type CapacityBoard3D } from './capacityBoard3D';
import {
  attachHolderMechanicVisuals,
  buildKeyLockColorMap,
  syncUnitMechanicVisuals,
  type HolderMechanicRef,
} from './mechanicVisuals3D';
import type { EggCharacterRig } from './eggModel';

interface HolderVisualRef {
  holderId: number;
  root: THREE.Group;
  floorMat: THREE.MeshStandardMaterial;
  wallMat: THREE.MeshStandardMaterial;
  mechRef: HolderMechanicRef;
  hitMesh: THREE.Mesh;
  lastActive: boolean;
  lastCapacity: number;
  baseLength: number;
  baseWidth: number;
  frontX: number;
  frontY: number;
  dirX: number;
  dirY: number;
}

interface UnitMeshEntry {
  group: THREE.Group;
  rig: EggCharacterRig;
  colorId: number;
  hidden: boolean;
  isMystery: boolean;
  phaseOffset: number;
}

interface LevelBounds3D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export class BoardRenderer3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.OrthographicCamera;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly ambientLight: THREE.AmbientLight;
  private readonly staticLayer = new THREE.Group();
  private readonly holdersLayer = new THREE.Group();
  private readonly carsLayer = new THREE.Group();

  private readonly raycaster = new THREE.Raycaster();
  private holderRefs = new Map<number, HolderVisualRef>();
  private hitMeshes: THREE.Object3D[] = [];
  private dashItems: Array<{ mesh: THREE.Mesh; baseDist: number }> = [];
  private roadMat: THREE.MeshStandardMaterial | null = null;
  private curbMat: THREE.MeshStandardMaterial | null = null;
  private connectMat: THREE.MeshStandardMaterial | null = null;

  private carMeshes = new Map<string, UnitMeshEntry>();
  private capacityBoard: CapacityBoard3D | null = null;
  private lastTimeSec = 0;
  private bounds3D: LevelBounds3D = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
  private builtLevelKey = '';
  private keyLockColors = new Map<number, string>();

  // 微信小游戏离屏 2D UI 叠层管线
  private overlayScene: THREE.Scene | null = null;
  private overlayCamera: THREE.OrthographicCamera | null = null;
  private overlayTexture: THREE.CanvasTexture | null = null;
  private overlayMat: THREE.MeshBasicMaterial | null = null;

  constructor(canvas: HTMLCanvasElement, private readonly isWeChat: boolean) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: !isWeChat,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !isWeChat;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#B9E88D');

    this.camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.5, 300);

    this.ambientLight = new THREE.AmbientLight('#FFFFFF', 0.58);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#FFFFFF', '#B8D4E8', 0.86);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight('#FFFDF5', 1.22);
    this.dirLight.castShadow = !isWeChat;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.bias = -0.0008;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    this.fillLight = new THREE.DirectionalLight('#E8F5FF', 0.32);
    this.scene.add(this.fillLight);
    this.scene.add(this.fillLight.target);

    this.scene.add(this.staticLayer);
    this.scene.add(this.holdersLayer);
    this.scene.add(this.carsLayer);
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }
  }

  private clearUnitMeshes(): void {
    for (const entry of this.carMeshes.values()) {
      entry.rig.dispose();
    }
    this.carMeshes.clear();
  }

  rebuildLevel(
    sim: CarSortSimulation,
    viewport: ViewportMetrics,
    boardRect: Rect
  ): void {
    this.clearUnitMeshes();
    this.capacityBoard?.dispose();
    this.capacityBoard = null;
    this.clearGroup(this.staticLayer);
    this.clearGroup(this.holdersLayer);
    this.clearGroup(this.carsLayer);
    this.holderRefs.clear();
    this.hitMeshes = [];
    this.dashItems = [];

    this.builtLevelKey = `${sim.levelData.playLevel}_${sim.levelData.sourceId}`;
    this.keyLockColors = buildKeyLockColorMap(sim.holders);

    // 1. 计算关卡世界包围盒（Three.js X = wx, Z = -wy）
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const pt of sim.spline.points) {
      minX = Math.min(minX, pt.x - 2.0);
      maxX = Math.max(maxX, pt.x + 2.0);
      minZ = Math.min(minZ, -pt.y - 2.0);
      maxZ = Math.max(maxZ, -pt.y + 2.0);
    }

    for (const h of sim.holders) {
      const box = sim.getHolderWorldBox(h);
      const isH = Math.abs(box.dirX) > Math.abs(box.dirY);
      const hx = (isH ? box.length : box.width) / 2 + 0.5;
      const hz = (isH ? box.width : box.length) / 2 + 0.5;
      minX = Math.min(minX, box.centerX - hx);
      maxX = Math.max(maxX, box.centerX + hx);
      minZ = Math.min(minZ, -box.centerY - hz);
      maxZ = Math.max(maxZ, -box.centerY + hz);
    }

    const capPos = sim.getCapacityIndicatorWorldPos();
    minX = Math.min(minX, capPos.x - 2.6);
    maxX = Math.max(maxX, capPos.x + 2.6);
    minZ = Math.min(minZ, -capPos.y - 1.5);
    maxZ = Math.max(maxZ, -capPos.y + 1.5);

    if (sim.levelData.isShowcase) {
      minX -= 2.4;
      maxX += 2.4;
      minZ -= 2.0;
      maxZ += 2.0;
    }

    if (!Number.isFinite(minX)) {
      minX = -10;
      maxX = 10;
      minZ = -10;
      maxZ = 10;
    }

    this.bounds3D = { minX, maxX, minZ, maxZ };
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;

    // 2. 明快晴朗草地大地面 + 棋盘鲜亮浅草地坪
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({ color: '#AEE37E', roughness: 0.92 })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.set(cx, -0.04, cz);
    outerGround.receiveShadow = true;
    this.staticLayer.add(outerGround);

    const meadowPad = new THREE.Mesh(
      new THREE.BoxGeometry(spanX + 3.2, 0.08, spanZ + 3.2),
      new THREE.MeshStandardMaterial({ color: '#C8F09C', roughness: 0.88 })
    );
    meadowPad.position.set(cx, -0.02, cz);
    meadowPad.receiveShadow = true;
    this.staticLayer.add(meadowPad);

    // 棋盘四周点缀吉卜力圆润小树（严格放在包围盒外，不遮挡玩法区）
    const treeSpots: Array<[number, number, number]> = [
      [minX - 2.3, minZ - 1.8, 0.95],
      [maxX + 2.3, minZ - 1.6, 1.05],
      [minX - 2.4, maxZ + 1.8, 1.0],
      [maxX + 2.4, maxZ + 1.9, 0.9],
      [minX - 2.8, cz, 0.85],
      [maxX + 2.8, cz, 0.92],
    ];
    for (const [tx, tz, ts] of treeSpots) {
      const tree = create3DTreeDecoration(ts);
      tree.position.set(tx, 0, tz);
      this.staticLayer.add(tree);
    }

    // 3. 3D 正交石板传送带公路与路肩
    this.build3DRoad(sim);

    // 4. 3D 接驳口与所有停车场
    this.build3DHolders(sim);

    // 4.5 在原版关卡对应位置放置 3D 传送带最大容量看板
    this.capacityBoard = create3DCapacityBoard(this.renderer.capabilities.getMaxAnisotropy());
    this.capacityBoard.group.position.set(capPos.x, 0, -capPos.y);
    const boardSpan = Math.max(spanX, spanZ);
    const capScale = boardSpan > 34 ? Math.min(1.18, 1 + (boardSpan - 34) * 0.008) : 1.0;
    this.capacityBoard.group.scale.setScalar(capScale);
    this.staticLayer.add(this.capacityBoard.group);

    // 5. 调整方向光阴影包围盒与柔和补光
    const shadowHalf = Math.max(spanX, spanZ) * 0.72 + 4;
    this.dirLight.position.set(cx - shadowHalf * 0.55, shadowHalf * 1.35, cz + shadowHalf * 0.65);
    this.dirLight.target.position.set(cx, 0, cz);
    this.dirLight.shadow.camera.left = -shadowHalf;
    this.dirLight.shadow.camera.right = shadowHalf;
    this.dirLight.shadow.camera.top = shadowHalf;
    this.dirLight.shadow.camera.bottom = -shadowHalf;
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = shadowHalf * 4;
    this.dirLight.shadow.camera.updateProjectionMatrix();

    this.fillLight.position.set(cx + shadowHalf * 0.6, shadowHalf * 0.8, cz - shadowHalf * 0.6);
    this.fillLight.target.position.set(cx, 0, cz);

    // 6. 对齐相机尺寸与俯视角取景
    this.resize(viewport, sim, boardRect);
  }

  private build3DRoad(sim: CarSortSimulation): void {
    const roadW = 2.45;
    const roadH = 0.24;
    const curbW = roadW + 0.36;
    const curbH = 0.16;

    this.roadMat = new THREE.MeshStandardMaterial({ color: '#5B6380', roughness: 0.72 });
    this.curbMat = new THREE.MeshStandardMaterial({ color: '#B2BCD8', roughness: 0.62 });
    this.connectMat = new THREE.MeshStandardMaterial({ color: '#7C85A4', roughness: 0.70 });

    for (const seg of sim.spline.segments) {
      const mx = (seg.ax + seg.bx) / 2;
      const mz = -(seg.ay + seg.by) / 2;

      const roadSeg = new THREE.Mesh(
        new THREE.BoxGeometry(seg.len, roadH, roadW),
        this.roadMat
      );
      roadSeg.position.set(mx, roadH / 2, mz);
      roadSeg.rotation.y = seg.angle;
      roadSeg.receiveShadow = true;
      this.staticLayer.add(roadSeg);

      const curbSeg = new THREE.Mesh(
        new THREE.BoxGeometry(seg.len, curbH, curbW),
        this.curbMat
      );
      curbSeg.position.set(mx, curbH / 2, mz);
      curbSeg.rotation.y = seg.angle;
      curbSeg.receiveShadow = true;
      curbSeg.castShadow = true;
      this.staticLayer.add(curbSeg);
    }

    // 路网拐角圆弧拼接（确保闭环/折角无缝圆润）
    const jointRoadGeo = new THREE.CylinderGeometry(roadW / 2, roadW / 2, roadH, 16);
    const jointCurbGeo = new THREE.CylinderGeometry(curbW / 2, curbW / 2, curbH, 16);
    for (const pt of sim.spline.points) {
      const jr = new THREE.Mesh(jointRoadGeo, this.roadMat);
      jr.position.set(pt.x, roadH / 2, -pt.y);
      jr.receiveShadow = true;
      this.staticLayer.add(jr);

      const jc = new THREE.Mesh(jointCurbGeo, this.curbMat);
      jc.position.set(pt.x, curbH / 2, -pt.y);
      jc.receiveShadow = true;
      this.staticLayer.add(jc);
    }

    // 沿样条生成流动白色中心虚线
    const dashGeo = new THREE.BoxGeometry(0.62, 0.02, 0.16);
    const dashMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    const dashCount = Math.max(8, Math.floor(sim.spline.totalLength / 1.55));
    const stepLen = sim.spline.totalLength / dashCount;
    for (let i = 0; i < dashCount; i++) {
      const m = new THREE.Mesh(dashGeo, dashMat);
      const d = i * stepLen;
      const sample = sim.spline.sampleAtDist(d);
      m.position.set(sample.x, roadH + 0.012, -sample.y);
      m.rotation.y = sample.angle;
      this.staticLayer.add(m);
      this.dashItems.push({ mesh: m, baseDist: d });
    }

    // 开放式传送门出入口 3D 石拱门
    if (!sim.spline.isClosed && sim.spline.points.length >= 2 && sim.spline.segments.length >= 1) {
      const firstPt = sim.spline.points[0];
      const firstSeg = sim.spline.segments[0];
      const inGate = create3DPortalGate('#22C55E');
      inGate.position.set(firstPt.x, 0, -firstPt.y);
      inGate.rotation.y = firstSeg.angle;
      this.staticLayer.add(inGate);

      const lastPt = sim.spline.points[sim.spline.points.length - 1];
      const lastSeg = sim.spline.segments[sim.spline.segments.length - 1];
      const outGate = create3DPortalGate('#F97316');
      outGate.position.set(lastPt.x, 0, -lastPt.y);
      outGate.rotation.y = lastSeg.angle;
      this.staticLayer.add(outGate);
    }
  }

  private build3DHolders(sim: CarSortSimulation): void {
    for (const h of sim.holders) {
      const box = sim.getHolderWorldBox(h);
      const dirAngle = Math.atan2(box.dirY, box.dirX);

      // 车位前端与公路之间的正交接驳口路面（ExtraHolder 未激活前隐藏）
      const connLen = Math.hypot(h.attachPoint.x - box.frontX, h.attachPoint.y - box.frontY);
      const connMidX = (box.frontX + h.attachPoint.x) / 2;
      const connMidZ = -(box.frontY + h.attachPoint.y) / 2;
      if (connLen > 0.05 && (h.active || h.holderType !== HolderType.ExtraHolder)) {
        const connMesh = new THREE.Mesh(
          new THREE.BoxGeometry(connLen + 0.3, 0.16, box.width * 0.56),
          this.connectMat!
        );
        connMesh.position.set(connMidX, 0.08, connMidZ);
        connMesh.rotation.y = dirAngle;
        connMesh.receiveShadow = true;
        this.staticLayer.add(connMesh);
      }

      const root = new THREE.Group();
      root.position.set(box.centerX, 0, -box.centerY);
      root.rotation.y = dirAngle;

      const isTunnel = h.holderType === HolderType.Tunnel;
      const isOpenTunnel = h.holderType === HolderType.OpenTunnel;
      const isExtra = h.holderType === HolderType.ExtraHolder;
      const isExpandable = h.holderType === HolderType.ExpandableHolder;
      const isSecret = h.holderType === HolderType.SecretPark;

      const floorColor = isTunnel
        ? '#434C68'
        : isOpenTunnel
          ? '#DBEAFE'
          : isExtra
            ? '#FEF08A'
            : isExpandable
              ? '#E0F2FE'
              : isSecret
                ? '#EDE9FE'
                : h.customColorId !== null
                  ? getCarColor(h.customColorId).light
                  : '#D4DCEB';
      const wallColor = isTunnel
        ? '#556080'
        : isOpenTunnel
          ? '#2563EB'
          : isExtra
            ? '#F59E0B'
            : isExpandable
              ? '#0284C7'
              : isSecret
                ? '#6366F1'
                : h.customColorId !== null
                  ? getCarColor(h.customColorId).fill
                  : '#7C819A';

      const floorMat = new THREE.MeshStandardMaterial({ color: floorColor, roughness: 0.78 });
      const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.52 });

      const floorMesh = new THREE.Mesh(
        new THREE.BoxGeometry(box.length, 0.14, box.width),
        floorMat
      );
      floorMesh.position.y = 0.07;
      floorMesh.receiveShadow = true;
      floorMesh.castShadow = true;
      root.add(floorMesh);

      // 三侧圆润积木围栏，留出前端 (+X) 面向传送带开放发车
      const wallT = 0.24;
      const wallH = 0.36;
      const wallCapGeo = new THREE.CylinderGeometry(wallT * 0.56, wallT * 0.56, wallH + 0.04, 12);
      for (const zSign of [-1, 1]) {
        const sideWall = new THREE.Mesh(
          new THREE.BoxGeometry(box.length - 0.16, wallH, wallT),
          wallMat
        );
        sideWall.position.set(0, wallH / 2 + 0.08, zSign * (box.width / 2 - wallT / 2));
        sideWall.castShadow = true;
        sideWall.receiveShadow = true;
        root.add(sideWall);

        // 前后圆角护角柱，柔化方盒边缘
        for (const xSign of [-1, 1]) {
          const post = new THREE.Mesh(wallCapGeo, wallMat);
          post.position.set(
            xSign * (box.length / 2 - wallT / 2),
            wallH / 2 + 0.09,
            zSign * (box.width / 2 - wallT / 2)
          );
          post.castShadow = true;
          root.add(post);
        }
      }
      const backWall = new THREE.Mesh(
        new THREE.BoxGeometry(wallT, wallH, box.width - 0.16),
        wallMat
      );
      backWall.position.set(-box.length / 2 + wallT / 2, wallH / 2 + 0.08, 0);
      backWall.castShadow = true;
      backWall.receiveShadow = true;
      root.add(backWall);

      // 原版半圆柱石拱隧道（MAT_Feature_Tunnel_2U 圆拱桶顶 + 内壁深影 + 门框拱肋）
      if (isTunnel) {
        const archLen = box.length * 0.90;
        const archR = Math.max(0.95, box.width * 0.455);
        const springY = 1.54;
        const offsetX = -box.length * 0.03;

        const shellMat = new THREE.MeshStandardMaterial({ color: '#BCBFD0', roughness: 0.52 });
        const innerMat = new THREE.MeshStandardMaterial({
          color: '#2F364B',
          roughness: 0.78,
          side: THREE.BackSide,
        });
        const ribMat = new THREE.MeshStandardMaterial({ color: '#7D87A4', roughness: 0.46 });
        const rimMat = new THREE.MeshStandardMaterial({ color: '#9BA5C2', roughness: 0.4 });

        for (const zSign of [-1, 1]) {
          const plinth = new THREE.Mesh(
            new THREE.BoxGeometry(archLen, springY - 0.14, 0.28),
            wallMat
          );
          plinth.position.set(offsetX, (springY + 0.14) / 2, zSign * (box.width / 2 - 0.14));
          plinth.castShadow = true;
          plinth.receiveShadow = true;
          root.add(plinth);
        }

        const outerBarrel = new THREE.Mesh(
          new THREE.CylinderGeometry(archR, archR, archLen, 20, 1, true, 0, Math.PI),
          shellMat
        );
        outerBarrel.rotation.z = Math.PI / 2;
        outerBarrel.position.set(offsetX, springY, 0);
        outerBarrel.castShadow = true;
        outerBarrel.receiveShadow = true;
        root.add(outerBarrel);

        const innerBarrel = new THREE.Mesh(
          new THREE.CylinderGeometry(archR - 0.08, archR - 0.08, archLen, 16, 1, true, 0, Math.PI),
          innerMat
        );
        innerBarrel.rotation.z = Math.PI / 2;
        innerBarrel.position.set(offsetX, springY, 0);
        root.add(innerBarrel);

        const backDisk = new THREE.Mesh(
          new THREE.CircleGeometry(archR, 20, 0, Math.PI),
          new THREE.MeshStandardMaterial({ color: '#454F6B', roughness: 0.65, side: THREE.DoubleSide })
        );
        backDisk.rotation.y = Math.PI / 2;
        backDisk.position.set(offsetX - archLen / 2, springY, 0);
        root.add(backDisk);

        const backLower = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, springY - 0.14, box.width * 0.9),
          ribMat
        );
        backLower.position.set(offsetX - archLen / 2, (springY + 0.14) / 2, 0);
        root.add(backLower);

        const portalCollar = new THREE.Mesh(
          new THREE.TorusGeometry(archR - 0.01, 0.13, 10, 20, Math.PI),
          rimMat
        );
        portalCollar.rotation.y = Math.PI / 2;
        portalCollar.position.set(offsetX + archLen / 2 - 0.04, springY, 0);
        portalCollar.castShadow = true;
        root.add(portalCollar);

        for (const ribT of [-0.25, 0.12]) {
          const rib = new THREE.Mesh(
            new THREE.TorusGeometry(archR + 0.02, 0.07, 8, 18, Math.PI),
            ribMat
          );
          rib.rotation.y = Math.PI / 2;
          rib.position.set(offsetX + archLen * ribT, springY, 0);
          root.add(rib);
        }
      }

      const mechRef = attachHolderMechanicVisuals(root, h, box, this.keyLockColors);

      // 隐形 3D 射线拾取盒（高度覆盖放大蛋仔 + 顶部大锁与钥匙，未激活的 ExtraHolder 不参与拾取）
      const hitMesh = new THREE.Mesh(
        new THREE.BoxGeometry(box.length + 0.25, 3.2, box.width + 0.25),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.y = 1.6;
      hitMesh.userData = { holderId: h.id };
      root.add(hitMesh);

      if (isExtra && !h.active) {
        if (sim.levelData.isShowcase) {
          root.visible = true;
        } else {
          root.visible = false;
        }
      } else {
        this.hitMeshes.push(hitMesh);
      }

      this.holdersLayer.add(root);
      this.holderRefs.set(h.id, {
        holderId: h.id,
        root,
        floorMat,
        wallMat,
        mechRef,
        hitMesh,
        lastActive: h.active,
        lastCapacity: h.capacity,
        baseLength: box.length,
        baseWidth: box.width,
        frontX: box.frontX,
        frontY: box.frontY,
        dirX: box.dirX,
        dirY: box.dirY,
      });
    }
  }

  resize(viewport: ViewportMetrics, sim: CarSortSimulation, boardRect: Rect): void {
    this.renderer.setPixelRatio(Math.min(this.isWeChat ? 1.75 : 2.2, viewport.dpr));
    this.renderer.setSize(viewport.width, viewport.height, false);
    this.fitCameraToBoard(viewport, boardRect);
    if (this.overlayCamera) {
      this.overlayCamera.right = viewport.width;
      this.overlayCamera.top = viewport.height;
      this.overlayCamera.bottom = 0;
      this.overlayCamera.updateProjectionMatrix();
    }
    // 保留对 sim 的入参签名以便按关卡动态微调视角
    void sim;
  }

  private fitCameraToBoard(viewport: ViewportMetrics, boardRect: Rect): void {
    const { minX, maxX, minZ, maxZ } = this.bounds3D;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;

    // 约 62° 等距正交微斜俯视：保留 3D 立体纵深与车体立面，同时彻底消除“上小下大”的透视梯形变形
    const dist = 100;
    const pitchRad = (62 * Math.PI) / 180;
    const dirY = Math.sin(pitchRad);
    const dirZ = Math.cos(pitchRad);

    this.camera.position.set(cx, dist * dirY, cz + dist * dirZ);
    this.camera.lookAt(cx, 0, cz);
    this.camera.updateMatrixWorld();

    const corners = [
      new THREE.Vector3(minX, 0, minZ),
      new THREE.Vector3(maxX, 0, minZ),
      new THREE.Vector3(minX, 0, maxZ),
      new THREE.Vector3(maxX, 0, maxZ),
      new THREE.Vector3(minX, 2.8, minZ),
      new THREE.Vector3(maxX, 2.8, minZ),
      new THREE.Vector3(minX, 2.8, maxZ),
      new THREE.Vector3(maxX, 2.8, maxZ),
    ];

    let camMinX = Infinity;
    let camMaxX = -Infinity;
    let camMinY = Infinity;
    let camMaxY = -Infinity;
    for (const c of corners) {
      const p = c.clone().applyMatrix4(this.camera.matrixWorldInverse);
      camMinX = Math.min(camMinX, p.x);
      camMaxX = Math.max(camMaxX, p.x);
      camMinY = Math.min(camMinY, p.y);
      camMaxY = Math.max(camMaxY, p.y);
    }

    const worldSpanX = Math.max(4, camMaxX - camMinX);
    const worldSpanY = Math.max(4, camMaxY - camMinY);
    const worldCenterX = (camMinX + camMaxX) / 2;
    const worldCenterY = (camMinY + camMaxY) / 2;

    const pad = 10;
    const availW = Math.max(80, boardRect.w - pad * 2);
    const availH = Math.max(80, boardRect.h - pad * 2);
    const pxPerUnit = Math.min(availW / worldSpanX, availH / worldSpanY);

    const bcx = boardRect.x + boardRect.w / 2;
    const bcy = boardRect.y + boardRect.h / 2;

    this.camera.left = worldCenterX - bcx / pxPerUnit;
    this.camera.right = worldCenterX + (viewport.width - bcx) / pxPerUnit;
    this.camera.top = worldCenterY + bcy / pxPerUnit;
    this.camera.bottom = worldCenterY - (viewport.height - bcy) / pxPerUnit;
    this.camera.updateProjectionMatrix();
  }

  pickHolderAt(screenX: number, screenY: number, viewport: ViewportMetrics): number | null {
    const ndcX = (screenX / Math.max(1, viewport.width)) * 2 - 1;
    const ndcY = -(screenY / Math.max(1, viewport.height)) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

    // 优先拾取停放在车位内的 3D 蛋仔像素（解决斜俯视视角下点蛋头偏移车位盒问题）
    const unitHits = this.raycaster.intersectObjects(this.carsLayer.children, true);
    for (const hit of unitHits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur && cur !== this.carsLayer) {
        const parkedId = cur.userData?.parkedHolderId;
        if (typeof parkedId === 'number') {
          return parkedId;
        }
        cur = cur.parent;
      }
    }

    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length === 0) return null;
    const id = hits[0].object.userData?.holderId;
    return typeof id === 'number' ? id : null;
  }

  projectWorldToScreen(
    wx: number,
    wy: number,
    heightY: number,
    viewport: ViewportMetrics
  ): { x: number; y: number } {
    const v = new THREE.Vector3(wx, heightY, -wy);
    v.project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * viewport.width,
      y: (-v.y * 0.5 + 0.5) * viewport.height,
    };
  }

  syncAndRender(
    sim: CarSortSimulation,
    viewport: ViewportMetrics,
    boardRect: Rect,
    timeSec: number
  ): void {
    const lvKey = `${sim.levelData.playLevel}_${sim.levelData.sourceId}`;
    if (lvKey !== this.builtLevelKey) {
      this.rebuildLevel(sim, viewport, boardRect);
    }

    // 1. 若有 ExtraHolder 刚激活或扩容（4 -> 6 -> 8），重建一次静态 3D 车位以保持精确贴合
    for (const h of sim.holders) {
      const ref = this.holderRefs.get(h.id);
      if (ref && (ref.lastActive !== h.active || ref.lastCapacity !== h.capacity)) {
        this.rebuildLevel(sim, viewport, boardRect);
        break;
      }
    }

    // 2. 更新危急红警路边与中心流动虚线
    const pulse =
      0.5 + 0.5 * Math.sin((timeSec / BINARY_FEEL_CONSTANTS.WARNING_PULSE_HALF_DURATION) * Math.PI);
    if (this.roadMat && this.curbMat && this.connectMat) {
      if (sim.isWarningActive) {
        this.roadMat.color.set('#882834');
        this.curbMat.color.setRGB(0.96, 0.22 + pulse * 0.14, 0.26);
        this.connectMat.color.set('#9E3240');
      } else {
        this.roadMat.color.set('#5B6380');
        this.curbMat.color.set('#B2BCD8');
        this.connectMat.color.set('#7C85A4');
      }
    }

    // 公路中心白虚线保持静止，仅蛋仔沿传送带运动

    // 3. 更新车位动画与锁定状态
    const eligibleShuffle = sim.shuffleSelecting
      ? new Set(sim.getShuffleEligibleHolders().map((x) => x.id))
      : null;

    for (const h of sim.holders) {
      const ref = this.holderRefs.get(h.id);
      if (!ref) continue;

      ref.mechRef.update(h, timeSec);

      const box = sim.getHolderWorldBox(h);
      const shakeOffset =
        h.rejectShakeTimer > 0
          ? (() => {
              const p = 1 - Math.min(1, h.rejectShakeTimer / 0.28);
              return Math.sin(p * Math.PI * 5) * (1 - p) * 0.22;
            })()
          : 0;
      const rightX = box.dirY;
      const rightY = -box.dirX;

      if (h.bounceTimer > 0) {
        const p = h.bounceTimer / BINARY_FEEL_CONSTANTS.BOUNCE_DURATION;
        const s = 1 + Math.sin(p * Math.PI) * BINARY_FEEL_CONSTANTS.BOUNCE_INTENSITY;
        ref.root.scale.set(s, s, s);
      } else {
        ref.root.scale.set(1, 1, 1);
      }

      ref.root.position.set(
        box.centerX + rightX * shakeOffset,
        0,
        -(box.centerY + rightY * shakeOffset)
      );

      if (h.completed) {
        ref.floorMat.color.set('#BBF7D0');
        ref.wallMat.color.set('#10B981');
      } else if (eligibleShuffle && eligibleShuffle.has(h.id)) {
        const sp = 0.5 + 0.5 * Math.sin(timeSec * 8);
        ref.wallMat.color.setRGB(0.15, 0.38 + sp * 0.25, 0.92);
      } else if (h.holderType === HolderType.Default && h.customColorId === null) {
        ref.wallMat.color.set('#7C819A');
      }
    }

    // 4. 同步所有可见 3D 蛋形角色（停靠在车位内 + 公路/离位/入库/撤销/消色中）
    const dt =
      timeSec >= this.lastTimeSec
        ? Math.min(0.05, timeSec - this.lastTimeSec)
        : 0.016;
    this.lastTimeSec = timeSec;

    this.capacityBoard?.update(
      sim.usedConveyorCapacity,
      sim.maxConveyorCapacity,
      sim.isWarningActive,
      sim.isFastGame ? 'fast' : sim.speedBoostRemainingSec > 0 ? 'boost' : '',
      timeSec,
      dt
    );

    const activeUids = new Set<string>();

    for (const h of sim.holders) {
      const box = sim.getHolderWorldBox(h);
      const cols = Math.max(1, h.width);
      const rows = Math.max(1, Math.ceil(h.capacity / cols));
      const rowStep = (box.length * 0.9) / rows;
      const colStep = Math.min((box.width * 0.86) / cols, rowStep * 1.04);
      // 蛋体本地左右直径为 2.0*scale，前后径深为 1.88*scale（EGG_DEPTH_SCALE=0.94）
      const maxDiamByCol = colStep * 1.03;
      const maxDiamByRow = (rowStep / 0.94) * 1.02;
      const maxDiamByWall = ((box.width - 0.44) / cols) * 0.98;
      const eggDiameter = Math.min(
        2.02,
        Math.max(1.06, Math.min(maxDiamByCol, maxDiamByRow, maxDiamByWall))
      );
      const eggScale = eggDiameter / 2.0;

      const dir = SplinePath.directionVector(h.directionValue);
      const dirAngle = Math.atan2(dir.dy, dir.dx);
      const rightX = dir.dy;
      const rightY = -dir.dx;
      const shakeOffset =
        h.rejectShakeTimer > 0
          ? (() => {
              const p = 1 - Math.min(1, h.rejectShakeTimer / 0.28);
              return Math.sin(p * Math.PI * 5) * (1 - p) * 0.22;
            })()
          : 0;

      let bounceLift = 0;
      if (h.bounceTimer > 0) {
        const p = h.bounceTimer / BINARY_FEEL_CONSTANTS.BOUNCE_DURATION;
        bounceLift = Math.sin(p * Math.PI) * 0.14;
      }

      let shuffleJump = 0;
      if (sim.shuffleAnim && sim.shuffleAnim.holderId === h.id) {
        const p = sim.shuffleAnim.elapsed / sim.shuffleAnim.totalDuration;
        shuffleJump = Math.sin(p * Math.PI) * 0.9;
      }

      for (const item of sim.getVisibleHolderUnits(h)) {
        const u = item.unit;
        activeUids.add(u.uid);
        const isMysteryUnit = Boolean(u.isMystery) && !u.hidden;
        const entry = this.getOrCreateUnitMesh(u.uid, u.colorId, u.hidden, isMysteryUnit);
        entry.group.userData.parkedHolderId = h.id;
        const pos = sim.getSlotWorldPos(h, item.slotIndex);

        const doorwayBlocked = sim.checkPoints[h.splineOutGridIndex] !== null;
        const nudge = item.isNextToExit && doorwayBlocked ? Math.sin(timeSec * 12) * 0.045 : 0;
        entry.group.position.set(
          pos.x + dir.dx * nudge + rightX * shakeOffset,
          0.14 + bounceLift + shuffleJump,
          -(pos.y + dir.dy * nudge + rightY * shakeOffset)
        );
        entry.group.rotation.set(0, dirAngle, 0);
        entry.group.scale.setScalar(eggScale);
        entry.rig.updateIdle(timeSec + entry.phaseOffset, dt);
        syncUnitMechanicVisuals(entry.group, u, u.colorId, timeSec, entry.phaseOffset, this.keyLockColors);
      }
    }

    const cellLen = sim.getConveyorCellLength();
    const roadDiameter = Math.min(2.26, Math.max(1.52, (cellLen * 0.98) / 0.94));
    const roadBaseScale = roadDiameter / 2.0;

    for (const car of sim.conveyorVehicles) {
      activeUids.add(car.uid);
      const entry = this.getOrCreateUnitMesh(car.uid, car.colorId, false, false);
      syncUnitMechanicVisuals(entry.group, undefined, car.colorId, timeSec, entry.phaseOffset);
      entry.group.userData.parkedHolderId = null;

      let yElev = 0.24;
      let hop = 0;
      let rollX = 0;

      if (car.state === 'exiting_holder') {
        const t = Math.min(1, car.animElapsed / car.animDuration);
        yElev = 0.14 + (0.24 - 0.14) * t;
      } else if (car.state === 'entering_holder') {
        const t = Math.min(1, car.animElapsed / car.animDuration);
        yElev = 0.24 + (0.14 - 0.24) * t;
      } else if (car.state === 'undoing') {
        const t = Math.min(1, car.animElapsed / Math.max(0.01, car.animDuration));
        yElev = 0.24 + Math.sin(t * Math.PI) * 2.6;
      } else if (car.state === 'removing') {
        const t = Math.min(1, car.animElapsed / Math.max(0.01, car.animDuration));
        yElev = 0.24 + Math.sin(t * Math.PI) * 4.5 + t * 3.0;
      }

      if (
        (car.state === 'cruising' && !car.isYielding) ||
        (car.state === 'exiting_holder' && car.animDelay <= 0) ||
        car.state === 'entering_holder'
      ) {
        const waddlePhase = timeSec * 10.5 + entry.phaseOffset * 2.0;
        hop = Math.abs(Math.sin(waddlePhase)) * 0.12;
        rollX = Math.sin(waddlePhase) * 0.1;
      }

      entry.group.position.set(car.x, yElev + hop, -car.y);
      entry.group.rotation.set(rollX, car.angle, 0);
      entry.group.scale.setScalar(roadBaseScale * car.scale);
      entry.rig.updateIdle(timeSec + entry.phaseOffset, dt);
    }

    // 清理已离场的 3D 蛋形角色
    for (const [uid, entry] of this.carMeshes.entries()) {
      if (!activeUids.has(uid)) {
        this.carsLayer.remove(entry.group);
        entry.rig.dispose();
        this.carMeshes.delete(uid);
      }
    }

    this.renderer.autoClear = true;
    this.renderer.render(this.scene, this.camera);
  }

  private hashUidOffset(uid: string): number {
    let h = 2166136261;
    for (let i = 0; i < uid.length; i++) {
      h ^= uid.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 100) * 0.063;
  }

  private getOrCreateUnitMesh(
    uid: string,
    colorId: number,
    hidden: boolean,
    isMystery: boolean
  ): UnitMeshEntry {
    const existing = this.carMeshes.get(uid);
    if (
      existing &&
      existing.colorId === colorId &&
      existing.hidden === hidden &&
      existing.isMystery === isMystery
    ) {
      return existing;
    }
    if (existing) {
      this.carsLayer.remove(existing.group);
      existing.rig.dispose();
    }
    const { group, rig } = create3DEggUnit(colorId, hidden, isMystery);
    this.carsLayer.add(group);
    const entry: UnitMeshEntry = {
      group,
      rig,
      colorId,
      hidden,
      isMystery,
      phaseOffset: this.hashUidOffset(uid),
    };
    this.carMeshes.set(uid, entry);
    return entry;
  }

  /**
   * 微信小游戏环境下，将离屏 2D UI 画布作为正交纹理叠层绘制到 WebGL 主画布之上
   */
  compositeUiOverlay(uiCanvas: HTMLCanvasElement, viewport: ViewportMetrics): void {
    if (!this.isWeChat) return;
    if (!this.overlayScene || !this.overlayCamera || !this.overlayTexture || !this.overlayMat) {
      this.overlayScene = new THREE.Scene();
      this.overlayCamera = new THREE.OrthographicCamera(
        0,
        viewport.width,
        viewport.height,
        0,
        -1,
        1
      );
      this.overlayTexture = new THREE.CanvasTexture(uiCanvas);
      this.overlayTexture.colorSpace = THREE.SRGBColorSpace;
      this.overlayTexture.minFilter = THREE.LinearFilter;
      this.overlayTexture.magFilter = THREE.LinearFilter;
      this.overlayMat = new THREE.MeshBasicMaterial({
        map: this.overlayTexture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.overlayMat);
      quad.name = 'ui_quad';
      this.overlayScene.add(quad);
    }

    const quad = this.overlayScene.getObjectByName('ui_quad') as THREE.Mesh | undefined;
    if (quad) {
      quad.scale.set(viewport.width, viewport.height, 1);
      quad.position.set(viewport.width / 2, viewport.height / 2, 0);
    }
    this.overlayCamera.right = viewport.width;
    this.overlayCamera.top = viewport.height;
    this.overlayCamera.bottom = 0;
    this.overlayCamera.updateProjectionMatrix();
    this.overlayTexture.needsUpdate = true;

    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    this.renderer.render(this.overlayScene, this.overlayCamera);
    this.renderer.autoClear = prevAutoClear;
  }

  dispose(): void {
    this.clearUnitMeshes();
    this.capacityBoard?.dispose();
    this.capacityBoard = null;
    this.clearGroup(this.staticLayer);
    this.clearGroup(this.holdersLayer);
    this.clearGroup(this.carsLayer);
    this.overlayTexture?.dispose();
    this.renderer.dispose();
  }
}
