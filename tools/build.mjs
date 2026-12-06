/**
 * `pnpm build` — one pipeline:
 *
 *   1. legacy app        → dist/            (unchanged production site)
 *   2. new portal        → dist/next/
 *   3. catalog for the Worker → apps/worker/src/catalog.gen.json (generated)
 *   4. prerender         → dist/next/game/<slug>/index.html, home, /games
 *   5. site files        → dist/_headers, robots.txt, sitemap.xml,
 *                          dist/next/manifest.webmanifest, icons (sharp)
 *   6. size budgets      → Brotli report; non-zero exit on hard-budget miss
 *
 * Environment:
 *   SITE_URL     public origin, default https://madeplay.fun
 *   PORTAL_BASE  portal base path, default /next/ (set to / when switching)
 */
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import { generateCatalog, CATALOG_PATH } from './gen-catalog.mjs';
import { headersFile } from './headers.mjs';
import { prerender, absoluteUrl } from './prerender.mjs';
import { loadGameMetas } from './game-meta.mjs';
import {
  brotliSize,
  collectManifestFiles,
  evaluateBudgets,
  findNamedChunkFiles,
  formatBudgetReport,
  mediaFilesByGame,
} from './budget.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');
const PORTAL_DIST = path.join(DIST_DIR, 'next');

const SITE_URL = process.env.SITE_URL ?? 'https://madeplay.fun';
const PORTAL_BASE = process.env.PORTAL_BASE ?? '/next/';

const log = (message) => console.log(`[build] ${message}`);

// ---------------------------------------------------------------------------
// Step 1 + 2: Vite builds (legacy first — it empties dist/)
// ---------------------------------------------------------------------------

async function buildLegacy() {
  log('building legacy app → dist/');
  await viteBuild({ configFile: path.join(REPO_ROOT, 'apps/legacy/vite.config.ts'), logLevel: 'warn' });
}

async function buildPortal() {
  log('building portal → dist/next/');
  await viteBuild({ configFile: path.join(REPO_ROOT, 'apps/portal/vite.config.ts'), logLevel: 'warn' });
}

// ---------------------------------------------------------------------------
// Step 5: site files
// ---------------------------------------------------------------------------

function robotsFile() {
  return ['User-agent: *', 'Allow: /', `Sitemap: ${SITE_URL.replace(/\/$/, '')}/sitemap.xml`, ''].join('\n');
}

