import { BiomeId } from './types';

export const WATER_LEVEL = 8;

export interface BiomeSample {
  biome: BiomeId;
  displayName: string;
  temperature: number; // [0, 1] cold -> hot
  moisture: number; // [0, 1] arid -> lush
  continentalness: number; // [0, 1] valley -> highland
  ridge: number; // [0, 1] flat -> mountain ridge
  surfaceY: number; // Integer terrain height
  riverFactor: number; // 0 = dry, 1 = deep river channel
}

export const BIOME_DISPLAY_NAMES: Record<BiomeId, string> = {
  plains: 'Emerald Highlands',
  forest: 'Emerald Forest',
  amber_grove: 'Amber Grove',
  desert: 'Sunstone Desert',
  mountains: 'Alpine Mountains',
};

/** Fast deterministic integer hash returning [0, 1) */
export function hash2D(ix: number, iz: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iz, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Deterministic 3D integer hash returning [0, 1) */
export function hash3D(ix: number, iy: number, iz: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 1274126177) +
    Math.imul(iz, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 2246822519) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** 2D Gradient Perlin-style continuous noise in [-1, 1] */
const GRAD2: ReadonlyArray<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.7071, 0.7071],
  [-0.7071, 0.7071],
  [0.7071, -0.7071],
  [-0.7071, -0.7071],
];

function gradDot2D(ix: number, iz: number, fx: number, fz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  const g = GRAD2[(n >>> 29) & 7];
  return g[0] * fx + g[1] * fz;
}

export function gradientNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fade(fx);
  const v = fade(fz);

  const n00 = gradDot2D(ix, iz, fx, fz, seed);
  const n10 = gradDot2D(ix + 1, iz, fx - 1, fz, seed);
  const n01 = gradDot2D(ix, iz + 1, fx, fz - 1, seed);
  const n11 = gradDot2D(ix + 1, iz + 1, fx - 1, fz - 1, seed);

  return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v);
}

/** Multi-octave Fractal Brownian Motion normalized to [0, 1] */
export function fbm2D(
  x: number,
  z: number,
  seed: number,
  octaves = 4,
  lacunarity = 2.02,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let maxAmp = 0;
  for (let i = 0; i < octaves; i++) {
    sum += gradientNoise2D(x * freq, z * freq, seed + i * 131) * amp;
    maxAmp += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return clamp01((sum / maxAmp) * 0.72 + 0.5);
}

/** Ridged Multifractal noise in [0, 1] for dramatic mountain crests */
export function ridgedNoise2D(
  x: number,
  z: number,
  seed: number,
  octaves = 3,
): number {
  let sum = 0;
  let amp = 0.6;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(gradientNoise2D(x * freq, z * freq, seed + i * 257));
    sum += n * n * amp;
    norm += amp;
    amp *= 0.48;
    freq *= 2.1;
  }
  return clamp01(sum / norm);
}

/**
 * Classifies climate coordinates into distinct biomes (Forest, Amber Grove,
 * Sunstone Desert, Alpine Mountains, Emerald Highlands) and computes a smooth,
 * continuous heightmap without border discontinuities.
 */
