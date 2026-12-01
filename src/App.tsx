import { useCallback, useEffect, useRef, useState } from 'react';
import { CraftingDrawer } from './components/CraftingDrawer';
import { GameHud } from './components/GameHud';
import { StatusModal } from './components/StatusModal';
import { StudioSplash } from './components/StudioSplash';
import { TitleScreen } from './components/TitleScreen';
import { TerraCraftEngine } from './game/engine';
import { GameMode, HudSnapshot } from './game/types';

function shouldAutostart(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1';
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TerraCraftEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [craftOpen, setCraftOpen] = useState(false);

  const onHudUpdateRef = useRef((snapshot: HudSnapshot) => {
    setHud(snapshot);
  });
  const onToggleCraftRef = useRef(() => {
    setCraftOpen((prev) => !prev);
  });

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const autostart = shouldAutostart();
    const engine = new TerraCraftEngine(el, autostart ? 'playing' : 'intro', {
      onHudUpdate: (snap) => onHudUpdateRef.current(snap),
      onToggleCraft: () => onToggleCraftRef.current(),
    });
    engineRef.current = engine;

    if (autostart) {
      engine.startNewGame('survival');
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleIntroComplete = useCallback(() => {
    engineRef.current?.setPhase('title');
  }, []);

  const handleReplayIntro = useCallback(() => {
    engineRef.current?.setPhase('intro');
  }, []);

  const handleSelectMode = useCallback((mode: GameMode) => {
    engineRef.current?.setMode(mode);
  }, []);

  const handleStart = useCallback(() => {
    setCraftOpen(false);
    engineRef.current?.startNewGame();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  const handlePause = useCallback(() => {
    setCraftOpen(false);
    engineRef.current?.pauseGame();
  }, []);

  const handleReturnTitle = useCallback(() => {
    setCraftOpen(false);
    engineRef.current?.setPhase('title');
  }, []);

  const handleSelectSlot = useCallback((index: number) => {
    engineRef.current?.selectHotbarSlot(index);
  }, []);

  const handleCycleTime = useCallback(() => {
    engineRef.current?.cycleTimePreset();
  }, []);

  const handleToggleFlight = useCallback(() => {
    engineRef.current?.toggleFlight();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleCraft = useCallback((recipeId: string) => {
    engineRef.current?.craftRecipe(recipeId);
  }, []);

  const handleToggleCraft = useCallback(() => {
    setCraftOpen((prev) => !prev);
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0b101b]">
      {/* Isolated WebGL Canvas Container — never re-mounted by HUD updates */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {hud?.phase === 'intro' && (
        <StudioSplash onComplete={handleIntroComplete} />
      )}

      {hud?.phase === 'title' && (
        <TitleScreen
          mode={hud.mode}
          onSelectMode={handleSelectMode}
          onStart={handleStart}
          onReplayIntro={handleReplayIntro}
        />
      )}

      {hud?.phase === 'playing' && (
        <>
          <GameHud
            hud={hud}
            isCraftOpen={craftOpen}
            onSelectSlot={handleSelectSlot}
            onToggleCraft={handleToggleCraft}
            onCycleTime={handleCycleTime}
            onToggleFlight={handleToggleFlight}
            onToggleMute={handleToggleMute}
            onPause={handlePause}
          />
          {craftOpen && (
            <CraftingDrawer
              hud={hud}
              onCraft={handleCraft}
              onClose={() => setCraftOpen(false)}
            />
          )}
        </>
      )}

      {hud && (hud.phase === 'paused' || hud.phase === 'gameover') && (
        <StatusModal
          phase={hud.phase}
          runStats={hud.runStats}
          score={hud.score}
          blocksMined={hud.blocksMined}
          enemiesDefeated={hud.enemiesDefeated}
          onResume={handleResume}
          onRestart={handleStart}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </main>
  );
}
