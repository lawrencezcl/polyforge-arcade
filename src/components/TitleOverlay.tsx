import { GAME_CATALOG } from '../games/shared/catalog';
import type { GameId, GameMeta, QualityPreset } from '../games/types';

interface TitleOverlayProps {
  activeGame: GameMeta;
  bestScores: Partial<Record<GameId, number>>;
  quality: QualityPreset;
  onSelectGame: (id: GameId) => void;
  onStartGame: () => void;
  onCycleQuality: () => void;
}

export function TitleOverlay({
  activeGame,
  bestScores,
  quality,
  onSelectGame,
  onStartGame,
  onCycleQuality,
}: TitleOverlayProps) {
  const best = bestScores[activeGame.id] ?? 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 md:p-10">
      {/* Subtle left-side contrast scrim over live 3D showcase */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-0 left-0 w-full md:w-[56%] bg-gradient-to-r from-[#0B0F17]/92 via-[#0B0F17]/65 to-transparent"
      />

      {/* Top row: Brand SVG lockup + quality toggle */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <svg
            width="36"
            height="36"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <polygon
              points="18,2 33,10.5 33,25.5 18,34 3,25.5 3,10.5"
              fill="#0F172A"
              stroke={activeGame.accentHex}
              strokeWidth="2.2"
            />
            <polygon
              points="18,8 27,13 18,18 9,13"
              fill={activeGame.accentHex}
              fillOpacity="0.9"
            />
            <polygon points="9,14.5 17.5,19.2 17.5,28 9,23.2" fill="#E2E8F0" fillOpacity="0.85" />
            <polygon points="27,14.5 18.5,19.2 18.5,28 27,23.2" fill="#94A3B8" fillOpacity="0.7" />
          </svg>
          <span className="font-display text-lg md:text-xl font-bold tracking-tight text-slate-100 whitespace-nowrap">
            Polyforge Arcade
          </span>
        </div>

        <button
          type="button"
          onClick={onCycleQuality}
          className="pointer-events-auto px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0F172A]/90 border border-slate-700/80 rounded-md hover:border-slate-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label={`Graphics quality: ${quality}`}
        >
          Quality: {quality.charAt(0).toUpperCase() + quality.slice(1)}
        </button>
      </div>

      {/* Main Left-Third Focal Lockup */}
      <div className="relative z-10 max-w-xl my-auto py-4">
        <div className="flex items-center gap-2 text-xs md:text-sm font-medium text-slate-300 mb-3">
          <span className="font-mono-num" style={{ color: activeGame.accentHex }}>
            {String(activeGame.index).padStart(2, '0')} / 10
          </span>
          <span aria-hidden="true">·</span>
          <span>{activeGame.genre}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num">Best {best}</span>
        </div>

        <h1 className="font-display text-4xl sm:text-5xl md:text-6xl font-extrabold tracking-tight text-white leading-[1.06] text-balance hud-stroke mb-4">
          {activeGame.title}
        </h1>

        <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-md mb-7">
          {activeGame.description}
        </p>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            data-start="true"
            onClick={onStartGame}
            style={{ backgroundColor: activeGame.accentHex }}
            className="pointer-events-auto px-7 py-3.5 text-sm md:text-base font-display font-bold text-slate-950 rounded-lg shadow-lg hover:brightness-110 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Play {activeGame.title}
          </button>
        </div>
      </div>

      {/* Bottom 10-Game Selector Strip + Flat Control Hint */}
      <div className="relative z-10 flex flex-col gap-2.5">
        <nav
          aria-label="Select 3D game"
          className="pointer-events-auto flex items-center md:flex-wrap gap-1.5 overflow-x-auto no-scrollbar pb-1"
        >
          {GAME_CATALOG.map((g) => {
            const isActive = g.id === activeGame.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onSelectGame(g.id)}
                className={`px-2.5 py-1.5 rounded-lg text-left transition-all whitespace-nowrap shrink-0 border cursor-pointer ${
                  isActive
                    ? 'bg-[#111827] text-white border-white/40 shadow-md'
                    : 'bg-[#0F172A]/80 text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                }`}
                style={isActive ? { borderColor: g.accentHex } : undefined}
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-mono-num text-[11px] opacity-75">
                    {String(g.index).padStart(2, '0')}
                  </span>
                  <span className="text-xs font-semibold">{g.title}</span>
                </div>
              </button>
            );
          })}
        </nav>

        <p className="text-xs text-slate-400 tracking-wide truncate">
          {activeGame.controlsHint} · Enter or Space to Start
        </p>
      </div>
    </div>
  );
}
