import { useMemo, useRef, useState } from 'react';
import { Calendar, Compass, Eye, Heart, Play, Search, Shuffle, X } from 'lucide-react';
import {
  GAME_CATALOG,
  GAME_CATEGORIES,
  filterCatalog,
  getDailyFeaturedGame,
  getGameMeta,
} from '../games/shared/catalog';
import { getDateKey } from '../games/shared/rules50';
import type { GameCategory, GameId, GameMeta, QualityPreset } from '../games/types';
import { GameCoverArt } from './GameCoverArt';

type PortalFilter = 'all' | GameCategory | 'favorites' | 'recent';

interface TitleOverlayProps {
  activeGame: GameMeta;
  bestScores: Partial<Record<GameId, number>>;
  favorites: GameId[];
  recentGames: GameId[];
  dailyCompletedDate?: string;
  quality: QualityPreset;
  onSelectGame: (id: GameId) => void;
  onLaunchGame: (id: GameId) => void;
  onStartGame: () => void;
  onToggleFavorite: (id: GameId) => void;
  onCycleQuality: () => void;
}

export function TitleOverlay({
  activeGame,
  bestScores,
  favorites,
  recentGames,
  dailyCompletedDate,
  quality,
  onSelectGame,
  onLaunchGame,
  onStartGame,
  onToggleFavorite,
  onCycleQuality,
}: TitleOverlayProps) {
  const [category, setCategory] = useState<PortalFilter>('all');
  const [query, setQuery] = useState('');
  const scrollRootRef = useRef<HTMLDivElement>(null);

  const todayKey = useMemo(() => getDateKey(), []);
  const dailyGame = useMemo(() => getDailyFeaturedGame(todayKey), [todayKey]);
  const isDailyDone = dailyCompletedDate === todayKey;

  const filteredGames = useMemo(
    () =>
      filterCatalog({
        category,
        query,
        favorites,
        recent: recentGames,
      }),
    [category, query, favorites, recentGames],
  );

  const recentGameMetas = useMemo(
    () => recentGames.slice(0, 6).map((id) => getGameMeta(id)),
    [recentGames],
  );

  const activeBest = bestScores[activeGame.id] ?? 0;

  const handleSurpriseMe = () => {
    const pool = GAME_CATALOG.filter((g) => g.id !== activeGame.id);
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? GAME_CATALOG[0];
    onLaunchGame(pick.id);
  };

  const handlePreviewCard = (id: GameId) => {
    onSelectGame(id);
    scrollRootRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      ref={scrollRootRef}
      data-testid="portal-lobby"
      className="fixed inset-0 z-20 overflow-y-auto overflow-x-hidden"
      style={{ touchAction: 'pan-y' }}
    >
      {/* 1. Sticky 3-Zone Portal Top Navigation */}
      <header
        className="sticky top-0 z-30 border-b border-slate-800/90 px-4 sm:px-6 lg:px-10 py-3"
        style={{ backgroundColor: 'rgba(11, 15, 23, 0.94)' }}
      >
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Left: Brand Lockup */}
          <div className="flex items-center gap-2.5 shrink-0">
            <svg
              width="34"
              height="34"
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
            <div>
              <div className="font-display text-base sm:text-lg font-extrabold tracking-tight text-white leading-none">
                Polyforge Arcade
              </div>
              <div className="text-[11px] text-slate-400 font-medium mt-0.5 whitespace-nowrap">
                60 Instant 3D Games · madeplay.fun
              </div>
            </div>
          </div>

          {/* Center: Live Search Bar */}
          <div className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 sm:max-w-md relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search 60 3D games, genres, mechanics..."
              aria-label="Search games"
              data-testid="portal-search"
              className="w-full h-9 pl-9 pr-8 rounded-lg bg-[#111827] border border-slate-700/90 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400 transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Right: Random Play + Quality Toggle */}
          <div className="order-2 sm:order-3 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSurpriseMe}
              className="px-3 h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#111827] border border-slate-700/90 text-xs font-semibold text-slate-200 hover:border-slate-500 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" style={{ color: activeGame.accentHex }} />
              <span className="hidden md:inline">Surprise Me</span>
            </button>

            <button
              type="button"
              onClick={onCycleQuality}
              className="px-3 h-9 rounded-lg text-xs font-medium text-slate-200 bg-[#111827] border border-slate-700/90 hover:border-slate-500 transition-colors whitespace-nowrap cursor-pointer"
              aria-label={`Graphics quality: ${quality}`}
            >
              Quality: {quality.charAt(0).toUpperCase() + quality.slice(1)}
            </button>
          </div>
        </div>
      </header>

      {/* 2. Featured Hero Spotlight (Transparent Right Window Exposes Live 3D Stage) */}
      <section className="relative overflow-hidden border-b border-slate-800/90">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0F17]/95 via-[#0B0F17]/82 to-[#0B0F17]/25"
        />

        <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-11 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-medium text-slate-300 mb-2.5">
              <span className="font-mono-num font-bold" style={{ color: activeGame.accentHex }}>
                #{String(activeGame.index).padStart(2, '0')} / {GAME_CATALOG.length}
              </span>
              <span aria-hidden="true">·</span>
              <span>{activeGame.genre}</span>
              <span aria-hidden="true">·</span>
              <span>{activeGame.difficulty}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">Best {activeBest}</span>
            </div>

            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.06] hud-stroke mb-3">
              {activeGame.title}
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-lg mb-5">
              {activeGame.description}
            </p>

            <div className="flex flex-wrap items-center gap-3 mb-4">
              <button
                type="button"
                data-start="true"
                onClick={onStartGame}
                style={{ backgroundColor: activeGame.accentHex }}
                className="px-6 py-3 inline-flex items-center gap-2 text-sm sm:text-base font-display font-bold text-slate-950 rounded-lg shadow-lg hover:brightness-110 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                Play {activeGame.title}
              </button>

              <button
                type="button"
                onClick={() => onLaunchGame(dailyGame.id)}
                className="px-4 py-3 inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-100 bg-[#111827]/95 border border-slate-700 rounded-lg hover:border-slate-500 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Calendar className="w-4 h-4 text-emerald-400" />
                <span>
                  Daily Pick: {dailyGame.title}
                  {isDailyDone ? ' (Cleared)' : ''}
                </span>
              </button>
            </div>

            <p className="text-xs text-slate-400 tracking-wide">
              {activeGame.controlsHint} · Enter or Space to Launch
            </p>
          </div>

          {/* Right side: compact live preview tag letting WebGL scene breathe */}
          <div className="hidden lg:flex flex-col items-end justify-end self-end text-right pointer-events-none">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-slate-700/80 bg-[#0B0F17]/85 text-xs text-slate-300">
              <span
                className="w-2 h-2 rounded-full animate-pulse"
                style={{ backgroundColor: activeGame.accentHex }}
              />
              <span>Live 3D Stage · {activeGame.title}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Portal Catalog Deck */}
      <div
        className="min-h-[65vh] px-4 sm:px-6 lg:px-10 py-6 sm:py-8"
        style={{ backgroundColor: 'rgba(11, 15, 23, 0.96)' }}
      >
        <div className="max-w-[1440px] mx-auto space-y-7">
          {/* Category & Collection Filter Tabs */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <nav
              aria-label="Game categories"
              className="flex items-center md:flex-wrap gap-1.5 overflow-x-auto no-scrollbar pb-1 min-w-0"
            >
              {GAME_CATEGORIES.map((cat) => {
                const isSelected = category === cat.id;
                const count =
                  cat.id === 'all'
                    ? GAME_CATALOG.length
                    : GAME_CATALOG.filter((g) => g.category === cat.id).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-slate-800 text-white border-sky-400'
                        : 'bg-[#111827] text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    {cat.label} ({count})
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setCategory('favorites')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  category === 'favorites'
                    ? 'bg-slate-800 text-white border-rose-400'
                    : 'bg-[#111827] text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                }`}
              >
                <Heart className="w-3.5 h-3.5 text-rose-400" />
                Favorites ({favorites.length})
              </button>

              <button
                type="button"
                onClick={() => setCategory('recent')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  category === 'recent'
                    ? 'bg-slate-800 text-white border-amber-400'
                    : 'bg-[#111827] text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                }`}
              >
                <Compass className="w-3.5 h-3.5 text-amber-400" />
                Recent ({recentGames.length})
              </button>
            </nav>

            <div className="text-xs text-slate-400 font-mono-num shrink-0">
              Showing {filteredGames.length} of {GAME_CATALOG.length} games
            </div>
          </div>

          {/* Continue Playing Shelf (when player has recent games & viewing All without search) */}
          {recentGameMetas.length > 0 && category === 'all' && !query.trim() && (
            <section aria-label="Continue playing">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display text-sm sm:text-base font-bold uppercase tracking-wider text-slate-200">
                  Continue Playing
                </h2>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {recentGameMetas.map((g) => (
                  <button
                    key={`recent-${g.id}`}
                    type="button"
                    onClick={() => onLaunchGame(g.id)}
                    className="group text-left rounded-lg border border-slate-800 bg-[#111827] hover:border-slate-500 overflow-hidden transition-all cursor-pointer"
                  >
                    <div className="aspect-[16/10] w-full overflow-hidden">
                      <div className="w-full h-full group-hover:scale-105 transition-transform duration-300">
                        <GameCoverArt
                          iconKind={g.iconKind}
                          accentHex={g.accentHex}
                          secondaryHex={g.secondaryHex}
                          index={g.index}
                        />
                      </div>
                    </div>
                    <div className="px-2.5 py-2">
                      <div className="font-display text-xs font-bold text-white truncate">
                        {g.title}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        Best {bestScores[g.id] ?? 0}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Main 60-Game Responsive Portal Grid */}
          {filteredGames.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-10 text-center">
              <p className="font-display text-lg font-bold text-white mb-1">No matching games found</p>
              <p className="text-sm text-slate-400 mb-4">
                Try another search term or switch back to the full 60-game arcade.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCategory('all');
                  setQuery('');
                }}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-950 bg-sky-400 hover:brightness-110 cursor-pointer"
              >
                Show All 60 Games
              </button>
            </div>
          ) : (
            <section aria-label="Game catalog">
              <div
                data-testid="portal-grid"
                className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5"
              >
                {filteredGames.map((g) => {
                  const isActive = g.id === activeGame.id;
                  const isFav = favorites.includes(g.id);
                  const best = bestScores[g.id] ?? 0;

                  return (
                    <article
                      key={g.id}
                      data-game-card={g.id}
                      className={`group relative flex flex-col rounded-xl border bg-[#111827] overflow-hidden transition-all ${
                        isActive
                          ? 'border-white/50 shadow-lg'
                          : 'border-slate-800/90 hover:border-slate-500'
                      }`}
                      style={isActive ? { borderColor: g.accentHex } : undefined}
                    >
                      {/* Thumbnail area: clicks launch directly */}
                      <button
                        type="button"
                        onClick={() => onLaunchGame(g.id)}
                        className="relative aspect-[16/10] w-full overflow-hidden text-left cursor-pointer"
                        aria-label={`Play ${g.title}`}
                      >
                        <div className="w-full h-full group-hover:scale-[1.04] transition-transform duration-300">
                          <GameCoverArt
                            iconKind={g.iconKind}
                            accentHex={g.accentHex}
                            secondaryHex={g.secondaryHex}
                            index={g.index}
                          />
                        </div>

                        {/* Top-left subtle rectangular badge (max 1 per card) */}
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-sm text-[10px] font-mono-num font-bold bg-[#0B0F17]/90 text-slate-200 border border-slate-700/80">
                          #{String(g.index).padStart(2, '0')}
                          {g.badge === 'Daily' ? ' · DAILY' : g.badge === 'Popular' ? ' · HOT' : ''}
                        </span>

                        {/* Play hover overlay cue */}
                        <span
                          className="absolute bottom-2 right-2 px-2.5 py-1 rounded-md text-[11px] font-display font-bold text-slate-950 opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1"
                          style={{ backgroundColor: g.accentHex }}
                        >
                          <Play className="w-3 h-3 fill-slate-950" />
                          Play
                        </span>
                      </button>

                      {/* Top-right favorite button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(g.id);
                        }}
                        aria-label={isFav ? `Remove ${g.title} from favorites` : `Favorite ${g.title}`}
                        className="absolute top-2 right-2 w-7 h-7 rounded-md bg-[#0B0F17]/90 border border-slate-700/80 flex items-center justify-center text-slate-300 hover:text-rose-400 hover:border-rose-400/70 transition-colors cursor-pointer"
                      >
                        <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-rose-500 text-rose-500' : ''}`} />
                      </button>

                      {/* Card body: crisp unboxed metadata */}
                      <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <button
                            type="button"
                            onClick={() => onLaunchGame(g.id)}
                            className="text-left font-display text-sm font-bold text-white group-hover:text-sky-300 transition-colors line-clamp-1 cursor-pointer"
                          >
                            {g.title}
                          </button>
                          <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                            {g.genre} · {best > 0 ? `Best ${best}` : g.difficulty}
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                          <button
                            type="button"
                            onClick={() => handlePreviewCard(g.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            3D Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => onLaunchGame(g.id)}
                            className="text-[11px] font-semibold transition-colors cursor-pointer"
                            style={{ color: g.accentHex }}
                          >
                            Launch →
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
