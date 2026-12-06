/**
 * A minimal observable value — the shared building block behind the handle
 * stores (`hud`, `phase`, `progress`, …) and `createStore` on the public API.
 */
import type { ReadOnlyStore } from '@polyforge/game-sdk';

export interface WritableStore<T> extends ReadOnlyStore<T> {
  /** Replaces the value and notifies every subscriber. */
  set(value: T): void;
}

export function createStore<T>(initial: T): WritableStore<T> {
  let value = initial;
  const listeners = new Set<(current: T) => void>();
  return {
    get: () => value,
    set: (next) => {
      value = next;
      listeners.forEach((listener) => listener(value));
    },
    subscribe: (callback) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
  };
}
