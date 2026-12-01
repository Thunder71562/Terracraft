import * as THREE from 'three';
import { BLOCK_DEFS, isBlockSolid, isBlockTransparent } from './blocks';
import { ATLAS_COLS, ATLAS_ROWS } from './textures';
import { BlockType } from './types';
import { CHUNK_SIZE, VoxelWorld, WORLD_HEIGHT } from './voxelWorld';

interface FaceSpec {
  dir: [number, number, number];
  /** 4 vertices in counter-clockwise winding for outward normal */
  corners: Array<[number, number, number]>;
  uvs: Array<[number, number]>;
  shade: number;
  faceKind: 'top' | 'bottom' | 'side';
  /** Tangent axes u, v for voxel Ambient Occlusion neighbor sampling */
  aoAxes: [[number, number, number], [number, number, number]];
}

const FACES: FaceSpec[] = [
  {
    // +Y Top
    dir: [0, 1, 0],
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 1.0,
    faceKind: 'top',
    aoAxes: [
      [1, 0, 0],
      [0, 0, 1],
    ],
  },
  {
    // -Y Bottom
    dir: [0, -1, 0],
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 0.58,
    faceKind: 'bottom',
    aoAxes: [
      [1, 0, 0],
      [0, 0, 1],
    ],
  },
  {
    // +X East
    dir: [1, 0, 0],
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 0.86,
    faceKind: 'side',
    aoAxes: [
      [0, 1, 0],
      [0, 0, 1],
    ],
  },
  {
    // -X West
    dir: [-1, 0, 0],
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 0.78,
    faceKind: 'side',
    aoAxes: [
      [0, 1, 0],
      [0, 0, 1],
    ],
  },
  {
    // +Z South
    dir: [0, 0, 1],
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 0.91,
    faceKind: 'side',
    aoAxes: [
      [1, 0, 0],
      [0, 1, 0],
    ],
  },
  {
    // -Z North
    dir: [0, 0, -1],
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 0.82,
    faceKind: 'side',
    aoAxes: [
      [1, 0, 0],
      [0, 1, 0],
    ],
  },
];

const AO_CURVE = [0.56, 0.74, 0.88, 1.0];

function vertexAO(side1: boolean, side2: boolean, corner: boolean): number {
  if (side1 && side2) return AO_CURVE[0];
  const occluders = (side1 ? 1 : 0) + (side2 ? 1 : 0) + (corner ? 1 : 0);
  return AO_CURVE[3 - occluders];
}

export interface ChunkGeometryBundle {
  opaque: THREE.BufferGeometry | null;
  transparent: THREE.BufferGeometry | null;
}

