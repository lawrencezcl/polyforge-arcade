import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { ProgressBarProps } from './types';
import './ProgressBar.css';

/**
 * Determinate (value 0..1) or indeterminate (value null) progress bar. Used by
 * the loading screen and by long portal operations.
 */
export function ProgressBar({
  value,
  label,
  showPercent = false,
  size = 'md',
  color,
  className,
}: ProgressBarProps) {
  const id = useId();
  const clamped = value === null ? null : Math.min(1, Math.max(0, value));
  const classes = ['pf-progress', `pf-progress--${size}`];
  if (className) classes.push(className);
  const indeterminate = clamped === null;
  return (
    <div className={classes.join(' ')}>
      {(label || showPercent) && (
        <div className="pf-progress__head">
          {label && (
            <span id={id} className="pf-progress__label">
              {label}
            </span>
          )}
          {showPercent && !indeterminate && (
            <span className="pf-progress__percent pf-num">{Math.round(clamped * 100)}%</span>
          )}
        </div>
      )}
      <div
        className={`pf-progress__track${indeterminate ? ' pf-progress__track--indeterminate' : ''}`}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={indeterminate ? undefined : Math.round(clamped * 100)}
        aria-labelledby={label ? id : undefined}
        aria-label={label ? undefined : 'Progress'}
        style={color ? ({ '--pf-progress-color': color } as CSSProperties) : undefined}
      >
        <div
          className="pf-progress__fill"
          style={indeterminate ? undefined : { transform: `scaleX(${clamped})` }}
        />
      </div>
    </div>
  );
}
