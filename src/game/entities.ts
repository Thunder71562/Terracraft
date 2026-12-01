import * as THREE from 'three';
import { EnemyArchetype } from './types';

export interface CitadelBeaconRig {
  group: THREE.Group;
  core: THREE.Mesh;
  outerRing: THREE.Group;
  innerRing: THREE.Group;
  coreOrbs: THREE.Mesh[];
  beam: THREE.Mesh;
  beaconLight: THREE.PointLight;
  update: (elapsed: number, dt: number, insertedCores: number) => void;
}

export function createCitadelBeacon(x: number, y: number, z: number): CitadelBeaconRig {
  const group = new THREE.Group();
  group.position.set(x + 0.5, y + 6.8, z + 0.5);

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xdca54a,
    metalness: 0.85,
    roughness: 0.22,
  });

  const obsidianMat = new THREE.MeshStandardMaterial({
    color: 0x26223a,
    metalness: 0.35,
    roughness: 0.65,
  });

  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0x5ef2ff,
    emissive: 0x1fc8e8,
    emissiveIntensity: 1.35,
    roughness: 0.16,
    metalness: 0.2,
  });

  // Central faceted Aether Crystal core
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), crystalMat);
  group.add(core);

  // Outer gilded ring with 4 cardinal obsidian rune lugs
  const outerRing = new THREE.Group();
  const outerTorus = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.13, 10, 32), goldMat);
  outerRing.add(outerTorus);
  const lugGeo = new THREE.BoxGeometry(0.45, 0.45, 0.38);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const lug = new THREE.Mesh(lugGeo, obsidianMat);
    lug.position.set(Math.cos(a) * 2.55, Math.sin(a) * 2.55, 0);
    lug.rotation.z = a;
    outerRing.add(lug);
  }
  group.add(outerRing);

  // Inner counter-rotating ring
  const innerRing = new THREE.Group();
  const innerTorus = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.09, 8, 28), obsidianMat);
  innerRing.add(innerTorus);
  group.add(innerRing);

  // 3 Star Core socket orbs that ignite gold-cyan as player inserts Star Cores
  const coreOrbs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0x3b4257,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.28,
      metalness: 0.5,
    });
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), orbMat);
    const angle = (i * Math.PI * 2) / 3;
    orb.position.set(Math.cos(angle) * 3.4, -1.2, Math.sin(angle) * 3.4);
    group.add(orb);
    coreOrbs.push(orb);
  }

  // Skyward Starforge Beacon light shaft (intensifies with inserted cores)
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x4ae8ff,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.85, 28, 12, 1, true), beamMat);
  beam.position.y = 11.5;
  group.add(beam);

  const beaconLight = new THREE.PointLight(0x4be6ff, 2.2, 22, 1.5);
  group.add(beaconLight);

  return {
    group,
    core,
    outerRing,
    innerRing,
    coreOrbs,
    beam,
    beaconLight,
    update(elapsed: number, dt: number, insertedCores: number) {
      const speedBoost = 1 + insertedCores * 0.55;
      core.rotation.y += dt * 0.9 * speedBoost;
      core.position.y = Math.sin(elapsed * 2.1) * 0.22;

      outerRing.rotation.x = Math.sin(elapsed * 0.55) * 0.45 + 0.65;
      outerRing.rotation.y += dt * 0.55 * speedBoost;

      innerRing.rotation.z += dt * 0.85 * speedBoost;
      innerRing.rotation.x = Math.cos(elapsed * 0.7) * 0.6;

      coreOrbs.forEach((orb, idx) => {
        const a = elapsed * (0.7 + idx * 0.1) + (idx * Math.PI * 2) / 3;
        orb.position.set(Math.cos(a) * 3.3, -1.1 + Math.sin(elapsed * 2.4 + idx) * 0.25, Math.sin(a) * 3.3);
        orb.rotation.y += dt * 1.6;
        const lit = idx < insertedCores;
        const mat = orb.material as THREE.MeshStandardMaterial;
        mat.color.setHex(lit ? 0xffe484 : 0x3b4257);
        mat.emissive.setHex(lit ? 0xffb733 : 0x101828);
        mat.emissiveIntensity = lit ? 1.5 : 0.15;
      });

      beamMat.opacity = 0.12 + insertedCores * 0.12;
      const beamScale = 1 + insertedCores * 0.35;
      beam.scale.set(beamScale, 1, beamScale);
      beaconLight.intensity = 2.2 + insertedCores * 1.4;
    },
  };
}

