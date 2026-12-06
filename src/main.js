import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

// ============================================================================
// Constants & Item Catalog (matching mtroom.glb & Cozy Illustrated UI)
// ============================================================================
const ROOM_BOUNDS = {
  minX: -2.456,
  maxX: 2.456,
  minZ: -1.0,
  maxZ: 3.061,
  floorY: -0.945,
  stairMinZ: 0.05,
  stairMaxZ: 1.68,
  stairMaxX: 2.83,
};

const ITEM_CATALOG = [
  {
    id: 'cup',
    num: 1,
    label: 'cup',
    korName: '컵',
    iconSrc: '/icons/cup.png',
    sourceNodes: ['cup'],
    walkable: false,
    canSitOnSurface: true,
    providesSurface: false,
    solidCollision: false,
    contactShadowOpacity: 0.16,
  },
  {
    id: 'ramp',
    num: 2,
    label: 'ramp',
    korName: '램프',
    iconSrc: '/icons/ramp.png',
    sourceNodes: ['ramp'],
    walkable: false,
    canSitOnSurface: false,
    providesSurface: false,
    solidCollision: true,
    hasLampLight: true,
    contactShadowOpacity: 0.22,
  },
  {
    id: 'sofa',
    num: 3,
    label: 'sofa',
    korName: '소파',
    iconSrc: '/icons/sofa.png',
    sourceNodes: ['Plane', 'sofa'],
    walkable: false,
    canSitOnSurface: false,
    providesSurface: false,
    solidCollision: true,
    contactShadowOpacity: 0.26,
  },
  {
    id: 'storage',
    num: 4,
    label: 'storage',
    korName: '수납장',
    iconSrc: '/icons/storage.png',
    sourceNodes: ['Storage', 'Storage2'],
    walkable: false,
    canSitOnSurface: false,
    providesSurface: true,
    solidCollision: true,
    contactShadowOpacity: 0.24,
  },
  {
    id: 'rug',
    num: 5,
    label: 'rug',
    korName: '러그',
    iconSrc: '/icons/rug.png',
    sourceNodes: ['rug'],
    walkable: true,
    canSitOnSurface: false,
    providesSurface: false,
    solidCollision: false,
    contactShadowOpacity: 0,
  },
  {
    id: 'table',
    num: 6,
    label: 'table',
    korName: '테이블',
    iconSrc: '/icons/table.png',
    sourceNodes: ['table'],
    walkable: false,
    canSitOnSurface: false,
    providesSurface: true,
    solidCollision: true,
    contactShadowOpacity: 0.28,
  },
];

const FURNITURE_NODE_NAMES = new Set();
for (const item of ITEM_CATALOG) {
  for (const raw of item.sourceNodes) {
    FURNITURE_NODE_NAMES.add(raw);
    FURNITURE_NODE_NAMES.add(THREE.PropertyBinding.sanitizeNodeName(raw));
  }
}

// ============================================================================
// Soft Radial Contact Shadow Texture (Cycles-like soft ambient floor grounding)
// ============================================================================
function createSoftShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(58, 38, 18, 1.0)');
  grad.addColorStop(0.45, 'rgba(58, 38, 18, 0.52)');
  grad.addColorStop(0.78, 'rgba(58, 38, 18, 0.14)');
  grad.addColorStop(1, 'rgba(58, 38, 18, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const softShadowTexture = createSoftShadowTexture();

// ============================================================================
// Scene, Camera, WebGLRenderer + Real-Time Noise-Free GTAO Post-Processing
// ============================================================================
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
const BLACK_BG = new THREE.Color(0x000000);
const WHITE_BG = new THREE.Color(0xffffff);
scene.background = BLACK_BG;

const pixelRatio = Math.min(window.devicePixelRatio, 2);
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.04;
container.appendChild(renderer.domElement);

const DEFAULT_CAM_POS = new THREE.Vector3(5.85, 4.75, 6.55);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0.0, -0.18, 0.88);

