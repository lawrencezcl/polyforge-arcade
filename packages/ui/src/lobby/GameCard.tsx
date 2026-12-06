import { useState } from 'react';
import type { GameMeta } from '@polyforge/game-sdk';
import { Badge } from '../components/Badge';
import type { BadgeTone } from '../components/types';
import { CATEGORY_LABELS, DIFFICULTY_LABELS, DIFFICULTY_LEVELS, STATUS_LABELS } from './types';
import type { GameStatus } from './types';
import './lobby.css';

const STATUS_TONES: Record<GameStatus, BadgeTone> = {
  flagship: 'accent',
  classic: 'neutral',
  beta: 'info',
};

export interface GameCardProps {
  game: GameMeta;
  /** Called on click / Enter. Provide `href` instead for plain links. */
  onOpen?: (game: GameMeta) => void;
  href?: string;
}

/**
 * Catalog tile: lazy poster, title, tagline, category, difficulty dots and a
 * status badge. The whole card is one hit target and keyboard reachable.
 */
export function GameCard({ game, onOpen, href }: GameCardProps) {
  const [loaded, setLoaded] = useState(false);
  const level = DIFFICULTY_LEVELS[game.difficulty];
  const inner = (
    <>
      <div className="pf-card__poster">
        {game.thumbnailUrl || game.posterUrl ? (
          <img
            src={game.thumbnailUrl || game.posterUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className={loaded ? 'pf-card__img pf-card__img--loaded' : 'pf-card__img'}
            onLoad={() => setLoaded(true)}
          />
        ) : null}
        <div
          className="pf-card__wash"
          aria-hidden="true"
          style={{
            background: `linear-gradient(150deg, ${game.theme?.accent ?? 'var(--pf-accent)'}, ${
              game.theme?.accent2 ?? 'var(--pf-accent-2)'
            })`,
          }}
        />
        <span className="pf-card__status">
          <Badge tone={STATUS_TONES[game.status]} size="sm">
            {STATUS_LABELS[game.status]}
          </Badge>
        </span>
      </div>
      <div className="pf-card__body">
        <h3 className="pf-card__title">{game.title}</h3>
        <p className="pf-card__tagline">{game.tagline}</p>
        <div className="pf-card__foot">
          <span className="pf-card__category">{CATEGORY_LABELS[game.category]}</span>
          <span className="pf-card__difficulty">
            <span className="pf-diff pf-diff--sm" aria-hidden="true">
              {Array.from({ length: 3 }, (_, i) => (
                <i key={i} className={`pf-diff__dot${i < level ? ' pf-diff__dot--on' : ''}`} />
              ))}
            </span>
            {DIFFICULTY_LABELS[game.difficulty]}
          </span>
        </div>
      </div>
    </>
  );

  if (href) {
    return (
      <a className="pf-card" href={href}>
        {inner}
      </a>
    );
  }
  return (
    <button type="button" className="pf-card" onClick={() => onOpen?.(game)}>
      {inner}
    </button>
  );
}
