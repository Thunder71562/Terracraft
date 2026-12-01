import { GameMode } from '../game/types';

interface TitleScreenProps {
  mode: GameMode;
  onSelectMode: (mode: GameMode) => void;
  onStart: () => void;
  onReplayIntro: () => void;
}

export function TitleScreen({
  mode,
  onSelectMode,
  onStart,
  onReplayIntro,
}: TitleScreenProps) {
  return (
    <div
      role="region"
      aria-label="TerraCraft Title Screen"
      className="fixed inset-0 z-30 flex flex-col justify-between p-6 sm:p-10 pointer-events-none"
      style={{
        background:
          'linear-gradient(108deg, rgba(8, 13, 24, 0.86) 0%, rgba(8, 13, 24, 0.56) 42%, rgba(8, 13, 24, 0.08) 76%, rgba(8, 13, 24, 0.25) 100%)',
      }}
    >
      {/* Top Studio Mark & Replay Welcome Logo Trigger */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 36 36" className="w-8 h-8" aria-hidden="true">
            <polygon
              points="18,2 32,10 32,26 18,34 4,26 4,10"
              fill="#11192b"
              stroke="#e6b049"
              strokeWidth="2"
            />
            <polygon
              points="18,7 20.8,15.2 29,18 20.8,20.8 18,29 15.2,20.8 7,18 15.2,15.2"
              fill="#4ae8ff"
            />
          </svg>
          <div className="leading-tight">
            <div className="font-display text-xs font-bold tracking-[0.22em] text-[#f5ebd6] hud-text-shadow">
              STARTFORGE INTERACTIVE STUDIOS
            </div>
            <div className="text-[11px] tracking-[0.18em] uppercase text-[#7ceeff] hud-text-shadow">
              Created by Rajat Biswas
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onReplayIntro}
          className="pointer-events-auto px-3 py-1.5 text-[11px] uppercase tracking-[0.18em] text-[#d6dfec] border border-[#e6b049]/35 bg-[#101829]/85 hover:bg-[#19243d] hover:border-[#e6b049]/80 transition-colors cursor-pointer"
        >
          Studio Intro
        </button>
      </div>

      {/* Main Left-Third Title Lockup over Calm Sky Negative Space */}
      <div className="max-w-lg my-auto pointer-events-auto">
        {/* Bespoke Inline SVG Sculpted Title Emblem for TERRACRAFT */}
        <svg
          viewBox="0 0 540 138"
          className="w-full max-w-[490px] h-auto mb-2 overflow-visible"
          role="img"
          aria-label="TerraCraft"
        >
          <defs>
            <linearGradient id="tcStone" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#fff7e2" />
              <stop offset="52%" stopColor="#e8c37a" />
              <stop offset="100%" stopColor="#9c6c2b" />
            </linearGradient>
            <linearGradient id="tcCrystal" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#b5fbff" />
              <stop offset="100%" stopColor="#26c9e8" />
            </linearGradient>
          </defs>

          {/* Forged banner rail & crystal keystone */}
          <path
            d="M12 108 L225 108 L270 124 L315 108 L528 108"
            fill="none"
            stroke="#e6b049"
            strokeWidth="2.4"
            opacity="0.85"
          />
          <polygon
            points="270,104 282,116 270,128 258,116"
            fill="url(#tcCrystal)"
            stroke="#101829"
            strokeWidth="2"
          />

          {/* Sculpted Display Wordmark with dark carved outline */}
          <text
            x="8"
            y="84"
            fill="url(#tcStone)"
            stroke="#0b111e"
            strokeWidth="7"
            paintOrder="stroke fill"
            style={{
              fontFamily: 'Cinzel, Georgia, serif',
              fontSize: '64px',
              fontWeight: 800,
              letterSpacing: '0.08em',
            }}
          >
            TERRACRAFT
          </text>

          {/* Subtle crystalline accent facets above the crown */}
          <polygon points="10,20 18,12 26,20 18,28" fill="#4ae8ff" opacity="0.9" />
          <line x1="34" y1="20" x2="176" y2="20" stroke="#4ae8ff" strokeWidth="1.5" opacity="0.55" />
          <text
            x="186"
            y="24"
            fill="#8ef3ff"
            style={{
              fontFamily: 'Space Grotesk, sans-serif',
              fontSize: '12px',
              fontWeight: 600,
              letterSpacing: '0.28em',
            }}
          >
            SKY-HIGHLAND VOXEL SANDBOX
          </text>
        </svg>

        <p className="text-sm text-[#d9e2f0] leading-relaxed max-w-md mb-6 hud-text-shadow">
          Sculpt floating highlands, vein-mine star crystals, stamp instant 3D blueprints,
          and ignite the ancient Citadel Altar.
        </p>

        {/* World Mode Selector (Forged Slate Tabs) */}
        <div
          role="group"
          aria-label="Game Mode"
          className="inline-flex mb-5 border border-[#e6b049]/40 bg-[#0d1424]/92"
        >
          <button
            type="button"
            onClick={() => onSelectMode('survival')}
            aria-pressed={mode === 'survival'}
            className={`px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.2em] transition-colors cursor-pointer ${
              mode === 'survival'
                ? 'bg-[#e6b049] text-[#0c1220]'
                : 'text-[#c9d4e6] hover:text-white hover:bg-[#18233a]'
            }`}
          >
            Survival Forge
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('creative')}
            aria-pressed={mode === 'creative'}
            className={`px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.2em] transition-colors cursor-pointer ${
              mode === 'creative'
                ? 'bg-[#38e8ff] text-[#0a1322]'
                : 'text-[#c9d4e6] hover:text-white hover:bg-[#18233a]'
            }`}
          >
            Creative Flight
          </button>
        </div>

        {/* Primary Start CTA */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-9 py-3.5 font-display text-base font-bold uppercase tracking-[0.22em] text-[#0c111d] bg-[#e8b44c] hover:bg-[#f7c865] active:translate-y-[1px] border-2 border-[#fff0bd] shadow-[0_6px_0_#7d5318] transition-colors cursor-pointer"
          >
            Play World
          </button>
        </div>
      </div>

      {/* Single Flat Borderless Control-Hint Line */}
      <div className="text-center text-xs tracking-[0.1em] text-[#dce5f2]/90 hud-text-shadow">
        WASD Move · Mouse / Arrows Look · Space Jump &amp; Glide · LMB / F Mine &amp; Strike · RMB / E Place &amp; Stamp · Q Vein-Mine · C Forge · Esc Pause
      </div>
    </div>
  );
}
