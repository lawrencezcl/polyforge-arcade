import { useCallback, useEffect, useRef, useState } from 'react';
import { GameViewport, type GameViewportHandle } from './components/GameViewport';
import { TitleOverlay } from './components/TitleOverlay';
import { GameHud } from './components/GameHud';
import { StatusModal } from './components/StatusModal';
import { GAME_CATALOG, getGameMeta } from './games/shared/catalog';
import { loadArcadeSave, saveBestScore } from './games/shared/rules';
import type { GameId, GamePhase, HudSnapshot, QualityPreset } from './games/types';

function readInitialUrlParams(): { gameId: GameId; autostart: boolean } {
  if (typeof window === 'undefined') {
    return { gameId: 'crash-lab', autostart: false };
  }
  const params = new URLSearchParams(window.location.search);
  const rawGame = params.get('game');
  const found = GAME_CATALOG.find((g) => g.id === rawGame);
  const autostart = params.get('autostart') === '1';
  return {
    gameId: found ? found.id : 'crash-lab',
    autostart,
  };
}

const INITIAL_HUD: HudSnapshot = {
  score: 0,
  best: 0,
  primaryLabel: 'Score',
  primaryValue: '0',
  secondaryLabel: 'Status',
  secondaryValue: 'Ready',
};

export default function App() {
  const [{ gameId: initGameId, autostart }] = useState(() => readInitialUrlParams());
  const [activeGameId, setActiveGameId] = useState<GameId>(initGameId);
  const [phase, setPhase] = useState<GamePhase>(autostart ? 'playing' : 'title');
  const [quality, setQuality] = useState<QualityPreset>('medium');
  const [muted, setMuted] = useState(false);
  const [victory, setVictory] = useState(false);
  const [bestScores, setBestScores] = useState<Partial<Record<GameId, number>>>(
    () => loadArcadeSave().bestScores,
  );
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  const viewportRef = useRef<GameViewportHandle>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const activeGame = getGameMeta(activeGameId);

  // Sync body[data-state] for game shell contract & browser verification
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Trigger start on ?autostart=1 after mount
  useEffect(() => {
    if (autostart) {
      const id = window.setTimeout(() => {
        viewportRef.current?.startRun();
      }, 40);
      return () => window.clearTimeout(id);
    }
  }, [autostart]);

  const handleStartGame = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setPhase('playing');
    document.body.dataset.state = 'playing';
    setVictory(false);
    viewportRef.current?.startRun();
  }, []);

  const handleSelectGame = useCallback((id: GameId) => {
    setActiveGameId(id);
  }, []);

  const handleRestart = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setPhase('playing');
    document.body.dataset.state = 'playing';
    setVictory(false);
    viewportRef.current?.startRun();
  }, []);

  const handleBackToArcade = useCallback(() => {
    setPhase('title');
    document.body.dataset.state = 'title';
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      viewportRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleCycleQuality = useCallback(() => {
    setQuality((q) => (q === 'low' ? 'medium' : q === 'medium' ? 'high' : 'low'));
  }, []);

  const handleBestScoreUpdate = useCallback((id: GameId, score: number) => {
    const saved = saveBestScore(id, score);
    setBestScores((prev) => ({ ...prev, [id]: saved }));
  }, []);

  const handleFinishRun = useCallback(
    (finalScore: number, didWin: boolean, snap: HudSnapshot) => {
      const saved = saveBestScore(activeGameId, finalScore);
      setBestScores((prev) => ({ ...prev, [activeGameId]: saved }));
      setHud({ ...snap, best: saved });
      setVictory(didWin);
      setPhase('gameover');
      document.body.dataset.state = 'gameover';
      document.exitPointerLock?.();
    },
    [activeGameId],
  );

  const handleGlobalKey = useCallback(
    (code: string) => {
      const cur = phaseRef.current;
      if (cur === 'title' && (code === 'Enter' || code === 'Space')) {
        handleStartGame();
      } else if (cur === 'playing' && (code === 'Escape' || code === 'KeyP')) {
        setPhase('paused');
        document.body.dataset.state = 'paused';
        document.exitPointerLock?.();
      } else if (cur === 'paused' && (code === 'Escape' || code === 'KeyP')) {
        setPhase('playing');
        document.body.dataset.state = 'playing';
      } else if (code === 'KeyM') {
        handleToggleMute();
      }
    },
    [handleStartGame, handleToggleMute],
  );

  return (
    <main className="relative w-full h-full overflow-hidden select-none">
      <GameViewport
        ref={viewportRef}
        activeGameId={activeGameId}
        phase={phase}
        quality={quality}
        bestScore={bestScores[activeGameId] ?? 0}
        onHudUpdate={setHud}
        onFinishRun={handleFinishRun}
        onBestScoreUpdate={handleBestScoreUpdate}
        onGlobalKey={handleGlobalKey}
      />

      {phase === 'title' && (
        <TitleOverlay
          activeGame={activeGame}
          bestScores={bestScores}
          quality={quality}
          onSelectGame={handleSelectGame}
          onStartGame={handleStartGame}
          onCycleQuality={handleCycleQuality}
        />
      )}

      {phase === 'playing' && (
        <GameHud
          game={activeGame}
          snapshot={hud}
          muted={muted}
          onToggleMute={handleToggleMute}
          onPause={() => setPhase('paused')}
          onRestart={handleRestart}
          onBackToArcade={handleBackToArcade}
          onSelectTool={(id) => viewportRef.current?.selectTool(id)}
          onTriggerAction={(id) => viewportRef.current?.triggerAction(id)}
          onVirtualKey={(code, down) => viewportRef.current?.setVirtualKey(code, down)}
        />
      )}

      <StatusModal
        phase={phase}
        game={activeGame}
        snapshot={hud}
        victory={victory}
        onResume={() => setPhase('playing')}
        onRestart={handleRestart}
        onBackToArcade={handleBackToArcade}
      />
    </main>
  );
}
