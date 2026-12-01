import { BLOCK_DEFS, isBlockSolid } from './blocks';
import {
  CHUNK_SIZE,
  ChunkManager,
  CITADEL_CENTER,
  SPAWN_POINT,
  WORLD_HEIGHT,
} from './chunkManager';
import { sampleTerrainColumn, WATER_LEVEL } from './noise';
import { BlockType, BlueprintId } from './types';

export { CHUNK_SIZE, CITADEL_CENTER, SPAWN_POINT, WATER_LEVEL, WORLD_HEIGHT };

export interface Vec3i {
  x: number;
  y: number;
  z: number;
}

export interface VoxelRayHit {
  blockPos: Vec3i;
  placePos: Vec3i;
  normal: Vec3i;
  blockType: BlockType;
  distance: number;
}

export interface PlayerBodyState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  onGround: boolean;
  inWater: boolean;
}

export interface BlueprintPlacement {
  dx: number;
  dy: number;
  dz: number;
  block: BlockType;
}

/**
 * Infinite Procedural Voxel World backed by ChunkManager.
 * Supports unbounded horizontal exploration across Forests, Deserts,
 * Mountains, and Highlands while preserving player edits and origin landmarks.
 */
export class VoxelWorld {
  readonly seed: number;
  readonly chunks: ChunkManager;

  constructor(seed = 7441, initialRadius = 3) {
    this.seed = seed;
    this.chunks = new ChunkManager(seed);
    this.chunks.preloadInitialArea(SPAWN_POINT.x, SPAWN_POINT.z - 10, initialRadius);
  }

  get dirtyChunks(): Set<string> {
    return this.chunks.dirtyChunks;
  }

  getLoadedChunkCount(): number {
    return this.chunks.getLoadedChunkCount();
  }

  inBounds(_x: number, y: number, _z: number): boolean {
    return y >= 0 && y < WORLD_HEIGHT;
  }

  getBlock(x: number, y: number, z: number): BlockType {
    return this.chunks.getBlock(x, y, z);
  }

  setBlock(x: number, y: number, z: number, type: BlockType, markDirty = true): boolean {
    return this.chunks.setBlock(x, y, z, type, markDirty, true);
  }

  streamAround(
    worldX: number,
    worldZ: number,
    loadRadius = 3,
    unloadRadius = 5,
    maxGeneratePerStep = 2,
  ): { generated: string[]; unloaded: string[] } {
    return this.chunks.updateAround(worldX, worldZ, loadRadius, unloadRadius, maxGeneratePerStep);
  }

  getBiomeName(x: number, z: number): string {
    const distCitadel = Math.hypot(x - CITADEL_CENTER.x, z - CITADEL_CENTER.z);
    if (distCitadel < 11) return 'Starforge Citadel';
    if (Math.hypot(x - 18, z + 12) < 9) return 'Sky-Island Lagoon';
    if (Math.hypot(x, z - 20) < 9) return 'Sanctuary Terrace';
    return sampleTerrainColumn(Math.floor(x), Math.floor(z), this.seed).displayName;
  }

  getSurfaceY(x: number, z: number): number {
    return this.chunks.getSurfaceY(x, z);
  }

