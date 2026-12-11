/**
 * Loads the legacy app's `GAME_CATALOG` in plain Node so the prerender step can
 * emit one static page per game.
 *
 * `apps/legacy/src/games/shared/catalog.ts` is pure data plus three helpers, but
 * it imports `./rules50` without a file extension — Node's type stripping
 * resolves `.ts` files only by their real specifier. So we copy the source to a
 * cache directory with that one import swapped for an inline, behaviour-
 * identical stub (FNV-1a daily seed, same as rules50). Everything else is
 * imported verbatim, which keeps this loader honest: the pages describe the
 * exact catalog the app ships.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG_TS = path.join(REPO_ROOT, 'apps/legacy/src/games/shared/catalog.ts');
// Must live outside node_modules: Node refuses type stripping there.
const CACHE_DIR = path.join(tmpdir(), 'polyforge-legacy-catalog');

/** Mirrors `getDateKey` + `getDailySeed` + `getDailyFeaturedIndex` from rules50.ts. */
const RULES50_STUB = `
function getDateKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return \`\${y}-\${m}-\${d}\`;
}
function getDailySeed(dateKey = getDateKey()) {
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
function getDailyFeaturedIndex(totalGames, dateKey = getDateKey()) {
  if (totalGames <= 0) return 0;
  return getDailySeed(dateKey) % totalGames;
}
`;

const RULES50_IMPORT = /import\s*\{[^}]*\}\s*from\s*['"]\.\/rules50['"];?/;

/**
 * The subset of the legacy app's `GameMeta` the prerender actually reads.
 * Declared here rather than imported from `apps/legacy` so the build tooling
 * type-checks against its own contract instead of pulling the frozen app's
 * tsconfig into this program.
 *
 * @typedef {object} LegacyGame
 * @property {string} id
 * @property {number} index
 * @property {string} title
 * @property {string} genre
 * @property {string} category
 * @property {string} difficulty
 * @property {string} description
 * @property {string} controlsHint
 * @property {string} accentHex
 * @property {string} secondaryHex
 * @property {string} iconKind
 * @property {string} [badge]
 * @property {boolean} hasBottomDock
 * @property {boolean} hasDirectionalPad
 *
 * @typedef {object} LegacyCategory
 * @property {string} id
 * @property {string} label
 */

/**
 * @returns {Promise<{ games: LegacyGame[], categories: LegacyCategory[] }>}
 */
export async function loadLegacyCatalog() {
  const source = await readFile(CATALOG_TS, 'utf8');
  const patched = source.replace(RULES50_IMPORT, RULES50_STUB);
  if (patched === source) {
    throw new Error('legacy-games: could not stub the ./rules50 import in catalog.ts');
  }
  await mkdir(CACHE_DIR, { recursive: true });
  const staged = path.join(CACHE_DIR, 'catalog.cached.ts');
  await writeFile(staged, patched, 'utf8');

  const mod = await import(pathToFileURL(staged).href);
  const games = mod.GAME_CATALOG;
  if (!Array.isArray(games) || games.length === 0) {
    throw new Error('legacy-games: GAME_CATALOG is empty');
  }
  return {
    games,
    categories: mod.GAME_CATEGORIES ?? [],
    getDateKey: mod.getDateKey,
  };
}

/** FNV-1a daily seed — same value the running app computes for a date. */
export function dailyIndex(total, dateKey) {
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % total;
}

export function todayKey(now = new Date()) {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
