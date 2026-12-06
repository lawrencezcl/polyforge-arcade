import { GameCard } from './GameCard';
import type { GameGridProps } from './types';
import './lobby.css';

/** Responsive auto-fill grid of game cards (4 → 3 → 2 → 1 columns). */
export function GameGrid({
  games,
  onOpen,
  hrefBase,
  renderCard,
  emptyMessage = 'No games found',
}: GameGridProps) {
  if (games.length === 0) {
    return (
      <div className="pf-grid pf-grid--empty">
        <p>{emptyMessage}</p>
      </div>
    );
  }
  return (
    <div className="pf-grid">
      {games.map((game) =>
        renderCard ? (
          <div key={game.id} className="pf-grid__cell">
            {renderCard(game)}
          </div>
        ) : (
          <div key={game.id} className="pf-grid__cell">
            <GameCard game={game} onOpen={onOpen} href={hrefBase ? `${hrefBase}${game.id}` : undefined} />
          </div>
        )
      )}
    </div>
  );
}
