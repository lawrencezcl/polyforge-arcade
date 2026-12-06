/**
 * Prerender: turns the portal's built `index.html` into static, crawlable
 * pages under `dist/next/` — one per game, plus the lobby and the catalog.
 *
 * Runs in plain Node after the Vite build. Games' `meta.ts` files are read
 * with `loadGameMetas`; media URLs come from the Vite manifest so OG images
 * point at the same hashed assets the app uses.
 *
 * Takeover contract with the app: the static markup is injected into
 * `<div id="root">`, and `apps/portal/src/main.tsx` replaces that subtree
 * wholesale with `createRoot` — no hydration diff, deterministic.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadGameMetas } from './game-meta.mjs';

const SITE_NAME = 'Polyforge Arcade';
const TWITTER_CARD = 'summary_large_image';

// ---------------------------------------------------------------------------
// Pure HTML building blocks (unit tested)
// ---------------------------------------------------------------------------

export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** SITE_URL + base + route path → absolute URL with trailing slash. */
export function absoluteUrl(siteUrl, base, routePath) {
  const origin = siteUrl.replace(/\/+$/, '');
  const prefix = base === '/' ? '' : base.replace(/\/+$/, '');
  let route = routePath === '' ? '/' : routePath.startsWith('/') ? routePath : `/${routePath}`;
  if (!route.endsWith('/')) route += '/';
  return `${origin}${prefix}${route}`;
}

/** Manifest output file (e.g. 'assets/poster-x.jpg') → absolute URL. */
export function assetUrl(siteUrl, base, file) {
  const origin = siteUrl.replace(/\/+$/, '');
  const prefix = base === '/' ? '' : base.replace(/\/+$/, '');
  return `${origin}${prefix}/${file}`;
}

export function jsonLdBreadcrumb(siteUrl, base, game) {
  const home = absoluteUrl(siteUrl, base, '');
  const games = absoluteUrl(siteUrl, base, 'games');
  const page = absoluteUrl(siteUrl, base, `game/${game.id}`);
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: home },
      { '@type': 'ListItem', position: 2, name: 'Games', item: games },
      { '@type': 'ListItem', position: 3, name: game.title, item: page },
    ],
  };
}

/** VideoGame + WebApplication for one game (a single VideoGame alone never earns rich results). */
export function jsonLdGame(siteUrl, base, game, imageUrl) {
  const page = absoluteUrl(siteUrl, base, `game/${game.id}`);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'VideoGame',
        name: game.title,
        description: game.description,
        url: page,
        image: imageUrl,
        genre: game.category,
        gamePlatform: 'Web browser',
        operatingSystem: 'Any',
        applicationCategory: 'Game',
        playMode: 'SinglePlayer',
        author: { '@type': 'Organization', name: SITE_NAME },
        publisher: { '@type': 'Organization', name: SITE_NAME },
      },
      {
        '@type': 'WebApplication',
        name: game.title,
        url: page,
        applicationCategory: 'GameApplication',
        browserRequirements: 'Requires JavaScript and WebGL',
        operatingSystem: 'Any',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
      jsonLdBreadcrumb(siteUrl, base, game),
    ],
  };
}

export function jsonLdSite(siteUrl, base) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: absoluteUrl(siteUrl, base, ''),
  };
}

export function jsonLdItemList(siteUrl, base, games, listName) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: listName,
    numberOfItems: games.length,
    itemListElement: games.map((game, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: game.title,
      url: absoluteUrl(siteUrl, base, `game/${game.id}`),
    })),
  };
}

function jsonLdScript(data) {
  return `<script type="application/ld+json">${JSON.stringify(data).replaceAll('</', '<\\/')}</script>`;
}

// ---------------------------------------------------------------------------
// Static page bodies (the app replaces this subtree on mount)
// ---------------------------------------------------------------------------

/** Site-absolute href for the portal's own routes (base included, no origin). */
function localHref(base, routePath) {
  const prefix = base === '/' ? '' : base.replace(/\/+$/, '');
  return `${prefix}${routePath}`;
}