const camera = new THREE.PerspectiveCamera(37, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.copy(DEFAULT_CAM_POS);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(DEFAULT_CAM_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 2.8;
controls.maxDistance = 16;
controls.maxPolarAngle = Math.PI * 0.485;
controls.mouseButtons = {
  LEFT: THREE.MOUSE.ROTATE,
  MIDDLE: THREE.MOUSE.DOLLY,
  RIGHT: THREE.MOUSE.PAN,
};
controls.update();

// Multisampled HDR RenderTarget + EffectComposer (RenderPass -> GTAOPass -> OutputPass)
const renderTarget = new THREE.WebGLRenderTarget(
  window.innerWidth * pixelRatio,
  window.innerHeight * pixelRatio,
  {
    type: THREE.HalfFloatType,
    samples: 4,
  }
);

const composer = new EffectComposer(renderer, renderTarget);
composer.setPixelRatio(pixelRatio);
composer.setSize(window.innerWidth, window.innerHeight);

const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

const gtaoPass = new GTAOPass(scene, camera, window.innerWidth, window.innerHeight);
gtaoPass.output = GTAOPass.OUTPUT.Default;
gtaoPass.blendIntensity = 0.85;
gtaoPass.updateGtaoMaterial({
  radius: 0.42,
  distanceExponent: 1.4,
  thickness: 0.8,
  scale: 1.0,
  samples: 16,
  distanceFallOff: 1.0,
});
gtaoPass.updatePdMaterial({
  lumaPhi: 10,
  depthPhi: 2,
  normalPhi: 3,
  radius: 4,
  radiusExponent: 1,
  rings: 2,
  samples: 16,
});
composer.addPass(gtaoPass);

const outputPass = new OutputPass();
composer.addPass(outputPass);
composer.setSize(window.innerWidth, window.innerHeight);

let softGiEnabled = false;
gtaoPass.enabled = false;

// ============================================================================
// Soft Multi-Bounce Studio Lighting (Instant 60fps Cycles-like Pastel Illumination)
// ============================================================================
const hemiLight = new THREE.HemisphereLight(0xffffff, 0xf3e5d0, 0.45);
hemiLight.position.set(0, 10, 0);
scene.add(hemiLight);

// Warm main sunlight with wide soft shadow penumbra
const dirLight = new THREE.DirectionalLight(0xfffaf0, 1.05);
dirLight.position.set(3.6, 7.6, 4.2);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(2048, 2048);
dirLight.shadow.camera.near = 1;
dirLight.shadow.camera.far = 22;
dirLight.shadow.camera.left = -5.2;
dirLight.shadow.camera.right = 5.2;
dirLight.shadow.camera.top = 5.2;
dirLight.shadow.camera.bottom = -5.2;
dirLight.shadow.bias = -0.0004;
dirLight.shadow.normalBias = 0.022;
dirLight.shadow.radius = 4.5;
scene.add(dirLight);

// Subtle cool window fill light + warm floor bounce light (simulating Cycles 2nd bounce GI)
const windowFillLight = new THREE.DirectionalLight(0xeef6ff, 0.35);
windowFillLight.position.set(1.5, 2.5, -5.0);
scene.add(windowFillLight);

const floorBounceLight = new THREE.DirectionalLight(0xffe9c8, 0.22);
floorBounceLight.position.set(-2.0, -4.0, 2.0);
scene.add(floorBounceLight);

// Standalone off-scene floor plane for placement raycasting
const placementPlaneMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(30, 30),
  new THREE.MeshBasicMaterial()
);
placementPlaneMesh.rotation.x = -Math.PI / 2;
placementPlaneMesh.position.y = ROOM_BOUNDS.floorY;
placementPlaneMesh.updateMatrixWorld(true);

// ============================================================================
// HDRI Environment Manager (Pre-filtered PMREM for 100% Noise-Free Glossy Reflections)
// ============================================================================
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();

const rgbeLoader = new RGBELoader();
const exrLoader = new EXRLoader();
const hdriCache = new Map(); // url -> { equirect: Texture, envMap: Texture }
let currentHdriEntry = null;

const BG_MODES = [
  { key: 'black', label: '배경: 블랙' },
  { key: 'blur', label: '배경: HDRI 블러' },
  { key: 'sharp', label: '배경: HDRI 선명' },
  { key: 'white', label: '배경: 화이트' },
];
let bgModeIndex = 0;

function applyHdriEntry(entry) {
  if (!entry) return;
  currentHdriEntry = entry;
  scene.environment = entry.envMap;
  updateHdriBackgroundAndIntensity();
}

function updateHdriBackgroundAndIntensity() {
  const intensity = parseFloat(document.getElementById('hdri-intensity')?.value || '0.95');
  scene.environmentIntensity = intensity;

  const mode = BG_MODES[bgModeIndex].key;
  if (!currentHdriEntry || mode === 'black') {
    scene.background = BLACK_BG;
    scene.backgroundBlurriness = 0;
    scene.backgroundIntensity = 1;
  } else if (mode === 'white') {
    scene.background = WHITE_BG;
    scene.backgroundBlurriness = 0;
    scene.backgroundIntensity = 1;
  } else if (mode === 'blur') {
    scene.background = currentHdriEntry.equirect;
    scene.backgroundBlurriness = 0.18;
    scene.backgroundIntensity = intensity;
  } else {
    scene.background = currentHdriEntry.equirect;
    scene.backgroundBlurriness = 0;
    scene.backgroundIntensity = intensity;
  }
}

async function loadHdriFromUrl(url) {
  if (hdriCache.has(url)) {
    applyHdriEntry(hdriCache.get(url));
    return;
  }
  const isExr = url.toLowerCase().endsWith('.exr');
  const loader = isExr ? exrLoader : rgbeLoader;
  const equirect = await loader.loadAsync(url);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  const envMap = pmremGenerator.fromEquirectangular(equirect).texture;
  const entry = { equirect, envMap };
  hdriCache.set(url, entry);
  applyHdriEntry(entry);
}

async function loadCustomHdriFile(file) {
  if (!file) return;
  const ext = file.name.toLowerCase();
  if (!ext.endsWith('.hdr') && !ext.endsWith('.exr')) {
    alert('.hdr 또는 .exr 형식의 HDRI 파일을 선택해 주세요.');
    return;
  }
  const blobUrl = URL.createObjectURL(file);
  try {
    const loader = ext.endsWith('.exr') ? exrLoader : rgbeLoader;
    const equirect = await loader.loadAsync(blobUrl);
    equirect.mapping = THREE.EquirectangularReflectionMapping;
    const envMap = pmremGenerator.fromEquirectangular(equirect).texture;
    const entry = { equirect, envMap };
    hdriCache.set('__custom__', entry);
    applyHdriEntry(entry);

    const selectEl = document.getElementById('hdri-select');
    let customOpt = selectEl.querySelector('option[data-custom="true"]');
    if (!customOpt) {
      customOpt = document.createElement('option');
      customOpt.dataset.custom = 'true';
      selectEl.appendChild(customOpt);
    }
    customOpt.value = '__custom__';
    customOpt.textContent = `사용자: ${file.name}`;
    selectEl.value = '__custom__';
  } catch (err) {
    console.error('Failed to load custom HDRI:', err);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

// ============================================================================
// State
// ============================================================================
const templates = new Map();
const placedItems = [];
let nextInstanceId = 1;

let pendingDockItemId = null;
let activePlaceItemId = null;
let movingInstance = null;
let ghostGroup = null;
let ghostRotationY = 0;
let ghostValid = false;

let selectedInstance = null;
let selectionRing = null;

const CHARACTER_SCALE = 0.52;
const CHARACTER_RADIUS = 0.24;
let characterRoot = null;
let characterVisual = null;
let walkPhase = 0;
let followCamera = false;

const keysPressed = new Set();
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };
let pointerInsideCanvas = false;

// ============================================================================
// UI Elements
// ============================================================================
const loadingOverlay = document.getElementById('loading-overlay');
const loadingText = document.getElementById('loading-text');
const itemListEl = document.getElementById('item-list');
const btnConfirmPlace = document.getElementById('btn-confirm-place');
const modeBanner = document.getElementById('mode-banner');
const modeBannerText = document.getElementById('mode-banner-text');
const selectionActions = document.getElementById('selection-actions');
const placingActions = document.getElementById('placing-actions');

const btnOpenSettings = document.getElementById('btn-open-settings');
const settingsDrawer = document.getElementById('settings-drawer');
const btnToggleAo = document.getElementById('btn-toggle-ao');
const btnPresetLayout = document.getElementById('btn-preset-layout');
const btnClearAll = document.getElementById('btn-clear-all');
const btnFollowCam = document.getElementById('btn-follow-cam');
const btnResetCam = document.getElementById('btn-reset-cam');

const hdriSelect = document.getElementById('hdri-select');
const btnHdriBg = document.getElementById('btn-hdri-bg');
const hdriIntensityInput = document.getElementById('hdri-intensity');
const aoIntensityInput = document.getElementById('ao-intensity');
const hdriFileInput = document.getElementById('hdri-file-input');

// ============================================================================
// Initialization & Scene Setup
// ============================================================================
const gltfLoader = new GLTFLoader();

function findGltfNode(root, rawName) {
  const sanitized = THREE.PropertyBinding.sanitizeNodeName(rawName);
  // Match top-level scene children first so node names never collide with internal mesh names
  for (const child of root.children) {
    if (child.name === rawName || child.name === sanitized || child.userData?.name === rawName) {
      return child;
    }
  }
  let match = null;
  root.traverse((obj) => {
    if (match) return;
    if (obj.name === rawName || obj.name === sanitized || obj.userData?.name === rawName) {
      match = obj;
    }
  });
  return match;
}

function prepareMeshShadows(root, cast = true, receive = true) {
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = cast;
      obj.receiveShadow = receive;
      if (obj.material) {
        obj.material = obj.material.clone();
      }
    }
  });
}

