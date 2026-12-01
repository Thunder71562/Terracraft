import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from './audio';
import { BLOCK_DEFS } from './blocks';
import { buildChunkGeometry } from './chunkMesher';
import {
  addMinedBlockToInventory,
  applyCraftRecipe,
  computeRunScore,
  consumeHotbarSlot,
  createInitialInventory,
  PlayerInventoryState,
  STAR_CORES_REQUIRED,
} from './crafting';
import {
  AmbientMotesRig,
  CitadelBeaconRig,
  createAmbientMotes,
  createCitadelBeacon,
  createSentinelActor,
  createToolViewmodel,
  SentinelActor,
  ToolViewmodelRig,
  VoxelParticlePool,
} from './entities';
import { createVoxelTextureAtlas, VoxelTextureAtlas } from './textures';
import {
  BlockType,
  EnemyArchetype,
  GameMode,
  GamePhase,
  HudSnapshot,
  RunStats,
  TargetReadout,
  TimePreset,
} from './types';
import {
  CITADEL_CENTER,
  getBlueprintBlocks,
  PlayerBodyState,
  SPAWN_POINT,
  VoxelRayHit,
  VoxelWorld,
  WATER_LEVEL,
} from './voxelWorld';

interface EnemyProjectile {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

const TIME_CONFIGS: Record<
  TimePreset,
  {
    skyHex: number;
    fogHex: number;
    fogDensity: number;
    sunHex: number;
    sunIntensity: number;
    sunPos: [number, number, number];
    hemiSkyHex: number;
    hemiGroundHex: number;
    hemiIntensity: number;
    starsOpacity: number;
  }
> = {
  dawn: {
    skyHex: 0xd99e7c,
    fogHex: 0xd9a88a,
    fogDensity: 0.0115,
    sunHex: 0xffbf7a,
    sunIntensity: 1.75,
    sunPos: [42, 26, 20],
    hemiSkyHex: 0x9ac6eb,
    hemiGroundHex: 0x5c463c,
    hemiIntensity: 0.72,
    starsOpacity: 0.15,
  },
  noon: {
    skyHex: 0x7cb8e8,
    fogHex: 0x96c7ec,
    fogDensity: 0.0095,
    sunHex: 0xfff1cf,
    sunIntensity: 2.05,
    sunPos: [32, 54, 24],
    hemiSkyHex: 0x9fd3ff,
    hemiGroundHex: 0x4b5c42,
    hemiIntensity: 0.88,
    starsOpacity: 0,
  },
  sunset: {
    skyHex: 0xc26e5c,
    fogHex: 0xc87d69,
    fogDensity: 0.012,
    sunHex: 0xff8f4d,
    sunIntensity: 1.85,
    sunPos: [-40, 22, -16],
    hemiSkyHex: 0x7982b8,
    hemiGroundHex: 0x47333b,
    hemiIntensity: 0.68,
    starsOpacity: 0.35,
  },
  starlight: {
    skyHex: 0x10182d,
    fogHex: 0x14203b,
    fogDensity: 0.0125,
    sunHex: 0x98c4ff,
    sunIntensity: 0.85,
    sunPos: [-26, 44, -22],
    hemiSkyHex: 0x3b588f,
    hemiGroundHex: 0x1c2130,
    hemiIntensity: 0.58,
    starsOpacity: 0.95,
  },
};

const TIME_ORDER: TimePreset[] = ['noon', 'sunset', 'starlight', 'dawn'];

const BEST_SCORE_STORAGE_KEY = 'terracraft_starforge_best_score_v1';

// Pre-allocated scratch math helpers (zero GC inside render loop)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _lookDir = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface TerraCraftEngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onToggleCraft: () => void;
}

