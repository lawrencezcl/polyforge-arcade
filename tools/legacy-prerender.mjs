/**
 * Prerenders the legacy arcade into real, crawlable pages.
 *
 * Before this step the site was a single 1.6 KB HTML shell: every path answered
 * 200 with the same bytes, the catalog lived only inside the JS bundle, and the
 * page contained zero <a> elements. This step turns the built Vite output into:
 *
 *   dist/index.html               lobby       (HTML, then app takeover)
 *   dist/games/index.html         lobby       (HTML, then app takeover)
 *   dist/games/<slug>/index.html  landing     (HTML only — no JS shipped)
 *   dist/play/<slug>/index.html   play shell  (empty root + app)
 *   dist/404.html                 not found   (real 404 status via the platform)
 *   dist/og/<slug>.png            1200×630 social cards
 *
 * Landing pages deliberately ship **no JavaScript**: the copy is the page, the
 * Play button is a plain link, and the only network request is the HTML itself.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  escapeHtml,
  lobbyBody,
  lobbyJsonLd,
  landingBody,
  landingJsonLd,
  notFoundBody,
  ogSvgForGame,
  ogSvgForSite,
  pageShell,
  relatedGames,
  categoryLabel,
} from './legacy-pages.mjs';

const SITE_NAME = 'Polyforge Arcade';

/** Hand-written street CSS for the pre-takeover lobby, scoped to `.mp-static`. */
const LOBBY_CSS = `
.mp-static{position:fixed;inset:0;overflow-y:auto;-webkit-overflow-scrolling:touch;background:#0b0f17;color:#f1f5f9}
.mp-static *{box-sizing:border-box}
.mp-static a{color:#7dd3fc;text-decoration:none}
.mp-static a:hover{text-decoration:underline}
.mp-static .wrap{max-width:1180px;margin:0 auto;padding:0 22px}
.mp-static .bar{position:sticky;top:0;z-index:50;border-bottom:1px solid #1e293b;background:#0b0f17}
.mp-static .bar .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:58px;flex-wrap:wrap}
.mp-static .brand{font-weight:800;color:#fff;font-size:15px}
.mp-static .bar nav{display:flex;gap:18px}
.mp-static .bar nav a{font-size:14px;color:#94a3b8}
.mp-static h1{font-size:clamp(30px,4.6vw,46px);line-height:1.08;letter-spacing:-.022em;margin:30px 0 14px;max-width:22ch}
.mp-static h2{font-size:20px;margin:34px 0 12px}
.mp-static h3{font-size:15px;margin:0 0 3px;line-height:1.35;color:#fff}
.mp-static p{margin:0 0 14px;color:#cbd5e1}
.mp-static .lede{font-size:18px;color:#dbeafe;max-width:60ch}
.mp-static .meta{font-size:13px;color:#94a3b8;margin:0 0 18px}
.mp-static .cta{display:inline-block;padding:13px 22px;border-radius:10px;font-weight:800;color:#0b0f17;background:#38bdf8;margin:4px 0 10px}
.mp-static .cta.secondary{background:#111827;color:#f1f5f9;border:1px solid #1e293b;font-weight:600;font-size:14px;padding:11px 18px}
.mp-static .stack{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.mp-static .cards{list-style:none;padding:0;margin:12px 0 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(232px,1fr));gap:10px}
.mp-static .cards a{display:block;padding:12px 14px;border:1px solid #1e293b;border-radius:10px;background:#111827;height:100%}
.mp-static .cards a:hover{border-color:#475569}
.mp-static .cards small{display:block;color:#94a3b8;font-size:12px;margin-top:3px}
.mp-static footer{border-top:1px solid #1e293b;margin-top:44px;padding:22px 0 44px;color:#94a3b8;font-size:13px}
.mp-static footer .cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(158px,1fr));gap:5px 16px;margin:12px 0 0}
.mp-static footer a{color:#94a3b8;font-size:13px}
.mp-static .small{font-size:13px;color:#94a3b8}
`;

