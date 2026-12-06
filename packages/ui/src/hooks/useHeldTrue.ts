import { useEffect, useState } from 'react';

/**
 * Keeps a boolean condition latched `true` for at least `holdMs` after it
 * turns false — used so the loading screen never flashes away in under
 * ~400 ms on a warm cache.
 */
export function useHeldTrue(active: boolean, holdMs: number): boolean {
  const [held, setHeld] = useState(active);

  useEffect(() => {
    if (active) {
      setHeld(true);
      return undefined;
    }
    if (holdMs <= 0) {
      setHeld(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setHeld(false), holdMs);
    return () => window.clearTimeout(timer);
  }, [active, holdMs]);

  return held;
}