export function sampleTerrainColumn(x: number, z: number, seed: number): BiomeSample {
  // Low-frequency macro climate fields (wavelength ~130 blocks)
  const temp = fbm2D(x * 0.0085 + 11.3, z * 0.0085 - 7.1, seed + 101, 3);
  const moist = fbm2D(x * 0.009 - 4.7, z * 0.009 + 19.2, seed + 211, 3);
  const cont = fbm2D(x * 0.011 + 3.1, z * 0.011 + 5.9, seed + 307, 3);
  const ridge = ridgedNoise2D(x * 0.016, z * 0.016, seed + 409, 3);
  const detail = fbm2D(x * 0.055, z * 0.055, seed + 521, 3);

  const distOrigin = Math.hypot(x, z - 6);
  const originCalm = smoothstep(22, 40, distOrigin);

  // Soft biome weights for continuous height interpolation across borders
  const mountainWeight =
    smoothstep(0.56, 0.78, cont * 0.65 + ridge * 0.45) * originCalm;
  const desertWeight =
    smoothstep(0.56, 0.72, temp) * smoothstep(0.52, 0.32, moist) * (1 - mountainWeight);
  const forestWeight =
    smoothstep(0.5, 0.68, moist) * (1 - mountainWeight) * (1 - desertWeight);

  // Determine discrete dominant biome for surface material & flora placement
  let biome: BiomeId = 'plains';
  if (distOrigin < 26) {
    // Keep the starter valley lush emerald & amber around the Citadel & Spawn Terrace
    biome = x < -12 ? 'amber_grove' : 'plains';
  } else if (mountainWeight > 0.42) {
    biome = 'mountains';
  } else if (desertWeight > 0.35) {
    biome = 'desert';
  } else if (forestWeight > 0.32) {
    biome = temp > 0.52 ? 'amber_grove' : 'forest';
  } else {
    biome = 'plains';
  }

  // Height contributions per biome blended smoothly by continuous weights
  const plainsH = 10.5 + detail * 4.5 + (cont - 0.5) * 4.0;
  const desertH = 10.0 + Math.sin(x * 0.14 + z * 0.07) * 1.4 + detail * 3.8;
  const forestH = 11.2 + detail * 6.0;
  const mountainH = 14.5 + ridge * 16.5 + detail * 4.5;

  let h = plainsH;
  h = lerp(h, desertH, desertWeight);
  h = lerp(h, forestH, forestWeight);
  h = lerp(h, mountainH, mountainWeight);

  // Winding procedural river channels across the infinite world
  const riverNoise = Math.abs(gradientNoise2D(x * 0.014, z * 0.014, seed + 619));
  let riverFactor = 1 - smoothstep(0.02, 0.095, riverNoise);

  // Also carve the scenic starter valley river at z ~ 7 near the origin bridge
  if (Math.abs(x) < 34) {
    const riverCurve = 7 + Math.sin(x * 0.14) * 2.5;
    const valleyRiverDist = Math.abs(z - riverCurve);
    if (valleyRiverDist < 4.5) {
      const originBlend = 1 - smoothstep(20, 34, Math.abs(x));
      const localRiver = (1 - smoothstep(0.8, 4.5, valleyRiverDist)) * originBlend;
      riverFactor = Math.max(riverFactor, localRiver);
    }
  }

  // Apply river carving (reduced on high alpine peaks)
  const effectiveRiver = riverFactor * (1 - mountainWeight * 0.8);
  if (effectiveRiver > 0.01) {
    h = lerp(h, WATER_LEVEL - 2.6, effectiveRiver);
  }

  // Smoothly flatten the Spawn Sanctuary Terrace (0, 20) and Citadel Plateau (0, -8)
  const spawnDist = Math.hypot(x, z - 20);
  if (spawnDist < 10) {
    const t = 1 - smoothstep(4.2, 10, spawnDist);
    h = lerp(h, 12.0, t);
  }

  const citadelDist = Math.hypot(x, z + 8);
  if (citadelDist < 13) {
    const t = 1 - smoothstep(7.0, 13, citadelDist);
    h = lerp(h, 12.0, t);
  }

  // Lagoon under the floating sky island (18, -12)
  const lagoonDist = Math.hypot(x - 18, z + 12);
  if (lagoonDist < 10) {
    const t = 1 - smoothstep(3.5, 10, lagoonDist);
    h = lerp(h, WATER_LEVEL - 2.5, t);
  }

  const surfaceY = Math.max(2, Math.min(35, Math.round(h)));

  return {
    biome,
    displayName: BIOME_DISPLAY_NAMES[biome],
    temperature: temp,
    moisture: moist,
    continentalness: cont,
    ridge,
    surfaceY,
    riverFactor: effectiveRiver,
  };
}