  /** Fast Amanatides & Woo 3D DDA voxel raycaster */
  raycast(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDistance = 6.5,
  ): VoxelRayHit | null {
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return null;
    const rdx = dx / len;
    const rdy = dy / len;
    const rdz = dz / len;

    let bx = Math.floor(ox);
    let by = Math.floor(oy);
    let bz = Math.floor(oz);

    const stepX = rdx > 0 ? 1 : rdx < 0 ? -1 : 0;
    const stepY = rdy > 0 ? 1 : rdy < 0 ? -1 : 0;
    const stepZ = rdz > 0 ? 1 : rdz < 0 ? -1 : 0;

    const tDeltaX = stepX !== 0 ? Math.abs(1 / rdx) : Infinity;
    const tDeltaY = stepY !== 0 ? Math.abs(1 / rdy) : Infinity;
    const tDeltaZ = stepZ !== 0 ? Math.abs(1 / rdz) : Infinity;

    let tMaxX =
      stepX > 0 ? (bx + 1 - ox) * tDeltaX : stepX < 0 ? (ox - bx) * tDeltaX : Infinity;
    let tMaxY =
      stepY > 0 ? (by + 1 - oy) * tDeltaY : stepY < 0 ? (oy - by) * tDeltaY : Infinity;
    let tMaxZ =
      stepZ > 0 ? (bz + 1 - oz) * tDeltaZ : stepZ < 0 ? (oz - bz) * tDeltaZ : Infinity;

    let nx = 0;
    let ny = 0;
    let nz = 0;
    let dist = 0;

    for (let step = 0; step < 64; step++) {
      const b = this.getBlock(bx, by, bz);
      if (b !== BlockType.Air && !BLOCK_DEFS[b].liquid) {
        return {
          blockPos: { x: bx, y: by, z: bz },
          placePos: { x: bx + nx, y: by + ny, z: bz + nz },
          normal: { x: nx, y: ny, z: nz },
          blockType: b,
          distance: dist,
        };
      }

      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        dist = tMaxX;
        bx += stepX;
        tMaxX += tDeltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY < tMaxZ) {
        dist = tMaxY;
        by += stepY;
        tMaxY += tDeltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        dist = tMaxZ;
        bz += stepZ;
        tMaxZ += tDeltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }

      if (dist > maxDistance) return null;
    }

    return null;
  }

  /** BFS Vein-Mine / Terra-Pulse cluster finder */
  findVeinCluster(start: Vec3i, maxBlocks = 14): Vec3i[] {
    const targetType = this.getBlock(start.x, start.y, start.z);
    const def = BLOCK_DEFS[targetType];
    if (!def || !def.breakable) return [];

    const results: Vec3i[] = [];
    const visited = new Set<string>();
    const queue: Vec3i[] = [start];
    visited.add(`${start.x},${start.y},${start.z}`);

    const dirs: Vec3i[] = [
      { x: 1, y: 0, z: 0 },
      { x: -1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: -1, z: 0 },
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: -1 },
    ];

    const limit = def.veinMineable ? maxBlocks : Math.min(9, maxBlocks);

    while (queue.length > 0 && results.length < limit) {
      const cur = queue.shift()!;
      results.push(cur);

      for (const d of dirs) {
        const nx = cur.x + d.x;
        const ny = cur.y + d.y;
        const nz = cur.z + d.z;
        const key = `${nx},${ny},${nz}`;
        if (visited.has(key)) continue;
        if (!this.inBounds(nx, ny, nz)) continue;

        if (def.veinMineable) {
          if (this.getBlock(nx, ny, nz) === targetType) {
            visited.add(key);
            queue.push({ x: nx, y: ny, z: nz });
          }
        } else if (
          Math.abs(nx - start.x) <= 1 &&
          Math.abs(ny - start.y) <= 1 &&
          Math.abs(nz - start.z) <= 1
        ) {
          const nb = this.getBlock(nx, ny, nz);
          if (BLOCK_DEFS[nb]?.breakable && !BLOCK_DEFS[nb]?.liquid) {
            visited.add(key);
            queue.push({ x: nx, y: ny, z: nz });
          }
        }
      }
    }

    return results;
  }

  /** Axis-aligned player bounding box collision query against solid voxels */
  collidesAABB(cx: number, feetY: number, cz: number, radius = 0.32, height = 1.72): boolean {
    const minX = Math.floor(cx - radius);
    const maxX = Math.floor(cx + radius);
    const minY = Math.floor(feetY);
    const maxY = Math.floor(feetY + height);
    const minZ = Math.floor(cz - radius);
    const maxZ = Math.floor(cz + radius);

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (isBlockSolid(this.getBlock(x, y, z))) {
            return true;
          }
        }
      }
    }
    return false;
  }

  /** Unbounded infinite-world player AABB physics with smooth 1-block auto step-up */
  stepPlayerBody(body: PlayerBodyState, dt: number, isFlying: boolean): void {
    const radius = 0.32;
    const height = 1.72;

    // X axis (infinite horizontal range!)
    const nextX = body.x + body.vx * dt;
    if (!this.collidesAABB(nextX, body.y, body.z, radius, height)) {
      body.x = nextX;
    } else if (body.onGround && !this.collidesAABB(nextX, body.y + 1.05, body.z, radius, height)) {
      body.x = nextX;
      body.y += 1.02;
    } else {
      body.vx = 0;
    }

    // Z axis (infinite horizontal range!)
    const nextZ = body.z + body.vz * dt;
    if (!this.collidesAABB(body.x, body.y, nextZ, radius, height)) {
      body.z = nextZ;
    } else if (body.onGround && !this.collidesAABB(body.x, body.y + 1.05, nextZ, radius, height)) {
      body.z = nextZ;
      body.y += 1.02;
    } else {
      body.vz = 0;
    }

    // Y axis
    const nextY = Math.max(1.001, Math.min(WORLD_HEIGHT - 2.2, body.y + body.vy * dt));
    if (!this.collidesAABB(body.x, nextY, body.z, radius, height)) {
      body.y = nextY;
      body.onGround =
        !isFlying &&
        body.vy <= 0 &&
        this.collidesAABB(body.x, body.y - 0.05, body.z, radius, height);
    } else {
      if (body.vy < 0) {
        body.y = Math.floor(nextY) + 1.001;
        while (
          this.collidesAABB(body.x, body.y, body.z, radius, height) &&
          body.y < WORLD_HEIGHT - 2
        ) {
          body.y += 0.1;
        }
        body.onGround = !isFlying;
      }
      body.vy = 0;
    }

    const feetBlock = this.getBlock(body.x, body.y + 0.3, body.z);
    body.inWater = feetBlock === BlockType.Water;
    if (isFlying) {
      body.onGround = false;
    }
  }
}