/** Remove the template's social tags so each page injects its own set. */
function stripSocialMeta(html) {
  return html
    .replace(/<meta\s+property="og:[^"]*"[\s\S]*?\/>/g, '')
    .replace(/<meta\s+name="twitter:[^"]*"[\s\S]*?\/>/g, '');
}

function socialTags({ title, description, canonical, imageUrl, imageAlt }) {
  const tags = [
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
  ];
  if (imageUrl) {
    tags.push(
      `<meta property="og:image" content="${escapeHtml(imageUrl)}" />`,
      `<meta property="og:image:width" content="1200" />`,
      `<meta property="og:image:height" content="630" />`,
      `<meta property="og:image:alt" content="${escapeHtml(imageAlt ?? title)}" />`,
      `<meta name="twitter:image" content="${escapeHtml(imageUrl)}" />`
    );
  }
  return tags.join('\n');
}

/** App-backed page: keep the bundle, swap the head, fill (or empty) the root. */
function fillAppShell(
  template,
  { title, description, canonical, imageUrl, imageAlt, head = '', body = '', noscript = '' }
) {
  let html = stripSocialMeta(template);
  // The legacy shell locked zoom with user-scalable=no / maximum-scale=1.
  // index.css already sets `touch-action: none`, which is what actually stops
  // gameplay pinch-zoom, so the meta can stop fighting accessibility.
  html = html.replace(
    /<meta\s+name="viewport"[^>]*\/>/,
    '<meta name="viewport" content="width=device-width, initial-scale=1" />'
  );
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"[\s\S]*?\/>/,
    `<meta name="description" content="${escapeHtml(description)}" />`
  );
  const inject = [
    socialTags({ title, description, canonical, imageUrl, imageAlt }),
    '<link rel="icon" type="image/svg+xml" href="/favicon.svg" />',
    head,
  ]
    .filter(Boolean)
    .join('\n');
  html = html.replace('</head>', `${inject}\n</head>`);
  if (noscript) {
    html = html.replace('<script type="module"', `${noscript}\n    <script type="module"`);
  }
  if (body) {
    html = html.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
  }
  return html;
}

function playShell(template, { game, canonical, imageUrl }) {
  const title = `${game.title} — play free in your browser`;
  const noscript = `<noscript><p style="padding:24px;font:16px/1.6 system-ui,sans-serif;color:#f1f5f9;background:#0b0f17">${escapeHtml(game.title)} needs JavaScript and WebGL. <a style="color:#7dd3fc" href="/games/${escapeHtml(game.id)}">Read about the game instead</a>.</p></noscript>`;
  return fillAppShell(template, {
    title,
    description: game.description,
    canonical,
    imageUrl,
    imageAlt: `${game.title} — ${game.genre} in the browser`,
    noscript,
  });
}

/**
 * @param {object} options
 * @param {string} options.distDir   absolute path to `dist/`
 * @param {object[]} options.games   GAME_CATALOG
 * @param {Array<{id:string,label:string}>} options.categories
 * @param {string} options.origin    e.g. https://madeplay.fun
 * @param {string} options.dailySlug
 * @param {(buf: Buffer) => Promise<Buffer>} [options.optimisePng]
 */
