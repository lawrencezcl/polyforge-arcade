import type { ReactNode } from 'react';
import type { GameMeta } from '@polyforge/game-sdk';
import { GameCard } from './GameCard';
import './lobby.css';

export interface GameGridProps {
  games: GameMeta[];
  onOpen?: (game: GameMeta) => void;
  /** When set, cards render as links to `${href}${game.id}`. */
  hrefBase?: string;
  /** Escape hatch: render custom cards instead of the default GameCard. */
  renderCard?: (game: GameMeta) => ReactNode;
  /** Small note shown when `games` is empty, e.g. "No matches". */
  emptyMessage?: string;
}

/** Responsive auto-fill grid of game cards (4 → 3 → 2 → 1 columns). */
export function GameGrid({ games, onOpen, hrefBase, renderCard, emptyMessage = 'No games found' }: GameGridProps) {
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
