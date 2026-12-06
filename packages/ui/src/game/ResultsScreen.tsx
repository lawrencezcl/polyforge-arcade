import { Medal, Star, ArrowLeft } from 'lucide-react';
import type { Outcome, OutcomeAction } from '@polyforge/game-sdk';
import type { ResultsScreenProps } from './types';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import './game.css';

const KIND_EYEBROW: Record<Outcome['kind'], string> = {
  win: 'Victory',
  lose: 'Run over',
  complete: 'Course complete',
};

const DEFAULT_ACTIONS: OutcomeAction[] = [
  { id: 'replay', label: 'Replay', primary: true },
  { id: 'exit', label: 'Exit to lobby' },
];

function StarSlot({ index, filled }: { index: number; filled: boolean }) {
  return (
    <span
      className={`pf-results__star${filled ? ' pf-results__star--on' : ''}`}
      style={{ animationDelay: `${180 + index * 140}ms` }}
    >
      <Star size={36} strokeWidth={1.6} fill={filled ? 'currentColor' : 'none'} aria-hidden="true" />
    </span>
  );
}

/**
 * End-of-run screen. `kind` sets the tone (win / lose / complete); stars pop
 * one by one; every action button routes through `onAction` — `replay` and
 * `exit` are handled by the runtime, anything else goes to the game.
 */
export function ResultsScreen({ outcome, onAction }: ResultsScreenProps) {
  const actions = outcome.actions ?? DEFAULT_ACTIONS;
  const stars = outcome.stars ?? null;

  return (
    <div className={`pf-overlay pf-overlay--results pf-overlay--${outcome.kind}`}>
      <div className="pf-results" role="dialog" aria-modal="true" aria-label={outcome.title}>
        <p className="pf-results__eyebrow">{KIND_EYEBROW[outcome.kind]}</p>
        <h2 className="pf-results__title">{outcome.title}</h2>
        {outcome.subtitle && <p className="pf-results__subtitle">{outcome.subtitle}</p>}

        {stars !== null && (
          <div className="pf-results__stars" role="img" aria-label={`${stars} of 3 stars`}>
            {[0, 1, 2].map((index) => (
              <StarSlot key={index} index={index} filled={index < stars} />
            ))}
          </div>
        )}

        <div className="pf-results__score">
          <span className="pf-results__score-value pf-num">{outcome.score.toLocaleString()}</span>
          <span className="pf-results__score-label">{outcome.scoreLabel ?? 'Score'}</span>
        </div>

        <div className="pf-results__flags">
          {outcome.newBest && (
            <Badge tone="accent" size="md">
              <Star size={12} aria-hidden="true" /> New best
            </Badge>
          )}
          {outcome.rank && outcome.rank.of > 0 && (
            <Badge tone="accent2" size="md">
              <Medal size={12} aria-hidden="true" /> Rank {outcome.rank.position} of {outcome.rank.of}
            </Badge>
          )}
        </div>

        {outcome.metrics && outcome.metrics.length > 0 && (
          <dl className="pf-results__metrics">
            {outcome.metrics.map((metric) => (
              <div
                key={metric.label}
                className={`pf-results__metric${metric.emphasize ? ' pf-results__metric--em' : ''}`}
              >
                <dt>{metric.label}</dt>
                <dd className="pf-num">{metric.value}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="pf-results__actions">
          {actions.map((action, index) => (
            <Button
              key={action.id}
              variant={action.primary || (index === 0 && actions.length === 1) ? 'primary' : 'secondary'}
              size={action.primary ? 'lg' : 'md'}
              onClick={() => onAction(action.id)}
            >
              {action.id === 'exit' && <ArrowLeft aria-hidden="true" />}
              {action.label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