function staticChrome(base, inner) {
  return [
    '<header><nav aria-label="Main">',
    `<a href="${escapeHtml(localHref(base, '/'))}">${SITE_NAME}</a> · <a href="${escapeHtml(localHref(base, '/games'))}">Games</a>`,
    '</nav></header>',
    `<main>${inner}</main>`,
    '<footer><small>madeplay.fun — rebuild preview</small></footer>',
  ].join('');
}

function gameListItem(base, game) {
  return `<li><a href="${escapeHtml(localHref(base, `/game/${game.id}`))}">${escapeHtml(game.title)}</a> — ${escapeHtml(game.tagline)}</li>`;
}

export function renderHomeBody(games, base) {
  if (games.length === 0) {
    return staticChrome(base, '<h1>Polyforge Arcade</h1><p>The catalog is being rebuilt.</p>');
  }
  const items = games.map((game) => gameListItem(base, game)).join('');
  return staticChrome(
    base,
    `<h1>Polyforge Arcade</h1><p>Real-time 3D browser games: physics toys, racers, puzzles and daily-seed challenges.</p><ul>${items}</ul>`
  );
}

export function renderGamesBody(games, base) {
  const items = games.map((game) => gameListItem(base, game)).join('');
  return staticChrome(base, `<h1>All games</h1><ul>${items}</ul>`);
}

export function renderGameBody(game, base) {
  const controls = game.controls
    .map((control) => `<li><strong>${escapeHtml(control.device)}</strong>: ${escapeHtml(control.label)}</li>`)
    .join('');
  const steps = game.howToPlay.map((step) => `<li>${escapeHtml(step)}</li>`).join('');
  const tips = (game.tips ?? []).map((tip) => `<li>${escapeHtml(tip)}</li>`).join('');
  const modes = game.modes
    .map(
      (mode) =>
        `<li><strong>${escapeHtml(mode.name)}</strong>${mode.seeded ? ' · daily seed' : ''}${mode.leaderboard ? ' · leaderboard' : ''}</li>`
    )
    .join('');
  return staticChrome(
    base,
    [
      `<article><h1>${escapeHtml(game.title)}</h1><p>${escapeHtml(game.tagline)}</p>`,
      `<p><a href="${escapeHtml(localHref(base, '/games'))}">← All games</a></p>`,
      `<section aria-labelledby="about-heading"><h2 id="about-heading">About</h2><p>${escapeHtml(game.description)}</p></section>`,
      `<section aria-labelledby="how-heading"><h2 id="how-heading">How to play</h2><ol>${steps}</ol></section>`,
      `<section aria-labelledby="controls-heading"><h2 id="controls-heading">Controls</h2><ul>${controls}</ul></section>`,
      tips
        ? `<section aria-labelledby="tips-heading"><h2 id="tips-heading">Tips</h2><ul>${tips}</ul></section>`
        : '',
      `<section aria-labelledby="modes-heading"><h2 id="modes-heading">Modes</h2><ul>${modes}</ul></section>`,
      '</article>',
    ].join('')
  );
}

// ---------------------------------------------------------------------------
// Template injection
// ---------------------------------------------------------------------------

/**
 * @param {string} template the built index.html
 * @param {{ title: string, description: string, canonical: string, head: string, body: string }} parts
 */
export function injectPage(template, { title, description, canonical, head, body }) {
  let html = template;
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"[^>]*>/i,
    `<meta name="description" content="${escapeHtml(description)}" />`
  );
  const headTags = [
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `<meta name="twitter:card" content="${TWITTER_CARD}" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    head,
  ].join('');
  html = html.replace('</head>', `${headTags}</head>`);
  // The app's createRoot replaces this subtree; until then this IS the page.
  html = html.replace(/<div id="root"><\/div>/, `<div id="root">${body}</div>`);
  return html;
}

export function gameHeadTags({ posterUrl, imageAlt, jsonLd, manifestUrl, iconUrl }) {
  return [
    `<meta property="og:image" content="${escapeHtml(posterUrl)}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />`,
    `<link rel="manifest" href="${escapeHtml(manifestUrl)}" />`,
    `<link rel="apple-touch-icon" href="${escapeHtml(iconUrl)}" />`,
    jsonLdScript(jsonLd),
  ].join('');
}

