import {
  BlockType,
  CraftingRecipe,
  GameMode,
  HotbarSlot,
  ResourceKey,
} from './types';

export const STAR_CORES_REQUIRED = 3;

export const RESOURCE_LABELS: Record<ResourceKey, { name: string; color: string }> = {
  stone: { name: 'Slate', color: '#8f98a6' },
  timber: { name: 'Timber', color: '#c4854c' },
  crystal: { name: 'Star Crystal', color: '#38e8ff' },
  sunstone: { name: 'Sunstone', color: '#f5b038' },
  obsidian: { name: 'Obsidian', color: '#8b7cc8' },
  starCore: { name: 'Star Core', color: '#ffe07d' },
};

export const CRAFTING_RECIPES: CraftingRecipe[] = [
  {
    id: 'craft_star_core',
    name: 'Forge Star Core',
    description: 'Insert 3 Star Cores at the Citadel Altar to ignite the Starforge.',
    category: 'forge',
    ingredients: [
      { resource: 'crystal', amount: 4 },
      { resource: 'sunstone', amount: 2 },
    ],
    outputLabel: '+1 Star Core',
    accentColor: '#38e8ff',
  },
  {
    id: 'upgrade_blade',
    name: 'Aether Edge Upgrade',
    description: 'Double mining speed and melee strike damage against Sentinels.',
    category: 'gear',
    ingredients: [
      { resource: 'crystal', amount: 3 },
      { resource: 'timber', amount: 2 },
    ],
    outputLabel: 'Tier II Blade',
    accentColor: '#7be3ff',
    maxOnce: true,
  },
  {
    id: 'craft_elixir',
    name: 'Sunstone Elixir',
    description: 'Restores 40 HP immediately when crafted.',
    category: 'gear',
    ingredients: [
      { resource: 'sunstone', amount: 2 },
      { resource: 'timber', amount: 1 },
    ],
    outputLabel: '+40 HP Heal',
    accentColor: '#ff7a7a',
  },
  {
    id: 'craft_bp_watchtower',
    name: 'Watchtower Blueprint',
    description: 'Right-click to stamp a full 3x3 fortified stone tower instantly.',
    category: 'blueprints',
    ingredients: [
      { resource: 'stone', amount: 4 },
      { resource: 'timber', amount: 2 },
    ],
    outputLabel: '+1 Tower Stamp',
    accentColor: '#e8b962',
  },
  {
    id: 'craft_bp_bridge',
    name: 'Bridge Span Blueprint',
    description: 'Right-click to stamp an illuminated 3x5 timber bridge across gaps.',
    category: 'blueprints',
    ingredients: [
      { resource: 'timber', amount: 4 },
      { resource: 'stone', amount: 2 },
    ],
    outputLabel: '+1 Bridge Stamp',
    accentColor: '#c4854c',
  },
  {
    id: 'craft_bp_shrine',
    name: 'Crystal Arch Blueprint',
    description: 'Right-click to stamp a glowing Star Crystal monument arch.',
    category: 'blueprints',
    ingredients: [
      { resource: 'crystal', amount: 2 },
      { resource: 'sunstone', amount: 1 },
    ],
    outputLabel: '+1 Arch Stamp',
    accentColor: '#38e8ff',
  },
];

export interface PlayerInventoryState {
  hotbar: HotbarSlot[];
  resources: Record<ResourceKey, number>;
  bladeTier: number;
  hp: number;
  maxHp: number;
}

export function createInitialInventory(mode: GameMode): PlayerInventoryState {
  const inf = mode === 'creative';
  return {
    bladeTier: 1,
    hp: 100,
    maxHp: 100,
    resources: {
      stone: inf ? 99 : 8,
      timber: inf ? 99 : 6,
      crystal: inf ? 99 : 2,
      sunstone: inf ? 99 : 2,
      obsidian: inf ? 99 : 4,
      starCore: inf ? 3 : 0,
    },
    hotbar: [
      {
        id: 'gauntlet',
        label: 'Starforge Gauntlet',
        role: 'LMB Mine / Strike · Q Vein-Mine',
        kind: 'tool',
        count: -1,
        accentColor: '#38e8ff',
      },
      {
        id: 'block_cobble',
        label: 'Carved Masonry',
        role: 'RMB Place Structural Stone',
        kind: 'block',
        blockType: BlockType.Cobble,
        count: inf ? -1 : 24,
        accentColor: '#8d97a6',
      },
      {
        id: 'block_timber',
        label: 'Sunwood Timber',
        role: 'RMB Place Warm Planks',
        kind: 'block',
        blockType: BlockType.Timber,
        count: inf ? -1 : 20,
        accentColor: '#c4854c',
      },
      {
        id: 'block_obsidian',
        label: 'Forge Obsidian',
        role: 'RMB Place Citadel Stone',
        kind: 'block',
        blockType: BlockType.Obsidian,
        count: inf ? -1 : 16,
        accentColor: '#6d5ea8',
      },
      {
        id: 'block_crystal',
        label: 'Star Crystal',
        role: 'RMB Place Glowing Crystal',
        kind: 'block',
        blockType: BlockType.StarCrystal,
        count: inf ? -1 : 8,
        accentColor: '#38e8ff',
      },
      {
        id: 'block_lantern',
        label: 'Aether Lantern',
        role: 'RMB Place Beacon Light',
        kind: 'block',
        blockType: BlockType.Lantern,
        count: inf ? -1 : 8,
        accentColor: '#ffcf6b',
      },
      {
        id: 'block_glass',
        label: 'Crystal Pane',
        role: 'RMB Place Clear Glass',
        kind: 'block',
        blockType: BlockType.Glass,
        count: inf ? -1 : 12,
        accentColor: '#9be6f5',
      },
      {
        id: 'bp_watchtower',
        label: 'Watchtower Stamp',
        role: 'RMB Instant 3x3 Tower Blueprint',
        kind: 'blueprint',
        blueprintId: 'watchtower',
        count: inf ? -1 : 2,
        accentColor: '#e8b962',
      },
      {
        id: 'bp_bridge',
        label: 'Bridge Stamp',
        role: 'RMB Instant 3x5 Bridge Blueprint',
        kind: 'blueprint',
        blueprintId: 'bridge',
        count: inf ? -1 : 2,
        accentColor: '#d48d53',
      },
    ],
  };
}

