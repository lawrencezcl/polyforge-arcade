/**
 * Loads every `games/<slug>/meta.ts` in plain Node (erasable-syntax TS via
 * type stripping) and validates it with the SDK. Shared by catalog generation
 * (`tools/gen-catalog.mjs`) and the prerender step (`tools/prerender.mjs`).
 *
 * Games declare `meta.ts` as pure data (docs/CONTRACT.md §4), which is exactly
 * what makes it importable here without Vite.
 */
import { readdir, access } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const SDK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {string} gamesDir  absolute path to `games/`
 * @param {{ validate?: boolean }} [options]
 * @returns {Promise<Array<{ slug: string, meta: object }>>}
 */
export async function loadGameMetas(gamesDir, options = {}) {
  const { validate = true } = options;
  let entries;
  try {
    entries = await readdir(gamesDir, { withFileTypes: true });
  } catch {
    // No games/ directory (or unreadable) — an empty catalog is valid.
    return [];
  }
  const { validateGameMeta } = await import(
    pathToFileURL(path.join(SDK_ROOT, 'packages/game-sdk/src/define.ts')).href
  );
  const metas = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const metaPath = path.join(gamesDir, entry.name, 'meta.ts');
    try {
      await access(metaPath, constants.R_OK);
    } catch {
      continue; // a folder without meta.ts is not a game folder
    }
    const module = await import(pathToFileURL(metaPath).href);
    const meta = module?.meta;
    if (!meta) {
      throw new Error(`games/${entry.name}/meta.ts must export \`meta\``);
    }
    if (validate) {
      const problems = validateGameMeta(meta);
      if (problems.length > 0) {
        throw new Error(`Invalid meta for "${entry.name}":\n- ${problems.join('\n- ')}`);
      }
    }
    if (meta.id !== entry.name) {
      throw new Error(`games/${entry.name}/meta.ts declares id "${meta.id}"; the folder and id must match`);
    }
    metas.push({ slug: entry.name, meta });
  }
  return metas;
}
