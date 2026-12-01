import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMinedBlockToInventory,
  applyCraftRecipe,
  canCraftRecipe,
  computeRunScore,
  consumeHotbarSlot,
  CRAFTING_RECIPES,
  createInitialInventory,
} from './crafting';
import { BlockType } from './types';

test('Crafting Star Core validates ingredients, deducts resources, and increments starCore count', () => {
  const inv = createInitialInventory('survival');
  const starCoreRecipe = CRAFTING_RECIPES.find((r) => r.id === 'craft_star_core')!;

  // Initial survival starts with only 2 crystal (needs 4)
  assert.equal(canCraftRecipe(inv, starCoreRecipe, 'survival'), false);

  // Mine crystal ore to satisfy requirement
  addMinedBlockToInventory(inv, BlockType.StarCrystal, 'crystal', 2);
  assert.equal(inv.resources.crystal, 4);
  assert.equal(canCraftRecipe(inv, starCoreRecipe, 'survival'), true);

  const res = applyCraftRecipe(inv, 'craft_star_core', 'survival');
  assert.equal(res.ok, true);
  assert.equal(inv.resources.starCore, 1);
  assert.equal(inv.resources.crystal, 0);
  assert.equal(inv.resources.sunstone, 0);
});

test('Aether Edge II upgrade can only be forged once and upgrades Slot 1 label', () => {
  const inv = createInitialInventory('survival');
  inv.resources.crystal = 6;
  inv.resources.timber = 4;

  const first = applyCraftRecipe(inv, 'upgrade_blade', 'survival');
  assert.equal(first.ok, true);
  assert.equal(inv.bladeTier, 2);
  assert.equal(inv.hotbar[0].label, 'Aether Edge II');

  const second = applyCraftRecipe(inv, 'upgrade_blade', 'survival');
  assert.equal(second.ok, false);
});

test('Creative mode allows infinite slot consumption while survival decrements stock', () => {
  const survivalInv = createInitialInventory('survival');
  const cobbleSlot = survivalInv.hotbar[1];
  const before = cobbleSlot.count;
  assert.equal(consumeHotbarSlot(cobbleSlot, 'survival'), true);
  assert.equal(cobbleSlot.count, before - 1);

  const creativeInv = createInitialInventory('creative');
  const creativeSlot = creativeInv.hotbar[1];
  assert.equal(creativeSlot.count, -1);
  assert.equal(consumeHotbarSlot(creativeSlot, 'creative'), true);
  assert.equal(creativeSlot.count, -1);
});

test('computeRunScore rewards mining, crystals, combat, cores, and victory bonus', () => {
  const base = computeRunScore({
    blocksMined: 10,
    blocksPlaced: 5,
    crystalsHarvested: 4,
    enemiesDefeated: 2,
    starCoresForged: 3,
    victory: false,
  });
  const win = computeRunScore({
    blocksMined: 10,
    blocksPlaced: 5,
    crystalsHarvested: 4,
    enemiesDefeated: 2,
    starCoresForged: 3,
    victory: true,
  });
  assert.equal(base, 10 * 15 + 5 * 10 + 4 * 60 + 2 * 250 + 3 * 500);
  assert.equal(win - base, 2000);
});