export function listHeadTags({ siteUrl, base, games, listName, manifestUrl, iconUrl }) {
  return [
    `<link rel="manifest" href="${escapeHtml(manifestUrl)}" />`,
    `<link rel="apple-touch-icon" href="${escapeHtml(iconUrl)}" />`,
    jsonLdScript(jsonLdSite(siteUrl, base)),
    jsonLdScript(jsonLdItemList(siteUrl, base, games, listName)),
  ].join('');
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

function mediaUrlLookup(manifest, slug) {
  return (file) => {
    const key = `games/${slug}/media/${file}`;
    const entry = manifest[key];
    return entry?.file ?? null;
  };
}

/**
 * @param {{ distDir: string, siteUrl: string, base: string, gamesDir?: string }} options
 * `distDir` is the repo `dist/` (pages land in `distDir/next`).
 */
export async function prerender({ distDir, siteUrl, base, gamesDir }) {
  const nextDir = path.join(distDir, 'next');
  const template = await readFile(path.join(nextDir, 'index.html'), 'utf8');
  const manifest = JSON.parse(await readFile(path.join(nextDir, '.vite/manifest.json'), 'utf8'));
  const metas = await loadGameMetas(gamesDir ?? path.resolve(distDir, '../games'));
  const manifestUrl = assetUrl(siteUrl, base, 'manifest.webmanifest');
  const iconUrl = assetUrl(siteUrl, base, 'icons/icon-192.png');

  const written = [];

  const emit = async (routePath, html) => {
    const file = path.join(nextDir, routePath, 'index.html');
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, html, 'utf8');
    written.push(path.join('next', routePath, 'index.html'));
  };

  const listHead = { siteUrl, base, games: metas.map((m) => m.meta), manifestUrl, iconUrl };

  await emit(
    '',
    injectPage(template, {
      title: `${SITE_NAME} — real-time 3D browser games`,
      description:
        'Real-time 3D browser games: physics toys, racers, puzzles and daily-seed challenges. Nothing to install.',
      canonical: absoluteUrl(siteUrl, base, ''),
      head: listHeadTags({ ...listHead, listName: 'All games' }),
      body: renderHomeBody(
        metas.map((m) => m.meta),
        base
      ),
    })
  );

  await emit(
    'games',
    injectPage(template, {
      title: `All games — ${SITE_NAME}`,
      description: `Browse every ${SITE_NAME} game: physics, racing, puzzle, builder, strategy and creative.`,
      canonical: absoluteUrl(siteUrl, base, 'games'),
      head: listHeadTags({ ...listHead, listName: 'All games' }),
      body: renderGamesBody(
        metas.map((m) => m.meta),
        base
      ),
    })
  );

  for (const { slug, meta } of metas) {
    const lookup = mediaUrlLookup(manifest, slug);
    const posterFile = lookup(meta.media.poster);
    if (!posterFile) {
      throw new Error(`prerender: "${slug}" poster "${meta.media.poster}" is not in the build manifest`);
    }
    const posterUrl = assetUrl(siteUrl, base, posterFile);
    await emit(
      `game/${slug}`,
      injectPage(template, {
        title: `${meta.title} — ${SITE_NAME}`,
        description: meta.description,
        canonical: absoluteUrl(siteUrl, base, `game/${slug}`),
        head: gameHeadTags({
          posterUrl,
          imageAlt: `${meta.title} poster`,
          jsonLd: jsonLdGame(siteUrl, base, meta, posterUrl),
          manifestUrl,
          iconUrl,
        }),
        body: renderGameBody(meta, base),
      })
    );
  }

  return { written, games: metas.length };
}