async function initWorld() {
  try {
    const [roomGltf, charGltf] = await Promise.all([
      gltfLoader.loadAsync('/mtroom.glb'),
      gltfLoader.loadAsync('/test_figure.glb'),
      loadHdriFromUrl('/hdri/studio.hdr'),
    ]);

    setupRoomAndTemplates(roomGltf.scene);
    setupCharacter(charGltf.scene);
    setupSelectionHelper();
    buildInventoryUI();

    // Start with all 6 furniture items built & placed!
    applyPresetLayout(false);

    loadingOverlay.classList.add('fade-out');
    setTimeout(() => loadingOverlay.remove(), 400);
  } catch (err) {
    console.error('Failed to initialize world:', err);
    loadingText.textContent = '초기화 실패: ' + err.message;
  }
}

function setupRoomAndTemplates(gltfScene) {
  gltfScene.updateMatrixWorld(true);

  for (const child of gltfScene.children) {
    if (FURNITURE_NODE_NAMES.has(child.name)) continue;

    const roomPart = child.clone(true);
    roomPart.matrixAutoUpdate = false;
    roomPart.matrix.copy(child.matrixWorld);
    roomPart.matrix.decompose(roomPart.position, roomPart.quaternion, roomPart.scale);
    roomPart.matrixAutoUpdate = true;

    const isSecondaryShell = child.name.toLowerCase().includes('room');
    const isWindowBackdrop = child.name === 'Plane001' || child.name === 'Plane.001';

    if (isWindowBackdrop) {
      // Keep window scenery neatly tucked inside the outer back wall (-1.31) facing into the room (+Z)
      roomPart.position.z = -1.29;
    }

    roomPart.traverse((mesh) => {
      if (mesh.isMesh) {
        if (isWindowBackdrop) {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          const mapTex = mesh.material?.map || null;
          if (mapTex) {
            mapTex.colorSpace = THREE.SRGBColorSpace;
          }
          // Bright unlit outdoor daylight view through the window (visible from inside room, hidden from behind wall)
          mesh.material = new THREE.MeshBasicMaterial({
            map: mapTex,
            color: 0xffffff,
            side: THREE.FrontSide,
            toneMapped: false,
          });
        } else {
          mesh.castShadow = !isSecondaryShell;
          // Floor normals are now fixed in mtroom.glb, so the floor can receive shadows again
          mesh.receiveShadow = true;
          if (mesh.material) {
            mesh.material = mesh.material.clone();
            if (isSecondaryShell) {
              mesh.material.color.setHex(0xd4dcdf);
              mesh.material.roughness = 0.65;
              mesh.material.polygonOffset = true;
              mesh.material.polygonOffsetFactor = 2;
              mesh.material.polygonOffsetUnits = 2;
            }
          }
        }
      }
    });

    scene.add(roomPart);
  }

  for (const meta of ITEM_CATALOG) {
    const rawHolder = new THREE.Group();
    for (const nodeName of meta.sourceNodes) {
      const srcNode = findGltfNode(gltfScene, nodeName);
      if (!srcNode) {
        console.warn(`Node "${nodeName}" not found in mtroom.glb`);
        continue;
      }
      const cloned = srcNode.clone(true);
      cloned.matrixAutoUpdate = false;
      cloned.matrix.copy(srcNode.matrixWorld);
      cloned.matrix.decompose(cloned.position, cloned.quaternion, cloned.scale);
      cloned.matrixAutoUpdate = true;
      rawHolder.add(cloned);
    }

    rawHolder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rawHolder);
    const centerX = (box.min.x + box.max.x) * 0.5;
    const bottomY = box.min.y;
    const centerZ = (box.min.z + box.max.z) * 0.5;

    const templateGroup = new THREE.Group();
    while (rawHolder.children.length > 0) {
      const child = rawHolder.children[0];
      child.position.x -= centerX;
      child.position.y -= bottomY;
      child.position.z -= centerZ;
      templateGroup.add(child);
    }

    templateGroup.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        obj.material = obj.material.clone();
        if (obj.material.emissiveIntensity && obj.material.emissiveIntensity > 8) {
          obj.material.emissiveIntensity = 4.0;
        }
      }
    });

    prepareMeshShadows(templateGroup, !meta.walkable, true);

    const width = box.max.x - box.min.x;
    const height = box.max.y - box.min.y;
    const depth = box.max.z - box.min.z;

    // Contact shadow decals disabled (they showed up as square tile artifacts on the floor)
    if (false && meta.contactShadowOpacity > 0) {
      const shadowGeo = new THREE.PlaneGeometry(width * 1.28, depth * 1.28);
      shadowGeo.rotateX(-Math.PI / 2);
      const shadowMat = new THREE.MeshBasicMaterial({
        map: softShadowTexture,
        transparent: true,
        opacity: meta.contactShadowOpacity,
        depthWrite: false,
      });
      const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
      contactShadow.position.y = 0.006;
      contactShadow.userData.isContactShadow = true;
      templateGroup.add(contactShadow);
    }

    templates.set(meta.id, {
      meta,
      group: templateGroup,
      halfW: width * 0.5,
      halfD: depth * 0.5,
      height,
      defaultPos: new THREE.Vector3(centerX, bottomY, centerZ),
    });
  }
}

