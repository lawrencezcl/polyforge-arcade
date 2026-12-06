import { Play } from 'lucide-react';
import type { GameMeta } from '@polyforge/game-sdk';
import { Button } from '../components/Button';
import { DIFFICULTY_LABELS, DIFFICULTY_LEVELS, STATUS_LABELS } from './types';
import { BrandMark } from './BrandMark';
import './lobby.css';

export interface HeroFeatureProps {
  meta: GameMeta;
  playLabel?: string;
  onPlay?: (meta: GameMeta) => void;
  href?: string;
  eyebrow?: string;
}

/**
 * The flagship billboard: poster right, pitch left, one loud call to action.
 * The panel picks up the game's own theme colors (`--pf-hero-*`) for its
 * eyebrow and poster fallback so it immediately reads as "this game".
 */
export function HeroFeature({ meta, playLabel = 'Play now', onPlay, href, eyebrow = 'Featured' }: HeroFeatureProps) {
  const themeStyle: Record<string, string> = {
    '--pf-hero-accent': meta.theme?.accent ?? 'var(--pf-accent)',
    '--pf-hero-accent-2': meta.theme?.accent2 ?? 'var(--pf-accent-2)',
  };
  const level = DIFFICULTY_LEVELS[meta.difficulty];
  return (
    <section className="pf-hero" style={themeStyle} aria-labelledby="pf-hero-title">
      <div className="pf-hero__copy">
        <p className="pf-eyebrow pf-hero__eyebrow">{eyebrow}</p>
        <h1 className="pf-hero__title" id="pf-hero-title">
          {meta.title}
        </h1>
        <p className="pf-hero__tagline">{meta.tagline}</p>
        <p className="pf-hero__meta">
          <span className="pf-hero__meta-item">{meta.category}</span>
          <span className="pf-diff" aria-hidden="true">
            {Array.from({ length: 3 }, (_, i) => (
              <i key={i} className={`pf-diff__dot${i < level ? ' pf-diff__dot--on' : ''}`} />
            ))}
          </span>
          <span className="pf-hero__meta-item">{DIFFICULTY_LABELS[meta.difficulty]}</span>
          <span className="pf-hero__meta-badge">{STATUS_LABELS[meta.status]}</span>
        </p>
        <div className="pf-hero__cta">
          {href ? (
            <a className="pf-btn pf-btn--primary pf-btn--lg pf-hero__play" href={href}>
              <Play aria-hidden="true" />
              <span className="pf-btn__label">{playLabel}</span>
            </a>
          ) : (
            <Button variant="primary" size="lg" onClick={() => onPlay?.(meta)}>
              <Play aria-hidden="true" />
              {playLabel}
            </Button>
          )}
        </div>
      </div>
      <div className="pf-hero__poster">
        {meta.posterUrl ? (
          <img src={meta.posterUrl} alt={`${meta.title} key art`} loading="eager" decoding="async" />
        ) : (
          <div className="pf-hero__poster-fallback" aria-hidden="true">
            <BrandMark className="pf-hero__poster-mark" />
          </div>
        )}
      </div>
    </section>
  );
}