export function canCraftRecipe(
  inv: PlayerInventoryState,
  recipe: CraftingRecipe,
  mode: GameMode,
): boolean {
  if (recipe.maxOnce && recipe.id === 'upgrade_blade' && inv.bladeTier >= 2) {
    return false;
  }
  if (mode === 'creative') return true;
  return recipe.ingredients.every((ing) => inv.resources[ing.resource] >= ing.amount);
}

export function applyCraftRecipe(
  inv: PlayerInventoryState,
  recipeId: string,
  mode: GameMode,
): { ok: boolean; message: string } {
  const recipe = CRAFTING_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { ok: false, message: 'Unknown recipe' };
  if (!canCraftRecipe(inv, recipe, mode)) {
    return { ok: false, message: 'Insufficient materials' };
  }

  if (mode !== 'creative') {
    for (const ing of recipe.ingredients) {
      inv.resources[ing.resource] -= ing.amount;
    }
  }

  switch (recipe.id) {
    case 'craft_star_core':
      inv.resources.starCore += 1;
      return { ok: true, message: `Star Core forged (${inv.resources.starCore}/${STAR_CORES_REQUIRED})` };
    case 'upgrade_blade':
      inv.bladeTier = 2;
      inv.hotbar[0] = {
        ...inv.hotbar[0],
        label: 'Aether Edge II',
        role: '2x Mine & Combat Power · Q Vein-Mine',
        accentColor: '#ffe07d',
      };
      return { ok: true, message: 'Aether Edge II forged!' };
    case 'craft_elixir':
      inv.hp = Math.min(inv.maxHp, inv.hp + 40);
      return { ok: true, message: 'Sunstone Elixir restored +40 HP!' };
    case 'craft_lanterns': {
      const slot = inv.hotbar.find((s) => s.id === 'block_lantern');
      if (slot && slot.count >= 0) slot.count += 4;
      return { ok: true, message: 'Crafted +4 Aether Lanterns' };
    }
    case 'craft_bp_watchtower': {
      const slot = inv.hotbar.find((s) => s.id === 'bp_watchtower');
      if (slot && slot.count >= 0) slot.count += 1;
      return { ok: true, message: 'Watchtower Blueprint added to Slot 8' };
    }
    case 'craft_bp_bridge': {
      const slot = inv.hotbar.find((s) => s.id === 'bp_bridge');
      if (slot && slot.count >= 0) slot.count += 1;
      return { ok: true, message: 'Bridge Blueprint added to Slot 9' };
    }
    case 'craft_bp_shrine': {
      const slot = inv.hotbar[8];
      inv.hotbar[8] = {
        id: 'bp_shrine',
        label: 'Crystal Arch Stamp',
        role: 'RMB Instant Star Crystal Arch',
        kind: 'blueprint',
        blueprintId: 'shrine',
        count: mode === 'creative' ? -1 : Math.max(1, slot.id === 'bp_shrine' ? slot.count + 1 : 1),
        accentColor: '#38e8ff',
      };
      return { ok: true, message: 'Crystal Arch Blueprint equipped in Slot 9' };
    }
    default:
      return { ok: false, message: 'Unhandled recipe' };
  }
}

export function addMinedBlockToInventory(
  inv: PlayerInventoryState,
  blockType: BlockType,
  dropResource?: ResourceKey,
  dropAmount = 1,
): void {
  if (dropResource) {
    inv.resources[dropResource] += dropAmount;
  }
  const matchingSlot = inv.hotbar.find((s) => s.kind === 'block' && s.blockType === blockType);
  if (matchingSlot && matchingSlot.count >= 0) {
    matchingSlot.count += 1;
  } else if (blockType === BlockType.Stone) {
    const cobbleSlot = inv.hotbar.find((s) => s.id === 'block_cobble');
    if (cobbleSlot && cobbleSlot.count >= 0) cobbleSlot.count += 1;
  }
}

export function consumeHotbarSlot(slot: HotbarSlot, mode: GameMode): boolean {
  if (mode === 'creative' || slot.count < 0) return true;
  if (slot.count <= 0) return false;
  slot.count -= 1;
  return true;
}

export function computeRunScore(params: {
  blocksMined: number;
  blocksPlaced: number;
  crystalsHarvested: number;
  enemiesDefeated: number;
  starCoresForged: number;
  victory: boolean;
}): number {
  return (
    params.blocksMined * 15 +
    params.blocksPlaced * 10 +
    params.crystalsHarvested * 60 +
    params.enemiesDefeated * 250 +
    params.starCoresForged * 500 +
    (params.victory ? 2000 : 0)
  );
}