function setupCharacter(charScene) {
  charScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(charScene);
  const centerX = (box.min.x + box.max.x) * 0.5;
  const bottomY = box.min.y;
  const centerZ = (box.min.z + box.max.z) * 0.5;

  characterRoot = new THREE.Group();
  characterVisual = new THREE.Group();

  const figureClone = charScene.clone(true);
  figureClone.position.set(-centerX * CHARACTER_SCALE, -bottomY * CHARACTER_SCALE, -centerZ * CHARACTER_SCALE);
  figureClone.scale.multiplyScalar(CHARACTER_SCALE);

  figureClone.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.material = new THREE.MeshStandardMaterial({
        color: 0xeaf0f6,
        roughness: 0.45,
        metalness: 0.05,
      });
    }
  });

  characterVisual.add(figureClone);

  const visorGeo = new THREE.BoxGeometry(0.24, 0.085, 0.05);
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x2ea8b8,
    roughness: 0.3,
    metalness: 0.1,
  });
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, (box.max.y - bottomY) * CHARACTER_SCALE * 0.82, 0.248);
  visor.castShadow = true;
  characterVisual.add(visor);

  characterRoot.add(characterVisual);

  // Soft natural contact shadow right under character's feet
  const charShadowGeo = new THREE.PlaneGeometry(0.72, 0.72);
  charShadowGeo.rotateX(-Math.PI / 2);
  const charShadowMat = new THREE.MeshBasicMaterial({
    map: softShadowTexture,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  // Character contact shadow decal removed (square tile artifact under feet)
  charShadowGeo.dispose();
  charShadowMat.dispose();

  characterRoot.position.set(1.55, ROOM_BOUNDS.floorY, 2.0);
  characterRoot.rotation.y = Math.PI * 0.85;
  scene.add(characterRoot);
}

function setupSelectionHelper() {
  const geo = new THREE.RingGeometry(0.45, 0.52, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xf2b728,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  selectionRing = new THREE.Mesh(geo, mat);
  selectionRing.visible = false;
  scene.add(selectionRing);
}

// ============================================================================
// Furniture Spawning, Ghost Preview, Selection, & Removal
// ============================================================================
function cloneTemplateMesh(itemId) {
  const tpl = templates.get(itemId);
  const instanceGroup = tpl.group.clone(true);
  instanceGroup.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      obj.material = obj.material.clone();
    }
  });

  if (tpl.meta.hasLampLight) {
    const bulbLight = new THREE.PointLight(0xffb076, 0.85, 3.8, 1.6);
    bulbLight.position.set(0, tpl.height * 0.78, 0);
    instanceGroup.add(bulbLight);
  }
  return instanceGroup;
}

function placeFurniture(itemId, position, rotationY = 0, supportInstanceId = null, animatePop = true) {
  const tpl = templates.get(itemId);
  if (!tpl) return null;

  const group = cloneTemplateMesh(itemId);
  group.position.copy(position);
  group.rotation.y = rotationY;

  if (animatePop) {
    group.scale.set(0.01, 0.01, 0.01);
  } else {
    group.scale.set(1, 1, 1);
  }
  scene.add(group);

  const record = {
    instanceId: nextInstanceId++,
    itemId,
    meta: tpl.meta,
    tpl,
    group,
    rotationY,
    supportInstanceId,
    spawnAnim: animatePop ? 0 : 1,
  };

  group.userData.placedRecord = record;
  group.traverse((obj) => {
    if (!obj.userData.isContactShadow) {
      obj.userData.placedRecord = record;
    }
  });

  placedItems.push(record);
  nudgeCharacterOutOfObstacles();
  return record;
}

function removeFurniture(record) {
  if (!record) return;
  const idx = placedItems.indexOf(record);
  if (idx === -1) return;

  if (selectedInstance === record) {
    selectInstance(null);
  }

  for (const other of placedItems) {
    if (other.supportInstanceId === record.instanceId) {
      other.supportInstanceId = null;
      other.group.position.y = getFloorHeightAt(other.group.position.x, other.group.position.z);
    }
  }

  scene.remove(record.group);
  record.group.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      obj.material.dispose();
    }
  });

  placedItems.splice(idx, 1);
}

function clearAllFurniture() {
  cancelPlacementMode();
  selectPendingDockItem(null);
  selectInstance(null);
  while (placedItems.length > 0) {
    removeFurniture(placedItems[placedItems.length - 1]);
  }
}

function applyPresetLayout(animatePop = true) {
  clearAllFurniture();

  const order = ['rug', 'ramp', 'sofa', 'storage', 'table', 'cup'];
  let tableRec = null;

  for (const id of order) {
    const tpl = templates.get(id);
    if (!tpl) continue;
    const pos = tpl.defaultPos.clone();
    const supportId = id === 'cup' && tableRec ? tableRec.instanceId : null;
    const rec = placeFurniture(id, pos, 0, supportId, animatePop);
    if (id === 'table') tableRec = rec;
  }
}

function placeAtDefaultSpot(itemId) {
  const tpl = templates.get(itemId);
  if (!tpl) return;
  const pos = tpl.defaultPos.clone();
  let supportId = null;
  if (itemId === 'cup') {
    const tableRec = placedItems.find((r) => r.itemId === 'table');
    if (tableRec) {
      pos.set(
        tableRec.group.position.x + 0.35,
        tableRec.group.position.y + tableRec.tpl.height,
        tableRec.group.position.z + 0.05
      );
      supportId = tableRec.instanceId;
    } else {
      pos.y = ROOM_BOUNDS.floorY;
    }
  }
  const rec = placeFurniture(itemId, pos, 0, supportId, true);
  cancelPlacementMode();
  selectPendingDockItem(null);
  if (rec) selectInstance(rec);
}

// ============================================================================
// Dock Selection (Image 4) -> '배치하기' Oval Button -> 3D Ghost Placement
// ============================================================================
function selectPendingDockItem(itemId) {
  if (activePlaceItemId) {
    cancelPlacementMode();
  }
  if (itemId) {
    selectInstance(null);
  }
  pendingDockItemId = itemId;
  updateUIState();
}

