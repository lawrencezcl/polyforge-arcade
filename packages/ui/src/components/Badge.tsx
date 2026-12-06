import type { BadgeProps } from './types';
import './Badge.css';

/** A small non-interactive status pill (flagship, beta, difficulty, rank...). */
export function Badge({ tone = 'neutral', size = 'md', children }: BadgeProps) {
  return <span className={`pf-badge pf-badge--${tone} pf-badge--${size}`}>{children}</span>;
}
