/**
 * Size-budget machinery for `tools/build.mjs`. Everything with a verdict is a
 * pure function over measured data, so it is unit tested without a build.
 *
 * Budgets (docs/UPGRADE_PLAN.md §4.5):
 *  - Portal first screen (HTML + CSS + first-screen JS, engine excluded): ≤ 150 KB Brotli — hard
 *  - Engine block (three.js + engine packages, shared): ~350 KB Brotli — target (reported, not fatal)
 *  - Flagship game first load (game chunk graph + engine + media): ≤ 5 MB — hard
 */
import { brotliCompressSync, constants as zlibConstants } from 'node:zlib';
import path from 'node:path';

/** Brotli quality 11 — approximates what a CDN ships for static assets. */
function brotliSize(buffer) {
  return brotliCompressSync(buffer, {
    params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 11 },
  }).byteLength;
}

/**
 * Budget definitions. `hard` budgets fail the build, `target` budgets are
 * goals that print a warning.
 * @returns {Array<{ id: string, label: string, severity: 'hard'|'target', limitBytes?: number, targetBytes?: number }>}
 */
export function budgets() {
  return [
    {
      id: 'firstScreen',
      label: 'Portal first screen (HTML+CSS+JS, no engine)',
      severity: 'hard',
      limitBytes: 150 * 1024,
    },
    {
      id: 'engineBlock',
      label: 'Engine block (three + engine packages, shared)',
      severity: 'target',
      targetBytes: 350 * 1024,
    },
    {
      id: 'flagship',
      label: 'Flagship first load (per flagship game)',
      severity: 'hard',
      limitBytes: 5 * 1024 * 1024,
    },
  ];
}

/**
 * Pure verdict over measured Brotli sizes.
 * `measured` is `{ [budgetId]: Array<{ name: string, bytes: number }> }`;
 * `flagship` carries one item per flagship game.
 * @param {Record<string, Array<{ name: string, bytes: number }>>} measured
 * @returns {{ rows: Array<{ id: string, label: string, severity: 'hard'|'target',
 *   items: Array<{ name: string, bytes: number }>, totalBytes: number,
 *   limitBytes?: number, targetBytes?: number, status: 'pass'|'fail'|'over-target'|'empty' }>, ok: boolean }}
 */
export function evaluateBudgets(measured) {
  const rows = [];
  let ok = true;
  for (const budget of budgets()) {
    const items = measured[budget.id] ?? [];
    const total = items.reduce((sum, item) => sum + item.bytes, 0);
    let status;
    if (items.length === 0) status = 'empty';
    else if (budget.limitBytes !== undefined) status = total <= budget.limitBytes ? 'pass' : 'fail';
    else status = total <= budget.targetBytes ? 'pass' : 'over-target';
    // A `target` overflow does not fail the build; a `hard` overflow does.
    if (status === 'fail' && budget.severity === 'hard') ok = false;
    rows.push({ ...budget, items, totalBytes: total, status });
  }
  return { rows, ok };
}

/** Fixed-width report table for the console. */
export function formatBudgetReport(result) {
  const lines = ['Size budget report (Brotli-compressed bytes)'];
  for (const row of result.rows) {
    const bound =
      row.limitBytes !== undefined ? `limit ${human(row.limitBytes)}` : `target ${human(row.targetBytes)}`;
    const marker = { pass: 'pass', fail: 'FAIL', 'over-target': 'OVER', empty: '----' }[row.status];
    lines.push(`${marker}  ${row.label}: ${human(row.totalBytes)} (${bound})`);
    for (const item of row.items) {
      lines.push(`        ${human(item.bytes).padStart(9)}  ${item.name}`);
    }
  }
  return lines.join('\n');
}

function human(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// ---------------------------------------------------------------------------
// Vite-manifest helpers (pure; manifest entries are plain objects)
// ---------------------------------------------------------------------------
// Manifest entry shape (subset): { file, src?, name?, isEntry?, imports?,
// dynamicImports?, css?, assets? }

/** All output files reachable from `startKey` (js + css + emitted assets). */
export function collectManifestFiles(manifest, startKey) {
  const start = manifest[startKey];
  if (!start) return [];
  const visited = new Set();
  const files = new Set();
  const visit = (key) => {
    const entry = manifest[key];
    if (!entry || visited.has(key)) return;
    visited.add(key);
    for (const file of [entry.file, ...(entry.css ?? []), ...(entry.assets ?? [])]) {
      if (file) files.add(file);
    }
    for (const next of [...(entry.imports ?? []), ...(entry.dynamicImports ?? [])]) visit(next);
  };
  visit(startKey);
  return [...files];
}

/** Output files of chunks whose manifest `name` matches (e.g. 'engine'). */
export function findNamedChunkFiles(manifest, chunkName) {
  const files = [];
  for (const entry of Object.values(manifest)) {
    if (entry.name === chunkName && entry.file) files.push(entry.file);
  }
  return files;
}

/**
 * Attribute emitted media files to games. The manifest keys glob-imported
 * assets by their source path (`games/<slug>/media/<file>`), so the mapping
 * is exact; keys missing from the manifest fall back to Vite's
 * `<basename>-<hash>.<ext>` naming.
 * @param {object} manifest
 * @param {Array<{ slug: string, meta: object }>} metas
 * @returns {Map<string, string[]>} slug → output files
 */
export function mediaFilesByGame(manifest, metas) {
  const emittedAssets = Object.values(manifest)
    .map((entry) => entry.file ?? '')
    .filter(Boolean);
  const byGame = new Map();
  for (const { slug, meta } of metas) {
    const names = [meta.media.poster, meta.media.thumbnail, ...(meta.media.screenshots ?? [])].filter(
      Boolean
    );
    const files = new Set();
    for (const [key, entry] of Object.entries(manifest)) {
      if (key.startsWith(`games/${slug}/media/`) && entry.file) files.add(entry.file);
    }
    if (files.size < names.length) {
      for (const file of emittedAssets) {
        const base = path.basename(file);
        // Vite names emitted assets `<stem>-<hash><ext>`; accept the exact
        // name or the hashed variant of it.
        const match = names.some((name) => {
          const stem = name.replace(/\.[^.]+$/, '');
          const ext = name.slice(stem.length);
          return base === name || (base.startsWith(`${stem}-`) && base.endsWith(ext));
        });
        if (match) files.add(file);
      }
    }
    byGame.set(slug, [...files]);
  }
  return byGame;
}

export { brotliSize };
