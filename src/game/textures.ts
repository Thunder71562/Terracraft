import * as THREE from 'three';

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 4;
const TILE_PX = 64;
const ATLAS_W = ATLAS_COLS * TILE_PX; // 512 (power of 2)
const ATLAS_H = ATLAS_ROWS * TILE_PX; // 256 (power of 2)

export interface VoxelTextureAtlas {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function fillPixelNoise(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  colors: string[],
  cell = 4,
  seed = 1,
): void {
  const rand = seededRand(seed);
  for (let y = 0; y < TILE_PX; y += cell) {
    for (let x = 0; x < TILE_PX; x += cell) {
      ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
      ctx.fillRect(ox + x, oy + y, cell, cell);
    }
  }
}

function drawTile(
  albedoCtx: CanvasRenderingContext2D,
  bumpCtx: CanvasRenderingContext2D,
  emissiveCtx: CanvasRenderingContext2D,
  tileIndex: number,
): void {
  const col = tileIndex % ATLAS_COLS;
  const row = Math.floor(tileIndex / ATLAS_COLS);
  const ox = col * TILE_PX;
  const oy = row * TILE_PX;
  const rand = seededRand(1000 + tileIndex * 137);

  // Default bump base & black emissive
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(ox, oy, TILE_PX, TILE_PX);
  emissiveCtx.fillStyle = '#000000';
  emissiveCtx.fillRect(ox, oy, TILE_PX, TILE_PX);

  switch (tileIndex) {
    case 0: {
      // Grass Top: lush sunlit emerald turf with micro clover & blades
      fillPixelNoise(albedoCtx, ox, oy, ['#4d9c4f', '#57a855', '#448f48', '#62b358', '#3e8442'], 4, 11);
      for (let i = 0; i < 24; i++) {
        const x = Math.floor(rand() * 16) * 4;
        const y = Math.floor(rand() * 16) * 4;
        albedoCtx.fillStyle = rand() > 0.35 ? '#75c261' : '#326f39';
        albedoCtx.fillRect(ox + x, oy + y, 4, 4);
        bumpCtx.fillStyle = rand() > 0.5 ? '#b4b4b4' : '#5c5c5c';
        bumpCtx.fillRect(ox + x, oy + y, 4, 4);
      }
      break;
    }
    case 1: {
      // Grass Side: warm highland soil with sculpted overhanging emerald turf lip
      fillPixelNoise(albedoCtx, ox, oy, ['#7d5438', '#8a5d3f', '#6d472f', '#926544'], 4, 22);
      fillPixelNoise(bumpCtx, ox, oy, ['#727272', '#8c8c8c', '#656565'], 4, 23);
      for (let x = 0; x < TILE_PX; x += 4) {
        const overhang = 12 + Math.floor(rand() * 4) * 4;
        albedoCtx.fillStyle = '#4c994e';
        albedoCtx.fillRect(ox + x, oy, 4, overhang);
        albedoCtx.fillStyle = '#63b45a';
        albedoCtx.fillRect(ox + x, oy, 4, 8);
        albedoCtx.fillStyle = '#336c37';
        albedoCtx.fillRect(ox + x, oy + overhang, 4, 4);
        bumpCtx.fillStyle = '#bdbdbd';
        bumpCtx.fillRect(ox + x, oy, 4, overhang);
      }
      break;
    }
    case 2: {
      // Highland Soil
      fillPixelNoise(albedoCtx, ox, oy, ['#7a5236', '#895c3d', '#6d472e', '#946747'], 4, 33);
      fillPixelNoise(bumpCtx, ox, oy, ['#6b6b6b', '#8e8e8e', '#7c7c7c'], 4, 34);
      for (let i = 0; i < 14; i++) {
        const x = Math.floor(rand() * 15) * 4;
        const y = Math.floor(rand() * 15) * 4;
        albedoCtx.fillStyle = '#5c3b27';
        albedoCtx.fillRect(ox + x, oy + y, 4, 4);
      }
      break;
    }
    case 3: {
      // Highland Slate Stone: layered horizontal strata with mineral grain
      fillPixelNoise(albedoCtx, ox, oy, ['#7a838e', '#848d98', '#6f7883', '#8c95a0'], 4, 44);
      fillPixelNoise(bumpCtx, ox, oy, ['#6c6c6c', '#959595', '#808080'], 4, 45);
      albedoCtx.fillStyle = '#5b636e';
      bumpCtx.fillStyle = '#424242';
      for (let rowY = 12; rowY < TILE_PX; rowY += 16) {
        albedoCtx.fillRect(ox, oy + rowY, TILE_PX, 2);
        bumpCtx.fillRect(ox, oy + rowY, TILE_PX, 2);
      }
      break;
    }
    case 4: {
      // Carved Masonry Cobble: beveled ashlar stone blocks with mortar lines
      fillPixelNoise(albedoCtx, ox, oy, ['#757d88', '#838b96', '#69717c', '#8e96a1'], 4, 55);
      bumpCtx.fillStyle = '#b0b0b0';
      bumpCtx.fillRect(ox, oy, TILE_PX, TILE_PX);
      const drawMortar = (x: number, y: number, w: number, h: number) => {
        albedoCtx.fillStyle = '#464d57';
        albedoCtx.fillRect(ox + x, oy + y, w, h);
        bumpCtx.fillStyle = '#303030';
        bumpCtx.fillRect(ox + x, oy + y, w, h);
      };
      // Horizontal courses
      drawMortar(0, 0, TILE_PX, 3);
      drawMortar(0, 20, TILE_PX, 3);
      drawMortar(0, 42, TILE_PX, 3);
      // Staggered vertical joints
      drawMortar(28, 0, 3, 20);
      drawMortar(12, 20, 3, 22);
      drawMortar(46, 20, 3, 22);
      drawMortar(32, 42, 3, 22);
      // Warm bevel highlight along top of stones
      albedoCtx.fillStyle = 'rgba(255,255,255,0.14)';
      albedoCtx.fillRect(ox, oy + 3, TILE_PX, 2);
      albedoCtx.fillRect(ox, oy + 23, TILE_PX, 2);
      albedoCtx.fillRect(ox, oy + 45, TILE_PX, 2);
      break;
    }
    case 5: {
      // Sunwood Timber Side: rich bark & warm vertical wood planks
      fillPixelNoise(albedoCtx, ox, oy, ['#8e5d36', '#9b673d', '#7c4f2c', '#a87246'], 4, 66);
      for (let x = 0; x < TILE_PX; x += 8) {
        albedoCtx.fillStyle = '#603b1f';
        albedoCtx.fillRect(ox + x, oy, 2, TILE_PX);
        bumpCtx.fillStyle = '#464646';
        bumpCtx.fillRect(ox + x, oy, 2, TILE_PX);
        albedoCtx.fillStyle = 'rgba(255, 214, 158, 0.14)';
        albedoCtx.fillRect(ox + x + 2, oy, 2, TILE_PX);
      }
      break;
    }
    case 6: {
      // Sunwood Timber Top: concentric tree rings
      albedoCtx.fillStyle = '#a77447';
      albedoCtx.fillRect(ox, oy, TILE_PX, TILE_PX);
      const rings = [28, 22, 16, 10, 4];
      rings.forEach((r, idx) => {
        albedoCtx.strokeStyle = idx % 2 === 0 ? '#744825' : '#c28d5b';
        albedoCtx.lineWidth = 3;
        albedoCtx.strokeRect(ox + 32 - r, oy + 32 - r, r * 2, r * 2);
        bumpCtx.strokeStyle = idx % 2 === 0 ? '#555555' : '#a8a8a8';
        bumpCtx.lineWidth = 3;
        bumpCtx.strokeRect(ox + 32 - r, oy + 32 - r, r * 2, r * 2);
      });
      break;
    }
    case 7: {
      // Emerald Leaves: lush layered foliage clusters
      fillPixelNoise(albedoCtx, ox, oy, ['#2f733e', '#3e8c4b', '#4ea657', '#265c32', '#64ba62'], 4, 77);
      fillPixelNoise(bumpCtx, ox, oy, ['#555555', '#a5a5a5', '#d0d0d0', '#707070'], 4, 78);
      break;
    }
    case 8: {
      // Amber Autumn Leaves: golden-russet canopy
      fillPixelNoise(albedoCtx, ox, oy, ['#c96f24', '#de862c', '#f0a63a', '#a8521c', '#f5be4f'], 4, 88);
      fillPixelNoise(bumpCtx, ox, oy, ['#555555', '#a5a5a5', '#d0d0d0', '#707070'], 4, 89);
      break;
    }
    case 9: {
      // Star Crystal Ore: deep slate studded with luminous cyan crystal facets
      fillPixelNoise(albedoCtx, ox, oy, ['#344252', '#3e4d60', '#2b3645', '#46586d'], 4, 99);
      const shards = [
        [10, 10, 16, 14],
        [36, 12, 18, 16],
        [16, 36, 20, 16],
        [42, 40, 14, 14],
      ];
      for (const [sx, sy, sw, sh] of shards) {
        albedoCtx.fillStyle = '#18b8d9';
        albedoCtx.fillRect(ox + sx, oy + sy, sw, sh);
        albedoCtx.fillStyle = '#7bf5ff';
        albedoCtx.fillRect(ox + sx + 3, oy + sy + 3, sw - 6, sh - 6);
        albedoCtx.fillStyle = '#e0ffff';
        albedoCtx.fillRect(ox + sx + 4, oy + sy + 4, 4, 4);
        bumpCtx.fillStyle = '#f0f0f0';
        bumpCtx.fillRect(ox + sx, oy + sy, sw, sh);
        emissiveCtx.fillStyle = '#2de2ff';
        emissiveCtx.fillRect(ox + sx + 2, oy + sy + 2, sw - 4, sh - 4);
      }
      break;
    }
    case 10: {
      // Sunstone Amber: warm forged sandstone veined with golden ember crystals
      fillPixelNoise(albedoCtx, ox, oy, ['#6b4c38', '#78563f', '#593e2e', '#846047'], 4, 110);
      const gems = [
        [8, 14, 18, 12],
        [34, 8, 20, 16],
        [14, 38, 18, 16],
        [38, 36, 16, 16],
      ];
      for (const [sx, sy, sw, sh] of gems) {
        albedoCtx.fillStyle = '#d9841e';
        albedoCtx.fillRect(ox + sx, oy + sy, sw, sh);
        albedoCtx.fillStyle = '#ffc754';
        albedoCtx.fillRect(ox + sx + 3, oy + sy + 3, sw - 6, sh - 6);
        bumpCtx.fillStyle = '#e5e5e5';
        bumpCtx.fillRect(ox + sx, oy + sy, sw, sh);
        emissiveCtx.fillStyle = '#f59f28';
        emissiveCtx.fillRect(ox + sx + 2, oy + sy + 2, sw - 4, sh - 4);
      }
      break;
    }
    case 11: {
      // Starforge Obsidian: sleek volcanic dark basalt with subtle inlaid gold-violet rune border
      fillPixelNoise(albedoCtx, ox, oy, ['#242238', '#2d2a45', '#1d1b2e', '#343152'], 4, 121);
      albedoCtx.strokeStyle = '#5e528f';
      albedoCtx.lineWidth = 3;
      albedoCtx.strokeRect(ox + 5, oy + 5, TILE_PX - 10, TILE_PX - 10);
      albedoCtx.fillStyle = '#d8a64c';
      albedoCtx.fillRect(ox + 28, oy + 28, 8, 8);
      emissiveCtx.fillStyle = '#5c4b9e';
      emissiveCtx.fillRect(ox + 29, oy + 29, 6, 6);
      bumpCtx.strokeStyle = '#d8d8d8';
      bumpCtx.lineWidth = 3;
      bumpCtx.strokeRect(ox + 5, oy + 5, TILE_PX - 10, TILE_PX - 10);
      break;
    }
    case 12: {
      // Aether Lantern: ornate dark bronze cage around radiant golden core
      albedoCtx.fillStyle = '#332924';
      albedoCtx.fillRect(ox, oy, TILE_PX, TILE_PX);
      albedoCtx.fillStyle = '#ffbc47';
      albedoCtx.fillRect(ox + 8, oy + 8, TILE_PX - 16, TILE_PX - 16);
      albedoCtx.fillStyle = '#fff3b8';
      albedoCtx.fillRect(ox + 16, oy + 16, TILE_PX - 32, TILE_PX - 32);
      // Cross lattice bars
      albedoCtx.fillStyle = '#3c3029';
      albedoCtx.fillRect(ox + 30, oy + 6, 4, TILE_PX - 12);
      albedoCtx.fillRect(ox + 6, oy + 30, TILE_PX - 12, 4);
      emissiveCtx.fillStyle = '#ffbe4a';
      emissiveCtx.fillRect(ox + 10, oy + 10, TILE_PX - 20, TILE_PX - 20);
      emissiveCtx.fillStyle = '#000000';
      emissiveCtx.fillRect(ox + 30, oy + 6, 4, TILE_PX - 12);
      emissiveCtx.fillRect(ox + 6, oy + 30, TILE_PX - 12, 4);
      bumpCtx.fillStyle = '#c8c8c8';
      bumpCtx.fillRect(ox, oy, TILE_PX, TILE_PX);
      bumpCtx.fillStyle = '#505050';
      bumpCtx.fillRect(ox + 8, oy + 8, TILE_PX - 16, TILE_PX - 16);
      break;
    }
    case 13: {
      // Crystal Glass Pane
      albedoCtx.fillStyle = '#8de0f2';
      albedoCtx.fillRect(ox, oy, TILE_PX, TILE_PX);
      albedoCtx.strokeStyle = '#d9faff';
      albedoCtx.lineWidth = 4;
      albedoCtx.strokeRect(ox + 2, oy + 2, TILE_PX - 4, TILE_PX - 4);
      albedoCtx.fillStyle = '#ffffff';
      albedoCtx.fillRect(ox + 12, oy + 12, 12, 4);
      albedoCtx.fillRect(ox + 12, oy + 16, 4, 8);
      break;
    }
    case 14: {
      // Water Surface
      fillPixelNoise(albedoCtx, ox, oy, ['#1f7da8', '#268cb8', '#2e9bc7', '#1a7099'], 4, 144);
      albedoCtx.fillStyle = 'rgba(195, 244, 255, 0.35)';
      albedoCtx.fillRect(ox + 8, oy + 14, 20, 4);
      albedoCtx.fillRect(ox + 34, oy + 42, 22, 4);
      break;
    }
    case 15: {
      // Bedrock
      fillPixelNoise(albedoCtx, ox, oy, ['#1c2029', '#252a36', '#151821', '#2d3342'], 4, 155);
      fillPixelNoise(bumpCtx, ox, oy, ['#404040', '#909090', '#606060'], 4, 156);
      break;
    }
    case 16: {
      // Sunstone Desert Sand: wind-rippled golden dunes
      fillPixelNoise(albedoCtx, ox, oy, ['#e0c17d', '#e8ca87', '#d4b26c', '#ecd292'], 4, 166);
      fillPixelNoise(bumpCtx, ox, oy, ['#787878', '#8d8d8d', '#6e6e6e'], 4, 167);
      for (let y = 8; y < TILE_PX; y += 16) {
        albedoCtx.fillStyle = 'rgba(255, 245, 210, 0.25)';
        albedoCtx.fillRect(ox, oy + y, TILE_PX, 4);
        albedoCtx.fillStyle = 'rgba(164, 122, 58, 0.22)';
        albedoCtx.fillRect(ox, oy + y + 4, TILE_PX, 3);
        bumpCtx.fillStyle = '#a4a4a4';
        bumpCtx.fillRect(ox, oy + y, TILE_PX, 4);
      }
      break;
    }
    case 17: {
      // Mesa Sandstone: warm horizontal sedimentary desert layers
      fillPixelNoise(albedoCtx, ox, oy, ['#c89b5b', '#d4a867', '#b88b4d', '#dcb272'], 4, 177);
      const bands = [
        [0, 12, '#d8af70'],
        [12, 8, '#b58447'],
        [20, 16, '#cc9f5e'],
        [36, 10, '#a8783e'],
        [46, 18, '#c69959'],
      ] as const;
      for (const [by, bh, colHex] of bands) {
        albedoCtx.fillStyle = colHex;
        albedoCtx.globalAlpha = 0.55;
        albedoCtx.fillRect(ox, oy + by, TILE_PX, bh);
        albedoCtx.globalAlpha = 1;
        bumpCtx.fillStyle = by % 20 === 0 ? '#5e5e5e' : '#9c9c9c';
        bumpCtx.fillRect(ox, oy + by, TILE_PX, 2);
      }
      break;
    }
    case 18: {
      // Alpine Snow: crisp sunlit powder with icy blue micro-sparkle
      fillPixelNoise(albedoCtx, ox, oy, ['#edf5ff', '#f7fbff', '#e1eefb', '#ffffff'], 4, 188);
      fillPixelNoise(bumpCtx, ox, oy, ['#808080', '#969696', '#747474'], 4, 189);
      for (let i = 0; i < 16; i++) {
        const x = Math.floor(rand() * 16) * 4;
        const y = Math.floor(rand() * 16) * 4;
        albedoCtx.fillStyle = '#cbe4fa';
        albedoCtx.fillRect(ox + x, oy + y, 4, 4);
      }
      break;
    }
    case 19:
    default: {
      // Desert Spire Cactus: ribbed emerald ridges with subtle pale spines
      fillPixelNoise(albedoCtx, ox, oy, ['#468c40', '#509948', '#3c7a37', '#5aa650'], 4, 199);
      for (let x = 0; x < TILE_PX; x += 12) {
        albedoCtx.fillStyle = '#2d6329';
        albedoCtx.fillRect(ox + x, oy, 3, TILE_PX);
        bumpCtx.fillStyle = '#484848';
        bumpCtx.fillRect(ox + x, oy, 3, TILE_PX);
        for (let y = 6; y < TILE_PX; y += 14) {
          albedoCtx.fillStyle = '#e8e2b5';
          albedoCtx.fillRect(ox + x + 5, oy + y, 3, 3);
        }
      }
      break;
    }
  }
}

export function createVoxelTextureAtlas(maxAnisotropy: number): VoxelTextureAtlas {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = ATLAS_W;
  albedoCanvas.height = ATLAS_H;
  const albedoCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = ATLAS_W;
  bumpCanvas.height = ATLAS_H;
  const bumpCtx = bumpCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = ATLAS_W;
  emissiveCanvas.height = ATLAS_H;
  const emissiveCtx = emissiveCanvas.getContext('2d')!;

  for (let i = 0; i < 20; i++) {
    drawTile(albedoCtx, bumpCtx, emissiveCtx, i);
  }

  const configure = (tex: THREE.CanvasTexture, isColor: boolean) => {
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.needsUpdate = true;
    return tex;
  };

  const albedo = configure(new THREE.CanvasTexture(albedoCanvas), true);
  const bump = configure(new THREE.CanvasTexture(bumpCanvas), false);
  const emissive = configure(new THREE.CanvasTexture(emissiveCanvas), true);

  return {
    albedo,
    bump,
    emissive,
    dispose: () => {
      albedo.dispose();
      bump.dispose();
      emissive.dispose();
    },
  };
}