export class TerraCraftEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: TerraCraftEngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly starField: THREE.Points;
  private readonly oceanMesh: THREE.Mesh;
  private readonly atlas: VoxelTextureAtlas;
  private readonly opaqueMat: THREE.MeshStandardMaterial;
  private readonly transparentMat: THREE.MeshStandardMaterial;
  private readonly chunkGroup = new THREE.Group();
  private readonly chunkMeshes = new Map<
    string,
    { opaque: THREE.Mesh | null; transparent: THREE.Mesh | null }
  >();
  private readonly highlightWire: THREE.LineSegments;
  private readonly placementGhost: THREE.Mesh;
  private readonly particles: VoxelParticlePool;
  private readonly motes: AmbientMotesRig;
  private readonly beacon: CitadelBeaconRig;
  private readonly viewmodel: ToolViewmodelRig;

  private world: VoxelWorld;
  private phase: GamePhase = 'intro';
  private titleEnteredAtMs = 0;
  private mode: GameMode = 'survival';
  private timePreset: TimePreset = 'noon';
  private isFlying = false;
  private isPointerLocked = false;
  private isDraggingLook = false;
  private lastDragX = 0;
  private lastDragY = 0;

  private inventory: PlayerInventoryState;
  private selectedSlot = 0;
  private body: PlayerBodyState = {
    x: SPAWN_POINT.x,
    y: SPAWN_POINT.y,
    z: SPAWN_POINT.z,
    vx: 0,
    vy: 0,
    vz: 0,
    onGround: true,
    inWater: false,
  };
  private yaw = 0; // 0 looks straight along -Z (from spawn terrace toward Starforge Citadel!)
  private pitch = -0.06;
  private stamina = 100;
  private readonly maxStamina = 100;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private doubleJumpReady = true;
  private veinCooldown = 0;
  private readonly veinMaxCooldown = 2.6;
  private attackCooldown = 0;
  private swingAnim = 0;
  private walkBobPhase = 0;
  private hitstopTimer = 0;
  private shakeTrauma = 0;
  private damageFlash = 0;
  private hurtInvulnTimer = 0;
  private defeatDelayTimer = 0;

  private starCoresInserted = 0;
  private blocksMined = 0;
  private blocksPlaced = 0;
  private crystalsHarvested = 0;
  private enemiesDefeated = 0;
  private starCoresForged = 0;
  private runElapsedSec = 0;
  private bestScore = 0;
  private runStats: RunStats | null = null;
  private statusBanner: string | null = null;
  private statusBannerTimer = 0;

  private sentinels: SentinelActor[] = [];
  private projectiles: EnemyProjectile[] = [];
  private nextSentinelId = 1;
  private sentinelSpawnTimer = 6;
  private currentRayHit: VoxelRayHit | null = null;
  private currentTarget: TargetReadout | null = null;
  private nearAltar = false;

  // Input hub: held vs justPressed
  private readonly keysHeld = new Set<string>();
  private readonly keysJustPressed = new Set<string>();
  private mouseLeftHeld = false;
  private mouseLeftJustPressed = false;
  private mouseRightJustPressed = false;

  private frameId = 0;
  private disposed = false;
  private lastTimeMs = performance.now();
  private elapsedSec = 0;
  private hudThrottleTimer = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    initialPhase: GamePhase,
    callbacks: TerraCraftEngineCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.phase = initialPhase;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.bestScore = this.loadBestScore();

    // Renderer configured per Three.js skill & software-WebGL budget
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'terracraft-canvas');
    container.appendChild(this.renderer.domElement);

    // Scene & Studio Environment Map (RoomEnvironment PMREM)
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Camera
    const aspect =
      (container.clientWidth || window.innerWidth) /
      Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(68, aspect, 0.1, 160);
    this.scene.add(this.camera);

    // First-person viewmodel attached to camera
    this.viewmodel = createToolViewmodel();
    this.camera.add(this.viewmodel.group);

    // Balanced outdoor daylight rig: warm directional key + cool HemisphereLight fill
    this.hemiLight = new THREE.HemisphereLight(0x9fd3ff, 0x4b5c42, 0.88);
    this.hemiLight.position.set(0, 48, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1cf, 2.05);
    this.sunLight.position.set(32, 54, 24);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 120;
    const d = 38;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    // Starfield dome for Sunset & Starlight cycles
    this.starField = this.createStarField();
    this.scene.add(this.starField);

    // Infinite ocean plane that follows player horizontally so world never shows an edge
    const oceanGeo = new THREE.PlaneGeometry(420, 420);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x1d6f96,
      roughness: 0.35,
      metalness: 0.25,
    });
    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanMesh.rotation.x = -Math.PI / 2;
    this.oceanMesh.position.y = WATER_LEVEL - 0.25;
    this.scene.add(this.oceanMesh);

    // Procedural PBR Voxel Texture Atlas
    this.atlas = createVoxelTextureAtlas(this.renderer.capabilities.getMaxAnisotropy());
    this.opaqueMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.atlas.albedo,
      bumpMap: this.atlas.bump,
      bumpScale: 0.04,
      emissive: 0xffffff,
      emissiveMap: this.atlas.emissive,
      emissiveIntensity: 1.25,
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.06,
    });

    this.transparentMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.atlas.albedo,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      roughness: 0.16,
      metalness: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.scene.add(this.chunkGroup);

    // Target block highlight wireframe & placement ghost
    const wireGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.015, 1.015, 1.015));
    this.highlightWire = new THREE.LineSegments(
      wireGeo,
      new THREE.LineBasicMaterial({ color: 0xffe494 }),
    );
    this.highlightWire.visible = false;
    this.scene.add(this.highlightWire);

    this.placementGhost = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.98, 0.98),
      new THREE.MeshBasicMaterial({
        color: 0x5eeeff,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    this.placementGhost.visible = false;
    this.scene.add(this.placementGhost);

    // Citadel Beacon Monument, Pooled Particle Ring Buffer & Ambient Motes
    this.beacon = createCitadelBeacon(CITADEL_CENTER.x, CITADEL_CENTER.y, CITADEL_CENTER.z);
    this.scene.add(this.beacon.group);

    this.particles = new VoxelParticlePool(220);
    this.scene.add(this.particles.mesh);

    this.motes = createAmbientMotes(64);
    this.scene.add(this.motes.mesh);

    // Generate Infinite Voxel World & Initial Inventory
    this.world = new VoxelWorld(7441, 3);
    this.inventory = createInitialInventory(this.mode);
    this.rebuildDirtyChunks(64);
    this.spawnInitialSentinels();
    this.applyTimePreset('noon');
    this.syncDocumentState();

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();
    this.scheduleNextFrame();
  }

  private createStarField(): THREE.Points {
    const count = 320;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.45;
      const r = 115;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi) + 8;
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xeaf4ff,
      size: 1.15,
      transparent: true,
      opacity: 0,
      fog: false,
    });
    return new THREE.Points(geo, mat);
  }

  private loadBestScore(): number {
    try {
      return Number(window.localStorage.getItem(BEST_SCORE_STORAGE_KEY) || '0') || 0;
    } catch {
      return 0;
    }
  }

  private saveBestScore(score: number): void {
    this.bestScore = Math.max(this.bestScore, score);
    try {
      window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(this.bestScore));
    } catch {
      // ignore storage failure
    }
  }

  private syncDocumentState(): void {
    const mapped = this.phase === 'intro' ? 'title' : this.phase;
    document.body.dataset.state = mapped;
    document.body.dataset.phase = this.phase;
  }

  private showBanner(message: string, duration = 2.6): void {
    this.statusBanner = message;
    this.statusBannerTimer = duration;
    this.emitHud();
  }

  // --- Public Control API for React Shell ---

  setPhase(next: GamePhase): void {
    this.phase = next;
    if (next === 'title') {
      this.titleEnteredAtMs = performance.now();
    }
    if (next !== 'playing') {
      this.clearHeldInputs();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }
    this.viewmodel.group.visible = next === 'playing';
    this.syncDocumentState();
    this.emitHud();
  }

  setMode(mode: GameMode): void {
    this.mode = mode;
    this.isFlying = mode === 'creative';
    this.inventory = createInitialInventory(mode);
    this.viewmodel.setTier(this.inventory.bladeTier);
    this.emitHud();
  }

  startNewGame(mode?: GameMode): void {
    if (mode) this.mode = mode;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.clearHeldInputs();
    for (const pair of this.chunkMeshes.values()) {
      if (pair.opaque) {
        this.chunkGroup.remove(pair.opaque);
        pair.opaque.geometry.dispose();
      }
      if (pair.transparent) {
        this.chunkGroup.remove(pair.transparent);
        pair.transparent.geometry.dispose();
      }
    }
    this.chunkMeshes.clear();
    this.world = new VoxelWorld(7441, 3);
    this.rebuildDirtyChunks(64);
    this.clearSentinels();
    this.spawnInitialSentinels();

    this.inventory = createInitialInventory(this.mode);
    this.selectedSlot = 0;
    this.viewmodel.setTier(this.inventory.bladeTier);
    this.body = {
      x: SPAWN_POINT.x,
      y: SPAWN_POINT.y,
      z: SPAWN_POINT.z,
      vx: 0,
      vy: 0,
      vz: 0,
      onGround: true,
      inWater: false,
    };
    this.yaw = 0;
    this.pitch = -0.05;
    this.stamina = this.maxStamina;
    this.isFlying = this.mode === 'creative';
    this.veinCooldown = 0;
    this.attackCooldown = 0;
    this.hitstopTimer = 0;
    this.shakeTrauma = 0;
    this.damageFlash = 0;
    this.hurtInvulnTimer = 0;
    this.defeatDelayTimer = 0;
    this.starCoresInserted = 0;
    this.blocksMined = 0;
    this.blocksPlaced = 0;
    this.crystalsHarvested = 0;
    this.enemiesDefeated = 0;
    this.starCoresForged = 0;
    this.runElapsedSec = 0;
    this.runStats = null;
    this.sentinelSpawnTimer = 8;

    this.phase = 'playing';
    this.viewmodel.group.visible = true;
    this.camera.rotation.set(0, 0, 0);
    this.syncDocumentState();
    this.showBanner(
      this.mode === 'creative'
        ? 'Creative Mode · Press [V] to Fly · Stamp 3D Blueprints on Slots 8-9'
        : 'Mine Star Crystals [Q] · Forge 3 Star Cores [C] · Ignite the Citadel Altar',
      4.5,
    );
    this.emitHud();
  }

  resumeGame(): void {
    if (this.phase !== 'paused') return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.clearHeldInputs();
    this.phase = 'playing';
    this.viewmodel.group.visible = true;
    this.syncDocumentState();
    this.emitHud();
  }

  pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.setPhase('paused');
  }

  selectHotbarSlot(index: number): void {
    if (index < 0 || index >= this.inventory.hotbar.length) return;
    this.selectedSlot = index;
    this.emitHud();
  }

  cycleTimePreset(): void {
    const idx = TIME_ORDER.indexOf(this.timePreset);
    const next = TIME_ORDER[(idx + 1) % TIME_ORDER.length];
    this.applyTimePreset(next);
    this.showBanner(`Sky Cycle · ${next.charAt(0).toUpperCase() + next.slice(1)}`, 1.8);
    this.emitHud();
  }

  toggleFlight(): void {
    this.isFlying = !this.isFlying;
    this.body.vy = 0;
    this.showBanner(this.isFlying ? 'Aether Flight Enabled' : 'Aether Flight Disabled', 1.6);
    this.emitHud();
  }

  toggleMute(): void {
    soundEngine.toggleMute();
    this.emitHud();
  }

  craftRecipe(recipeId: string): { ok: boolean; message: string } {
    const res = applyCraftRecipe(this.inventory, recipeId, this.mode);
    if (res.ok) {
      if (recipeId === 'craft_star_core') {
        this.starCoresForged += 1;
      }
      this.viewmodel.setTier(this.inventory.bladeTier);
      soundEngine.playCraftChime();
      this.showBanner(res.message, 2.4);
      this.emitHud();
    } else {
      this.showBanner(res.message, 1.8);
    }
    return res;
  }

  private applyTimePreset(preset: TimePreset): void {
    this.timePreset = preset;
    const cfg = TIME_CONFIGS[preset];
    this.scene.background = new THREE.Color(cfg.skyHex);
    this.scene.fog = new THREE.FogExp2(cfg.fogHex, cfg.fogDensity);
    this.sunLight.color.setHex(cfg.sunHex);
    this.sunLight.intensity = cfg.sunIntensity;
    this.sunLight.position.set(cfg.sunPos[0], cfg.sunPos[1], cfg.sunPos[2]);
    this.hemiLight.color.setHex(cfg.hemiSkyHex);
    this.hemiLight.groundColor.setHex(cfg.hemiGroundHex);
    this.hemiLight.intensity = cfg.hemiIntensity;
    (this.starField.material as THREE.PointsMaterial).opacity = cfg.starsOpacity;
  }

  // --- Chunk Meshing & Infinite Streaming ---

  private disposeChunkMesh(key: string): void {
    const existing = this.chunkMeshes.get(key);
    if (!existing) return;
    if (existing.opaque) {
      this.chunkGroup.remove(existing.opaque);
      existing.opaque.geometry.dispose();
    }
    if (existing.transparent) {
      this.chunkGroup.remove(existing.transparent);
      existing.transparent.geometry.dispose();
    }
    this.chunkMeshes.delete(key);
  }

  private rebuildDirtyChunks(maxPerCall = 6): void {
    if (this.world.dirtyChunks.size === 0) return;

    let rebuilt = 0;
    for (const key of Array.from(this.world.dirtyChunks)) {
      if (rebuilt >= maxPerCall) break;
      this.world.dirtyChunks.delete(key);

      const [cxStr, czStr] = key.split(',');
      const cx = Number(cxStr);
      const cz = Number(czStr);

      this.disposeChunkMesh(key);

      if (!this.world.chunks.hasChunk(cx, cz)) continue;

      const bundle = buildChunkGeometry(this.world, cx, cz);
      let opaqueMesh: THREE.Mesh | null = null;
      let transMesh: THREE.Mesh | null = null;

      if (bundle.opaque) {
        opaqueMesh = new THREE.Mesh(bundle.opaque, this.opaqueMat);
        opaqueMesh.castShadow = !this.isSoftwareGl;
        opaqueMesh.receiveShadow = !this.isSoftwareGl;
        this.chunkGroup.add(opaqueMesh);
      }

      if (bundle.transparent) {
        transMesh = new THREE.Mesh(bundle.transparent, this.transparentMat);
        transMesh.renderOrder = 2;
        this.chunkGroup.add(transMesh);
      }

      this.chunkMeshes.set(key, { opaque: opaqueMesh, transparent: transMesh });
      rebuilt++;
    }
  }

  private streamInfiniteChunks(): void {
    const { unloaded } = this.world.streamAround(
      this.body.x,
      this.body.z,
      3,
      5,
      2,
    );
    for (const key of unloaded) {
      this.disposeChunkMesh(key);
    }
    this.rebuildDirtyChunks(4);
    this.oceanMesh.position.x = this.body.x;
    this.oceanMesh.position.z = this.body.z;
  }

  // --- Sentinel Spawning & AI ---

  private clearSentinels(): void {
    for (const s of this.sentinels) {
      this.scene.remove(s.group);
    }
    this.sentinels = [];
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    }
    this.projectiles = [];
  }

  private spawnSentinel(archetype: EnemyArchetype, x: number, z: number): void {
    const sy = this.world.getSurfaceY(x, z);
    const actor = createSentinelActor(this.nextSentinelId++, archetype, x + 0.5, sy, z + 0.5);
    this.sentinels.push(actor);
    this.scene.add(actor.group);
  }

  private spawnInitialSentinels(): void {
    // Positioned in clear ruin zones around the Citadel and Crystal Ridge so opening 10-15s at spawn are completely safe
    this.spawnSentinel('stalker', -13, 3);
    this.spawnSentinel('wisp', 11, -3);
    this.spawnSentinel('warden', 0, -17);
    this.spawnSentinel('stalker', -14, -12);
    this.spawnSentinel('wisp', -7, -19);
  }

  // --- Input Binding ---

  private clearHeldInputs(): void {
    this.keysHeld.clear();
    this.keysJustPressed.clear();
    this.mouseLeftHeld = false;
    this.mouseLeftJustPressed = false;
    this.mouseRightJustPressed = false;
    this.isDraggingLook = false;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

    if (this.phase === 'title') {
      if (
        (e.code === 'Enter' || e.code === 'Space') &&
        performance.now() - this.titleEnteredAtMs > 350
      ) {
        e.preventDefault();
        this.startNewGame();
      }
      return;
    }

    if (this.phase === 'intro') {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape') {
        e.preventDefault();
        this.setPhase('title');
      }
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing') {
        e.preventDefault();
        this.pauseGame();
        return;
      }
      if (this.phase === 'paused') {
        e.preventDefault();
        this.resumeGame();
        return;
      }
    }

    if (this.phase !== 'playing') return;

    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      e.preventDefault();
    }

    if (!this.keysHeld.has(e.code)) {
      this.keysJustPressed.add(e.code);
    }
    this.keysHeld.add(e.code);

    // Direct discrete shortcuts
    if (e.code.startsWith('Digit')) {
      const idx = Number(e.code.replace('Digit', '')) - 1;
      if (idx >= 0 && idx < 9) this.selectHotbarSlot(idx);
    } else if (e.code === 'KeyT') {
      this.cycleTimePreset();
    } else if (e.code === 'KeyV') {
      this.toggleFlight();
    } else if (e.code === 'KeyM') {
      this.toggleMute();
    } else if (e.code === 'KeyC') {
      this.callbacks.onToggleCraft();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
    // Variable jump height cut when releasing Space while ascending
    if (e.code === 'Space' && !this.isFlying && this.body.vy > 3.5) {
      this.body.vy *= 0.52;
    }
  };

  private onBlur = (): void => {
    this.clearHeldInputs();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearHeldInputs();
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;

    if (e.button === 0) {
      if (!this.isPointerLocked) {
        this.isDraggingLook = true;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        // Request pointer lock cleanly for smooth FPS controls
        try {
          this.renderer.domElement.requestPointerLock?.();
        } catch {
          // fallback drag-to-look stays active
        }
      }
      this.mouseLeftHeld = true;
      this.mouseLeftJustPressed = true;
    } else if (e.button === 2) {
      e.preventDefault();
      this.mouseRightJustPressed = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeftHeld = false;
      this.isDraggingLook = false;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    const sens = 0.0023;
    if (this.isPointerLocked) {
      this.yaw -= e.movementX * sens;
      this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch - e.movementY * sens));
    } else if (this.isDraggingLook) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.yaw -= dx * sens * 1.4;
      this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch - dy * sens * 1.4));
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    const dir = e.deltaY > 0 ? 1 : -1;
    const len = this.inventory.hotbar.length;
    this.selectedSlot = (this.selectedSlot + dir + len) % len;
    this.emitHud();
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') e.preventDefault();
  };

  private onPointerLockChange = (): void => {
    this.isPointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.container);
    } else {
      window.addEventListener('resize', this.handleResize);
    }
  }

  // --- Gameplay Actions (Mining, Vein-Mining, Placing, Blueprints, Combat, Altar) ---

  private getEyePosition(): { x: number; y: number; z: number } {
    return {
      x: this.body.x,
      y: this.body.y + 1.54,
      z: this.body.z,
    };
  }

  private getLookDirection(out: THREE.Vector3): THREE.Vector3 {
    const cosPitch = Math.cos(this.pitch);
    out.set(
      -Math.sin(this.yaw) * cosPitch,
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * cosPitch,
    );
    return out.normalize();
  }

  private findTargetedSentinel(eye: { x: number; y: number; z: number }, dir: THREE.Vector3, maxDist = 4.6): SentinelActor | null {
    let best: SentinelActor | null = null;
    let bestDist = maxDist;
    for (const s of this.sentinels) {
      if (s.state === 'ko') continue;
      const dx = s.x - eye.x;
      const dy = s.y + s.height * 0.55 - eye.y;
      const dz = s.z - eye.z;
      const proj = dx * dir.x + dy * dir.y + dz * dir.z;
      if (proj < 0.2 || proj > bestDist) continue;
      const perpSq = dx * dx + dy * dy + dz * dz - proj * proj;
      const hitRadius = s.radius + 0.45;
      if (perpSq <= hitRadius * hitRadius) {
        bestDist = proj;
        best = s;
      }
    }
    return best;
  }

  private performPrimaryAction(): void {
    if (this.attackCooldown > 0) return;
    this.swingAnim = 1.0;
    this.attackCooldown = this.inventory.bladeTier >= 2 ? 0.2 : 0.28;

    const eye = this.getEyePosition();
    this.getLookDirection(_lookDir);

    // 1. Check enemy melee strike first
    const enemy = this.findTargetedSentinel(eye, _lookDir, 4.6);
    if (enemy) {
      const dmg = this.inventory.bladeTier >= 2 ? 36 : 22;
      enemy.hp -= dmg;
      enemy.hitFlashTimer = 0.08;
      // Knockback impulse away from player
      const kx = enemy.x - this.body.x;
      const kz = enemy.z - this.body.z;
      const kLen = Math.max(0.01, Math.hypot(kx, kz));
      enemy.vx = (kx / kLen) * 6.5;
      enemy.vz = (kz / kLen) * 6.5;

      const killed = enemy.hp <= 0;
      this.hitstopTimer = killed ? 0.06 : 0.04;
      this.shakeTrauma = Math.min(1, this.shakeTrauma + (killed ? 0.45 : 0.22));
      soundEngine.playAttackHit(killed);
      this.particles.burst(
        enemy.x,
        enemy.y + enemy.height * 0.55,
        enemy.z,
        enemy.baseEmissiveHex,
        killed ? 24 : 12,
        killed ? 6.2 : 4.2,
        killed ? 1.25 : 0.9,
      );

      if (killed) {
        enemy.state = 'ko';
        enemy.koTimer = 0.45;
        this.enemiesDefeated += 1;
        // Sentinels drop Star Crystal & Sunstone shards on defeat!
        this.inventory.resources.crystal += 2;
        this.inventory.resources.sunstone += 1;
        this.showBanner(`${enemy.name} shattered! +2 Star Crystal · +1 Sunstone`, 2.2);
      }
      this.emitHud();
      return;
    }

    // 2. Mine targeted voxel block
    if (!this.currentRayHit) {
      soundEngine.playMine('stone', false);
      return;
    }

    const { blockPos, blockType } = this.currentRayHit;
    const def = BLOCK_DEFS[blockType];
    if (!def || !def.breakable) {
      soundEngine.playMine('stone', false);
      return;
    }

    this.breakBlockAt(blockPos.x, blockPos.y, blockPos.z, true);
    this.rebuildDirtyChunks();
    this.emitHud();
  }

  private breakBlockAt(x: number, y: number, z: number, withEffects: boolean): void {
    const blockType = this.world.getBlock(x, y, z);
    const def = BLOCK_DEFS[blockType];
    if (!def || !def.breakable) return;

    this.world.setBlock(x, y, z, BlockType.Air, true);
    this.blocksMined += 1;
    if (blockType === BlockType.StarCrystal || blockType === BlockType.Sunstone) {
      this.crystalsHarvested += 1;
    }
    addMinedBlockToInventory(this.inventory, blockType, def.dropResource, def.dropAmount ?? 1);

    if (withEffects) {
      const isHeavy = blockType === BlockType.StarCrystal || blockType === BlockType.Sunstone || blockType === BlockType.Obsidian;
      if (isHeavy) {
        this.hitstopTimer = 0.04;
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.18);
      }
      soundEngine.playMine(def.soundCategory, true);
      this.particles.burst(x + 0.5, y + 0.5, z + 0.5, def.swatchHex, isHeavy ? 18 : 11, isHeavy ? 5.0 : 3.8);
    }
  }

  private performVeinMinePulse(): void {
    if (this.veinCooldown > 0) return;
    if (!this.currentRayHit) {
      this.showBanner('Aim at a block or ore vein to trigger Vein-Mine [Q]', 1.6);
      return;
    }

    const cluster = this.world.findVeinCluster(this.currentRayHit.blockPos, 14);
    if (cluster.length === 0) return;

    this.veinCooldown = this.veinMaxCooldown;
    this.swingAnim = 1.0;
    this.hitstopTimer = 0.055;
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.42);
    soundEngine.playVeinPulse();

    let count = 0;
    for (const pos of cluster) {
      const bt = this.world.getBlock(pos.x, pos.y, pos.z);
      const def = BLOCK_DEFS[bt];
      if (!def || !def.breakable) continue;
      this.breakBlockAt(pos.x, pos.y, pos.z, false);
      this.particles.burst(pos.x + 0.5, pos.y + 0.5, pos.z + 0.5, def.swatchHex, 4, 5.6, 1.1);
      count++;
    }

    this.rebuildDirtyChunks();
    this.showBanner(`Terra-Pulse shattered ${count} blocks!`, 2.0);
    this.emitHud();
  }

  private performSecondaryAction(): void {
    // 1. Check Starforge Citadel Altar ignition interaction!
    if (this.nearAltar && this.inventory.resources.starCore > 0 && this.starCoresInserted < STAR_CORES_REQUIRED) {
      this.inventory.resources.starCore -= 1;
      this.starCoresInserted += 1;
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.5);
      this.particles.burst(
        CITADEL_CENTER.x + 0.5,
        CITADEL_CENTER.y + 5.5,
        CITADEL_CENTER.z + 0.5,
        0xffe484,
        28,
        7.0,
        1.4,
      );

      if (this.starCoresInserted >= STAR_CORES_REQUIRED) {
        soundEngine.playVictoryFanfare();
        this.triggerGameOver('victory');
      } else {
        soundEngine.playCraftChime();
        this.showBanner(
          `Star Core Ignited (${this.starCoresInserted}/${STAR_CORES_REQUIRED})! Citadel Power Rising`,
          3.0,
        );
      }
      this.emitHud();
      return;
    }

    if (!this.currentRayHit) return;
    const slot = this.inventory.hotbar[this.selectedSlot];
    if (!slot) return;

    // 2. Stamp 3D Architectural Blueprint!
    if (slot.kind === 'blueprint' && slot.blueprintId) {
      if (!consumeHotbarSlot(slot, this.mode)) {
        this.showBanner('No blueprint charges left — craft more in [C]', 1.8);
        return;
      }
      const origin = this.currentRayHit.placePos;
      const blueprint = getBlueprintBlocks(slot.blueprintId);
      let placed = 0;
      for (const item of blueprint) {
        const px = origin.x + item.dx;
        const py = origin.y + item.dy;
        const pz = origin.z + item.dz;
        if (!this.world.inBounds(px, py, pz)) continue;
        // Never overwrite player body
        if (
          Math.abs(px + 0.5 - this.body.x) < 0.7 &&
          Math.abs(pz + 0.5 - this.body.z) < 0.7 &&
          py >= Math.floor(this.body.y) &&
          py <= Math.floor(this.body.y + 1.7)
        ) {
          continue;
        }
        if (this.world.setBlock(px, py, pz, item.block, true)) {
          placed++;
        }
      }
      this.blocksPlaced += placed;
      this.swingAnim = 0.85;
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.26);
      soundEngine.playPlace(true);
      this.particles.burst(origin.x + 0.5, origin.y + 1.5, origin.z + 0.5, slot.accentColor, 22, 5.5, 1.2);
      this.rebuildDirtyChunks();
      this.showBanner(`Stamped ${slot.label} (${placed} blocks)!`, 2.0);
      this.emitHud();
      return;
    }

    // 3. Place single voxel block
    if (slot.kind === 'block' && slot.blockType !== undefined) {
      const p = this.currentRayHit.placePos;
      if (!this.world.inBounds(p.x, p.y, p.z)) return;
      // Prevent placing block directly inside player's collision box
      const overlapsPlayer =
        p.x + 1 > this.body.x - 0.32 &&
        p.x < this.body.x + 0.32 &&
        p.z + 1 > this.body.z - 0.32 &&
        p.z < this.body.z + 0.32 &&
        p.y + 1 > this.body.y &&
        p.y < this.body.y + 1.72;
      if (overlapsPlayer) return;

      if (!consumeHotbarSlot(slot, this.mode)) {
        this.showBanner(`Out of ${slot.label}`, 1.5);
        return;
      }

      if (this.world.setBlock(p.x, p.y, p.z, slot.blockType, true)) {
        this.blocksPlaced += 1;
        this.swingAnim = 0.7;
        soundEngine.playPlace(false);
        this.particles.burst(p.x + 0.5, p.y + 0.5, p.z + 0.5, slot.accentColor, 6, 2.5, 0.75);
        this.rebuildDirtyChunks();
        this.emitHud();
      }
    }
  }

  private damagePlayer(amount: number, knockX: number, knockZ: number): void {
    if (this.mode === 'creative' || this.hurtInvulnTimer > 0 || this.defeatDelayTimer > 0) return;
    this.inventory.hp = Math.max(0, this.inventory.hp - amount);
    this.hurtInvulnTimer = 0.65;
    this.damageFlash = 1.0;
    this.hitstopTimer = 0.045;
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.55);
    this.body.vx += knockX * 7.5;
    this.body.vz += knockZ * 7.5;
    this.body.vy = Math.max(this.body.vy, 3.8);
    soundEngine.playPlayerHurt();

    if (this.inventory.hp <= 0) {
      this.defeatDelayTimer = 0.55;
      this.showBanner('Your Aether Shield shattered...', 1.5);
    }
    this.emitHud();
  }

  private triggerGameOver(outcome: 'victory' | 'defeat'): void {
    const score = computeRunScore({
      blocksMined: this.blocksMined,
      blocksPlaced: this.blocksPlaced,
      crystalsHarvested: this.crystalsHarvested,
      enemiesDefeated: this.enemiesDefeated,
      starCoresForged: this.starCoresForged,
      victory: outcome === 'victory',
    });
    this.saveBestScore(score);
    this.runStats = {
      outcome,
      blocksMined: this.blocksMined,
      blocksPlaced: this.blocksPlaced,
      crystalsHarvested: this.crystalsHarvested,
      enemiesDefeated: this.enemiesDefeated,
      starCoresForged: this.starCoresForged,
      timeSurvivedSec: Math.round(this.runElapsedSec),
      score,
      bestScore: this.bestScore,
    };
    this.setPhase('gameover');
  }

  // --- Simulation Update ---

  private updateSentinels(simDt: number): void {
    // Difficulty ramp: gradually respawn sentinels in survival mode so world stays alive
    if (this.mode === 'survival' && this.sentinels.length < 6) {
      this.sentinelSpawnTimer -= simDt;
      if (this.sentinelSpawnTimer <= 0) {
        this.sentinelSpawnTimer = Math.max(10, 18 - this.runElapsedSec * 0.04);
        const angle = Math.random() * Math.PI * 2;
        const dist = 16 + Math.random() * 10;
        const sx = Math.max(-28, Math.min(28, Math.round(CITADEL_CENTER.x + Math.cos(angle) * dist)));
        const sz = Math.max(-28, Math.min(10, Math.round(CITADEL_CENTER.z + Math.sin(angle) * dist)));
        const roll = Math.random();
        const type: EnemyArchetype = roll < 0.45 ? 'stalker' : roll < 0.8 ? 'wisp' : 'warden';
        this.spawnSentinel(type, sx, sz);
      }
    }

    // Attack token pool: limit simultaneous telegraphed attacks to max 2 for fairness
    let activeAttackTokens = 0;
    for (const s of this.sentinels) {
      if (s.state === 'windup' || s.state === 'active') activeAttackTokens++;
    }

    for (let i = this.sentinels.length - 1; i >= 0; i--) {
      const s = this.sentinels[i];

      // Hit flash visual feedback
      if (s.hitFlashTimer > 0) {
        s.hitFlashTimer = Math.max(0, s.hitFlashTimer - simDt);
        for (const m of s.emissiveMaterials) {
          m.emissive.setHex(s.hitFlashTimer > 0 ? 0xffffff : s.baseEmissiveHex);
          m.emissiveIntensity = s.hitFlashTimer > 0 ? 3.0 : 1.45;
        }
      }

      // KO topple & dissolve transition
      if (s.state === 'ko') {
        s.koTimer -= simDt;
        const progress = 1 - Math.max(0, s.koTimer / 0.45);
        s.bodyGroup.rotation.x = progress * 1.35;
        s.bodyGroup.scale.setScalar(Math.max(0.05, 1 - progress * 0.85));
        (s.telegraphRing.material as THREE.MeshBasicMaterial).opacity = 0;
        if (s.koTimer <= 0) {
          this.scene.remove(s.group);
          this.sentinels.splice(i, 1);
        }
        continue;
      }

      const dx = this.body.x - s.x;
      const dz = this.body.z - s.z;
      const dist = Math.hypot(dx, dz);
      const dirX = dist > 0.01 ? dx / dist : 0;
      const dirZ = dist > 0.01 ? dz / dist : 1;

      s.attackCooldown = Math.max(0, s.attackCooldown - simDt);

      // Friction on knockback velocity
      s.vx *= Math.exp(-7 * simDt);
      s.vz *= Math.exp(-7 * simDt);

      let moveX = 0;
      let moveZ = 0;
      let ringOpacity = 0;
      let ringScale = 1;

      const aggroRange = this.mode === 'creative' ? 0 : s.archetype === 'wisp' ? 17 : 14;

      if (s.state === 'windup') {
        s.stateTimer -= simDt;
        const windupDur = s.archetype === 'warden' ? 0.72 : s.archetype === 'wisp' ? 0.6 : 0.48;
        const t = 1 - Math.max(0, s.stateTimer / windupDur);
        ringOpacity = 0.25 + t * 0.65;
        ringScale = 0.55 + t * 0.55;
        s.yaw = Math.atan2(dirX, dirZ);
        // Telegraph crouch / charge posture
        s.bodyGroup.scale.set(1 + t * 0.14, 1 - t * 0.18, 1 + t * 0.14);

        if (s.stateTimer <= 0) {
          s.state = 'active';
          s.hasDealtHit = false;
          s.stateTimer = s.archetype === 'stalker' ? 0.28 : 0.22;
          s.bodyGroup.scale.set(1, 1, 1);
          if (s.archetype === 'stalker') {
            s.vx = dirX * 10.5;
            s.vz = dirZ * 10.5;
          } else if (s.archetype === 'wisp') {
            this.fireWispProjectile(s);
          } else if (s.archetype === 'warden') {
            // Area-denial ground slam shockwave
            this.particles.burst(s.x, s.y + 0.5, s.z, 0xffa63d, 18, 6.0, 1.15);
            if (dist < 3.6 && Math.abs(this.body.y - s.y) < 2.2) {
              this.damagePlayer(22, dirX, dirZ);
              s.hasDealtHit = true;
            }
          }
        }
      } else if (s.state === 'active') {
        s.stateTimer -= simDt;
        ringOpacity = 0.8;
        if (s.archetype === 'stalker' && !s.hasDealtHit && dist < 1.85 && Math.abs(this.body.y - s.y) < 1.8) {
          this.damagePlayer(14, dirX, dirZ);
          s.hasDealtHit = true;
        }
        if (s.stateTimer <= 0) {
          s.state = 'recover';
          s.stateTimer = 0.55;
          s.attackCooldown = s.archetype === 'warden' ? 2.4 : s.archetype === 'wisp' ? 2.2 : 1.5;
        }
      } else if (s.state === 'recover') {
        s.stateTimer -= simDt;
        if (s.stateTimer <= 0) {
          s.state = 'chase';
        }
      } else if (dist < aggroRange) {
        // Distinct behavioral policies per archetype!
        s.state = 'chase';
        s.yaw = Math.atan2(dirX, dirZ);

        if (s.archetype === 'stalker') {
          // Chaser / Lunger
          if (dist < 3.6 && s.attackCooldown <= 0 && activeAttackTokens < 2) {
            s.state = 'windup';
            s.stateTimer = 0.48;
            activeAttackTokens++;
            soundEngine.playEnemyTelegraph();
          } else {
            moveX = dirX * 3.4;
            moveZ = dirZ * 3.4;
          }
        } else if (s.archetype === 'wisp') {
          // Orbiter / Ranged Kiter: circles at 8-12m distance
          const perpX = -dirZ * s.orbitDir;
          const perpZ = dirX * s.orbitDir;
          const radialPush = dist < 7.5 ? -2.2 : dist > 12 ? 2.4 : 0;
          moveX = perpX * 2.8 + dirX * radialPush;
          moveZ = perpZ * 2.8 + dirZ * radialPush;
          if (dist < 14 && s.attackCooldown <= 0 && activeAttackTokens < 2) {
            s.state = 'windup';
            s.stateTimer = 0.6;
            activeAttackTokens++;
            soundEngine.playEnemyTelegraph();
          }
        } else {
          // Iron Warden: steady heavy approach -> ground-slam telegraph
          if (dist < 3.4 && s.attackCooldown <= 0 && activeAttackTokens < 2) {
            s.state = 'windup';
            s.stateTimer = 0.72;
            activeAttackTokens++;
            soundEngine.playEnemyTelegraph();
          } else {
            moveX = dirX * 1.9;
            moveZ = dirZ * 1.9;
          }
        }
      } else {
        // Calm idle patrol orbit around home point
        s.state = 'patrol';
        const patAngle = this.elapsedSec * 0.45 + s.id * 1.7;
        const tx = s.homeX + Math.cos(patAngle) * 3.2;
        const tz = s.homeZ + Math.sin(patAngle) * 3.2;
        const pdx = tx - s.x;
        const pdz = tz - s.z;
        const plen = Math.hypot(pdx, pdz);
        if (plen > 0.25) {
          moveX = (pdx / plen) * 1.25;
          moveZ = (pdz / plen) * 1.25;
          s.yaw = Math.atan2(pdx, pdz);
        }
      }

      const nextX = s.x + (moveX + s.vx) * simDt;
      const nextZ = s.z + (moveZ + s.vz) * simDt;
      const nextGround = this.world.getSurfaceY(nextX, nextZ);

      if (s.archetype === 'wisp') {
        s.x = Math.max(-32, Math.min(32, nextX));
        s.z = Math.max(-32, Math.min(32, nextZ));
        const desiredY = Math.max(nextGround + 0.6, 10.5);
        s.y = THREE.MathUtils.damp(s.y, desiredY, 4, simDt);
      } else if (Math.abs(nextGround - s.y) <= 2.2) {
        s.x = Math.max(-32, Math.min(32, nextX));
        s.z = Math.max(-32, Math.min(32, nextZ));
        s.y = THREE.MathUtils.damp(s.y, nextGround, 10, simDt);
      }

      const speed = Math.hypot(moveX + s.vx, moveZ + s.vz);
      s.gaitPhase += speed * simDt * 3.2;
      s.group.position.set(s.x, s.y, s.z);
      s.group.rotation.y = s.yaw;
      if (s.state !== 'windup') {
        s.bodyGroup.position.y =
          s.archetype === 'wisp'
            ? Math.sin(this.elapsedSec * 3.1 + s.id) * 0.24
            : Math.abs(Math.sin(s.gaitPhase)) * 0.1;
        s.bodyGroup.scale.set(1, 1, 1);
      }

      const ringMat = s.telegraphRing.material as THREE.MeshBasicMaterial;
      ringMat.opacity = ringOpacity;
      s.telegraphRing.scale.setScalar(ringScale);
    }

    // Update enemy plasma projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= simDt;
      p.x += p.vx * simDt;
      p.y += p.vy * simDt;
      p.z += p.vz * simDt;
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.rotation.y += simDt * 6;

      const hitPlayer =
        Math.hypot(p.x - this.body.x, p.z - this.body.z) < 0.72 &&
        p.y >= this.body.y &&
        p.y <= this.body.y + 1.75;
      const hitBlock = this.world.getBlock(p.x, p.y, p.z) !== BlockType.Air &&
        !BLOCK_DEFS[this.world.getBlock(p.x, p.y, p.z)]?.liquid;

      if (hitPlayer) {
        const len = Math.max(0.01, Math.hypot(p.vx, p.vz));
        this.damagePlayer(15, p.vx / len, p.vz / len);
      }

      if (hitPlayer || hitBlock || p.life <= 0) {
        this.particles.burst(p.x, p.y, p.z, 0x38e8ff, 8, 3.6, 0.8);
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private fireWispProjectile(s: SentinelActor): void {
    const startY = s.y + 1.45;
    const dx = this.body.x - s.x;
    const dy = this.body.y + 1.15 - startY;
    const dz = this.body.z - s.z;
    const len = Math.max(0.01, Math.hypot(dx, dy, dz));
    const speed = 11.5;

    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshBasicMaterial({ color: 0x56f5ff }),
    );
    mesh.position.set(s.x, startY, s.z);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      x: s.x,
      y: startY,
      z: s.z,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      vz: (dz / len) * speed,
      life: 2.6,
    });
  }

  private updatePlaying(dt: number): void {
    // Tick visual effects even during sim hitstop
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.8);
    if (this.shakeTrauma > 0) this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
    if (this.swingAnim > 0) this.swingAnim = Math.max(0, this.swingAnim - dt * 4.8);
    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer -= dt;
      if (this.statusBannerTimer <= 0) {
        this.statusBanner = null;
        this.emitHud();
      }
    }

    if (this.defeatDelayTimer > 0) {
      this.defeatDelayTimer -= dt;
      if (this.defeatDelayTimer <= 0) {
        this.triggerGameOver('defeat');
      }
      return;
    }

    // Real simulation hitstop freeze on heavy hits/shatters
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    this.runElapsedSec += dt;
    this.veinCooldown = Math.max(0, this.veinCooldown - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.hurtInvulnTimer = Math.max(0, this.hurtInvulnTimer - dt);

    // Keyboard look support (Arrow keys) for effortless navigation with or without Pointer Lock
    const turnSpeed = 2.05;
    if (this.keysHeld.has('ArrowLeft')) this.yaw += turnSpeed * dt;
    if (this.keysHeld.has('ArrowRight')) this.yaw -= turnSpeed * dt;
    if (this.keysHeld.has('ArrowUp')) this.pitch = Math.min(1.42, this.pitch + 1.5 * dt);
    if (this.keysHeld.has('ArrowDown')) this.pitch = Math.max(-1.42, this.pitch - 1.5 * dt);

    // Movement intent relative to yaw
    const moveF = (this.keysHeld.has('KeyW') ? 1 : 0) - (this.keysHeld.has('KeyS') ? 1 : 0);
    const moveR = (this.keysHeld.has('KeyD') ? 1 : 0) - (this.keysHeld.has('KeyA') ? 1 : 0);
    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    _tmpVec.set(0, 0, 0);
    _tmpVec.addScaledVector(_forward, moveF);
    _tmpVec.addScaledVector(_right, moveR);
    const hasMove = _tmpVec.lengthSq() > 0.001;
    if (hasMove) _tmpVec.normalize();

    const sprinting = (this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight')) && hasMove && this.stamina > 6;
    const baseSpeed = this.isFlying ? 11.5 : sprinting ? 8.8 : 6.0;
    const targetVx = _tmpVec.x * baseSpeed;
    const targetVz = _tmpVec.z * baseSpeed;

    const accel = this.body.onGround || this.isFlying ? 15 : 6.5;
    this.body.vx = THREE.MathUtils.damp(this.body.vx, targetVx, accel, dt);
    this.body.vz = THREE.MathUtils.damp(this.body.vz, targetVz, accel, dt);

    // Jump buffering & coyote time
    if (this.keysJustPressed.has('Space')) {
      this.jumpBufferTimer = 0.13;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.body.onGround) {
      this.coyoteTimer = 0.11;
      this.doubleJumpReady = true;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    let isGliding = false;
    if (this.isFlying) {
      const flyY =
        (this.keysHeld.has('Space') ? 1 : 0) -
        (this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ControlLeft') ? 1 : 0);
      this.body.vy = THREE.MathUtils.damp(this.body.vy, flyY * 8.5, 10, dt);
      this.stamina = Math.min(this.maxStamina, this.stamina + 35 * dt);
    } else {
      if (this.jumpBufferTimer > 0 && (this.coyoteTimer > 0 || this.body.inWater)) {
        this.body.vy = 8.4;
        this.body.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        soundEngine.playJump(false);
      } else if (
        this.keysJustPressed.has('Space') &&
        !this.body.onGround &&
        this.doubleJumpReady &&
        this.stamina >= 18
      ) {
        // Signature TerraCraft mid-air Aether Double-Jump Boost!
        this.body.vy = 7.9;
        this.doubleJumpReady = false;
        this.stamina -= 18;
        soundEngine.playJump(true);
        this.particles.burst(this.body.x, this.body.y + 0.1, this.body.z, 0x5ef2ff, 10, 3.2, 0.8);
      } else if (this.keysHeld.has('Space') && !this.body.onGround && this.body.vy < -1.2 && this.stamina > 4) {
        // Aether Thruster Glide
        isGliding = true;
        this.body.vy = Math.max(this.body.vy, -2.4);
        this.stamina = Math.max(0, this.stamina - 22 * dt);
      } else {
        const grav = this.body.inWater ? 8.5 : 22.5;
        this.body.vy = Math.max(-24, this.body.vy - grav * dt);
      }

      if (sprinting) {
        this.stamina = Math.max(0, this.stamina - 16 * dt);
      } else if (!isGliding) {
        this.stamina = Math.min(this.maxStamina, this.stamina + 24 * dt);
      }
    }

    this.world.stepPlayerBody(this.body, dt, this.isFlying);

    // Distance-synced walk bob
    const horizSpeed = Math.hypot(this.body.vx, this.body.vz);
    if (this.body.onGround && horizSpeed > 0.35) {
      this.walkBobPhase += horizSpeed * dt * 1.85;
    }

    // Dynamic FOV sprint / glide kick
    const targetFov = sprinting || isGliding || this.isFlying ? 73 : 68;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 8, dt);
      this.camera.updateProjectionMatrix();
    }

    // Position first-person camera with decaying trauma^2 shake
    const eye = this.getEyePosition();
    const bobY = this.body.onGround ? Math.sin(this.walkBobPhase * 2) * 0.045 * Math.min(1, horizSpeed / 5) : 0;
    const shakeAmt = this.shakeTrauma * this.shakeTrauma;
    const shakeYaw = (Math.random() - 0.5) * 0.045 * shakeAmt;
    const shakePitch = (Math.random() - 0.5) * 0.045 * shakeAmt;

    this.camera.position.set(eye.x, eye.y + bobY, eye.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw + shakeYaw;
    this.camera.rotation.x = this.pitch + shakePitch;
    this.camera.rotation.z = Math.sin(this.walkBobPhase) * 0.008 * Math.min(1, horizSpeed / 6);

    // Animate first-person Starforge Gauntlet viewmodel
    const swingCurve = Math.sin(this.swingAnim * Math.PI);
    this.viewmodel.group.position.set(
      0.5 - swingCurve * 0.14,
      -0.38 - Math.abs(Math.sin(this.walkBobPhase)) * 0.025 - swingCurve * 0.08,
      -0.74 - swingCurve * 0.12,
    );
    this.viewmodel.group.rotation.set(
      0.15 - swingCurve * 0.85,
      -0.32 + swingCurve * 0.28,
      0.08 + swingCurve * 0.2,
    );
    this.viewmodel.crystalMesh.rotation.y += dt * 2.4;

    // Raycast targeted voxel & enemy
    this.getLookDirection(_lookDir);
    this.currentRayHit = this.world.raycast(eye.x, eye.y, eye.z, _lookDir.x, _lookDir.y, _lookDir.z, 6.5);
    const targetedEnemy = this.findTargetedSentinel(eye, _lookDir, 6.0);

    // Check proximity to Starforge Citadel Altar
    const altarDist = Math.hypot(
      this.body.x - (CITADEL_CENTER.x + 0.5),
      this.body.z - (CITADEL_CENTER.z + 0.5),
    );
    this.nearAltar = altarDist < 5.5;

    if (targetedEnemy) {
      this.currentTarget = {
        kind: 'enemy',
        name: targetedEnemy.name,
        sublabel: `${Math.max(0, Math.round(targetedEnemy.hp))}/${targetedEnemy.maxHp} HP`,
        hpRatio: Math.max(0, targetedEnemy.hp / targetedEnemy.maxHp),
      };
      this.highlightWire.visible = false;
      this.placementGhost.visible = false;
    } else if (this.nearAltar && this.inventory.resources.starCore > 0) {
      this.currentTarget = {
        kind: 'altar',
        name: 'Starforge Citadel Altar',
        sublabel: 'Press [E] or RMB to Insert Star Core',
      };
      this.highlightWire.visible = false;
      this.placementGhost.visible = false;
    } else if (this.currentRayHit) {
      const def = BLOCK_DEFS[this.currentRayHit.blockType];
      this.currentTarget = {
        kind: 'block',
        name: def.name,
        sublabel: def.veinMineable ? 'LMB Mine · Q Vein-Mine' : 'LMB Mine · RMB Place',
      };
      this.highlightWire.visible = true;
      this.highlightWire.position.set(
        this.currentRayHit.blockPos.x + 0.5,
        this.currentRayHit.blockPos.y + 0.5,
        this.currentRayHit.blockPos.z + 0.5,
      );

      const slot = this.inventory.hotbar[this.selectedSlot];
      if (slot && (slot.kind === 'block' || slot.kind === 'blueprint')) {
        this.placementGhost.visible = true;
        this.placementGhost.position.set(
          this.currentRayHit.placePos.x + 0.5,
          this.currentRayHit.placePos.y + 0.5,
          this.currentRayHit.placePos.z + 0.5,
        );
        (this.placementGhost.material as THREE.MeshBasicMaterial).color.set(slot.accentColor);
      } else {
        this.placementGhost.visible = false;
      }
    } else {
      this.currentTarget = null;
      this.highlightWire.visible = false;
      this.placementGhost.visible = false;
    }

    // Consume edge-triggered & held combat/mining/placing intents
    if (this.mouseLeftJustPressed || this.mouseLeftHeld || this.keysJustPressed.has('KeyF')) {
      this.performPrimaryAction();
    }
    if (this.mouseRightJustPressed || this.keysJustPressed.has('KeyE')) {
      this.performSecondaryAction();
    }
    if (this.keysJustPressed.has('KeyQ')) {
      this.performVeinMinePulse();
    }

    this.updateSentinels(dt);
    this.streamInfiniteChunks();

    // Clear single-frame edges
    this.keysJustPressed.clear();
    this.mouseLeftJustPressed = false;
    this.mouseRightJustPressed = false;
  }

  private updateTitleFlyover(): void {
    // Cinematic smooth spline orbit sweeping over the sunlit Emerald Highlands, Citadel Spire & Floating Sky Island
    const t = this.elapsedSec * 0.16;
    const camX = Math.sin(t) * 26 + 4;
    const camZ = Math.cos(t) * 24 + 6;
    const camY = 20.5 + Math.sin(t * 1.4) * 2.5;
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(CITADEL_CENTER.x + 2, CITADEL_CENTER.y + 5.5, CITADEL_CENTER.z);
    this.viewmodel.group.visible = false;
    this.highlightWire.visible = false;
    this.placementGhost.visible = false;
  }

  // --- Main Render Loop with Software-WebGL afterDraw() Pacing ---

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.phase !== 'paused') {
      this.elapsedSec += dt;
      this.beacon.update(this.elapsedSec, dt, this.starCoresInserted);
      this.motes.update(this.elapsedSec);
      this.particles.update(dt);
    }

    if (this.phase === 'intro' || this.phase === 'title') {
      this.updateTitleFlyover();
    } else if (this.phase === 'playing') {
      this.updatePlaying(dt);
      this.hudThrottleTimer += dt;
      if (this.hudThrottleTimer >= 0.12) {
        this.hudThrottleTimer = 0;
        this.emitHud();
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  private emitHud(): void {
    const score = computeRunScore({
      blocksMined: this.blocksMined,
      blocksPlaced: this.blocksPlaced,
      crystalsHarvested: this.crystalsHarvested,
      enemiesDefeated: this.enemiesDefeated,
      starCoresForged: this.starCoresForged,
      victory: this.starCoresInserted >= STAR_CORES_REQUIRED,
    });

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      hp: Math.round(this.inventory.hp),
      maxHp: this.inventory.maxHp,
      stamina: Math.round(this.stamina),
      maxStamina: this.maxStamina,
      veinCooldown: this.veinCooldown,
      veinMaxCooldown: this.veinMaxCooldown,
      selectedSlot: this.selectedSlot,
      hotbar: this.inventory.hotbar.map((s) => ({ ...s })),
      resources: { ...this.inventory.resources },
      bladeTier: this.inventory.bladeTier,
      starCoresInserted: this.starCoresInserted,
      starCoresRequired: STAR_CORES_REQUIRED,
      timePreset: this.timePreset,
      isFlying: this.isFlying,
      isPointerLocked: this.isPointerLocked,
      isMuted: soundEngine.isMuted(),
      biomeName: this.world.getBiomeName(this.body.x, this.body.z),
      loadedChunks: this.world.getLoadedChunkCount(),
      playerCoords: {
        x: Math.round(this.body.x),
        y: Math.round(this.body.y),
        z: Math.round(this.body.z),
      },
      score,
      blocksMined: this.blocksMined,
      enemiesDefeated: this.enemiesDefeated,
      target: this.currentTarget ? { ...this.currentTarget } : null,
      statusBanner: this.statusBanner,
      nearAltar: this.nearAltar,
      damageFlash: this.damageFlash,
      runStats: this.runStats,
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();

    for (const pair of this.chunkMeshes.values()) {
      pair.opaque?.geometry.dispose();
      pair.transparent?.geometry.dispose();
    }
    this.opaqueMat.dispose();
    this.transparentMat.dispose();
    this.atlas.dispose();
    this.particles.dispose();
    this.motes.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
