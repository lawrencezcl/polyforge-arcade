import { useCallback, useRef, useSyncExternalStore } from 'react';
import type { ReadOnlyStore } from '@polyforge/game-sdk';

/**
 * Subscribes a component to a runtime `ReadOnlyStore` (hud, phase, progress,
 * countdown, outcome, error). The snapshot is cached by reference so stores
 * that replace their value on every update do not loop the renderer; stores
 * that mutate in place will not be seen — the runtime contract replaces the
 * object on each `set`.
 */
export function useStore<T>(store: ReadOnlyStore<T>): T {
  const cache = useRef<{ store: ReadOnlyStore<T>; value: T } | null>(null);

  const getSnapshot = useCallback((): T => {
    const value = store.get();
    const cached = cache.current;
    if (cached && cached.store === store && Object.is(cached.value, value)) return cached.value;
    cache.current = { store, value };
    return value;
  }, [store]);

  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}
