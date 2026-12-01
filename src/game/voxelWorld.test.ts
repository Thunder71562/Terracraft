import test from 'node:test';
import assert from 'node:assert/strict';
import { ChunkManager, worldToChunkCoord } from './chunkManager';
import { sampleTerrainColumn } from './noise';
import { BiomeId, BlockType } from './types';
import {
  CITADEL_CENTER,
  getBlueprintBlocks,
  SPAWN_POINT,
  VoxelWorld,
} from './voxelWorld';

test('Procedural noise & biome classifier produces Forests, Deserts, Mountains, and Plains across infinite coordinates', () => {
  const seenBiomes = new Set<BiomeId>();
  let minH = Infinity;
  let maxH = -Infinity;

  for (let x = -480; x <= 480; x += 24) {
    for (let z = -480; z <= 480; z += 24) {
      const sample = sampleTerrainColumn(x, z, 7441);
      seenBiomes.add(sample.biome);
      minH = Math.min(minH, sample.surfaceY);
      maxH = Math.max(maxH, sample.surfaceY);
      assert.ok(sample.surfaceY >= 2 && sample.surfaceY <= 35, 'Height stays in valid vertical range');
    }
  }

  assert.ok(seenBiomes.has('forest') || seenBiomes.has('amber_grove'), 'Should generate forest biomes');
  assert.ok(seenBiomes.has('desert'), 'Should generate desert biomes');
  assert.ok(seenBiomes.has('mountains'), 'Should generate mountain biomes');
  assert.ok(seenBiomes.has('plains'), 'Should generate highland plains');
  assert.ok(maxH - minH >= 12, `Expected dramatic height variation (min=${minH}, max=${maxH})`);
});

test('ChunkManager dynamically streams infinite chunks, unloads distant chunks, and preserves player edits across reloads', () => {
  const manager = new ChunkManager(7441);

  // Stream around origin
  manager.preloadInitialArea(0, 0, 2);
  const initialCount = manager.getLoadedChunkCount();
  assert.ok(initialCount >= 13, `Expected loaded chunk ring, got ${initialCount}`);

  // Edit a block at (5, 16, 5)
  manager.setBlock(5, 16, 5, BlockType.Lantern);
  assert.equal(manager.getBlock(5, 16, 5), BlockType.Lantern);

  // Teleport far away to (1200, -950) — infinite positive/negative coordinates!
  const { generated, unloaded } = manager.updateAround(1200, -950, 2, 3, 25);
  assert.ok(generated.length > 0, 'Should generate new chunks at far coordinates');
  assert.ok(unloaded.length >= initialCount, 'Should unload distant origin chunks');
  assert.equal(manager.hasChunk(0, 0), false, 'Origin chunk should be unloaded');
  assert.equal(
    manager.hasChunk(worldToChunkCoord(1200), worldToChunkCoord(-950)),
    true,
    'Far chunk should be loaded',
  );

  // Far chunk should have solid bedrock at y=0
  assert.equal(manager.getBlock(1200, 0, -950), BlockType.Bedrock);

  // Teleport back to origin and verify the player's placed Lantern persisted!
  manager.updateAround(0, 0, 2, 3, 25);
  assert.equal(manager.getBlock(5, 16, 5), BlockType.Lantern);
});

test('VoxelWorld generates deterministic spawn terrace facing clear open north vista', () => {
  const world = new VoxelWorld(7441);

  const groundBlock = world.getBlock(Math.floor(SPAWN_POINT.x), 12, Math.floor(SPAWN_POINT.z));
  assert.equal(groundBlock, BlockType.Cobble);

  for (let dz = 0; dz <= 10; dz++) {
    const ahead = world.getBlock(0, 14, 20 - dz);
    assert.equal(ahead, BlockType.Air, `Expected clear air at z=${20 - dz}`);
  }

  const altar = world.getBlock(CITADEL_CENTER.x, 15, CITADEL_CENTER.z);
  assert.equal(altar, BlockType.StarCrystal);
});

test('VoxelWorld 3D DDA raycast hits solid blocks and returns accurate placement normal', () => {
  const world = new VoxelWorld(7441);
  const hit = world.raycast(0.5, 15.5, 20.5, 0, -1, 0, 6);
  assert.ok(hit, 'Expected downward raycast to hit terrace floor');
  assert.equal(hit.blockPos.x, 0);
  assert.equal(hit.blockPos.y, 12);
  assert.equal(hit.blockPos.z, 20);
  assert.deepEqual(hit.normal, { x: 0, y: 1, z: 0 });
  assert.deepEqual(hit.placePos, { x: 0, y: 13, z: 20 });
});

test('VoxelWorld vein-mine BFS collects connected Star Crystal veins and respects bedrock', () => {
  const world = new VoxelWorld(7441);
  world.setBlock(5, 24, 5, BlockType.StarCrystal);
  world.setBlock(6, 24, 5, BlockType.StarCrystal);
  world.setBlock(6, 25, 5, BlockType.StarCrystal);
  world.setBlock(6, 25, 6, BlockType.StarCrystal);

  const cluster = world.findVeinCluster({ x: 5, y: 24, z: 5 }, 14);
  assert.equal(cluster.length, 4);

  const bedrockCluster = world.findVeinCluster({ x: 0, y: 0, z: 0 }, 14);
  assert.equal(bedrockCluster.length, 0);
});

test('VoxelWorld stepPlayerBody prevents falling through solid floor and supports unbounded travel', () => {
  const world = new VoxelWorld(7441);
  const body = {
    x: SPAWN_POINT.x,
    y: 14.0,
    z: SPAWN_POINT.z,
    vx: 0,
    vy: -12,
    vz: 0,
    onGround: false,
    inWater: false,
  };

  for (let i = 0; i < 15; i++) {
    world.stepPlayerBody(body, 0.03, false);
  }
  assert.equal(body.onGround, true);
  assert.ok(body.y >= 13.0 && body.y <= 13.2, `Expected settled y near 13, got ${body.y}`);
});

test('Blueprint generator produces valid multi-block 3D architectural stamps', () => {
  const tower = getBlueprintBlocks('watchtower');
  const bridge = getBlueprintBlocks('bridge');
  const shrine = getBlueprintBlocks('shrine');

  assert.ok(tower.length > 25, 'Watchtower should contain > 25 blocks');
  assert.ok(bridge.length >= 15, 'Bridge should contain >= 15 blocks');
  assert.ok(shrine.length >= 8, 'Shrine should contain >= 8 blocks');
  assert.ok(tower.some((b) => b.block === BlockType.Lantern), 'Watchtower should include a Lantern');
});
