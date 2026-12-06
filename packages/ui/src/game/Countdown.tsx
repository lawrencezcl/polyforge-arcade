import type { CountdownProps } from './types';
import './game.css';

/**
 * 3-2-1-GO overlay driven by `handle.countdown`. Each tick's number pops in
 * with a scale/fade; `total <= 0` means the game runs without a countdown.
 */
export function Countdown({ state }: CountdownProps) {
  if (!state || state.total <= 0) return null;
  const label = state.remaining <= 0 ? 'GO' : String(Math.min(state.total, Math.ceil(state.remaining)));
  return (
    <div className="pf-countdown" aria-hidden="true">
      <span className="pf-countdown__num" key={label}>
        {label}
      </span>
    </div>
  );
}