export async function prerenderLegacy({ distDir, games, categories, origin, dailySlug, writeImages = true }) {
  const template = await readFile(path.join(distDir, 'index.html'), 'utf8');
  const written = [];

  const emit = async (relativePath, contents) => {
    const file = path.join(distDir, relativePath);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, contents, 'utf8');
    written.push(relativePath);
  };

  const ogDir = path.join(distDir, 'og');
  if (writeImages) await mkdir(ogDir, { recursive: true });

  const renderPng = async (svg, relativePath) => {
    if (!writeImages) return;
    const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true }).toBuffer();
    const file = path.join(distDir, relativePath);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, png);
  };

  // --- site-level social card -------------------------------------------------
  await renderPng(ogSvgForSite(), 'og/home.png');
  const homeImage = `${origin}/og/home.png`;

  // --- lobby: / ---------------------------------------------------------------
  const homeBody = `<div class="mp-static">${lobbyBody({
    games,
    categories,
    dailySlug,
    heading: `${games.length} free 3D browser games`,
    lede: `Physics sandboxes, racers, spatial puzzles, dispatch sims and builders — all ${games.length} run instantly in the browser with nothing to download. Pick a game, play a run, keep the best score in your own browser.`,
  })}</div>`;

  await emit(
    'index.html',
    fillAppShell(template, {
      title: `${SITE_NAME} — ${games.length} free 3D browser games`,
      description: `Play ${games.length} free Three.js 3D games in your browser: physics sandboxes, arcade racers, spatial puzzles, dispatch sims and builders. No download, no account.`,
      canonical: `${origin}/`,
      imageUrl: homeImage,
      imageAlt: `${SITE_NAME} — ${games.length} free 3D browser games`,
      head: `<style>${LOBBY_CSS}</style>\n${lobbyJsonLd({ games, origin, heading: 'All games' })}`,
      body: homeBody,
    })
  );

  // --- lobby: /games ---------------------------------------------------------
  const catalogBody = `<div class="mp-static">${lobbyBody({
    games,
    categories,
    dailySlug,
    heading: `All ${games.length} games in the arcade`,
    lede: 'The complete catalog, one page each. Every game below opens full-screen with a single click and keeps your best score locally.',
  })}</div>`;

  await emit(
    'games/index.html',
    fillAppShell(template, {
      title: `All ${games.length} games — ${SITE_NAME}`,
      description: `Browse all ${games.length} free 3D browser games by genre and difficulty: physics, racing, puzzle, builder, strategy and creative. Each has its own page.`,
      canonical: `${origin}/games`,
      imageUrl: homeImage,
      head: `<style>${LOBBY_CSS}</style>\n${lobbyJsonLd({ games, origin, heading: `All ${games.length} games` })}`,
      body: catalogBody,
    })
  );

  // --- landing page per game ------------------------------------------------
  for (const game of games) {
    const related = relatedGames(games, game);
    const imageUrl = `${origin}/og/${game.id}.png`;
    const label = categoryLabel(categories, game.category);
    const title = `${game.title} — free 3D ${label} game`;

    await renderPng(ogSvgForGame(game, categories, games.length), `og/${game.id}.png`);

    const head = [
      socialTags({
        title,
        description: game.description,
        canonical: `${origin}/games/${game.id}`,
        imageUrl,
        imageAlt: `${game.title} — ${game.genre}`,
      }),
      '<link rel="icon" type="image/svg+xml" href="/favicon.svg" />',
      landingJsonLd({ game, origin, categories, related, imageUrl }),
    ].join('\n');

    await emit(
      `games/${game.id}/index.html`,
      pageShell({
        title,
        extraHead: head,
        body: landingBody({ game, games, categories, dailySlug, related }),
      })
    );
  }

  // --- play shell per game --------------------------------------------------
  for (const game of games) {
    await emit(
      `play/${game.id}/index.html`,
      playShell(template, {
        game,
        canonical: `${origin}/games/${game.id}`,
        imageUrl: `${origin}/og/${game.id}.png`,
      })
    );
  }

  // --- 404 ------------------------------------------------------------------
  await emit(
    '404.html',
    pageShell({
      title: `Page not found — ${SITE_NAME}`,
      extraHead:
        '<link rel="icon" type="image/svg+xml" href="/favicon.svg" />\n<meta name="robots" content="noindex" />',
      body: notFoundBody({ games, dailySlug }),
    })
  );

  // --- sitemap entries ------------------------------------------------------
  const sitemapPaths = [
    { path: '/', priority: '1.0' },
    { path: '/games', priority: '0.9' },
    ...games.map((game) => ({ path: `/games/${game.id}`, priority: '0.8' })),
  ];

  return { written, sitemapPaths, ogImages: writeImages ? games.length + 1 : 0 };
}
