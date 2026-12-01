import { useEffect, useState } from 'react';
import { soundEngine } from '../game/audio';

interface StudioSplashProps {
  onComplete: () => void;
}

type SplashStage = 'logo' | 'credit' | 'exit';

const FORGE_SPARKS = [
  { left: '38%', top: '58%', delay: '0ms', color: '#4ae8ff' },
  { left: '46%', top: '64%', delay: '260ms', color: '#f5be54' },
  { left: '54%', top: '60%', delay: '140ms', color: '#4ae8ff' },
  { left: '61%', top: '55%', delay: '420ms', color: '#ffd984' },
  { left: '42%', top: '48%', delay: '580ms', color: '#7bf5ff' },
  { left: '57%', top: '46%', delay: '320ms', color: '#e6b049' },
];

export function StudioSplash({ onComplete }: StudioSplashProps) {
  const [stage, setStage] = useState<SplashStage>('logo');

  useEffect(() => {
    // Stage 1 (0 -> 2.15s): StartForge Interactive Studios Logo Reveal
    // Stage 2 (2.15s -> 4.15s): Created by Rajat Biswas Credit Card
    // Stage 3 (4.15s -> 4.55s): Smooth fade-out into Main Menu
    const creditTimer = window.setTimeout(() => {
      setStage('credit');
    }, 2150);

    const exitTimer = window.setTimeout(() => {
      setStage('exit');
    }, 4150);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, 4550);

    return () => {
      window.clearTimeout(creditTimer);
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  const handleContinue = () => {
    soundEngine.playStudioIntroChime();
    onComplete();
  };

  return (
    <div
      role="region"
      aria-label="StartForge Interactive Studios Startup Splash"
      data-splash-stage={stage}
      onClick={handleContinue}
      className={`fixed inset-0 z-40 flex flex-col items-center justify-center cursor-pointer px-6 transition-opacity duration-400 ${
        stage === 'exit' ? 'opacity-0' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 42%, rgba(22, 34, 62, 0.96) 0%, rgba(8, 12, 22, 0.99) 72%)',
      }}
    >
      {/* Rising forged embers / starlight sparks */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {FORGE_SPARKS.map((sp, i) => (
          <span
            key={i}
            className="absolute w-1.5 h-1.5 rotate-45 animate-sf-spark"
            style={{
              left: sp.left,
              top: sp.top,
              backgroundColor: sp.color,
              animationDelay: sp.delay,
            }}
          />
        ))}
      </div>

      {/* STAGE 1: StartForge Interactive Studios Animated Logo */}
      {stage === 'logo' && (
        <div key="logo-stage" className="animate-sf-rise flex flex-col items-center text-center max-w-2xl">
          <div className="relative w-36 h-36 mb-7 flex items-center justify-center">
            <svg
              viewBox="0 0 150 150"
              className="w-full h-full overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="sfGoldSplash" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fff3bf" />
                  <stop offset="48%" stopColor="#e8b34c" />
                  <stop offset="100%" stopColor="#9c661d" />
                </linearGradient>
                <linearGradient id="sfCyanSplash" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#c9fcff" />
                  <stop offset="55%" stopColor="#38e8ff" />
                  <stop offset="100%" stopColor="#0f7da8" />
                </linearGradient>
              </defs>

              {/* Outer counter-rotating celestial precision rings */}
              <g className="animate-sf-spin" style={{ transformOrigin: '75px 75px' }}>
                <circle
                  cx="75"
                  cy="75"
                  r="66"
                  fill="none"
                  stroke="url(#sfGoldSplash)"
                  strokeWidth="2"
                  strokeDasharray="18 8 4 8"
                  opacity="0.88"
                />
              </g>
              <g className="animate-sf-spin-reverse" style={{ transformOrigin: '75px 75px' }}>
                <circle
                  cx="75"
                  cy="75"
                  r="56"
                  fill="none"
                  stroke="#38e8ff"
                  strokeWidth="1.4"
                  strokeDasharray="8 14"
                  opacity="0.72"
                />
              </g>

              {/* Sculpted hexagonal forge shield */}
              <polygon
                points="75,20 122,48 122,102 75,130 28,102 28,48"
                fill="#10182b"
                stroke="url(#sfGoldSplash)"
                strokeWidth="3.2"
              />
              <polygon
                points="75,28 115,52 115,98 75,122 35,98 35,52"
                fill="none"
                stroke="#2c3d61"
                strokeWidth="1.5"
              />

              {/* Forged Celestial Star */}
              <polygon
                points="75,34 83,58 106,66 83,74 75,98 67,74 44,66 67,58"
                fill="url(#sfCyanSplash)"
                stroke="#091524"
                strokeWidth="2"
              />
              <polygon points="75,45 79,60 94,66 79,72 75,87 71,72 56,66 71,60" fill="#ebfeff" />

              {/* Gilded Anvil Base */}
              <path
                d="M47 93 L103 93 L98 102 L86 102 L90 112 L60 112 L64 102 L52 102 Z"
                fill="url(#sfGoldSplash)"
                stroke="#111826"
                strokeWidth="2"
              />
            </svg>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-[#f9f0df] hud-text-shadow animate-sf-wordmark">
            STARTFORGE
          </h1>
          <div className="w-48 h-[1.5px] my-3 bg-[#e6b049]/60 animate-sf-rule" />
          <p className="text-xs sm:text-sm font-semibold tracking-[0.42em] uppercase text-[#e8b44c]">
            INTERACTIVE STUDIOS
          </p>
        </div>
      )}

      {/* STAGE 2: Dedicated "Created by Rajat Biswas" Credit Sequence */}
      {stage !== 'logo' && (
        <div key="credit-stage" className="animate-sf-credit flex flex-col items-center text-center max-w-xl">
          <svg viewBox="0 0 64 64" className="w-12 h-12 mb-5" aria-hidden="true">
            <polygon
              points="32,4 58,32 32,60 6,32"
              fill="#111a2e"
              stroke="#e8b44c"
              strokeWidth="2.4"
            />
            <polygon points="32,14 48,32 32,50 16,32" fill="#38e8ff" opacity="0.92" />
            <polygon points="32,21 41,32 32,43 23,32" fill="#ebfeff" />
          </svg>

          <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.38em] text-[#a6bddb]">
            Created by
          </p>
          <h2 className="mt-2.5 font-display text-3xl sm:text-5xl font-extrabold tracking-[0.18em] text-[#6ef2ff] hud-text-shadow">
            RAJAT BISWAS
          </h2>
          <div className="w-44 h-[1.5px] my-5 bg-[#e8b44c]/55 animate-sf-rule" />
          <p className="text-[11px] uppercase tracking-[0.34em] text-[#e6c786]">
            StartForge Interactive Studios · TerraCraft
          </p>
        </div>
      )}

      {/* Subtle Bottom Progress Bar & Skip Control */}
      <div className="fixed bottom-10 left-1/2 -translate-x-1/2 flex flex-col items-center">
        <div className="w-56 h-[2px] bg-[#1e2940] overflow-hidden">
          <div className="h-full bg-[#e8b44c] animate-sf-bar" />
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleContinue();
          }}
          className="mt-3.5 px-4 py-1 text-[11px] uppercase tracking-[0.22em] text-[#b4c5dc] hover:text-[#ffffff] transition-colors cursor-pointer"
        >
          Skip Intro [Enter]
        </button>
      </div>
    </div>
  );
}
