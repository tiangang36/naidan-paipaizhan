import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  getAllEggPresets,
  getEggPresetByKey,
  type EggPreset,
} from '../render/three/eggCatalog';
import { createEggCharacter, type EggCharacterRig } from '../render/three/eggModel';

type ViewPreset = 'front' | 'threeQuarter' | 'side' | 'top' | 'back';
type PreviewMode = 'single' | 'gallery';

interface PreviewApi {
  setView(view: ViewPreset): void;
  setWireframe(enabled: boolean): void;
  setColor(hex: string): void;
  setAutoRotate(enabled: boolean): void;
  setIdleAnim(enabled: boolean): void;
  setEgg(key: string): void;
  setGalleryMode(enabled: boolean): void;
}

declare global {
  interface Window {
    __EGG_PREVIEW__?: PreviewApi;
  }
}

const SINGLE_VIEW_POSITIONS: Record<ViewPreset, [number, number, number]> = {
  front: [0, 1.24, 6.8],
  threeQuarter: [3.75, 1.92, 5.45],
  side: [6.75, 1.24, 0.05],
  top: [0, 6.8, 1.55],
  back: [0, 1.24, -6.8],
};

const GALLERY_VIEW_POSITIONS: Record<ViewPreset, [number, number, number]> = {
  front: [0, 7.4, 19.5],
  threeQuarter: [11.8, 9.6, 17.2],
  side: [20.5, 6.2, 0.2],
  top: [0, 21.5, 4.2],
  back: [0, 7.4, -19.5],
};

const DARK_SWATCH_KEYS = new Set(['1', '2', '7', '9', '10', '13', '15', '17', 'hidden']);

