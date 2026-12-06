import { useEffect, useState } from 'react';

/**
 * Keeps a boolean condition latched `true` for at least `holdMs` after it
 * turns false — used so the loading screen never flashes away in under
 * ~400 ms on a warm cache. State changes happen in timer callbacks, never
 * synchronously inside the effect.
 */
export function useHeldTrue(active: boolean, holdMs: number): boolean {
  const [held, setHeld] = useState(active);

  useEffect(() => {
    if (active) {
      const timer = window.setTimeout(() => setHeld(true), 0);
      return () => window.clearTimeout(timer);
    }
    const delay = holdMs <= 0 ? 0 : holdMs;
    const timer = window.setTimeout(() => setHeld(false), delay);
    return () => window.clearTimeout(timer);
  }, [active, holdMs]);

  return held;
}