function startPlacementMode(itemId, relocateRecord = null) {
  cancelPlacementMode();
  selectInstance(null);

  const tpl = templates.get(itemId);
  if (!tpl) return;

  pendingDockItemId = null;
  activePlaceItemId = itemId;
  movingInstance = relocateRecord;
  ghostRotationY = relocateRecord ? relocateRecord.rotationY : 0;

  if (relocateRecord) {
    relocateRecord.group.visible = false;
  }

  ghostGroup = tpl.group.clone(true);
  ghostGroup.traverse((obj) => {
    if (obj.userData.isContactShadow) {
      obj.visible = false;
    } else if (obj.isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.material = new THREE.MeshStandardMaterial({
        color: 0xffd769,
        emissive: 0x78560c,
        transparent: true,
        opacity: 0.68,
        roughness: 0.35,
      });
    }
  });
  ghostGroup.rotation.y = ghostRotationY;
  ghostGroup.visible = false;
  scene.add(ghostGroup);

  updateUIState();
}

function cancelPlacementMode() {
  if (movingInstance) {
    movingInstance.group.visible = true;
    movingInstance = null;
  }
  if (ghostGroup) {
    scene.remove(ghostGroup);
    ghostGroup.traverse((obj) => {
      if (obj.isMesh && obj.material) obj.material.dispose();
    });
    ghostGroup = null;
  }
  activePlaceItemId = null;
  ghostValid = false;
  updateUIState();
}

function rotateActiveOrSelected(deltaRad = Math.PI / 4) {
  if (activePlaceItemId && ghostGroup) {
    ghostRotationY = (ghostRotationY + deltaRad) % (Math.PI * 2);
    ghostGroup.rotation.y = ghostRotationY;
    updateGhostPosition();
  } else if (selectedInstance) {
    const newRot = (selectedInstance.rotationY + deltaRad) % (Math.PI * 2);
    const clamped = clampFurnitureInsideRoom(
      selectedInstance.tpl,
      selectedInstance.group.position.x,
      selectedInstance.group.position.z,
      newRot
    );
    const prevX = selectedInstance.group.position.x;
    const prevZ = selectedInstance.group.position.z;

    selectedInstance.rotationY = newRot;
    selectedInstance.group.rotation.y = newRot;
    selectedInstance.group.position.x = clamped.x;
    selectedInstance.group.position.z = clamped.z;

    for (const other of placedItems) {
      if (other.supportInstanceId === selectedInstance.instanceId) {
        const relX = other.group.position.x - prevX;
        const relZ = other.group.position.z - prevZ;
        const cos = Math.cos(deltaRad);
        const sin = Math.sin(deltaRad);
        other.group.position.x = clamped.x + relX * cos + relZ * sin;
        other.group.position.z = clamped.z - relX * sin + relZ * cos;
        other.rotationY = (other.rotationY + deltaRad) % (Math.PI * 2);
        other.group.rotation.y = other.rotationY;
      }
    }
    nudgeCharacterOutOfObstacles();
    updateSelectionHelper();
  }
}

function getEffectiveHalfExtents(tpl, rotY) {
  const c = Math.abs(Math.cos(rotY));
  const s = Math.abs(Math.sin(rotY));
  return {
    hx: tpl.halfW * c + tpl.halfD * s,
    hz: tpl.halfW * s + tpl.halfD * c,
  };
}

function clampFurnitureInsideRoom(tpl, x, z, rotY) {
  const { hx, hz } = getEffectiveHalfExtents(tpl, rotY);
  const pad = 0.03;
  const minX = ROOM_BOUNDS.minX + hx + pad;
  const maxX = ROOM_BOUNDS.maxX - hx - pad;
  const minZ = ROOM_BOUNDS.minZ + hz + pad;
  const maxZ = ROOM_BOUNDS.maxZ - hz - pad;
  return {
    x: THREE.MathUtils.clamp(x, Math.min(minX, maxX), Math.max(minX, maxX)),
    z: THREE.MathUtils.clamp(z, Math.min(minZ, maxZ), Math.max(minZ, maxZ)),
  };
}

function computeGhostHit() {
  if (!activePlaceItemId) return null;
  const tpl = templates.get(activePlaceItemId);
  if (!tpl) return null;

  raycaster.setFromCamera(pointerNDC, camera);

  if (tpl.meta.canSitOnSurface) {
    const surfaceMeshes = [];
    for (const rec of placedItems) {
      if (rec === movingInstance) continue;
      if (rec.meta.providesSurface && rec.group.visible) {
        rec.group.traverse((obj) => {
          if (obj.isMesh && !obj.userData.isContactShadow) surfaceMeshes.push(obj);
        });
      }
    }
    if (surfaceMeshes.length > 0) {
      const hits = raycaster.intersectObjects(surfaceMeshes, false);
      if (hits.length > 0) {
        const hit = hits[0];
        const supportRec = hit.object.userData.placedRecord;
        const topY = supportRec.group.position.y + supportRec.tpl.height;
        if (hit.point.y >= topY - 0.18) {
          return {
            position: new THREE.Vector3(hit.point.x, topY, hit.point.z),
            supportInstanceId: supportRec.instanceId,
          };
        }
      }
    }
  }

  const floorHits = raycaster.intersectObject(placementPlaneMesh, false);
  if (floorHits.length === 0) return null;

  const pt = floorHits[0].point;
  const clamped = clampFurnitureInsideRoom(tpl, pt.x, pt.z, ghostRotationY);
  const y = tpl.meta.id === 'rug' ? ROOM_BOUNDS.floorY + 0.012 : ROOM_BOUNDS.floorY;

  return {
    position: new THREE.Vector3(clamped.x, y, clamped.z),
    supportInstanceId: null,
  };
}

function updateGhostPosition() {
  if (!activePlaceItemId || !ghostGroup || !pointerInsideCanvas) {
    if (ghostGroup) ghostGroup.visible = false;
    ghostValid = false;
    return;
  }

  const hitInfo = computeGhostHit();
  if (!hitInfo) {
    ghostGroup.visible = false;
    ghostValid = false;
    return;
  }

  ghostGroup.position.copy(hitInfo.position);
  ghostGroup.visible = true;
  ghostGroup.userData.supportInstanceId = hitInfo.supportInstanceId;
  ghostValid = true;
}

