import { useCallback, useEffect, useRef, useState } from 'react';
import { GameViewport, type GameViewportHandle } from './components/GameViewport';
import { TitleOverlay } from './components/TitleOverlay';
import { GameHud } from './components/GameHud';
import { StatusModal } from './components/StatusModal';
import { getDailyFeaturedGame, getGameMeta } from './games/shared/catalog';
import {
  loadArcadeSave,
  markDailyCompleted,
  recordRecentGame,
  saveBestScore,
  toggleFavoriteGame,
} from './games/shared/rules';
import { getDateKey } from './games/shared/rules50';
import { DEFAULT_GAME_ID, GAMES_PATH, playPagePath } from './routing';
import type { GameId, GamePhase, HudSnapshot, QualityPreset } from './games/types';

interface AppProps {
  /** `lobby` renders the catalog over the live 3D stage; `play` is the game only. */
  mode: 'lobby' | 'play';
  gameId?: GameId;
}

/** Full-page navigation — the browser owns the URL, so every game stays shareable. */
function navigateTo(path: string): void {
  window.location.assign(path);
}

const INITIAL_HUD: HudSnapshot = {
  score: 0,
  best: 0,
  primaryLabel: 'Score',
  primaryValue: '0',
  secondaryLabel: 'Status',
  secondaryValue: 'Ready',
};

export default function App({ mode, gameId = DEFAULT_GAME_ID }: AppProps) {
  const [initialSave] = useState(() => loadArcadeSave());
  const [activeGameId, setActiveGameId] = useState<GameId>(gameId);
  const [phase, setPhase] = useState<GamePhase>(mode === 'play' ? 'playing' : 'title');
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

  // /play/<slug> starts the run on arrival — the URL already said "play".
  useEffect(() => {
    if (mode !== 'play') return;
    setRecentGames(recordRecentGame(gameId));
    const id = window.setTimeout(() => {
      viewportRef.current?.startRun();
    }, 40);
    return () => window.clearTimeout(id);
  }, [mode, gameId]);

  const handleStartGame = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const id = activeGameIdRef.current;
    setRecentGames(recordRecentGame(id));
    setPhase('playing');
    document.body.dataset.state = 'playing';
    setVictory(false);
    viewportRef.current?.startRun();
  }, []);

  /** Lobby → game. A real navigation keeps the URL shareable and the page cold-start predictable. */
  const handleLaunchGame = useCallback((id: GameId) => {
    setRecentGames(recordRecentGame(id));
    navigateTo(playPagePath(id));
  }, []);

  const handleSelectGame = useCallback((id: GameId) => {
    setActiveGameId(id);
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
    if (mode === 'play') {
      navigateTo(GAMES_PATH);
      return;
    }
    setPhase('title');
    document.body.dataset.state = 'title';
  }, [mode]);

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
        if (mode === 'lobby') {
          handleLaunchGame(activeGameIdRef.current);
        } else {
          handleStartGame();
        }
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
    [handleLaunchGame, handleStartGame, handleToggleMute, mode],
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
