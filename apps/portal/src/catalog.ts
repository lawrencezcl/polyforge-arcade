/**
 * The game catalog. There is no central registry: games are discovered with
 * `import.meta.glob` (see docs/CONTRACT.md §4). Adding a game means adding
 * `games/<slug>/` — nothing here changes.
 *
 * `meta.ts` modules are imported eagerly (pure data, tiny), `game.ts` modules
 * lazily (they pull in three.js and the engine), and every file under
 * `media/` as a hashed asset URL. All `window`-free: safe to import anywhere.
 */
import { validateGameMeta } from '@polyforge/game-sdk';
import type { GameDefinition, GameMeta, GameMetaInput } from '@polyforge/game-sdk';

const metaModules = import.meta.glob('../../games/*/meta.ts', { eager: true, import: 'meta' });
const gameModules = import.meta.glob('../../games/*/game.ts', { import: 'default' });
const mediaModules = import.meta.glob('../../games/*/media/*', {
  query: '?url',
  import: 'default',
  eager: true,
});

export type LazyGame = () => Promise<GameDefinition>;

const slugOf = (key: string): string => /games\/([^/]+)\//.exec(key)?.[1] ?? '';

/** Maps a media file name from `meta.media` to its public URL for one game. */
export type MediaResolver = (file: string) => string;

/**
 * Pure core of the catalog: turns a `GameMetaInput` (media as plain file
 * names) plus a media resolver into the portal-facing `GameMeta` (media as
 * URLs). Falling back to the poster for a missing thumbnail keeps `GameMeta`
 * total — every caller can render without further checks.
 */
export function resolveGameMeta(input: GameMetaInput, resolveMedia: MediaResolver): GameMeta {
  const posterUrl = resolveMedia(input.media.poster);
  return {
    ...input,
    posterUrl,
    thumbnailUrl: input.media.thumbnail ? resolveMedia(input.media.thumbnail) : posterUrl,
    screenshotUrls: (input.media.screenshots ?? []).map((file) => resolveMedia(file)),
  };
}

/** media/<file> → URL, per game slug. */
function mediaTables(): Map<string, Map<string, string>> {
  const tables = new Map<string, Map<string, string>>();
  for (const [key, url] of Object.entries(mediaModules)) {
    const slug = slugOf(key);
    const file = key.split('/').at(-1) ?? '';
    if (!slug || !file) continue;
    let table = tables.get(slug);
    if (!table) {
      table = new Map();
      tables.set(slug, table);
    }
    table.set(file, url);
  }
  return tables;
}

function buildCatalog(): GameMeta[] {
  const tables = mediaTables();
  const games: GameMeta[] = [];
  for (const [key, value] of Object.entries(metaModules)) {
    const slug = slugOf(key);
    const input = value as GameMetaInput;
    if (!slug) continue;
    const problems = validateGameMeta(input);
    if (problems.length > 0) {
      // A broken meta must not break the whole portal; it is skipped and
      // reported so the problem is visible in dev and in test output.
      console.warn(`[catalog] skipping "${slug}":`, problems.join('; '));
      continue;
    }
    const table = tables.get(slug) ?? new Map<string, string>();
    games.push(resolveGameMeta(input, (file) => table.get(file) ?? ''));
  }
  // Flagship first, then alphabetical: a stable, sensible default ordering.
  const statusRank = { flagship: 0, classic: 1, beta: 2 } as const;
  return games.sort(
    (a, b) => statusRank[a.status] - statusRank[b.status] || a.title.localeCompare(b.title),
  );
}

/** All playable games, empty until any `games/<slug>/meta.ts` exists. */
export const catalog: GameMeta[] = buildCatalog();

export function getGame(slug: string): GameMeta | undefined {
  return catalog.find((game) => game.id === slug);
}

export function gamesByCategory(categorySlug: string): GameMeta[] {
  return catalog.filter((game) => game.category === categorySlug);
}

/** Distinct category ids in catalog order. */
export function categories(): string[] {
  return [...new Set(catalog.map((game) => game.category))];
}

/**
 * Lazily imports a game's `game.ts` (the only place three.js and the engine
 * are allowed to load from). Returns null for an unknown slug.
 */
export function loadGame(slug: string): Promise<GameDefinition> | null {
  const loader = gameModules[`../../games/${slug}/game.ts`] as LazyGame | undefined;
  return loader ? loader() : null;
}
