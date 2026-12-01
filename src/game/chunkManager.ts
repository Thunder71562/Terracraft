import { isBlockSolid } from './blocks';
import { hash2D, hash3D, sampleTerrainColumn, WATER_LEVEL } from './noise';
import { BlockType } from './types';

export const CHUNK_SIZE = 16;
export const WORLD_HEIGHT = 40;

export const SPAWN_POINT = { x: 0.5, y: 13.2, z: 20.5 };
export const CITADEL_CENTER = { x: 0, y: 12, z: -8 };

export interface VoxelChunk {
  cx: number;
  cz: number;
  key: string;
  data: Uint8Array;
  dirty: boolean;
  modified: boolean;
  lastAccessTick: number;
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function worldToChunkCoord(w: number): number {
  return Math.floor(w / CHUNK_SIZE);
}

export function worldToLocalCoord(w: number): number {
  const m = w % CHUNK_SIZE;
  return m < 0 ? m + CHUNK_SIZE : m;
}

function localIndex(lx: number, y: number, lz: number): number {
  return (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
}

/**
 * Dynamic Chunk Management System for an infinite procedural voxel world.
 * Streams 16x40x16 chunks in concentric distance rings around the player,
 * unloads distant unmodified chunks to keep memory bounded, and persists
 * player edits cleanly across chunk reload cycles.
 */
export class ChunkManager {
  readonly seed: number;
  readonly chunks = new Map<string, VoxelChunk>();
  readonly dirtyChunks = new Set<string>();
  /** Persistent player block edits keyed by "x,y,z" so edits survive chunk unloads */
  readonly persistentEdits = new Map<string, BlockType>();
  private tickCounter = 0;

  constructor(seed = 7441) {
    this.seed = seed;
  }

  getLoadedChunkCount(): number {
    return this.chunks.size;
  }

  hasChunk(cx: number, cz: number): boolean {
    return this.chunks.has(chunkKey(cx, cz));
  }

  getChunk(cx: number, cz: number): VoxelChunk | undefined {
    const c = this.chunks.get(chunkKey(cx, cz));
    if (c) c.lastAccessTick = this.tickCounter;
    return c;
  }

  /** Ensures chunk (cx, cz) is generated and stored; returns it */
  ensureChunk(cx: number, cz: number): VoxelChunk {
    const key = chunkKey(cx, cz);
    const existing = this.chunks.get(key);
    if (existing) {
      existing.lastAccessTick = this.tickCounter;
      return existing;
    }

    const chunk: VoxelChunk = {
      cx,
      cz,
      key,
      data: new Uint8Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE),
      dirty: true,
      modified: false,
      lastAccessTick: this.tickCounter,
    };

    this.generateChunkTerrain(chunk);
    this.applyOriginLandmarksToChunk(chunk);
    this.applyPersistentEditsToChunk(chunk);

    this.chunks.set(key, chunk);
    this.dirtyChunks.add(key);

    // Mark adjacent already-loaded chunks dirty so chunk-seam faces cull cleanly
    const neighbors: Array<[number, number]> = [
      [cx + 1, cz],
      [cx - 1, cz],
      [cx, cz + 1],
      [cx, cz - 1],
    ];
    for (const [nx, nz] of neighbors) {
      const nKey = chunkKey(nx, nz);
      const nb = this.chunks.get(nKey);
      if (nb) {
        nb.dirty = true;
        this.dirtyChunks.add(nKey);
      }
    }

    return chunk;
  }

  /**
   * Streams chunks around (worldX, worldZ) in closest-first ring order and
   * unloads chunks outside unloadRadius to keep memory & GPU draw calls bounded.
   * Returns keys of unloaded chunks so the renderer can dispose their geometries.
   */
  updateAround(
    worldX: number,
    worldZ: number,
    loadRadius = 3,
    unloadRadius = 5,
    maxGeneratePerCall = 3,
  ): { generated: string[]; unloaded: string[] } {
    this.tickCounter += 1;
    const centerCx = worldToChunkCoord(Math.floor(worldX));
    const centerCz = worldToChunkCoord(Math.floor(worldZ));

    // 1. Collect missing chunks inside loadRadius, sorted closest-first
    const candidates: Array<{ cx: number; cz: number; distSq: number }> = [];
    for (let dz = -loadRadius; dz <= loadRadius; dz++) {
      for (let dx = -loadRadius; dx <= loadRadius; dx++) {
        const distSq = dx * dx + dz * dz;
        if (distSq > loadRadius * loadRadius + 1) continue;
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const key = chunkKey(cx, cz);
        const existing = this.chunks.get(key);
        if (existing) {
          existing.lastAccessTick = this.tickCounter;
        } else {
          candidates.push({ cx, cz, distSq });
        }
      }
    }

    candidates.sort((a, b) => a.distSq - b.distSq);

    const generated: string[] = [];
    const genCount = Math.min(maxGeneratePerCall, candidates.length);
    for (let i = 0; i < genCount; i++) {
      const c = this.ensureChunk(candidates[i].cx, candidates[i].cz);
      generated.push(c.key);
    }

    // 2. Unload chunks outside unloadRadius
    const unloaded: string[] = [];
    const unloadDistSq = unloadRadius * unloadRadius;
    for (const [key, chunk] of this.chunks) {
      const dx = chunk.cx - centerCx;
      const dz = chunk.cz - centerCz;
      if (dx * dx + dz * dz > unloadDistSq) {
        this.chunks.delete(key);
        this.dirtyChunks.delete(key);
        unloaded.push(key);
      }
    }

    return { generated, unloaded };
  }

  /** Preload an initial square/circle of chunks synchronously around spawn */
  preloadInitialArea(worldX: number, worldZ: number, radius = 3): void {
    const centerCx = worldToChunkCoord(Math.floor(worldX));
    const centerCz = worldToChunkCoord(Math.floor(worldZ));
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dz * dz > radius * radius + 1) continue;
        this.ensureChunk(centerCx + dx, centerCz + dz);
      }
    }
  }

  getBlock(x: number, y: number, z: number): BlockType {
    const bx = Math.floor(x);
    const by = Math.floor(y);
    const bz = Math.floor(z);
    if (by < 0 || by >= WORLD_HEIGHT) return BlockType.Air;

    const cx = worldToChunkCoord(bx);
    const cz = worldToChunkCoord(bz);
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (!chunk) return BlockType.Air;

    const lx = worldToLocalCoord(bx);
    const lz = worldToLocalCoord(bz);
    return chunk.data[localIndex(lx, by, lz)] as BlockType;
  }

  setBlock(
    x: number,
    y: number,
    z: number,
    type: BlockType,
    markDirty = true,
    persist = true,
  ): boolean {
    const bx = Math.floor(x);
    const by = Math.floor(y);
    const bz = Math.floor(z);
    if (by < 0 || by >= WORLD_HEIGHT) return false;

    const cx = worldToChunkCoord(bx);
    const cz = worldToChunkCoord(bz);
    const chunk = this.ensureChunk(cx, cz);
    const lx = worldToLocalCoord(bx);
    const lz = worldToLocalCoord(bz);
    const idx = localIndex(lx, by, lz);

    if (chunk.data[idx] === type) return false;
    chunk.data[idx] = type;

    if (persist) {
      chunk.modified = true;
      this.persistentEdits.set(`${bx},${by},${bz}`, type);
    }

    if (markDirty) {
      chunk.dirty = true;
      this.dirtyChunks.add(chunk.key);
      if (lx === 0) this.markIfLoaded(cx - 1, cz);
      if (lx === CHUNK_SIZE - 1) this.markIfLoaded(cx + 1, cz);
      if (lz === 0) this.markIfLoaded(cx, cz - 1);
      if (lz === CHUNK_SIZE - 1) this.markIfLoaded(cx, cz + 1);
    }
    return true;
  }

  private markIfLoaded(cx: number, cz: number): void {
    const key = chunkKey(cx, cz);
    const c = this.chunks.get(key);
    if (c) {
      c.dirty = true;
      this.dirtyChunks.add(key);
    }
  }

  getSurfaceY(x: number, z: number): number {
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    const cx = worldToChunkCoord(bx);
    const cz = worldToChunkCoord(bz);
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (!chunk) {
      return sampleTerrainColumn(bx, bz, this.seed).surfaceY + 1;
    }
    const lx = worldToLocalCoord(bx);
    const lz = worldToLocalCoord(bz);
    for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
      if (isBlockSolid(chunk.data[localIndex(lx, y, lz)] as BlockType)) {
        return y + 1;
      }
    }
    return 1;
  }

  // --- Procedural Infinite Chunk Generation ---

  private setLocal(chunk: VoxelChunk, lx: number, y: number, lz: number, block: BlockType): void {
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= WORLD_HEIGHT) {
      return;
    }
    chunk.data[localIndex(lx, y, lz)] = block;
  }

  private getLocal(chunk: VoxelChunk, lx: number, y: number, lz: number): BlockType {
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= WORLD_HEIGHT) {
      return BlockType.Air;
    }
    return chunk.data[localIndex(lx, y, lz)] as BlockType;
  }

  private generateChunkTerrain(chunk: VoxelChunk): void {
    const worldStartX = chunk.cx * CHUNK_SIZE;
    const worldStartZ = chunk.cz * CHUNK_SIZE;

    // 1. Fill biome-accurate vertical strata & water columns
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const wz = worldStartZ + lz;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = worldStartX + lx;
        const col = sampleTerrainColumn(wx, wz, this.seed);
        const topY = col.surfaceY;

        this.setLocal(chunk, lx, 0, lz, BlockType.Bedrock);

        for (let y = 1; y <= topY; y++) {
          let block = BlockType.Stone;

          if (col.biome === 'desert') {
            if (y >= topY - 2) block = BlockType.Sand;
            else if (y >= topY - 5) block = BlockType.Sandstone;
          } else if (col.biome === 'mountains') {
            if (y === topY && topY >= 21) block = BlockType.Snow;
            else if (y === topY && topY > WATER_LEVEL && topY < 16) block = BlockType.Grass;
            else if (y >= topY - 1 && topY >= 22) block = BlockType.Snow;
            else block = BlockType.Stone;
          } else {
            // Plains, Emerald Forest, Amber Grove
            if (y === topY) {
              if (topY <= WATER_LEVEL) block = BlockType.Sand;
              else if (topY >= 20) block = BlockType.Stone;
              else block = BlockType.Grass;
            } else if (y >= topY - 2) {
              block = topY >= 20 ? BlockType.Stone : BlockType.Dirt;
            }
          }

          // Underground & cliffside procedural Star Crystal & Sunstone veins
          if (block === BlockType.Stone && y >= 2 && y <= 24) {
            const oreRoll = hash3D(wx, y, wz, this.seed + 777);
            if (oreRoll > 0.962) {
              block = BlockType.StarCrystal;
            } else if (oreRoll > 0.935) {
              block = BlockType.Sunstone;
            }
          }

          this.setLocal(chunk, lx, y, lz, block);
        }

        // Fill river / lake water up to WATER_LEVEL
        for (let y = topY + 1; y <= WATER_LEVEL; y++) {
          this.setLocal(chunk, lx, y, lz, BlockType.Water);
        }
      }
    }

    // 2. Deterministic Biome Flora & Surface Mineral Outcrops (inset 2 blocks from chunk edges so trees never clip!)
    for (let lz = 2; lz < CHUNK_SIZE - 2; lz++) {
      const wz = worldStartZ + lz;
      for (let lx = 2; lx < CHUNK_SIZE - 2; lx++) {
        const wx = worldStartX + lx;

        // Keep Spawn Terrace, Valley Bridge & Citadel Courtyard clear of random trees
        if (Math.abs(wx) <= 9 && wz >= -16 && wz <= 25) continue;

        const col = sampleTerrainColumn(wx, wz, this.seed);
        const sy = col.surfaceY + 1;
        if (sy <= WATER_LEVEL + 1 || sy > WORLD_HEIGHT - 8) continue;

        const featureRoll = hash2D(wx, wz, this.seed + 909);

        if (col.biome === 'forest' || col.biome === 'amber_grove' || col.biome === 'plains') {
          const treeChance =
            col.biome === 'forest' ? 0.042 : col.biome === 'amber_grove' ? 0.036 : 0.012;
          if (featureRoll < treeChance && this.getLocal(chunk, lx, sy - 1, lz) === BlockType.Grass) {
            const isAmber =
              col.biome === 'amber_grove' ||
              (col.biome === 'plains' && hash2D(wx + 19, wz - 13, this.seed) > 0.62);
            this.stampLocalTree(chunk, lx, sy, lz, isAmber);
          } else if (featureRoll > 0.992) {
            const ore = featureRoll > 0.996 ? BlockType.StarCrystal : BlockType.Sunstone;
            this.stampLocalOutcrop(chunk, lx, sy, lz, ore);
          }
        } else if (col.biome === 'desert') {
          if (featureRoll < 0.018 && this.getLocal(chunk, lx, sy - 1, lz) === BlockType.Sand) {
            // Tall ribbed desert cactus
            const h = 2 + Math.floor(hash2D(wx * 3, wz * 5, this.seed) * 3);
            for (let dy = 0; dy < h; dy++) {
              this.setLocal(chunk, lx, sy + dy, lz, BlockType.Cactus);
            }
          } else if (featureRoll > 0.993) {
            this.stampLocalOutcrop(chunk, lx, sy, lz, BlockType.Sunstone);
          }
        } else if (col.biome === 'mountains') {
          if (featureRoll > 0.986) {
            this.stampLocalOutcrop(chunk, lx, sy, lz, BlockType.StarCrystal);
          }
        }
      }
    }
  }

  private stampLocalTree(
    chunk: VoxelChunk,
    lx: number,
    baseY: number,
    lz: number,
    isAmber: boolean,
  ): void {
    const leaf = isAmber ? BlockType.AmberLeaves : BlockType.EmeraldLeaves;
    const trunkH = 4 + (Math.abs(lx * 7 + lz * 13) % 2);
    for (let y = 0; y < trunkH; y++) {
      this.setLocal(chunk, lx, baseY + y, lz, BlockType.Timber);
    }
    const crownBase = baseY + trunkH - 1;
    for (let dy = 0; dy <= 2; dy++) {
      const r = dy === 2 ? 1 : 2;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) === r && Math.abs(dz) === r && dy !== 0) continue;
          if (dx === 0 && dz === 0 && dy === 0) continue;
          if (this.getLocal(chunk, lx + dx, crownBase + dy, lz + dz) === BlockType.Air) {
            this.setLocal(chunk, lx + dx, crownBase + dy, lz + dz, leaf);
          }
        }
      }
    }
    this.setLocal(chunk, lx, crownBase + 3, lz, leaf);
  }

  private stampLocalOutcrop(
    chunk: VoxelChunk,
    lx: number,
    baseY: number,
    lz: number,
    ore: BlockType,
  ): void {
    this.setLocal(chunk, lx, baseY, lz, ore);
    this.setLocal(chunk, lx, baseY + 1, lz, ore);
    this.setLocal(chunk, lx, baseY + 2, lz, ore);
    this.setLocal(chunk, lx + 1, baseY, lz, ore);
    this.setLocal(chunk, lx - 1, baseY, lz, ore);
    this.setLocal(chunk, lx, baseY, lz + 1, ore);
    this.setLocal(chunk, lx + 1, baseY + 1, lz, ore);
  }

  /**
   * Stamps the iconic starter Spawn Terrace, Valley Bridge, Starforge Citadel,
   * Floating Sky-Island, and rich crystal outcrops only on chunks intersecting
   * the central origin region [-24..28, -24..28].
   */
  private applyOriginLandmarksToChunk(chunk: VoxelChunk): void {
    const minX = chunk.cx * CHUNK_SIZE;
    const maxX = minX + CHUNK_SIZE - 1;
    const minZ = chunk.cz * CHUNK_SIZE;
    const maxZ = minZ + CHUNK_SIZE - 1;

    if (maxX < -24 || minX > 28 || maxZ < -24 || minZ > 28) return;

    const put = (wx: number, wy: number, wz: number, block: BlockType) => {
      if (wx < minX || wx > maxX || wz < minZ || wz > maxZ || wy < 0 || wy >= WORLD_HEIGHT) return;
      this.setLocal(chunk, wx - minX, wy, wz - minZ, block);
    };

    const baseY = 12;

    // 1. Spawn Sanctuary Terrace (x: -4..4, z: 16..24)
    for (let dx = -4; dx <= 4; dx++) {
      for (let dz = -4; dz <= 4; dz++) {
        if (Math.abs(dx) === 4 && Math.abs(dz) === 4) continue;
        const x = dx;
        const z = 20 + dz;
        for (let y = 1; y <= baseY; y++) {
          put(x, y, z, y === baseY ? BlockType.Cobble : BlockType.Stone);
        }
        for (let y = baseY + 1; y < WORLD_HEIGHT; y++) {
          put(x, y, z, BlockType.Air);
        }
      }
    }
    const spawnPillars: Array<[number, number]> = [
      [-3, 17],
      [3, 17],
      [-3, 23],
      [3, 23],
    ];
    for (const [px, pz] of spawnPillars) {
      put(px, baseY + 1, pz, BlockType.Obsidian);
      put(px, baseY + 2, pz, BlockType.Lantern);
    }

    // North stepping walkway (z = 13..16)
    for (let z = 13; z <= 16; z++) {
      const yStep = z >= 15 ? 12 : 11;
      for (let x = -2; x <= 2; x++) {
        for (let y = 1; y <= yStep; y++) {
          put(x, y, z, y === yStep ? BlockType.Cobble : BlockType.Stone);
        }
        for (let y = yStep + 1; y < WORLD_HEIGHT; y++) {
          put(x, y, z, BlockType.Air);
        }
      }
    }

    // 2. Arched Valley Bridge (z = 2..12) + Carved Grand Stairs (z = -1..1)
    for (let z = 2; z <= 12; z++) {
      const arch = z >= 5 && z <= 9 ? 1 : 0;
      const deckY = 10 + arch;
      for (let x = -2; x <= 2; x++) {
        const isRail = Math.abs(x) === 2;
        put(x, deckY, z, isRail ? BlockType.Cobble : BlockType.Timber);
        if (isRail && (z === 4 || z === 7 || z === 10)) {
          put(x, deckY + 1, z, BlockType.Obsidian);
          put(x, deckY + 2, z, BlockType.Lantern);
        }
        const clearStart = isRail && (z === 4 || z === 7 || z === 10) ? deckY + 3 : deckY + 1;
        for (let y = clearStart; y < WORLD_HEIGHT; y++) {
          put(x, y, z, BlockType.Air);
        }
      }
      if (z === 3 || z === 11) {
        for (const px of [-2, 2]) {
          for (let y = 1; y < deckY; y++) {
            put(px, y, z, BlockType.Cobble);
          }
        }
      }
    }
    for (let z = -1; z <= 1; z++) {
      const stepY = z === 1 ? 11 : 12;
      for (let x = -2; x <= 2; x++) {
        for (let y = 1; y <= stepY; y++) {
          put(x, y, z, y === stepY ? BlockType.Cobble : BlockType.Stone);
        }
        for (let y = stepY + 1; y < WORLD_HEIGHT; y++) {
          put(x, y, z, BlockType.Air);
        }
      }
    }

    // 3. Starforge Citadel Monument at (0, -8)
    const cx = CITADEL_CENTER.x;
    const cz = CITADEL_CENTER.z;
    for (let dx = -7; dx <= 7; dx++) {
      for (let dz = -7; dz <= 7; dz++) {
        const d = Math.abs(dx) + Math.abs(dz);
        if (d > 10) continue;
        const x = cx + dx;
        const z = cz + dz;
        for (let y = 1; y <= baseY; y++) {
          put(x, y, z, y === baseY ? BlockType.Obsidian : BlockType.Stone);
        }
        if (d <= 6) {
          put(x, baseY + 1, z, d <= 2 ? BlockType.Sunstone : BlockType.Cobble);
        }
        for (let y = baseY + 2; y < WORLD_HEIGHT; y++) {
          put(x, y, z, BlockType.Air);
        }
      }
    }
    const corners: Array<[number, number]> = [
      [-5, -5],
      [5, -5],
      [-5, 5],
      [5, 5],
    ];
    for (const [ox, oz] of corners) {
      for (let h = 1; h <= 13; h++) {
        let b = BlockType.Obsidian;
        if (h === 5 || h === 9) b = BlockType.StarCrystal;
        if (h === 12) b = BlockType.Lantern;
        if (h === 13) b = BlockType.Sunstone;
        put(cx + ox, baseY + h, cz + oz, b);
      }
      const sx = ox > 0 ? -1 : 1;
      const sz = oz > 0 ? -1 : 1;
      for (let h = 1; h <= 5; h++) {
        put(cx + ox + sx, baseY + h, cz + oz, BlockType.Cobble);
        put(cx + ox, baseY + h, cz + oz + sz, BlockType.Cobble);
      }
    }
    for (let i = -4; i <= 4; i++) {
      const archLift = Math.abs(i) <= 2 ? 1 : 0;
      const block = Math.abs(i) === 0 ? BlockType.StarCrystal : BlockType.Obsidian;
      put(cx + i, baseY + 10 + archLift, cz - 5, block);
      put(cx + i, baseY + 10 + archLift, cz + 5, block);
      put(cx - 5, baseY + 10 + archLift, cz + i, block);
      put(cx + 5, baseY + 10 + archLift, cz + i, block);
    }
    put(cx, baseY + 2, cz, BlockType.Obsidian);
    put(cx, baseY + 3, cz, BlockType.StarCrystal);

    // 4. Floating Sky-Island with cascading waterfall at (18, -12, y=23)
    const ix = 18;
    const iz = -12;
    const topY = 23;
    for (let dx = -6; dx <= 6; dx++) {
      for (let dz = -6; dz <= 6; dz++) {
        const dist = Math.hypot(dx, dz);
        if (dist > 6.2) continue;
        const depth = Math.max(1, Math.round((6.2 - dist) * 1.15));
        for (let dy = 0; dy < depth; dy++) {
          const y = topY - dy;
          let block = BlockType.Stone;
          if (dy === 0) block = BlockType.Grass;
          else if (dy === 1) block = BlockType.Dirt;
          else if (dy === depth - 1 && dist < 2.2) block = BlockType.StarCrystal;
          put(ix + dx, y, iz + dz, block);
        }
      }
    }
    const wx = ix - 4;
    const wz = iz + 2;
    put(wx + 1, topY, wz, BlockType.Water);
    put(wx, topY, wz, BlockType.Water);
    for (let y = WATER_LEVEL + 1; y <= topY; y++) {
      put(wx - 1, y, wz, BlockType.Water);
    }
    put(ix + 1, topY + 1, iz - 1, BlockType.Obsidian);
    put(ix + 1, topY + 2, iz - 1, BlockType.StarCrystal);
    put(ix + 1, topY + 3, iz - 1, BlockType.Lantern);

    // 5. Guaranteed accessible starter crystal outcrops flanking the spawn valley
    const starterOutcrops: Array<[number, number, BlockType]> = [
      [-10, 14, BlockType.StarCrystal],
      [9, 15, BlockType.Sunstone],
      [13, 3, BlockType.StarCrystal],
    ];
    for (const [ox, oz, ore] of starterOutcrops) {
      const sy = sampleTerrainColumn(ox, oz, this.seed).surfaceY + 1;
      put(ox, sy, oz, ore);
      put(ox, sy + 1, oz, ore);
      put(ox, sy + 2, oz, ore);
      put(ox + 1, sy, oz, ore);
      put(ox - 1, sy, oz, ore);
      put(ox, sy, oz + 1, ore);
    }
  }

  private applyPersistentEditsToChunk(chunk: VoxelChunk): void {
    if (this.persistentEdits.size === 0) return;
    const minX = chunk.cx * CHUNK_SIZE;
    const maxX = minX + CHUNK_SIZE - 1;
    const minZ = chunk.cz * CHUNK_SIZE;
    const maxZ = minZ + CHUNK_SIZE - 1;

    for (const [key, block] of this.persistentEdits) {
      const [xs, ys, zs] = key.split(',');
      const x = Number(xs);
      const y = Number(ys);
      const z = Number(zs);
      if (x >= minX && x <= maxX && z >= minZ && z <= maxZ && y >= 0 && y < WORLD_HEIGHT) {
        this.setLocal(chunk, x - minX, y, z - minZ, block);
        chunk.modified = true;
      }
    }
  }
}
