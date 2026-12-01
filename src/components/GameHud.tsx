import { useEffect, useRef } from 'react';
import { HotbarSlot, HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  isCraftOpen: boolean;
  onSelectSlot: (index: number) => void;
  onToggleCraft: () => void;
  onCycleTime: () => void;
  onToggleFlight: () => void;
  onToggleMute: () => void;
  onPause: () => void;
}

function VitalitySocketIcon({ state }: { state: 'full' | 'cracked' | 'empty' }) {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
      {/* Dark forged outer socket silhouette */}
      <polygon
        points="12,2 21,8 18,21 6,21 3,8"
        fill="#111726"
        stroke="#060910"
        strokeWidth="2"
      />
      {state === 'full' && (
        <>
          <polygon points="12,4.2 18.6,9 16.4,18.8 7.6,18.8 5.4,9" fill="#e8485a" />
          <polygon points="12,4.8 17.2,8.8 12,11.6 6.8,8.8" fill="#ff9ca6" />
        </>
      )}
      {state === 'cracked' && (
        <>
          <polygon points="12,4.2 12,18.8 7.6,18.8 5.4,9" fill="#d94555" />
          <polyline
            points="12,5 10.5,10 13.5,13 11.5,18"
            fill="none"
            stroke="#0b101b"
            strokeWidth="1.6"
          />
        </>
      )}
      {state === 'empty' && (
        <polygon
          points="12,5.5 17.4,9.4 15.6,17.6 8.4,17.6 6.6,9.4"
          fill="none"
          stroke="#3b4761"
          strokeWidth="1.4"
        />
      )}
    </svg>
  );
}

function HotbarIcon({ slot }: { slot: HotbarSlot }) {
  if (slot.kind === 'tool') {
    return (
      <svg viewBox="0 0 28 28" className="w-7 h-7" aria-hidden="true">
        <path
          d="M7 22 L17 12"
          stroke="#a87343"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M11 7 L21 7 L22 17 L18 13 L15 10 Z"
          fill={slot.accentColor}
          stroke="#0a101c"
          strokeWidth="1.6"
        />
        <polygon points="18,6 22,10 18,14 14,10" fill="#ffffff" opacity="0.7" />
      </svg>
    );
  }
  if (slot.kind === 'blueprint') {
    return (
      <svg viewBox="0 0 28 28" className="w-7 h-7" aria-hidden="true">
        <rect
          x="4"
          y="4"
          width="20"
          height="20"
          fill="#152642"
          stroke={slot.accentColor}
          strokeWidth="1.8"
        />
        <path
          d="M8 20 L8 11 L14 8 L20 11 L20 20 M8 14 L20 14 M14 8 L14 20"
          fill="none"
          stroke="#89f0ff"
          strokeWidth="1.5"
        />
      </svg>
    );
  }
  // Isometric voxel block icon with 3 shaded faces
  return (
    <svg viewBox="0 0 28 28" className="w-7 h-7" aria-hidden="true">
      <polygon
        points="14,3 24,8.5 14,14 4,8.5"
        fill={slot.accentColor}
        stroke="#0a0f1a"
        strokeWidth="1.4"
      />
      <polygon
        points="4,8.5 14,14 14,24.5 4,19"
        fill={slot.accentColor}
        fillOpacity="0.72"
        stroke="#0a0f1a"
        strokeWidth="1.4"
      />
      <polygon
        points="24,8.5 14,14 14,24.5 24,19"
        fill={slot.accentColor}
        fillOpacity="0.48"
        stroke="#0a0f1a"
        strokeWidth="1.4"
      />
      <polygon points="14,4.5 21.5,8.6 14,12.2 6.5,8.6" fill="#ffffff" fillOpacity="0.22" />
    </svg>
  );
}