function selectInstance(record) {
  if (record) {
    pendingDockItemId = null;
  }
  selectedInstance = record;
  updateSelectionHelper();
  updateUIState();
}

function updateSelectionHelper() {
  if (!selectedInstance || !selectionRing) {
    if (selectionRing) selectionRing.visible = false;
    return;
  }
  const radius = Math.max(selectedInstance.tpl.halfW, selectedInstance.tpl.halfD) + 0.14;
  selectionRing.scale.set(radius / 0.48, 1, radius / 0.48);
  selectionRing.position.set(
    selectedInstance.group.position.x,
    Math.max(selectedInstance.group.position.y, ROOM_BOUNDS.floorY) + 0.016,
    selectedInstance.group.position.z
  );
  selectionRing.visible = true;
}

// ============================================================================
// UI Rendering & Event Wiring (Cozy Cream Dock + Golden Oval '배치하기')
// ============================================================================
function buildInventoryUI() {
  itemListEl.innerHTML = '';
  for (const item of ITEM_CATALOG) {
    const slot = document.createElement('div');
    slot.className = 'cozy-item';
    slot.dataset.itemId = item.id;
    slot.innerHTML = `
      <div class="cozy-icon-wrap">
        <img class="cozy-icon-img" src="${item.iconSrc}" alt="${item.korName}" draggable="false" />
      </div>
      <span class="cozy-item-label">${item.korName}</span>
    `;

    slot.addEventListener('click', (e) => {
      e.stopPropagation();
      if (pendingDockItemId === item.id) {
        selectPendingDockItem(null);
      } else {
        selectPendingDockItem(item.id);
      }
    });

    itemListEl.appendChild(slot);
  }
}

function updateUIState() {
  const highlightedId = pendingDockItemId || (activePlaceItemId && !movingInstance ? activePlaceItemId : null);
  const slots = itemListEl.querySelectorAll('.cozy-item');
  slots.forEach((slot) => {
    slot.classList.toggle('selected', slot.dataset.itemId === highlightedId);
  });

  btnConfirmPlace.classList.toggle('hidden', !pendingDockItemId);

  if (activePlaceItemId) {
    const tpl = templates.get(activePlaceItemId);
    modeBanner.classList.remove('hidden');
    selectionActions.classList.add('hidden');
    placingActions.classList.remove('hidden');
    document.getElementById('btn-place-default').classList.toggle('hidden', !!movingInstance);
    modeBannerText.textContent = movingInstance
      ? `${tpl.meta.korName} · 옮길 위치를 클릭하세요`
      : `${tpl.meta.korName} · 놓을 위치를 클릭하세요`;
  } else if (selectedInstance) {
    modeBanner.classList.remove('hidden');
    selectionActions.classList.remove('hidden');
    placingActions.classList.add('hidden');
    modeBannerText.textContent = selectedInstance.meta.korName;
  } else {
    modeBanner.classList.add('hidden');
  }
}

btnConfirmPlace.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!pendingDockItemId) return;
  startPlacementMode(pendingDockItemId);
});

document.getElementById('btn-place-default').addEventListener('click', () => {
  if (activePlaceItemId) {
    placeAtDefaultSpot(activePlaceItemId);
  }
});

btnOpenSettings.addEventListener('click', () => {
  settingsDrawer.classList.toggle('hidden');
  btnOpenSettings.classList.toggle('active-toggle', !settingsDrawer.classList.contains('hidden'));
});

btnToggleAo.addEventListener('click', () => {
  softGiEnabled = !softGiEnabled;
  gtaoPass.enabled = softGiEnabled;
  btnToggleAo.textContent = softGiEnabled ? '음영 ON' : '음영 OFF';
  btnToggleAo.classList.toggle('active', softGiEnabled);
});

btnPresetLayout.addEventListener('click', () => applyPresetLayout(true));
btnClearAll.addEventListener('click', () => clearAllFurniture());

btnFollowCam.addEventListener('click', () => {
  followCamera = !followCamera;
  btnFollowCam.textContent = followCamera ? '시점: 캐릭터 추적' : '시점: 전체 룸';
  btnFollowCam.classList.toggle('active-toggle', followCamera);
});

btnResetCam.addEventListener('click', () => {
  followCamera = false;
  btnFollowCam.textContent = '시점: 전체 룸';
  btnFollowCam.classList.remove('active-toggle');
  camera.position.copy(DEFAULT_CAM_POS);
  controls.target.copy(DEFAULT_CAM_TARGET);
  controls.update();
});

hdriSelect.addEventListener('change', (e) => {
  const val = e.target.value;
  if (val === '__custom__' && hdriCache.has('__custom__')) {
    applyHdriEntry(hdriCache.get('__custom__'));
  } else {
    loadHdriFromUrl(val);
  }
});

btnHdriBg.addEventListener('click', () => {
  bgModeIndex = (bgModeIndex + 1) % BG_MODES.length;
  btnHdriBg.textContent = BG_MODES[bgModeIndex].label;
  updateHdriBackgroundAndIntensity();
});

hdriIntensityInput.addEventListener('input', () => {
  updateHdriBackgroundAndIntensity();
});

aoIntensityInput.addEventListener('input', () => {
  gtaoPass.blendIntensity = parseFloat(aoIntensityInput.value);
});

hdriFileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) loadCustomHdriFile(file);
  e.target.value = '';
});

window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (file) loadCustomHdriFile(file);
});

document.getElementById('btn-sel-move').addEventListener('click', () => {
  if (selectedInstance) {
    startPlacementMode(selectedInstance.itemId, selectedInstance);
  }
});
document.getElementById('btn-sel-rotate').addEventListener('click', () => rotateActiveOrSelected());
document.getElementById('btn-sel-delete').addEventListener('click', () => {
  if (selectedInstance) removeFurniture(selectedInstance);
});
document.getElementById('btn-sel-close').addEventListener('click', () => selectInstance(null));
document.getElementById('btn-place-rotate').addEventListener('click', () => rotateActiveOrSelected());
document.getElementById('btn-place-cancel').addEventListener('click', () => cancelPlacementMode());

