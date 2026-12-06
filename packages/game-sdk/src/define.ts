/**
 * `defineGame` and the build-time validation every game must pass.
 */
import type { GameDefinition, GameMetaInput } from './index';

const KEBAB_CASE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CATEGORIES = new Set(['physics', 'action', 'puzzle', 'builder', 'strategy', 'creative']);
const MEDIA_FILE = /^[a-z0-9][a-z0-9-]*\.(jpe?g|png|webp|avif)$/;

function isDev(): boolean {
  const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env;
  return env?.DEV === true;
}

/** Returns a list of problems; empty when the metadata is valid. */
export function validateGameMeta(meta: GameMetaInput): string[] {
  const problems: string[] = [];
  if (!KEBAB_CASE.test(meta.id)) problems.push('meta.id must be kebab-case');
  if (!meta.title?.trim()) problems.push('meta.title is required');
  if (!meta.tagline?.trim()) problems.push('meta.tagline is required');
  else if (meta.tagline.length > 80) problems.push('meta.tagline must be at most 80 characters');
  if (!meta.description?.trim()) problems.push('meta.description is required');
  if (!Array.isArray(meta.howToPlay) || meta.howToPlay.length === 0)
    problems.push('meta.howToPlay needs at least one step');
  if (!Array.isArray(meta.controls) || meta.controls.length === 0)
    problems.push('meta.controls needs at least one entry');
  if (!CATEGORIES.has(meta.category))
    problems.push(`meta.category must be one of ${[...CATEGORIES].join(', ')}`);
  if (!Array.isArray(meta.modes) || meta.modes.length === 0)
    problems.push('meta.modes needs at least one mode');
  else problems.push(...validateModes(meta.modes));
  if (!meta.media?.poster) problems.push('meta.media.poster is required');
  for (const file of [
    meta.media?.poster,
    meta.media?.thumbnail,
    ...(Array.isArray(meta.media?.screenshots) ? meta.media.screenshots : []),
  ]) {
    // The portal maps file names to hashed URLs, and the prerender step imports
    // meta.ts in plain Node, so a URL or a `new URL(...)` result cannot work here.
    if (file !== undefined && !MEDIA_FILE.test(file))
      problems.push(`media files must be plain names like "poster.jpg", got "${file}"`);
  }
  for (const field of ['accent', 'accent2', 'surface'] as const) {
    if (!meta.theme?.[field]) problems.push(`meta.theme.${field} is required`);
  }
  if (!Array.isArray(meta.devices) || meta.devices.length === 0)
    problems.push('meta.devices needs at least one entry');
  return problems;
}

function validateModes(modes: GameMetaInput['modes']): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  modes.forEach((mode, index) => {
    const at = `meta.modes[${index}]`;
    if (!KEBAB_CASE.test(mode?.id ?? '')) problems.push(`${at}.id must be kebab-case`);
    else if (ids.has(mode.id)) problems.push(`duplicate mode id "${mode.id}"`);
    ids.add(mode?.id ?? `#${index}`);
    if (!mode?.name?.trim()) problems.push(`${at}.name is required`);
    if (mode.leaderboard) {
      const range = mode.scoreRange;
      if (!range) problems.push(`${at}.scoreRange is required for a leaderboard mode`);
      else if (!Number.isFinite(range.min) || !Number.isFinite(range.max) || range.min >= range.max)
        problems.push(`${at}.scoreRange must be finite with min below max`);
    }
    const players = mode.players;
    if (players) {
      if (
        !Number.isInteger(players.min) ||
        !Number.isInteger(players.max) ||
        players.min < 1 ||
        players.max < players.min
      )
        problems.push(`${at}.players needs integer bounds with 1 <= min <= max`);
    }
  });
  return problems;
}

/** Returns a list of problems; empty when the definition is valid. */
export function validateGameDefinition(def: GameDefinition): string[] {
  const problems = def.meta ? validateGameMeta(def.meta) : ['meta is required'];
  if (typeof def.create !== 'function') problems.push('create(ctx) must be a function');
  if (def.assets) {
    const keys = new Set<string>();
    for (const entry of def.assets.assets ?? []) {
      if (!entry.key) problems.push('every asset needs a key');
      else if (keys.has(entry.key)) problems.push(`duplicate asset key "${entry.key}"`);
      keys.add(entry.key);
      if (!entry.url) problems.push(`asset "${entry.key}" needs a url`);
    }
  }
  return problems;
}

/** Marks a game module and validates it in development builds and tests. */
export function defineGame(def: GameDefinition): GameDefinition {
  if (isDev()) {
    const problems = validateGameDefinition(def);
    if (problems.length > 0) {
      throw new Error(`Invalid game definition "${def.meta?.id ?? '?'}":\n- ${problems.join('\n- ')}`);
    }
  }
  return def;
}
