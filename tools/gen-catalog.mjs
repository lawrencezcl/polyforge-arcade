/**
 * Generates `apps/worker/src/catalog.gen.json` — the build-time list of games
 * and modes the Worker validates leaderboard traffic against. The file is
 * generated (gitignored); `pnpm typecheck:worker` and `pnpm build` both run
 * this so the Worker always compiles against a fresh file.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGameMetas } from './game-meta.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CATALOG_PATH = path.join(REPO_ROOT, 'apps/worker/src/catalog.gen.json');

/**
 * Pure core, unit tested. `entries` is [{ slug, meta }]; `now` fixes the
 * generatedAt stamp.
 */
export function buildCatalogJson(entries, now = new Date()) {
  const games = entries
    .map(({ slug, meta }) => ({
      id: slug,
      title: meta.title,
      modes: [...meta.modes]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((mode) => ({
          id: mode.id,
          name: mode.name,
          scoring: mode.scoring ?? 'higher',
          seeded: mode.seeded === true,
          leaderboard: mode.leaderboard === true,
          ...(mode.scoreRange ? { scoreRange: { min: mode.scoreRange.min, max: mode.scoreRange.max } } : {}),
        })),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return { version: 1, generatedAt: now.toISOString(), games };
}

/**
 * @param {{ gamesDir?: string, outPath?: string, now?: Date }} [options]
 * @returns {Promise<string>} the JSON text written
 */
export async function generateCatalog(options = {}) {
  const gamesDir = options.gamesDir ?? path.join(REPO_ROOT, 'games');
  const outPath = options.outPath ?? CATALOG_PATH;
  const entries = await loadGameMetas(gamesDir);
  const json = JSON.stringify(buildCatalogJson(entries, options.now), null, 2) + '\n';
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, json, 'utf8');
  return json;
}

const invokedDirectly = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (invokedDirectly) {
  const json = await generateCatalog();
  const { games } = JSON.parse(json);
  console.log(`[catalog] wrote ${CATALOG_PATH} (${games.length} games)`);
}