export function buildChunkGeometry(
  world: VoxelWorld,
  cx: number,
  cz: number,
): ChunkGeometryBundle {
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;
  const endX = startX + CHUNK_SIZE;
  const endZ = startZ + CHUNK_SIZE;

  const opaquePos: number[] = [];
  const opaqueNorm: number[] = [];
  const opaqueUv: number[] = [];
  const opaqueCol: number[] = [];
  const opaqueIdx: number[] = [];

  const transPos: number[] = [];
  const transNorm: number[] = [];
  const transUv: number[] = [];
  const transCol: number[] = [];
  const transIdx: number[] = [];

  const uStep = 1 / ATLAS_COLS;
  const vStep = 1 / ATLAS_ROWS;
  const uvInset = 0.002;

  for (let y = 0; y < WORLD_HEIGHT; y++) {
    for (let z = startZ; z < endZ; z++) {
      for (let x = startX; x < endX; x++) {
        const block = world.getBlock(x, y, z);
        if (block === BlockType.Air) continue;

        const def = BLOCK_DEFS[block];
        const isTrans = def.transparent;
        const isLiquid = Boolean(def.liquid);

        const posArr = isTrans ? transPos : opaquePos;
        const normArr = isTrans ? transNorm : opaqueNorm;
        const uvArr = isTrans ? transUv : opaqueUv;
        const colArr = isTrans ? transCol : opaqueCol;
        const idxArr = isTrans ? transIdx : opaqueIdx;

        for (let f = 0; f < FACES.length; f++) {
          const face = FACES[f];
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];

          const neighbor = world.getBlock(nx, ny, nz);

          // Face culling rules
          if (!isTrans) {
            if (neighbor !== BlockType.Air && !isBlockTransparent(neighbor)) {
              continue;
            }
          } else {
            if (neighbor === block) continue;
            if (!isLiquid && neighbor !== BlockType.Air && !isBlockTransparent(neighbor)) {
              continue;
            }
            if (isLiquid && face.faceKind !== 'top' && neighbor !== BlockType.Air) {
              continue;
            }
          }

          const tileIndex =
            face.faceKind === 'top'
              ? def.tileTop
              : face.faceKind === 'bottom'
                ? def.tileBottom
                : def.tileSide;

          const col = tileIndex % ATLAS_COLS;
          const row = Math.floor(tileIndex / ATLAS_COLS);
          const u0 = col * uStep + uvInset;
          const u1 = (col + 1) * uStep - uvInset;
          const v1 = 1 - row * vStep - uvInset;
          const v0 = 1 - (row + 1) * vStep + uvInset;

          const baseVertex = posArr.length / 3;
          const aos: number[] = [];

          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
            let vy = y + corner[1];
            // Slightly lower exposed top water surface for natural shoreline rim
            if (isLiquid && corner[1] === 1 && world.getBlock(x, y + 1, z) !== BlockType.Water) {
              vy -= 0.14;
            }

            posArr.push(x + corner[0], vy, z + corner[2]);
            normArr.push(face.dir[0], face.dir[1], face.dir[2]);

            const [lu, lv] = face.uvs[c];
            uvArr.push(lu === 0 ? u0 : u1, lv === 0 ? v0 : v1);

            // Compute baked per-vertex AO for opaque solid blocks
            let ao = 1.0;
            if (!isTrans && !def.emissive) {
              const [ax, ay] = face.aoAxes;
              const su = corner[0] * ax[0] + corner[1] * ax[1] + corner[2] * ax[2] > 0.5 ? 1 : -1;
              const sv = corner[0] * ay[0] + corner[1] * ay[1] + corner[2] * ay[2] > 0.5 ? 1 : -1;

              const s1 = isBlockSolid(
                world.getBlock(nx + ax[0] * su, ny + ax[1] * su, nz + ax[2] * su),
              );
              const s2 = isBlockSolid(
                world.getBlock(nx + ay[0] * sv, ny + ay[1] * sv, nz + ay[2] * sv),
              );
              const cn = isBlockSolid(
                world.getBlock(
                  nx + ax[0] * su + ay[0] * sv,
                  ny + ax[1] * su + ay[1] * sv,
                  nz + ax[2] * su + ay[2] * sv,
                ),
              );
              ao = vertexAO(s1, s2, cn);
            }
            aos.push(ao);

            const brightness = face.shade * ao;
            colArr.push(brightness, brightness, brightness);
          }

          // Flip quad diagonal based on AO anisotropy to avoid dark artifacts
          if (aos[0] + aos[2] > aos[1] + aos[3]) {
            idxArr.push(
              baseVertex,
              baseVertex + 1,
              baseVertex + 2,
              baseVertex,
              baseVertex + 2,
              baseVertex + 3,
            );
          } else {
            idxArr.push(
              baseVertex + 1,
              baseVertex + 2,
              baseVertex + 3,
              baseVertex + 1,
              baseVertex + 3,
              baseVertex,
            );
          }
        }
      }
    }
  }

  const pack = (
    pos: number[],
    norm: number[],
    uv: number[],
    col: number[],
    idx: number[],
  ): THREE.BufferGeometry | null => {
    if (pos.length === 0) return null;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geom.setIndex(idx);
    geom.computeBoundingSphere();
    return geom;
  };

  return {
    opaque: pack(opaquePos, opaqueNorm, opaqueUv, opaqueCol, opaqueIdx),
    transparent: pack(transPos, transNorm, transUv, transCol, transIdx),
  };
}