export interface SentinelActor {
  id: number;
  archetype: EnemyArchetype;
  name: string;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  telegraphRing: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  radius: number;
  height: number;
  state: 'patrol' | 'chase' | 'windup' | 'active' | 'recover' | 'ko';
  stateTimer: number;
  attackCooldown: number;
  hitFlashTimer: number;
  koTimer: number;
  homeX: number;
  homeZ: number;
  orbitDir: number;
  hasDealtHit: boolean;
  emissiveMaterials: THREE.MeshStandardMaterial[];
  baseEmissiveHex: number;
  gaitPhase: number;
}

function createContactShadow(radius: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x050810,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 18), mat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.03;
  return disc;
}

function createTelegraphRing(radius: number, colorHex: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.72, radius, 24), mat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  return ring;
}

export function createSentinelActor(
  id: number,
  archetype: EnemyArchetype,
  x: number,
  y: number,
  z: number,
): SentinelActor {
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const emissiveMaterials: THREE.MeshStandardMaterial[] = [];
  let name = 'Obsidian Stalker';
  let maxHp = 60;
  let radius = 0.58;
  let height = 1.65;
  let baseEmissiveHex = 0xff3a55;
  let telegraphRadius = 1.5;

  if (archetype === 'stalker') {
    name = 'Obsidian Stalker';
    maxHp = 55;
    radius = 0.55;
    height = 1.5;
    baseEmissiveHex = 0xff3b5c;
    telegraphRadius = 1.65;

    const hullMat = new THREE.MeshStandardMaterial({ color: 0x262436, roughness: 0.78, metalness: 0.22 });
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x45415e, roughness: 0.38, metalness: 0.6 });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0xff5470,
      emissive: 0xff2c4d,
      emissiveIntensity: 1.4,
      roughness: 0.15,
    });
    emissiveMaterials.push(visorMat);

    // 7-part composite hunched hunter (bottom-center pivot)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 0.96), hullMat);
    torso.position.set(0, 0.84, 0);
    bodyGroup.add(torso);

    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.55, 4), armorMat);
    crest.position.set(0, 1.24, -0.15);
    crest.rotation.x = -0.35;
    bodyGroup.add(crest);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.38, 0.52), armorMat);
    head.position.set(0, 1.02, 0.52);
    bodyGroup.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.12), visorMat);
    visor.position.set(0, 1.06, 0.76);
    bodyGroup.add(visor);

    // 4 articulated stance legs
    const legGeo = new THREE.BoxGeometry(0.18, 0.62, 0.22);
    const legOffsets = [
      [-0.28, 0.31, 0.32],
      [0.28, 0.31, 0.32],
      [-0.28, 0.31, -0.34],
      [0.28, 0.31, -0.34],
    ];
    for (const [lx, ly, lz] of legOffsets) {
      const leg = new THREE.Mesh(legGeo, hullMat);
      leg.position.set(lx, ly, lz);
      bodyGroup.add(leg);
    }
  } else if (archetype === 'wisp') {
    name = 'Aether Wisp';
    maxHp = 45;
    radius = 0.55;
    height = 1.9;
    baseEmissiveHex = 0x38e8ff;
    telegraphRadius = 1.4;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0xcfa04c, roughness: 0.25, metalness: 0.85 });
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x2a3145, roughness: 0.68, metalness: 0.3 });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x7ef7ff,
      emissive: 0x22d5f5,
      emissiveIntensity: 1.55,
      roughness: 0.12,
    });
    emissiveMaterials.push(coreMat);

    // 6-part floating crystalline sentinel
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.44, 0), coreMat);
    core.position.y = 1.45;
    bodyGroup.add(core);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.06, 8, 20), frameMat);
    halo.position.y = 1.45;
    halo.rotation.x = Math.PI / 3;
    bodyGroup.add(halo);

    const vaneGeo = new THREE.BoxGeometry(0.16, 0.62, 0.12);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const vane = new THREE.Mesh(vaneGeo, slateMat);
      vane.position.set(Math.cos(a) * 0.66, 1.45, Math.sin(a) * 0.66);
      vane.rotation.y = -a;
      bodyGroup.add(vane);
    }
  } else {
    // Iron Warden
    name = 'Iron Warden';
    maxHp = 110;
    radius = 0.78;
    height = 2.3;
    baseEmissiveHex = 0xff9b30;
    telegraphRadius = 3.2;

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x4b5361, roughness: 0.8, metalness: 0.18 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xc2893e, roughness: 0.3, metalness: 0.82 });
    const furnaceMat = new THREE.MeshStandardMaterial({
      color: 0xffc864,
      emissive: 0xff7b1c,
      emissiveIntensity: 1.45,
      roughness: 0.2,
    });
    emissiveMaterials.push(furnaceMat);

    // 9-part heavy armored golem
    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.96, 0.72), stoneMat);
    chest.position.set(0, 1.38, 0);
    bodyGroup.add(chest);

    const furnace = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.42, 0.16), furnaceMat);
    furnace.position.set(0, 1.38, 0.34);
    bodyGroup.add(furnace);

    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.46, 0.52), bronzeMat);
    helm.position.set(0, 2.08, 0.04);
    bodyGroup.add(helm);

    const eyeSlit = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, 0.1), furnaceMat);
    eyeSlit.position.set(0, 2.1, 0.28);
    bodyGroup.add(eyeSlit);

    // Twin bronze pauldrons + heavy stone hammer arms
    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.66), bronzeMat);
      pauldron.position.set(side * 0.76, 1.72, 0);
      bodyGroup.add(pauldron);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.96, 0.36), stoneMat);
      arm.position.set(side * 0.78, 1.06, 0.12);
      bodyGroup.add(arm);

      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.86, 0.42), stoneMat);
      leg.position.set(side * 0.32, 0.43, 0);
      bodyGroup.add(leg);
    }
  }

  group.add(createContactShadow(radius * 1.15));
  const telegraphRing = createTelegraphRing(telegraphRadius, baseEmissiveHex);
  group.add(telegraphRing);

  return {
    id,
    archetype,
    name,
    group,
    bodyGroup,
    telegraphRing,
    x,
    y,
    z,
    vx: 0,
    vz: 0,
    yaw: 0,
    hp: maxHp,
    maxHp,
    radius,
    height,
    state: 'patrol',
    stateTimer: 0.6,
    attackCooldown: 1.2,
    hitFlashTimer: 0,
    koTimer: 0,
    homeX: x,
    homeZ: z,
    orbitDir: id % 2 === 0 ? 1 : -1,
    hasDealtHit: false,
    emissiveMaterials,
    baseEmissiveHex,
    gaitPhase: id * 1.3,
  };
}

