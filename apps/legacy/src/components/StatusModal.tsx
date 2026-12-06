import type { GameMeta, GamePhase, HudSnapshot } from '../games/types';

interface StatusModalProps {
  phase: GamePhase;
  game: GameMeta;
  snapshot: HudSnapshot;
  victory: boolean;
  onResume: () => void;
  onRestart: () => void;
  onBackToArcade: () => void;
}

export function StatusModal({
  phase,
  game,
  snapshot,
  victory,
  onResume,
  onRestart,
  onBackToArcade,
}: StatusModalProps) {
  if (phase !== 'paused' && phase !== 'gameover') return null;

  const isPaused = phase === 'paused';
  const heading = isPaused ? 'Paused' : victory ? 'Stage Clear' : 'Run Complete';
  const metrics = snapshot.summaryMetrics ?? [
    { label: 'Score', value: `${snapshot.score}` },
    { label: 'Best', value: `${snapshot.best}` },
  ];

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(7, 10, 18, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-label={heading}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-700/90 p-6 md:p-7 shadow-2xl"
        style={{ backgroundColor: 'rgba(15, 23, 42, 0.96)' }}
      >
        <div className="text-xs font-medium text-slate-400 mb-1">
          {game.title} · {game.genre}
        </div>
        <h2 className="font-display text-3xl font-extrabold text-white tracking-tight mb-5">
          {heading}
        </h2>

        <div className="grid grid-cols-3 gap-3 mb-6">
          {metrics.map((m) => (
            <div
              key={m.label}
              className="p-3 rounded-lg border border-slate-800 bg-[#0B0F17]"
            >
              <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                {m.label}
              </div>
              <div className="font-display text-lg font-bold text-white font-mono-num">
                {m.value}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          {isPaused ? (
            <button
              type="button"
              onClick={onResume}
              style={{ backgroundColor: game.accentHex }}
              className="flex-1 px-5 py-2.5 rounded-lg font-display font-bold text-sm text-slate-950 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
            >
              Resume
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              style={{ backgroundColor: game.accentHex }}
              className="flex-1 px-5 py-2.5 rounded-lg font-display font-bold text-sm text-slate-950 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
            >
              Play Again
            </button>
          )}

          {isPaused && (
            <button
              type="button"
              onClick={onRestart}
              className="px-4 py-2.5 rounded-lg font-semibold text-sm text-slate-200 bg-slate-800 border border-slate-700 hover:border-slate-500 transition-colors cursor-pointer whitespace-nowrap"
            >
              Restart
            </button>
          )}

          <button
            type="button"
            onClick={onBackToArcade}
            className="px-4 py-2.5 rounded-lg font-semibold text-sm text-slate-300 bg-transparent border border-slate-700 hover:border-slate-500 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            All Games
          </button>
        </div>
      </div>
    </div>
  );
}
