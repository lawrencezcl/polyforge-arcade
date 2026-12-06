# @polyforge/rng

The deterministic random source for Polyforge games.

`createRng` is **bit-identical** to `createMockRng` in `@polyforge/game-sdk/testing` — same
mulberry32 core, same FNV-1a label hash for `fork` — so a stream that passes a headless test
reproduces exactly in production. The identity is pinned by unit tests in
`src/rng.test.ts` (several seeds × 1000 draws, plus forks of forks).

## Exports

| Export      | Signature                           | Notes                                                              |
| ----------- | ----------------------------------- | ------------------------------------------------------------------ |
| `createRng` | `createRng(seed: number): Rng`      | Seed is normalised to uint32 (`-1` and `0xffffffff` are the same). |
| `dailySeed` | `dailySeed(gameId, date?): number`  | Re-exported from `@polyforge/game-sdk` (the one implementation).   |
| `dateKey`   | `dateKey(date?, timeZone?): string` | Re-exported from `@polyforge/game-sdk`.                            |

## Usage

```ts
import { createRng } from '@polyforge/rng';

const rng = createRng(dailySeed('mini-golf'));
rng.next(); // 0..1
rng.int(1, 6); // inclusive integer
rng.range(0, 2); // float
rng.pick(['a', 'b']); // throws on empty arrays
rng.chance(0.3);
const particles = rng.fork('particles'); // independent stream, same seed → same stream
```

`fork(label)` gives you an independent stream without disturbing the parent's position, which
keeps gameplay stable when you add a purely visual random effect. Forks can nest.

## Semantics

- `next()` is `[0, 1)`; `int(min, max)` is inclusive on both ends; `int(3, 3)` always returns 3.
- `pick([])` throws — a silent "undefined" pick hides game bugs.
- The runtime re-seeds the game's `ctx.rng` on every `start` (see contract §3.3); games should
  never construct their own gameplay rng inside a seeded mode.

## Known limitations

- mulberry32 is a fast, decent-quality 32-bit generator — plenty for game randomness, not a
  cryptographic source.
- `dateKey`/`dailySeed` are plain re-exports; if the SDK changes their behaviour, this package
  changes with it by design.
