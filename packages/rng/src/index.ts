/**
 * @polyforge/rng — the deterministic random source every game uses.
 *
 * `createRng` is bit-identical to `createMockRng` in `@polyforge/game-sdk/testing`
 * (the same mulberry32 and the same FNV-1a `fork` hash), so a seed that passes a
 * headless test produces the exact same stream in production. The identity is
 * pinned by unit tests in both directions.
 *
 * `dateKey` and `dailySeed` are implemented once in the SDK and re-exported
 * here for games (the leaderboard worker imports the SDK file directly).
 */
import { dateKey, dailySeed } from '@polyforge/game-sdk';
import type { Rng } from '@polyforge/game-sdk';

export { dateKey, dailySeed };

/**
 * A mulberry32 PRNG. Returns values in [0, 1), integers in [min, max] and
 * independent `fork(label)` streams derived by hashing the label into the seed.
 */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) throw new Error('Rng.pick called with an empty array');
    const index = Math.min(items.length - 1, Math.floor(next() * items.length));
    return items[index] as T;
  };
  return {
    seed,
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    range: (min, max) => min + next() * (max - min),
    pick,
    chance: (probability) => next() < probability,
    fork: (label) => createRng((seed ^ hashLabel(label)) >>> 0),
  };
}

/** FNV-1a over the label, matching `hashLabel` in the SDK's testing module exactly. */
function hashLabel(label: string): number {
  let hash = 2166136261;
  for (let i = 0; i < label.length; i++) {
    hash ^= label.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