/** Instant 3D Architectural Blueprint Stamps */
export function getBlueprintBlocks(id: BlueprintId): BlueprintPlacement[] {
  const blocks: BlueprintPlacement[] = [];

  if (id === 'watchtower') {
    for (let y = 0; y < 5; y++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const isEdge = Math.abs(dx) === 1 || Math.abs(dz) === 1;
          const isCorner = Math.abs(dx) === 1 && Math.abs(dz) === 1;
          if (y === 0) {
            blocks.push({ dx, dy: y, dz, block: BlockType.Cobble });
          } else if (y === 4) {
            if (isCorner) blocks.push({ dx, dy: y, dz, block: BlockType.Obsidian });
            else if (dx === 0 && dz === 0) blocks.push({ dx, dy: y, dz, block: BlockType.Lantern });
          } else if (isEdge) {
            if (y === 2 && !isCorner) {
              blocks.push({ dx, dy: y, dz, block: BlockType.Glass });
            } else {
              blocks.push({
                dx,
                dy: y,
                dz,
                block: isCorner ? BlockType.Obsidian : BlockType.Cobble,
              });
            }
          }
        }
      }
    }
    return blocks;
  }

  if (id === 'bridge') {
    for (let dz = 0; dz < 5; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        blocks.push({
          dx,
          dy: 0,
          dz,
          block: dx === 0 ? BlockType.Timber : BlockType.Cobble,
        });
        if (Math.abs(dx) === 1 && (dz === 0 || dz === 4)) {
          blocks.push({ dx, dy: 1, dz, block: BlockType.Lantern });
        }
      }
    }
    return blocks;
  }

  for (let dx = -1; dx <= 1; dx++) {
    blocks.push({ dx, dy: 0, dz: 0, block: BlockType.Obsidian });
  }
  blocks.push({ dx: -1, dy: 1, dz: 0, block: BlockType.Obsidian });
  blocks.push({ dx: 1, dy: 1, dz: 0, block: BlockType.Obsidian });
  blocks.push({ dx: -1, dy: 2, dz: 0, block: BlockType.Sunstone });
  blocks.push({ dx: 1, dy: 2, dz: 0, block: BlockType.Sunstone });
  blocks.push({ dx: 0, dy: 2, dz: 0, block: BlockType.StarCrystal });
  blocks.push({ dx: 0, dy: 3, dz: 0, block: BlockType.Lantern });
  return blocks;
}
