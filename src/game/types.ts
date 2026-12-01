export enum BlockType {
  Air = 0,
  Grass = 1,
  Dirt = 2,
  Stone = 3,
  Cobble = 4,
  Timber = 5,
  EmeraldLeaves = 6,
  AmberLeaves = 7,
  StarCrystal = 8,
  Sunstone = 9,
  Obsidian = 10,
  Lantern = 11,
  Glass = 12,
  Water = 13,
  Bedrock = 14,
  Sand = 15,
  Sandstone = 16,
  Snow = 17,
  Cactus = 18,
}

export type BiomeId = 'plains' | 'forest' | 'amber_grove' | 'desert' | 'mountains';

export type GamePhase = 'intro' | 'title' | 'playing' | 'paused' | 'gameover';

export type GameMode = 'survival' | 'creative';

export type TimePreset = 'dawn' | 'noon' | 'sunset' | 'starlight';

export type BlueprintId = 'watchtower' | 'bridge' | 'shrine';

export type HotbarItemKind = 'tool' | 'block' | 'blueprint' | 'consumable';

export interface HotbarSlot {
  id: string;
  label: string;
  role: string;
  kind: HotbarItemKind;
  blockType?: BlockType;
  blueprintId?: BlueprintId;
  count: number; // -1 means infinite (tools or creative mode)
  accentColor: string;
}

export interface CraftingIngredient {
  resource: ResourceKey;
  amount: number;
}

export type ResourceKey =
  | 'stone'
  | 'timber'
  | 'crystal'
  | 'sunstone'
  | 'obsidian'
  | 'starCore';

export interface CraftingRecipe {
  id: string;
  name: string;
  description: string;
  category: 'forge' | 'blueprints' | 'gear';
  ingredients: CraftingIngredient[];
  outputLabel: string;
  accentColor: string;
  maxOnce?: boolean;
}

export type EnemyArchetype = 'stalker' | 'wisp' | 'warden';

export interface RunStats {
  outcome: 'victory' | 'defeat';
  blocksMined: number;
  blocksPlaced: number;
  crystalsHarvested: number;
  enemiesDefeated: number;
  starCoresForged: number;
  timeSurvivedSec: number;
  score: number;
  bestScore: number;
}

export interface TargetReadout {
  kind: 'block' | 'enemy' | 'altar';
  name: string;
  sublabel: string;
  hpRatio?: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  veinCooldown: number;
  veinMaxCooldown: number;
  selectedSlot: number;
  hotbar: HotbarSlot[];
  resources: Record<ResourceKey, number>;
  bladeTier: number;
  starCoresInserted: number;
  starCoresRequired: number;
  timePreset: TimePreset;
  isFlying: boolean;
  isPointerLocked: boolean;
  isMuted: boolean;
  biomeName: string;
  loadedChunks: number;
  playerCoords: { x: number; y: number; z: number };
  score: number;
  blocksMined: number;
  enemiesDefeated: number;
  target: TargetReadout | null;
  statusBanner: string | null;
  nearAltar: boolean;
  damageFlash: number;
  runStats: RunStats | null;
}