export interface ToolViewmodelRig {
  group: THREE.Group;
  crystalMesh: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
  setTier: (tier: number) => void;
}

export function createToolViewmodel(): ToolViewmodelRig {
  const group = new THREE.Group();

  const shaftMat = new THREE.MeshStandardMaterial({
    color: 0x3b2a20,
    roughness: 0.78,
    metalness: 0.1,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x566070,
    roughness: 0.28,
    metalness: 0.84,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xdca54a,
    roughness: 0.22,
    metalness: 0.9,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0x56f2ff,
    emissive: 0x22d5f5,
    emissiveIntensity: 1.3,
    roughness: 0.15,
    metalness: 0.2,
  });

  // 7-part Sleek Starforge Pick-Blade with orbiting collar & crystal core
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.56, 8), shaftMat);
  handle.position.set(0, -0.1, 0);
  group.add(handle);

  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), goldMat);
  pommel.position.set(0, -0.38, 0);
  group.add(pommel);

  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.028, 0.075), goldMat);
  guard.position.set(0, 0.16, 0);
  group.add(guard);

  const headCore = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.072, 0.12), metalMat);
  headCore.position.set(0, 0.21, -0.01);
  group.add(headCore);

  const frontPick = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.3, 4), metalMat);
  frontPick.rotation.x = -Math.PI / 2 - 0.12;
  frontPick.position.set(0, 0.21, -0.2);
  group.add(frontPick);

  const backSpike = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.12, 4), goldMat);
  backSpike.rotation.x = Math.PI / 2 + 0.1;
  backSpike.position.set(0, 0.21, 0.1);
  group.add(backSpike);

  const crystalMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.056, 0), crystalMat);
  crystalMesh.position.set(0, 0.285, -0.02);
  group.add(crystalMesh);

  group.position.set(0.5, -0.38, -0.74);
  group.rotation.set(0.15, -0.32, 0.08);

  return {
    group,
    crystalMesh,
    crystalMat,
    setTier(tier: number) {
      if (tier >= 2) {
        crystalMat.color.setHex(0xffe480);
        crystalMat.emissive.setHex(0xffae2b);
        crystalMat.emissiveIntensity = 1.75;
        crystalMesh.scale.setScalar(1.25);
      } else {
        crystalMat.color.setHex(0x56f2ff);
        crystalMat.emissive.setHex(0x22d5f5);
        crystalMat.emissiveIntensity = 1.3;
        crystalMesh.scale.setScalar(1);
      }
    },
  };
}

