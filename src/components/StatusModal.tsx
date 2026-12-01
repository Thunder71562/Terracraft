import { GamePhase, RunStats } from '../game/types';

interface StatusModalProps {
  phase: GamePhase;
  runStats: RunStats | null;
  score: number;
  blocksMined: number;
  enemiesDefeated: number;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export function StatusModal({
  phase,
  runStats,
  score,
  blocksMined,
  enemiesDefeated,
  onResume,
  onRestart,
  onReturnTitle,
}: StatusModalProps) {
  if (phase !== 'paused' && phase !== 'gameover') return null;

  const isVictory = phase === 'gameover' && runStats?.outcome === 'victory';
  const isDefeat = phase === 'gameover' && runStats?.outcome === 'defeat';

  const heading = isVictory
    ? 'Starforge Ignited'
    : isDefeat
      ? 'Fallen in the Highlands'
      : 'World Paused';

  const subtitle = isVictory
    ? 'You harnessed the three Star Cores and awakened the TerraCraft Citadel.'
    : isDefeat
      ? 'The Citadel Sentinels overwhelmed your Aether Shield. Reforge and rise again.'
      : 'TerraCraft · StartForge Interactive Studios · Created by Rajat Biswas';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      className="fixed inset-0 z-40 flex items-center justify-center p-6"
      style={{ backgroundColor: 'rgba(7, 11, 20, 0.78)' }}
    >
      <div className="w-full max-w-md bg-[#0d1526] border-2 border-[#e6b049]/70 shadow-[0_18px_48px_rgba(0,0,0,0.75)] p-6 sm:p-7 text-center">
        <div
          className="text-[11px] font-semibold uppercase tracking-[0.28em] mb-1.5"
          style={{ color: isVictory ? '#4ae8ff' : isDefeat ? '#ff6b7a' : '#e6b049' }}
        >
          {isVictory ? 'Victory' : isDefeat ? 'Game Over' : 'Sanctuary'}
        </div>
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-[0.12em] text-[#fff4dd]">
          {heading}
        </h2>
        <p className="mt-2 text-xs sm:text-sm text-[#a8bad6] leading-relaxed">
          {subtitle}
        </p>

        {/* Tabular-nums Stat Tiles */}
        <div className="grid grid-cols-3 gap-2.5 my-6">
          <div className="p-3 bg-[#131f36] border border-[#2c3d5e]">
            <div className="text-[10px] uppercase tracking-[0.18em] text-[#95a9c9]">
              Score
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[#ffe394]">
              {runStats ? runStats.score : score}
            </div>
          </div>
          <div className="p-3 bg-[#131f36] border border-[#2c3d5e]">
            <div className="text-[10px] uppercase tracking-[0.18em] text-[#95a9c9]">
              Mined
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[#6ff0ff]">
              {runStats ? runStats.blocksMined : blocksMined}
            </div>
          </div>
          <div className="p-3 bg-[#131f36] border border-[#2c3d5e]">
            <div className="text-[10px] uppercase tracking-[0.18em] text-[#95a9c9]">
              {runStats ? 'Best' : 'Slain'}
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[#f5efe4]">
              {runStats ? runStats.bestScore : enemiesDefeated}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2.5">
          {phase === 'paused' ? (
            <button
              type="button"
              onClick={onResume}
              className="w-full py-3 font-display text-sm font-bold uppercase tracking-[0.2em] text-[#0c1220] bg-[#e6b049] hover:bg-[#f7c765] border border-[#fff0bd] cursor-pointer"
            >
              Resume World
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="w-full py-3 font-display text-sm font-bold uppercase tracking-[0.2em] text-[#0c1220] bg-[#e6b049] hover:bg-[#f7c765] border border-[#fff0bd] cursor-pointer"
            >
              {isVictory ? 'Play Again' : 'Try Again'}
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onRestart}
              className="py-2.5 text-xs font-semibold uppercase tracking-[0.18em] text-[#e1eaf7] bg-[#16223a] hover:bg-[#1e2f4f] border border-[#3c5075] cursor-pointer"
            >
              Restart
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="py-2.5 text-xs font-semibold uppercase tracking-[0.18em] text-[#e1eaf7] bg-[#16223a] hover:bg-[#1e2f4f] border border-[#3c5075] cursor-pointer"
            >
              Title Screen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