function initEggPreview(): void {
  const canvas = document.getElementById('egg-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = false;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#FAF5ED');

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.15;

  const camera = new THREE.PerspectiveCamera(
    26,
    window.innerWidth / Math.max(1, window.innerHeight),
    0.1,
    120
  );
  camera.position.set(...SINGLE_VIEW_POSITIONS.front);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 1.15, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 2.6;
  controls.maxDistance = 36.0;
  controls.maxPolarAngle = Math.PI * 0.56;
  controls.autoRotate = false;
  controls.autoRotateSpeed = 1.5;
  controls.update();

  // 三点棚拍柔光（兼顾正面五官与四周柔和轮廓亮边）
  const ambientLight = new THREE.AmbientLight('#FFF8EC', 0.78);
  scene.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight('#FFFDF4', '#D8C7B0', 0.64);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#FFF8EA', 0.7);
  keyLight.position.set(0.0, 4.2, 5.4);
  scene.add(keyLight);

  const leftRimLight = new THREE.DirectionalLight('#FFF5D6', 0.34);
  leftRimLight.position.set(-5.0, 2.0, -1.2);
  scene.add(leftRimLight);

  const rightRimLight = new THREE.DirectionalLight('#FFF5D6', 0.34);
  rightRimLight.position.set(5.0, 2.0, -1.2);
  scene.add(rightRimLight);

  const stageGroup = new THREE.Group();
  scene.add(stageGroup);

  const allPresets = getAllEggPresets();
  let mode: PreviewMode = 'single';
  let currentPreset: EggPreset = getEggPresetByKey('8');
  let currentView: ViewPreset = 'front';
  let idleEnabled = true;
  let wireframeEnabled = false;

  interface StageRigEntry {
    preset: EggPreset;
    rig: EggCharacterRig;
    phaseOffset: number;
  }
  let activeRigs: StageRigEntry[] = [];
  const raycaster = new THREE.Raycaster();

  const titleEl = document.getElementById('egg-title');
  const subtitleEl = document.getElementById('egg-subtitle');

  const updateHudText = () => {
    if (!titleEl || !subtitleEl) return;
    if (mode === 'gallery') {
      titleEl.textContent = '🥚 蛋形角色全家福（共 17 款）';
      subtitleEl.textContent = '16 游戏颜色 + 1 神秘盲盒 · 点击任意蛋仔进入单只精览';
    } else {
      const idTag = currentPreset.colorId !== null ? `#${currentPreset.colorId}` : '盲盒';
      titleEl.textContent = `🥚 ${idTag} ${currentPreset.name}`;
      subtitleEl.textContent = `左键拖拽旋转 · 滚轮缩放 · 右键平移（共 ${allPresets.length} 款可切换）`;
    }
  };

  const clearStage = () => {
    for (const entry of activeRigs) {
      stageGroup.remove(entry.rig.group);
      entry.rig.dispose();
    }
    activeRigs = [];
  };

  const buildSingleStage = (preset: EggPreset) => {
    clearStage();
    const rig = createEggCharacter({
      preset,
      radialSegments: 96,
      heightSegments: 72,
      eyeTextureSize: 512,
      includeContactShadow: true,
      useSharedResources: true,
    });
    rig.setWireframe(wireframeEnabled);
    rig.group.userData = { eggKey: preset.key };
    stageGroup.add(rig.group);
    activeRigs = [{ preset, rig, phaseOffset: 0 }];
  };

  const buildGalleryStage = () => {
    clearStage();
    const cols = 6;
    const xGap = 2.75;
    const zGap = 2.85;
    const totalRows = Math.ceil(allPresets.length / cols);

    allPresets.forEach((preset, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const itemsInRow = row === totalRows - 1 ? allPresets.length - row * cols : cols;
      const x = (col - (itemsInRow - 1) / 2) * xGap;
      const z = (row - (totalRows - 1) / 2) * zGap;

      const rig = createEggCharacter({
        preset,
        radialSegments: 44,
        heightSegments: 34,
        eyeTextureSize: 256,
        includeContactShadow: true,
        useSharedResources: true,
      });
      rig.setWireframe(wireframeEnabled);
      rig.group.position.set(x, 0, z);
      rig.group.traverse((obj) => {
        obj.userData = { eggKey: preset.key };
      });
      stageGroup.add(rig.group);
      activeRigs.push({
        preset,
        rig,
        phaseOffset: idx * 0.43,
      });
    });
  };

  const syncUiSelection = () => {
    document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === currentView);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-egg-key]').forEach((btn) => {
      btn.classList.toggle(
        'active',
        mode === 'single' && btn.dataset.eggKey === currentPreset.key
      );
    });
  };

  const setView = (view: ViewPreset) => {
    currentView = view;
    const table = mode === 'gallery' ? GALLERY_VIEW_POSITIONS : SINGLE_VIEW_POSITIONS;
    const pos = table[view] ?? table.front;
    camera.position.set(pos[0], pos[1], pos[2]);
    controls.target.set(0, mode === 'gallery' ? 1.05 : 1.15, 0);
    controls.update();
    syncUiSelection();
  };

  const setWireframe = (enabled: boolean) => {
    wireframeEnabled = enabled;
    for (const entry of activeRigs) {
      entry.rig.setWireframe(enabled);
    }
    const toggle = document.getElementById('chk-wireframe') as HTMLInputElement | null;
    if (toggle) toggle.checked = enabled;
  };

  const setEgg = (key: string) => {
    currentPreset = getEggPresetByKey(key);
    if (mode !== 'single') {
      mode = 'single';
      buildSingleStage(currentPreset);
      setView(currentView);
    } else {
      buildSingleStage(currentPreset);
    }
    updateHudText();
    syncUiSelection();
  };

  const setColor = (hex: string) => {
    const matched = allPresets.find(
      (p) => p.bodyColor.toLowerCase() === hex.toLowerCase()
    );
    if (matched) {
      setEgg(matched.key);
      return;
    }
    if (mode === 'single' && activeRigs[0]) {
      activeRigs[0].rig.setBodyColor(hex);
    }
  };

  const setGalleryMode = (enabled: boolean) => {
    const nextMode: PreviewMode = enabled ? 'gallery' : 'single';
    if (mode === nextMode) return;
    mode = nextMode;
    if (mode === 'gallery') {
      buildGalleryStage();
      setView(currentView === 'side' ? 'threeQuarter' : currentView);
    } else {
      buildSingleStage(currentPreset);
      setView(currentView);
    }
    updateHudText();
    syncUiSelection();
  };

  const setAutoRotate = (enabled: boolean) => {
    controls.autoRotate = enabled;
    const toggle = document.getElementById('chk-rotate') as HTMLInputElement | null;
    if (toggle) toggle.checked = enabled;
  };

  const setIdleAnim = (enabled: boolean) => {
    idleEnabled = enabled;
    if (!enabled) {
      for (const entry of activeRigs) {
        entry.rig.updateIdle(0, 0);
      }
    }
    const toggle = document.getElementById('chk-idle') as HTMLInputElement | null;
    if (toggle) toggle.checked = enabled;
  };

  // 动态渲染 17 款蛋色切换按钮
  const swatchContainer = document.getElementById('egg-swatches');
  if (swatchContainer) {
    swatchContainer.innerHTML = '';
    for (const preset of allPresets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `swatch-btn${DARK_SWATCH_KEYS.has(preset.key) ? ' dark-text' : ''}`;
      btn.dataset.eggKey = preset.key;
      if (preset.hidden) {
        btn.style.background = '#191C24';
        btn.style.color = '#FFD93B';
      } else {
        btn.style.background = preset.bodyColor;
      }
      btn.title = preset.colorId !== null ? `#${preset.colorId} ${preset.name}` : preset.name;
      btn.textContent = preset.colorId !== null ? String(preset.colorId) : '?';
      btn.addEventListener('click', () => setEgg(preset.key));
      swatchContainer.appendChild(btn);
    }
  }

  window.__EGG_PREVIEW__ = {
    setView,
    setWireframe,
    setColor,
    setAutoRotate,
    setIdleAnim,
    setEgg,
    setGalleryMode,
  };

  document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setGalleryMode(btn.dataset.mode === 'gallery');
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.dataset.view as ViewPreset | undefined;
      if (v) setView(v);
    });
  });

  const chkIdle = document.getElementById('chk-idle') as HTMLInputElement | null;
  chkIdle?.addEventListener('change', () => setIdleAnim(chkIdle.checked));

  const chkRotate = document.getElementById('chk-rotate') as HTMLInputElement | null;
  chkRotate?.addEventListener('change', () => setAutoRotate(chkRotate.checked));

  const chkWire = document.getElementById('chk-wireframe') as HTMLInputElement | null;
  chkWire?.addEventListener('change', () => setWireframe(chkWire.checked));

  // 全家福模式下点击任意蛋仔直接切换到单只精览
  let pointerDownX = 0;
  let pointerDownY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (mode !== 'gallery') return;
    if (Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) > 6) return;
    const rect = canvas.getBoundingClientRect();
    const ndcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const hits = raycaster.intersectObjects(stageGroup.children, true);
    for (const hit of hits) {
      const key = hit.object.userData?.eggKey as string | undefined;
      if (key) {
        setEgg(key);
        break;
      }
    }
  });

  buildSingleStage(currentPreset);
  setView('front');
  updateHudText();
  syncUiSelection();

  const onResize = () => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
  };
  window.addEventListener('resize', onResize);

  let lastTime = performance.now();
  let animElapsed = 0;

  const animate = (now: number) => {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (idleEnabled) {
      animElapsed += dt;
      for (const entry of activeRigs) {
        entry.rig.updateIdle(animElapsed + entry.phaseOffset, dt);
      }
    }
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  };

  requestAnimationFrame(animate);

  window.addEventListener('beforeunload', () => {
    window.removeEventListener('resize', onResize);
    controls.dispose();
    clearStage();
    envTex.dispose();
    pmrem.dispose();
    renderer.dispose();
  });
}

initEggPreview();
