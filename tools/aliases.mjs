/**
 * Shared Vite `resolve.alias` entries for the @polyforge/* workspace packages.
 *
 * Every Vite config in the repo (app configs and vitest.config.ts) spreads
 * this array into `resolve.alias` so runtime resolution stays in sync with
 * the `paths` map in tsconfig.base.json. Entries are order-sensitive: more
 * specific aliases (e.g. the `…/testing` subpath) must come first.
 *
 * @type {Array<{ find: string, replacement: string }>}
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export const aliases = [
  {
    find: '@polyforge/game-sdk/testing',
    replacement: path.resolve(repoRoot, 'packages/game-sdk/src/testing.ts'),
  },
  { find: '@polyforge/game-sdk', replacement: path.resolve(repoRoot, 'packages/game-sdk/src/index.ts') },
  { find: '@polyforge/engine', replacement: path.resolve(repoRoot, 'packages/engine/src/index.ts') },
  {
    find: '@polyforge/engine-input',
    replacement: path.resolve(repoRoot, 'packages/engine-input/src/index.ts'),
  },
  {
    find: '@polyforge/engine-audio',
    replacement: path.resolve(repoRoot, 'packages/engine-audio/src/index.ts'),
  },
  { find: '@polyforge/engine-vfx', replacement: path.resolve(repoRoot, 'packages/engine-vfx/src/index.ts') },
  {
    find: '@polyforge/engine-physics',
    replacement: path.resolve(repoRoot, 'packages/engine-physics/src/index.ts'),
  },
  { find: '@polyforge/storage', replacement: path.resolve(repoRoot, 'packages/storage/src/index.ts') },
  { find: '@polyforge/rng', replacement: path.resolve(repoRoot, 'packages/rng/src/index.ts') },
  { find: '@polyforge/net', replacement: path.resolve(repoRoot, 'packages/net/src/index.ts') },
  { find: '@polyforge/ui', replacement: path.resolve(repoRoot, 'packages/ui/src/index.ts') },
];

export default aliases;