/** Zero-GC Pooled Particle Ring Buffer using InstancedMesh */
export class VoxelParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private readonly capacity: number;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly scale: Float32Array;
  private readonly spin: Float32Array;
  private cursor = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();

  constructor(capacity = 220) {
    this.capacity = capacity;
    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.pz = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.scale = new Float32Array(capacity);
    this.spin = new Float32Array(capacity);

    const geo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.15,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.frustumCulled = false;

    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.tmpColor.setHex(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  burst(
    x: number,
    y: number,
    z: number,
    colorHex: string | number,
    count = 12,
    speed = 4.2,
    size = 1.0,
  ): void {
    this.tmpColor.set(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;

      this.px[idx] = x + (Math.random() - 0.5) * 0.45;
      this.py[idx] = y + (Math.random() - 0.5) * 0.45;
      this.pz[idx] = z + (Math.random() - 0.5) * 0.45;

      const angle = Math.random() * Math.PI * 2;
      const horiz = (0.35 + Math.random() * 0.85) * speed;
      this.vx[idx] = Math.cos(angle) * horiz;
      this.vy[idx] = (0.45 + Math.random() * 0.85) * speed;
      this.vz[idx] = Math.sin(angle) * horiz;

      const ml = 0.35 + Math.random() * 0.35;
      this.life[idx] = ml;
      this.maxLife[idx] = ml;
      this.scale[idx] = (0.65 + Math.random() * 0.6) * size;
      this.spin[idx] = Math.random() * Math.PI * 2;

      this.mesh.setColorAt(idx, this.tmpColor);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      anyChanged = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      this.vy[i] -= 14.5 * dt;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      this.spin[i] += dt * 7;

      const t = this.life[i] / this.maxLife[i];
      const s = this.scale[i] * t;
      this.dummy.position.set(this.px[i], this.py[i], this.pz[i]);
      this.dummy.rotation.set(this.spin[i], this.spin[i] * 0.7, 0);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (anyChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

export interface AmbientMotesRig {
  mesh: THREE.InstancedMesh;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export function createAmbientMotes(count = 64): AmbientMotesRig {
  const geo = new THREE.OctahedronGeometry(0.08, 0);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffe8a6,
    transparent: true,
    opacity: 0.78,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;

  const basePos = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (i % 7) * 0.4;
    const dist = 4 + ((i * 19) % 28);
    basePos[i * 3] = Math.cos(angle) * dist;
    basePos[i * 3 + 1] = 10 + ((i * 7) % 13);
    basePos[i * 3 + 2] = Math.sin(angle) * dist + 2;
    phase[i] = i * 0.85;
    color.setHex(i % 2 === 0 ? 0xffe08a : 0x6ff2ff);
    mesh.setColorAt(i, color);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  return {
    mesh,
    update(elapsed: number) {
      for (let i = 0; i < count; i++) {
        const p = phase[i];
        const bx = basePos[i * 3] + Math.sin(elapsed * 0.45 + p) * 1.4;
        const by = basePos[i * 3 + 1] + Math.sin(elapsed * 0.9 + p * 1.3) * 0.8;
        const bz = basePos[i * 3 + 2] + Math.cos(elapsed * 0.38 + p) * 1.4;
        const s = 0.7 + 0.4 * Math.sin(elapsed * 2.2 + p);
        dummy.position.set(bx, by, bz);
        dummy.rotation.y = elapsed + p;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