// ============================================================================
// Pointer & Keyboard Input
// ============================================================================
renderer.domElement.addEventListener('pointermove', (e) => {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  pointerInsideCanvas = true;
  if (activePlaceItemId) {
    updateGhostPosition();
  }
});

renderer.domElement.addEventListener('pointerleave', () => {
  pointerInsideCanvas = false;
  if (ghostGroup) ghostGroup.visible = false;
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  const movedDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (movedDist > 6) return;

  if (e.button === 2) {
    if (activePlaceItemId) {
      cancelPlacementMode();
    } else if (pendingDockItemId) {
      selectPendingDockItem(null);
    } else if (selectedInstance) {
      selectInstance(null);
    }
    return;
  }

  if (e.button !== 0) return;

  if (activePlaceItemId) {
    updateGhostPosition();
    if (!ghostValid || !ghostGroup) return;

    const targetPos = ghostGroup.position.clone();
    const supportId = ghostGroup.userData.supportInstanceId || null;

    if (movingInstance) {
      const prevPos = movingInstance.group.position.clone();
      const deltaRot = ghostRotationY - movingInstance.rotationY;
      movingInstance.group.position.copy(targetPos);
      movingInstance.rotationY = ghostRotationY;
      movingInstance.group.rotation.y = ghostRotationY;
      movingInstance.supportInstanceId = supportId;
      movingInstance.group.visible = true;

      for (const other of placedItems) {
        if (other.supportInstanceId === movingInstance.instanceId) {
          const relX = other.group.position.x - prevPos.x;
          const relZ = other.group.position.z - prevPos.z;
          const cos = Math.cos(deltaRot);
          const sin = Math.sin(deltaRot);
          other.group.position.x = targetPos.x + relX * cos + relZ * sin;
          other.group.position.z = targetPos.z - relX * sin + relZ * cos;
          other.group.position.y = targetPos.y + movingInstance.tpl.height;
          other.rotationY = (other.rotationY + deltaRot) % (Math.PI * 2);
          other.group.rotation.y = other.rotationY;
        }
      }

      const movedRef = movingInstance;
      movingInstance = null;
      cancelPlacementMode();
      nudgeCharacterOutOfObstacles();
      selectInstance(movedRef);
    } else {
      const newRec = placeFurniture(activePlaceItemId, targetPos, ghostRotationY, supportId, true);
      cancelPlacementMode();
      if (newRec) selectInstance(newRec);
    }
    return;
  }

  raycaster.setFromCamera(pointerNDC, camera);
  const clickableMeshes = [];
  for (const rec of placedItems) {
    if (!rec.group.visible) continue;
    rec.group.traverse((obj) => {
      if (obj.isMesh && !obj.userData.isContactShadow) clickableMeshes.push(obj);
    });
  }

  const hits = raycaster.intersectObjects(clickableMeshes, false);
  if (hits.length > 0) {
    selectInstance(hits[0].object.userData.placedRecord || null);
  } else {
    selectPendingDockItem(null);
    selectInstance(null);
  }
});

renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  keysPressed.add(e.code);

  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }

  if (e.code === 'KeyR') {
    rotateActiveOrSelected(Math.PI / 4);
  } else if (e.code === 'KeyQ') {
    rotateActiveOrSelected(-Math.PI / 4);
  } else if (e.code === 'KeyE') {
    rotateActiveOrSelected(Math.PI / 4);
  } else if (e.code === 'Enter' && pendingDockItemId) {
    startPlacementMode(pendingDockItemId);
  } else if (e.code === 'KeyG' && selectedInstance && !activePlaceItemId) {
    startPlacementMode(selectedInstance.itemId, selectedInstance);
  } else if ((e.code === 'Delete' || e.code === 'Backspace') && selectedInstance && !activePlaceItemId) {
    removeFurniture(selectedInstance);
  } else if (e.code === 'Escape') {
    if (activePlaceItemId) cancelPlacementMode();
    else if (pendingDockItemId) selectPendingDockItem(null);
    else if (selectedInstance) selectInstance(null);
  } else if (e.code.startsWith('Digit')) {
    const num = Number(e.code.replace('Digit', ''));
    const found = ITEM_CATALOG.find((it) => it.num === num);
    if (found) {
      if (pendingDockItemId === found.id) selectPendingDockItem(null);
      else selectPendingDockItem(found.id);
    }
  }
});

window.addEventListener('keyup', (e) => {
  keysPressed.delete(e.code);
});

window.addEventListener('blur', () => {
  keysPressed.clear();
});

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
});

// ============================================================================
// Character Movement, Stair Height, & Solid Furniture Collision
// ============================================================================
function getFloorHeightAt(x, z) {
  let y = ROOM_BOUNDS.floorY;

  if (x > ROOM_BOUNDS.maxX && z >= ROOM_BOUNDS.stairMinZ && z <= ROOM_BOUNDS.stairMaxZ) {
    if (x <= 2.626) y = -1.009;
    else if (x <= 2.739) y = -1.11;
    else y = -1.223;
    return y;
  }

  for (const rec of placedItems) {
    if (rec.itemId === 'rug' && rec.group.visible) {
      const dist = Math.hypot(x - rec.group.position.x, z - rec.group.position.z);
      if (dist < rec.tpl.halfW * 0.96) {
        y = Math.max(y, rec.group.position.y + rec.tpl.height);
      }
    }
  }
  return y;
}

function resolveCircleVsOBB(px, pz, radius, rec) {
  const cx = rec.group.position.x;
  const cz = rec.group.position.z;
  const cos = Math.cos(rec.rotationY);
  const sin = Math.sin(rec.rotationY);

  const dx = px - cx;
  const dz = pz - cz;

  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;

  const hx = rec.tpl.halfW * 0.92;
  const hz = rec.tpl.halfD * 0.92;

  const closestX = THREE.MathUtils.clamp(localX, -hx, hx);
  const closestZ = THREE.MathUtils.clamp(localZ, -hz, hz);

  const diffX = localX - closestX;
  const diffZ = localZ - closestZ;
  const distSq = diffX * diffX + diffZ * diffZ;

  if (distSq >= radius * radius) return { x: px, z: pz };

  let newLocalX = localX;
  let newLocalZ = localZ;

  if (distSq < 1e-6) {
    const penX = hx + radius - Math.abs(localX);
    const penZ = hz + radius - Math.abs(localZ);
    if (penX < penZ) {
      newLocalX = (localX >= 0 ? 1 : -1) * (hx + radius);
    } else {
      newLocalZ = (localZ >= 0 ? 1 : -1) * (hz + radius);
    }
  } else {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    newLocalX += (diffX / dist) * push;
    newLocalZ += (diffZ / dist) * push;
  }

  return {
    x: cx + newLocalX * cos + newLocalZ * sin,
    z: cz - newLocalX * sin + newLocalZ * cos,
  };
}