function sitemapFile(gameSlugs) {
  const pages = ['', 'games', ...gameSlugs.map((slug) => `game/${slug}`)];
  const urls = pages
    .map((route) => {
      const loc = absoluteUrl(SITE_URL, PORTAL_BASE, route);
      return `  <url><loc>${loc}</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function webmanifestFile() {
  const icon = (size, purpose) => ({
    src: `icons/icon-${size}${purpose === 'maskable' ? '-maskable' : ''}.png`,
    sizes: `${size}x${size}`,
    type: 'image/png',
    ...(purpose === 'maskable' ? { purpose } : {}),
  });
  return {
    name: 'Polyforge Arcade',
    short_name: 'Polyforge',
    description: 'Real-time 3D browser games: physics, racing, puzzles and daily-seed challenges.',
    start_url: PORTAL_BASE === '/' ? '/' : PORTAL_BASE,
    scope: PORTAL_BASE === '/' ? '/' : PORTAL_BASE,
    display: 'standalone',
    background_color: '#101726',
    theme_color: '#101726',
    icons: [icon(192, 'any'), icon(512, 'any'), icon(192, 'maskable'), icon(512, 'maskable')],
  };
}

async function writeSiteFiles(gameSlugs) {
  log('writing _headers, robots.txt, sitemap.xml, manifest and icons');
  await writeFile(path.join(DIST_DIR, '_headers'), headersFile(), 'utf8');
  await writeFile(path.join(DIST_DIR, 'robots.txt'), robotsFile(), 'utf8');
  await writeFile(path.join(DIST_DIR, 'sitemap.xml'), sitemapFile(gameSlugs), 'utf8');
  await writeFile(
    path.join(PORTAL_DIST, 'manifest.webmanifest'),
    JSON.stringify(webmanifestFile(), null, 2) + '\n',
    'utf8'
  );

  const brandPath = path.join(REPO_ROOT, 'tools/brand.svg');
  const iconsDir = path.join(PORTAL_DIST, 'icons');
  await mkdir(iconsDir, { recursive: true });
  const { default: sharp } = await import('sharp');
  const render = (size, maskable) => {
    const pipeline = sharp(brandPath, { density: 300 });
    if (!maskable) return pipeline.clone().resize(size, size).png();
    // Maskable: the mark must survive a circular mask — shrink it into the
    // middle 75% and fill the bleed with the brand background.
    const pad = Math.round(size * 0.125);
    return pipeline
      .clone()
      .resize(size - pad * 2, size - pad * 2)
      .extend({ top: pad, bottom: pad, left: pad, right: pad, background: '#101726' })
      .png();
  };
  for (const size of [192, 512]) {
    await render(size, false).toFile(path.join(iconsDir, `icon-${size}.png`));
    await render(size, true).toFile(path.join(iconsDir, `icon-${size}-maskable.png`));
  }
}

// ---------------------------------------------------------------------------
// Step 6: size budgets
// ---------------------------------------------------------------------------

async function listFilesRecursively(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFilesRecursively(full)));
    else out.push(full);
  }
  return out;
}

async function brotliSizes(distDir) {
  const sizes = new Map();
  for (const file of await listFilesRecursively(distDir)) {
    const relative = path.relative(distDir, file).replaceAll(path.sep, '/');
    if (relative.startsWith('.vite/')) continue;
    sizes.set(relative, brotliSize(await readFile(file)));
  }
  return sizes;
}

async function measureBudgets(metas) {
  const [sizes, manifestText] = await Promise.all([
    brotliSizes(PORTAL_DIST),
    readFile(path.join(PORTAL_DIST, '.vite/manifest.json'), 'utf8'),
  ]);
  const manifest = JSON.parse(manifestText);
  const engineFiles = new Set(findNamedChunkFiles(manifest, 'engine'));
  const sumBrotli = (files) => files.reduce((total, file) => total + (sizes.get(file) ?? 0), 0);

  // First screen: the HTML shell + everything the entry chunk pulls in, with
  // the shared engine block excluded (it is its own budget).
  const firstScreenFiles = [
    'index.html',
    ...collectManifestFiles(manifest, 'index.html').filter((file) => !engineFiles.has(file)),
  ];
  const firstScreen = firstScreenFiles.map((file) => ({ name: file, bytes: sizes.get(file) ?? 0 }));

  const engineBlock = [...engineFiles].map((file) => ({ name: file, bytes: sizes.get(file) ?? 0 }));

  // Flagship first load: game chunk graph + engine block + that game's media.
  const media = mediaFilesByGame(manifest, metas);
  const flagship = [];
  for (const { slug } of metas.filter(({ meta }) => meta.status === 'flagship')) {
    const files = new Set([
      ...collectManifestFiles(manifest, `games/${slug}/game.ts`),
      ...engineFiles,
      ...(media.get(slug) ?? []),
    ]);
    flagship.push({ name: `${slug} (first load)`, bytes: sumBrotli([...files]) });
  }

  return evaluateBudgets({ firstScreen, engineBlock, flagship });
}

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

await buildLegacy();
await buildPortal();

log(`writing catalog → ${path.relative(REPO_ROOT, CATALOG_PATH)}`);
const catalogJson = await generateCatalog();
const catalog = JSON.parse(catalogJson);

log(`prerendering ${catalog.games.length} game page(s)`);
const result = await prerender({ distDir: DIST_DIR, siteUrl: SITE_URL, base: PORTAL_BASE });
log(`prerender wrote ${result.written.length} page(s)`);

await writeSiteFiles(catalog.games.map((game) => game.id));

const budgets = await measureBudgets(await loadGameMetas(path.join(REPO_ROOT, 'games')));
console.log(formatBudgetReport(budgets));
if (!budgets.ok) {
  console.error('[build] hard size budgets exceeded');
  process.exitCode = 1;
} else {
  log('done');
}
