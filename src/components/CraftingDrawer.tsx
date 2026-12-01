import {
  canCraftRecipe,
  CRAFTING_RECIPES,
  PlayerInventoryState,
  RESOURCE_LABELS,
} from '../game/crafting';
import { HudSnapshot, ResourceKey } from '../game/types';

interface CraftingDrawerProps {
  hud: HudSnapshot;
  onCraft: (recipeId: string) => void;
  onClose: () => void;
}

const RESOURCE_ORDER: ResourceKey[] = [
  'crystal',
  'sunstone',
  'stone',
  'timber',
  'obsidian',
  'starCore',
];

export function CraftingDrawer({ hud, onCraft, onClose }: CraftingDrawerProps) {
  const invSnapshot: PlayerInventoryState = {
    hotbar: hud.hotbar,
    resources: hud.resources,
    bladeTier: hud.bladeTier,
    hp: hud.hp,
    maxHp: hud.maxHp,
  };

  return (
    <div
      role="dialog"
      aria-label="Starforge Field Crafting Bench"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[min(920px,95vw)] bg-[#0b1221]/96 border-2 border-[#e6b049]/65 shadow-[0_12px_36px_rgba(0,0,0,0.7)] p-4 sm:p-5"
    >
      {/* Header & Resource Stock Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-[#e6b049]/25">
        <div>
          <h2 className="font-display text-base sm:text-lg font-bold tracking-[0.16em] uppercase text-[#ffe49e]">
            Starforge Field Bench
          </h2>
          <p className="text-xs text-[#9fb2cf]">
            Forge Star Cores for the Citadel Altar, upgrade your blade, or craft instant 3D Blueprints.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-[#dce5f2] border border-[#516588] hover:border-[#e6b049] bg-[#141e33] cursor-pointer"
        >
          Close [C]
        </button>
      </div>

      {/* Live Resource Readouts */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-4">
        {RESOURCE_ORDER.map((key) => {
          const info = RESOURCE_LABELS[key];
          return (
            <div
              key={key}
              className="px-2.5 py-1.5 bg-[#121c30] border border-[#2a3954] flex items-center justify-between"
            >
              <span className="flex items-center gap-1.5 text-[11px] text-[#c8d5e8]">
                <span
                  className="inline-block w-2.5 h-2.5"
                  style={{ backgroundColor: info.color }}
                />
                {info.name}
              </span>
              <span className="text-xs font-bold tabular-nums text-[#ffffff]">
                {hud.resources[key]}
              </span>
            </div>
          );
        })}
      </div>

      {/* Craftable Recipes Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[42vh] overflow-y-auto pr-1">
        {CRAFTING_RECIPES.map((recipe) => {
          const craftable = canCraftRecipe(invSnapshot, recipe, hud.mode);
          const alreadyUpgraded = recipe.id === 'upgrade_blade' && hud.bladeTier >= 2;
          return (
            <div
              key={recipe.id}
              className="p-3 bg-[#111a2d] border border-[#2d3d5a] flex flex-col justify-between gap-2.5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-xs font-bold uppercase tracking-[0.1em]"
                    style={{ color: recipe.accentColor }}
                  >
                    {recipe.name}
                  </span>
                  <span className="text-[10px] font-semibold text-[#d5dfee]">
                    {recipe.outputLabel}
                  </span>
                </div>
                <p className="text-[11px] text-[#9bb0ce] mt-1 leading-snug">
                  {recipe.description}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#22304a]">
                <div className="flex flex-wrap gap-2 text-[11px] tabular-nums">
                  {recipe.ingredients.map((ing) => {
                    const have = hud.resources[ing.resource];
                    const enough = hud.mode === 'creative' || have >= ing.amount;
                    return (
                      <span
                        key={ing.resource}
                        className={enough ? 'text-[#9ff5c4]' : 'text-[#f28787]'}
                      >
                        {RESOURCE_LABELS[ing.resource].name} {have}/{ing.amount}
                      </span>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={!craftable}
                  onClick={() => onCraft(recipe.id)}
                  className={`px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] transition-colors ${
                    alreadyUpgraded
                      ? 'bg-[#223047] text-[#7e91b0] cursor-default'
                      : craftable
                        ? 'bg-[#e6b049] hover:bg-[#f6c563] text-[#0c1220] cursor-pointer'
                        : 'bg-[#1a2438] text-[#5e7191] cursor-not-allowed'
                  }`}
                >
                  {alreadyUpgraded ? 'Forged' : 'Craft'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
