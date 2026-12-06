import { useCallback, useEffect, useRef, useState } from 'react';
import { GameViewport, type GameViewportHandle } from './components/GameViewport';
import { TitleOverlay } from './components/TitleOverlay';
import { GameHud } from './components/GameHud';
import { StatusModal } from './components/StatusModal';
import { GAME_CATALOG, getDailyFeaturedGame, getGameMeta } from './games/shared/catalog';
import {
  loadArcadeSave,
  markDailyCompleted,
  recordRecentGame,
  saveBestScore,
  toggleFavoriteGame,
} from './games/shared/rules';
import { getDateKey } from './games/shared/rules50';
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

function syncGameUrlParam(gameId: GameId): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('game', gameId);
    url.searchParams.delete('autostart');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore history errors in sandboxed iframes
  }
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
  const [initialSave] = useState(() => loadArcadeSave());
  const [activeGameId, setActiveGameId] = useState<GameId>(initGameId);
  const [phase, setPhase] = useState<GamePhase>(autostart ? 'playing' : 'title');
  const [quality, setQuality] = useState<QualityPreset>('medium');
  const [muted, setMuted] = useState(false);
  const [victory, setVictory] = useState(false);
  const [bestScores, setBestScores] = useState<Partial<Record<GameId, number>>>(
    () => initialSave.bestScores,
  );
  const [favorites, setFavorites] = useState<GameId[]>(() => initialSave.favorites);
  const [recentGames, setRecentGames] = useState<GameId[]>(() => initialSave.recentGames);
  const [dailyCompletedDate, setDailyCompletedDate] = useState<string | undefined>(
    () => initialSave.dailyCompletedDate,
  );
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  const viewportRef = useRef<GameViewportHandle>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const activeGameIdRef = useRef(activeGameId);
  activeGameIdRef.current = activeGameId;

  const activeGame = getGameMeta(activeGameId);

  // Sync body[data-state] for game shell contract & browser verification
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Trigger start on ?autostart=1 after mount
  useEffect(() => {
    if (autostart) {
      setRecentGames(recordRecentGame(initGameId));
      const id = window.setTimeout(() => {
        viewportRef.current?.startRun();
      }, 40);
      return () => window.clearTimeout(id);
    }
  }, [autostart, initGameId]);

  const handleStartGame = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const id = activeGameIdRef.current;
    setRecentGames(recordRecentGame(id));
    syncGameUrlParam(id);
    setPhase('playing');
    document.body.dataset.state = 'playing';
    setVictory(false);
    viewportRef.current?.startRun();
  }, []);

  const handleSelectGame = useCallback((id: GameId) => {
    setActiveGameId(id);
    syncGameUrlParam(id);
  }, []);

  const handleLaunchGame = useCallback((id: GameId) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setActiveGameId(id);
    activeGameIdRef.current = id;
    setRecentGames(recordRecentGame(id));
    syncGameUrlParam(id);
    setPhase('playing');
    document.body.dataset.state = 'playing';
    setVictory(false);
    viewportRef.current?.startRun();
  }, []);

  const handleToggleFavorite = useCallback((id: GameId) => {
    setFavorites(toggleFavoriteGame(id));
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
      const gameId = activeGameIdRef.current;
      const saved = saveBestScore(gameId, finalScore);
      setBestScores((prev) => ({ ...prev, [gameId]: saved }));
      const todayKey = getDateKey();
      const dailyGame = getDailyFeaturedGame(todayKey);
      if (didWin && (gameId === dailyGame.id || gameId === 'world-seed-challenge')) {
        markDailyCompleted(todayKey);
        setDailyCompletedDate(todayKey);
      }
      setHud({ ...snap, best: saved });
      setVictory(didWin);
      setPhase('gameover');
      document.body.dataset.state = 'gameover';
      document.exitPointerLock?.();
    },
    [],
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
          favorites={favorites}
          recentGames={recentGames}
          dailyCompletedDate={dailyCompletedDate}
          quality={quality}
          onSelectGame={handleSelectGame}
          onLaunchGame={handleLaunchGame}
          onStartGame={handleStartGame}
          onToggleFavorite={handleToggleFavorite}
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