function constrainCharacterPosition(x, z) {
  let nx = x;
  let nz = z;
  const r = CHARACTER_RADIUS;

  for (let pass = 0; pass < 2; pass++) {
    for (const rec of placedItems) {
      if (!rec.meta.solidCollision || !rec.group.visible) continue;
      const res = resolveCircleVsOBB(nx, nz, r, rec);
      nx = res.x;
      nz = res.z;
    }
  }

  const inStairZ = nz >= ROOM_BOUNDS.stairMinZ + r * 0.5 && nz <= ROOM_BOUNDS.stairMaxZ - r * 0.5;
  const maxAllowedX = inStairZ ? ROOM_BOUNDS.stairMaxX - 0.06 : ROOM_BOUNDS.maxX - r;

  nx = THREE.MathUtils.clamp(nx, ROOM_BOUNDS.minX + r, maxAllowedX);
  nz = THREE.MathUtils.clamp(nz, ROOM_BOUNDS.minZ + r, ROOM_BOUNDS.maxZ - r);

  if (nx > ROOM_BOUNDS.maxX - r * 0.4) {
    nz = THREE.MathUtils.clamp(nz, ROOM_BOUNDS.stairMinZ + r * 0.5, ROOM_BOUNDS.stairMaxZ - r * 0.5);
  }

  return { x: nx, z: nz };
}

function nudgeCharacterOutOfObstacles() {
  if (!characterRoot) return;
  const res = constrainCharacterPosition(characterRoot.position.x, characterRoot.position.z);
  characterRoot.position.x = res.x;
  characterRoot.position.z = res.z;
  characterRoot.position.y = getFloorHeightAt(res.x, res.z);
}

const camForward = new THREE.Vector3();
const camRight = new THREE.Vector3();
const moveVec = new THREE.Vector3();

function updateCharacter(dt) {
  if (!characterRoot || !characterVisual) return;

  let inputX = 0;
  let inputZ = 0;
  if (keysPressed.has('KeyW') || keysPressed.has('ArrowUp')) inputZ += 1;
  if (keysPressed.has('KeyS') || keysPressed.has('ArrowDown')) inputZ -= 1;
  if (keysPressed.has('KeyA') || keysPressed.has('ArrowLeft')) inputX -= 1;
  if (keysPressed.has('KeyD') || keysPressed.has('ArrowRight')) inputX += 1;

  const isMoving = inputX !== 0 || inputZ !== 0;
  const isSprinting = keysPressed.has('ShiftLeft') || keysPressed.has('ShiftRight');
  const walkSpeed = isSprinting ? 3.3 : 2.1;

  if (isMoving) {
    camera.getWorldDirection(camForward);
    camForward.y = 0;
    if (camForward.lengthSq() < 1e-5) camForward.set(-1, 0, -1);
    camForward.normalize();

    camRight.crossVectors(camForward, THREE.Object3D.DEFAULT_UP).normalize();

    moveVec.set(0, 0, 0).addScaledVector(camForward, inputZ).addScaledVector(camRight, inputX).normalize();

    const targetX = characterRoot.position.x + moveVec.x * walkSpeed * dt;
    const targetZ = characterRoot.position.z + moveVec.z * walkSpeed * dt;
    const resolved = constrainCharacterPosition(targetX, targetZ);

    characterRoot.position.x = resolved.x;
    characterRoot.position.z = resolved.z;

    const desiredYaw = Math.atan2(moveVec.x, moveVec.z);
    let angleDiff = desiredYaw - characterRoot.rotation.y;
    angleDiff = Math.atan2(Math.sin(angleDiff), Math.cos(angleDiff));
    characterRoot.rotation.y += angleDiff * Math.min(1, dt * 13);

    const freq = isSprinting ? 16 : 11.5;
    walkPhase += dt * freq;
    characterVisual.position.y = Math.abs(Math.sin(walkPhase)) * 0.075;
    characterVisual.rotation.z = Math.sin(walkPhase) * 0.085;
    characterVisual.rotation.x = 0.055;
  } else {
    characterVisual.position.y = THREE.MathUtils.lerp(characterVisual.position.y, 0, Math.min(1, dt * 12));
    characterVisual.rotation.z = THREE.MathUtils.lerp(characterVisual.rotation.z, 0, Math.min(1, dt * 12));
    characterVisual.rotation.x = THREE.MathUtils.lerp(characterVisual.rotation.x, 0, Math.min(1, dt * 12));
  }

  const groundY = getFloorHeightAt(characterRoot.position.x, characterRoot.position.z);
  characterRoot.position.y = THREE.MathUtils.lerp(characterRoot.position.y, groundY, Math.min(1, dt * 18));

  if (followCamera) {
    const desiredTarget = new THREE.Vector3(
      characterRoot.position.x,
      characterRoot.position.y + 0.55,
      characterRoot.position.z
    );
    const offset = camera.position.clone().sub(controls.target);
    controls.target.lerp(desiredTarget, Math.min(1, dt * 7));
    camera.position.copy(controls.target).add(offset);
  }
}

// ============================================================================
// Main 60fps Noise-Free Loop
// ============================================================================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.05);
  updateCharacter(dt);

  for (const rec of placedItems) {
    if (rec.spawnAnim < 1) {
      rec.spawnAnim = Math.min(1, rec.spawnAnim + dt * 6.5);
      const t = rec.spawnAnim;
      const s = 1 + 1.8 * Math.pow(t - 1, 3) + 0.8 * Math.pow(t - 1, 2);
      rec.group.scale.setScalar(Math.max(0.01, s));
    }
  }

  if (selectionRing && selectionRing.visible) {
    selectionRing.material.opacity = 0.65 + Math.sin(clock.elapsedTime * 4) * 0.2;
  }

  controls.update();
  composer.render();
}

initWorld();
animate();