export function GameHud({
  hud,
  isCraftOpen,
  onSelectSlot,
  onToggleCraft,
  onCycleTime,
  onToggleFlight,
  onToggleMute,
  onPause,
}: GameHudProps) {
  const ghostHpRef = useRef<number>(hud.hp);
  useEffect(() => {
    if (hud.hp > ghostHpRef.current) {
      ghostHpRef.current = hud.hp;
    } else if (hud.hp < ghostHpRef.current) {
      const id = window.setTimeout(() => {
        ghostHpRef.current = hud.hp;
      }, 360);
      return () => window.clearTimeout(id);
    }
  }, [hud.hp]);

  const activeSlot = hud.hotbar[hud.selectedSlot];
  const sockets: Array<'full' | 'cracked' | 'empty'> = [];
  for (let i = 0; i < 5; i++) {
    const threshold = (i + 1) * 20;
    if (hud.hp >= threshold) sockets.push('full');
    else if (hud.hp >= threshold - 12) sockets.push('cracked');
    else sockets.push('empty');
  }

  const lowHp = hud.mode === 'survival' && hud.hp <= 30;
  const vignetteOpacity = Math.min(0.65, hud.damageFlash * 0.55 + (lowHp ? 0.28 : 0));
  const veinReady = hud.veinCooldown <= 0.05;

  const blurAndCall = (fn: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    fn();
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Peripheral Damage / Low-HP Crimson Vignette */}
      {vignetteOpacity > 0.02 && (
        <div
          className="fixed inset-0 transition-opacity duration-150"
          style={{
            opacity: vignetteOpacity,
            boxShadow: 'inset 0 0 110px 28px rgba(210, 32, 48, 0.85)',
          }}
        />
      )}

      {/* TOP-LEFT CLUSTER: Vitality Sockets, Aether Energy, Star Core Quest & Score */}
      <div className="fixed top-4 left-4 flex flex-col gap-2">
        <div className="bg-[#0c1322]/88 border border-[#e6b049]/40 px-3.5 py-2.5 shadow-[0_4px_16px_rgba(0,0,0,0.45)]">
          <div className="flex items-center justify-between gap-4 mb-1.5">
            <div className="flex items-center gap-1" aria-label={`Health ${hud.hp} of ${hud.maxHp}`}>
              {sockets.map((st, idx) => (
                <VitalitySocketIcon key={idx} state={st} />
              ))}
            </div>
            <div className="text-right leading-none">
              <span className="text-[10px] uppercase tracking-[0.2em] text-[#9eb0cc] mr-1.5">
                HP
              </span>
              <span className="text-lg font-bold tabular-nums text-[#fff5e4] hud-text-shadow">
                {hud.hp}
              </span>
            </div>
          </div>

          {/* Health bar with trailing damage ghost */}
          <div className="relative h-1.5 w-48 bg-[#182236] overflow-hidden mb-2">
            <div
              className="absolute inset-y-0 left-0 bg-[#ffb370] transition-all duration-300"
              style={{ width: `${Math.max(0, Math.min(100, (ghostHpRef.current / hud.maxHp) * 100))}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-[#e6495c] transition-all duration-100"
              style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
            />
          </div>

          {/* Aether Glide Stamina & Vein-Mine [Q] */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1">
              <div className="flex justify-between text-[10px] uppercase tracking-[0.16em] text-[#8fe9ff] mb-0.5">
                <span>Aether</span>
                <span className="tabular-nums">{hud.stamina}</span>
              </div>
              <div className="h-1 bg-[#162238]">
                <div
                  className="h-full bg-[#38e8ff]"
                  style={{ width: `${Math.max(0, Math.min(100, (hud.stamina / hud.maxStamina) * 100))}%` }}
                />
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-[0.16em] text-[#e6b049]">
                Pulse [Q]
              </div>
              <div className="text-xs font-semibold tabular-nums text-[#f2f6fc]">
                {veinReady ? 'READY' : `${hud.veinCooldown.toFixed(1)}s`}
              </div>
            </div>
          </div>
        </div>

        {/* Starforge Core Objective & Biome Readout */}
        <div className="bg-[#0c1322]/85 border border-[#38e8ff]/35 px-3.5 py-2 flex items-center justify-between gap-4">
          <div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-[#83e8ff]">
              Star Cores
            </div>
            <div className="flex items-center gap-1.5 mt-1">
              {[0, 1, 2].map((idx) => {
                const inserted = idx < hud.starCoresInserted;
                const carried = !inserted && idx < hud.starCoresInserted + hud.resources.starCore;
                return (
                  <svg key={idx} viewBox="0 0 18 18" className="w-4 h-4" aria-hidden="true">
                    <polygon
                      points="9,1 16,9 9,17 2,9"
                      fill={inserted ? '#ffd76a' : carried ? '#38e8ff' : '#18243b'}
                      stroke={inserted || carried ? '#ffffff' : '#4a5a78'}
                      strokeWidth="1.4"
                    />
                  </svg>
                );
              })}
              <span className="ml-1 text-xs font-bold tabular-nums text-[#f4efe6]">
                {hud.starCoresInserted}/{hud.starCoresRequired}
              </span>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-[0.18em] text-[#c9b385]">
              {hud.biomeName}
            </div>
            <div className="text-sm font-bold tabular-nums text-[#ffe6a8]">
              {hud.score} PTS
            </div>
            <div className="text-[10px] tabular-nums text-[#8fa7cb]">
              {hud.playerCoords.x}, {hud.playerCoords.z} · {hud.loadedChunks} CHUNKS
            </div>
          </div>
        </div>
      </div>

      {/* TOP-RIGHT UTILITY ICON BAR */}
      <div className="fixed top-4 right-4 flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Open Forge Crafting Bench (C)"
          onClick={blurAndCall(onToggleCraft)}
          className={`h-10 px-3 flex items-center gap-1.5 border text-xs font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer ${
            isCraftOpen
              ? 'bg-[#e6b049] text-[#0c1220] border-[#fff0bd]'
              : 'bg-[#0c1322]/88 text-[#f2ece1] border-[#e6b049]/40 hover:border-[#e6b049]'
          }`}
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
            <path d="M4 14 L20 14 L18 18 L14 18 L15 21 L9 21 L10 18 L6 18 Z" fill="currentColor" />
            <polygon points="12,3 14.5,8.5 20,10 14.5,11.5 12,17 9.5,11.5 4,10 9.5,8.5" fill="currentColor" opacity="0.85" />
          </svg>
          <span>Forge [C]</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label={`Cycle Sky Time (${hud.timePreset})`}
          onClick={blurAndCall(onCycleTime)}
          className="h-10 px-2.5 flex items-center gap-1.5 bg-[#0c1322]/88 border border-[#5d7399]/50 hover:border-[#38e8ff] text-xs font-semibold uppercase tracking-[0.12em] text-[#dce7f8] cursor-pointer"
        >
          <span>{hud.timePreset}</span>
          <span className="text-[10px] text-[#8fa7cb]">[T]</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label={hud.isFlying ? 'Disable Flight (V)' : 'Enable Flight (V)'}
          onClick={blurAndCall(onToggleFlight)}
          className={`h-10 px-2.5 flex items-center gap-1 border text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer ${
            hud.isFlying
              ? 'bg-[#38e8ff] text-[#0a1322] border-[#c8fbff]'
              : 'bg-[#0c1322]/88 text-[#dce7f8] border-[#5d7399]/50 hover:border-[#38e8ff]'
          }`}
        >
          <span>Fly [V]</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label={hud.isMuted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
          onClick={blurAndCall(onToggleMute)}
          className="w-10 h-10 flex items-center justify-center bg-[#0c1322]/88 border border-[#5d7399]/50 hover:border-[#e6b049] text-[#e7edf7] cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <polygon points="11,5 6,9 2,9 2,15 6,15 11,19" fill="currentColor" />
            {hud.isMuted ? (
              <path d="M22 9 L16 15 M16 9 L22 15" />
            ) : (
              <path d="M15.5 8.5 C17.5 10.5 17.5 13.5 15.5 15.5 M18.5 5.5 C22 9 22 15 18.5 18.5" />
            )}
          </svg>
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Pause Game (P)"
          onClick={blurAndCall(onPause)}
          className="w-10 h-10 flex items-center justify-center bg-[#0c1322]/88 border border-[#e6b049]/45 hover:border-[#e6b049] text-[#f4efe6] cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" />
            <rect x="14" y="5" width="4" height="14" />
          </svg>
        </button>
      </div>

      {/* STATUS BANNER (Upper Center, compact & non-occluding) */}
      {hud.statusBanner && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 px-4 py-1.5 bg-[#0c1322]/90 border border-[#e6b049]/55 text-xs font-medium tracking-[0.06em] text-[#fff2d1] hud-text-shadow whitespace-nowrap">
          {hud.statusBanner}
        </div>
      )}

      {/* EXACT CENTER RETICLE & TARGET READOUT */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
        <svg viewBox="0 0 28 28" className="w-7 h-7" aria-hidden="true">
          <circle cx="14" cy="14" r="2.2" fill="#fff4d6" stroke="#080d18" strokeWidth="1.2" />
          <path
            d="M14 4 L14 8 M14 20 L14 24 M4 14 L8 14 M20 14 L24 14"
            stroke="#f7ebd2"
            strokeWidth="1.8"
            strokeLinecap="square"
          />
        </svg>

        {hud.target && (
          <div className="mt-3 px-2.5 py-1 bg-[#0b1221]/82 border border-[#e6b049]/35 text-center whitespace-nowrap">
            <div className="text-[11px] font-semibold tracking-[0.08em] text-[#f7f0e2]">
              {hud.target.name}
            </div>
            {hud.target.hpRatio !== undefined && (
              <div className="h-1 w-28 bg-[#222c42] mt-1">
                <div
                  className="h-full bg-[#ff4c60]"
                  style={{ width: `${Math.round(hud.target.hpRatio * 100)}%` }}
                />
              </div>
            )}
            <div className="text-[10px] tracking-[0.06em] text-[#98e8ff] mt-0.5">
              {hud.target.sublabel}
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM-CENTER FORGED HOTBAR */}
      {!isCraftOpen && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[96vw]">
          {activeSlot && (
            <div className="px-3 py-0.5 bg-[#0b1221]/84 border border-[#e6b049]/30 text-[11px] tracking-[0.08em] text-[#f5ebd6] hud-text-shadow whitespace-nowrap">
              <span className="font-semibold text-[#ffd87d]">{activeSlot.label}</span>
              <span className="mx-2 text-[#6d7d99]">·</span>
              <span className="text-[#c8d8ed]">{activeSlot.role}</span>
            </div>
          )}

          <div
            role="toolbar"
            aria-label="Equipment and Block Hotbar"
            className="flex items-center gap-1 p-1.5 bg-[#0b1221]/92 border-2 border-[#e6b049]/45 shadow-[0_8px_24px_rgba(0,0,0,0.55)] pointer-events-auto"
          >
            {hud.hotbar.map((slot, index) => {
              const selected = index === hud.selectedSlot;
              return (
                <button
                  key={slot.id}
                  type="button"
                  tabIndex={-1}
                  aria-label={`Slot ${index + 1}: ${slot.label}`}
                  aria-pressed={selected}
                  onClick={blurAndCall(() => onSelectSlot(index))}
                  className={`relative w-12 h-12 sm:w-13 sm:h-13 flex items-center justify-center border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#1e2c48] border-[#ffe082] shadow-[inset_0_0_0_1px_#ffe082]'
                      : 'bg-[#11192b] border-[#2e3b56] hover:border-[#768bb3]'
                  }`}
                >
                  <span className="absolute top-0.5 left-1 text-[9px] font-semibold tabular-nums text-[#8fa3c4]">
                    {index + 1}
                  </span>
                  <HotbarIcon slot={slot} />
                  <span className="absolute bottom-0.5 right-1 text-[10px] font-bold tabular-nums text-[#f7f0e2] hud-text-shadow">
                    {slot.count < 0 ? '∞' : slot.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
