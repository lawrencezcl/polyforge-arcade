/**
 * Static page builders for the legacy arcade.
 *
 * `pnpm build` prerenders four kinds of page from the legacy Vite output:
 *
 *   /                    lobby   (HTML + app takeover)
 *   /games               lobby   (HTML + app takeover)
 *   /games/<slug>        landing (HTML only — no JS at all)
 *   /play/<slug>         shell   (empty root + app)
 *   /404.html            not found
 *
 * Everything here is pure string building so it can be unit tested and so the
 * build stays a plain Node script. Copy is derived from the catalog fields that
 * actually exist (description, controlsHint, difficulty, input modes) — no
 * invented mechanics.
 */
import { escapeHtml } from './prerender.mjs';

const SITE_NAME = 'Polyforge Arcade';
const SITE_HOST = 'madeplay.fun';

export { escapeHtml };

export const CATEGORY_BLURB = {
  physics:
    'Physics games hand you a set of forces and a sandbox, then get out of the way. Everything visible is simulated — springs, fans, charges, collisions — so the fun is in the first ten seconds of experimentation rather than in a tutorial.',
  action:
    'Action games here are about speed and nerve: a run lasts under a couple of minutes, the controls are three keys or fewer, and the challenge is holding a fast line while the pace keeps climbing.',
  puzzle:
    'Puzzle games ask you to rotate, snap and reorder things until the geometry resolves. There is no timer unless you create one; the obstacle is your own model of how the pieces fit together.',
  builder:
    'Builder games give you parts and a slot grid, then judge the result by whether it survives. You assemble first, test second, and iterate as many times as you like.',
  strategy:
    'Strategy games compress a management loop into a few minutes: assign units, watch the consequences, adjust. The systems are small but the trade-offs are real, which is why they replay well.',
  creative:
    'Creative games are about output rather than score — cooking, brewing, painting, arranging. They run at a slower pace and reward curiosity over reflexes.',
};

/** "Click Floor Place · 1-4 Tool · Space Launch" → [{ key, action }] */
export function controlPairs(controlsHint) {
  const LEADING_KEY =
    /^(?:Left Click|Right Click|Middle Click|Double Click|Click|Drag|Swipe|Scroll|Mouse|Touch|Tap|Hold|WASD|Arrow Keys|Arrow|Space|Enter|Escape|Esc|Shift|Tab|Ctrl|Alt|[0-9]-[0-9]|[A-Z](?:\/[A-Z])?|[0-9])\b/i;
  return String(controlsHint)
    .split('·')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => {
      const match = LEADING_KEY.exec(segment);
      if (!match) return { key: '—', action: segment };
      let key = match[0].trim();
      let action = segment.slice(key.length).trim() || segment;
      // "W/Space Jump" — the boundary rule stops at the "W", so the remainder
      // starts with "/Space". Fold that alternative back into the key so the
      // table reads "W/Space → Jump" instead of "W → /Space Jump".
      if (key.length === 1 && action.startsWith('/')) {
        const [alt, ...rest] = action.slice(1).split(/\s+/);
        if (alt) {
          key = `${key}/${alt}`;
          action = rest.join(' ') || segment;
        }
      }
      return { key, action };
    });
}

export function categoryLabel(categories, id) {
  const found = categories.find((category) => category.id === id);
  return found ? found.label : id;
}

/** Same-category neighbours first, then nearest index — always 3, never the game itself. */
export function relatedGames(games, game, count = 3) {
  const sameCategory = games.filter((g) => g.id !== game.id && g.category === game.category);
  const others = games
    .filter((g) => g.id !== game.id && g.category !== game.category)
    .sort((a, b) => Math.abs(a.index - game.index) - Math.abs(b.index - game.index));
  return [...sameCategory, ...others].slice(0, count);
}

export function inputSummary(game) {
  return game.hasDirectionalPad
    ? 'a mouse and keyboard, or the on-screen touch pad on a phone'
    : 'a mouse and a keyboard';
}

// ---------------------------------------------------------------------------
// Styling (static pages carry their own CSS — Tailwind's JIT never saw this HTML)
// ---------------------------------------------------------------------------

export function staticCss() {
  return `
:root{--bg:#0b0f17;--panel:#111827;--line:#1e293b;--fg:#f1f5f9;--mute:#94a3b8;--accent:#38bdf8;color-scheme:dark}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}
a{color:#7dd3fc;text-decoration:none}
a:hover{text-decoration:underline}
.wrap{max-width:880px;margin:0 auto;padding:0 22px}
.bar{position:sticky;top:0;z-index:50;border-bottom:1px solid var(--line);background:#0b0f17}
.bar .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:58px;flex-wrap:wrap}
.brand{font-weight:800;letter-spacing:-.02em;color:#fff;font-size:15px}
.bar nav{display:flex;gap:18px}
.bar nav a{font-size:14px;color:var(--mute)}
main{padding:26px 0 10px}
h1{font-size:clamp(30px,5.5vw,44px);line-height:1.08;letter-spacing:-.022em;margin:8px 0 14px}
h2{font-size:20px;line-height:1.3;margin:38px 0 10px;letter-spacing:-.012em}
h3{font-size:15px;margin:0 0 3px;line-height:1.35}
p{margin:0 0 14px;color:#cbd5e1}
.lede{font-size:18px;color:#dbeafe;max-width:60ch}
.meta{font-size:13px;color:var(--mute);font-variant-numeric:tabular-nums;margin:0 0 20px}
.crumb{font-size:13px;color:var(--mute);margin:0 0 6px}
.crumb a{color:var(--mute)}
.cta{display:inline-block;padding:14px 24px;border-radius:10px;font-weight:800;font-size:16px;color:#0b0f17;background:var(--accent);margin:6px 0 12px;box-shadow:0 8px 24px -12px rgba(56,189,248,.9)}
.cta:hover{filter:brightness(1.08);text-decoration:none}
.cta.secondary{background:var(--panel);color:var(--fg);border:1px solid var(--line);box-shadow:none;font-weight:600;font-size:14px;padding:11px 18px}
.hint{font-size:13px;color:var(--mute);margin:0 0 4px}
section{scroll-margin-top:70px}
ol,ul{padding-left:22px;margin:0 0 14px;color:#cbd5e1}
li{margin:7px 0}
table{width:100%;border-collapse:collapse;font-size:14px;margin:6px 0 6px}
th,td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--mute);font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.08em}
kbd{font:600 12px/1 ui-monospace,SFMono-Regular,Menlo,monospace;background:#1e293b;border:1px solid #334155;border-radius:4px;padding:3px 6px;color:#e2e8f0;white-space:nowrap}
.cards{list-style:none;padding:0;margin:12px 0 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(232px,1fr));gap:10px}
.cards a{display:block;padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:#fff;height:100%}
.cards a:hover{border-color:#475569;text-decoration:none}
.cards small{display:block;color:var(--mute);font-size:12px;margin-top:3px}
details{border:1px solid var(--line);border-radius:10px;padding:12px 15px;background:var(--panel);margin:8px 0}
summary{cursor:pointer;font-weight:600;font-size:15px}
details p{margin:9px 0 0;font-size:14.5px;color:#cbd5e1}
pre{background:#0f172a;border:1px solid var(--line);border-radius:10px;padding:13px;overflow:auto;font-size:13px;margin:6px 0 0}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
footer{border-top:1px solid var(--line);margin-top:44px;padding:22px 0 44px;color:var(--mute);font-size:13px}
footer .cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(158px,1fr));gap:5px 16px;margin:12px 0 0}
footer a{color:#94a3b8;font-size:13px}
.small{font-size:13px;color:var(--mute)}
.stack{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
`;
}

// ---------------------------------------------------------------------------
// Shared chrome
// ---------------------------------------------------------------------------

function bar(dailySlug) {
  return `<header class="bar"><div class="wrap">
<a class="brand" href="/">${SITE_NAME}</a>
<nav aria-label="Main"><a href="/games">All 60 games</a><a href="/play/${escapeHtml(dailySlug)}">Today's pick</a></nav>
</div></header>`;
}

function footer(games) {
  const cols = games.map((g) => `<a href="/games/${escapeHtml(g.id)}">${escapeHtml(g.title)}</a>`).join('');
  return `<footer><div class="wrap">
<p class="small">${SITE_NAME} — 60 free 3D browser games. No download, no account, no install. Built with Three.js and WebGL.</p>
<nav class="cols" aria-label="All games">${cols}</nav>
</div></footer>`;
}

export function pageShell({ title, body, extraHead = '', bodyClass = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>${staticCss()}</style>
${extraHead}
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ''}>
${body}
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Lobby (/, /games) — static content, then the app takes over
// ---------------------------------------------------------------------------

export function lobbyBody({ games, categories, dailySlug, heading, lede }) {
  const cards = games
    .map(
      (game) => `<li><a href="/games/${escapeHtml(game.id)}"><h3>${escapeHtml(game.title)}</h3>
<small>${escapeHtml(game.genre)} · ${escapeHtml(game.difficulty)} · ${escapeHtml(categoryLabel(categories, game.category))}</small></a></li>`
    )
    .join('');

  return `${bar(dailySlug)}
<main class="wrap">
<h1>${escapeHtml(heading)}</h1>
<p class="lede">${escapeHtml(lede)}</p>
<p class="meta">${games.length} games · updated ${new Date().toISOString().slice(0, 10)} · runs in the browser, nothing to install</p>
<p class="stack"><a class="cta" href="/play/${escapeHtml(dailySlug)}">▶ Play today's pick</a><a class="cta secondary" href="/games">Browse all ${games.length} games</a></p>
<section aria-labelledby="catalog-heading">
<h2 id="catalog-heading">Every game in the arcade</h2>
<ul class="cards">${cards}</ul>
</section>
</main>
${footer(games)}`;
}

// ---------------------------------------------------------------------------
// Landing page (/games/<slug>) — the page search engines and shares land on
// ---------------------------------------------------------------------------

export function landingFaq(game) {
  const phone = game.hasDirectionalPad
    ? `Yes. ${game.title} ships on-screen touch controls, so it plays on a current phone or tablet. A larger screen still helps with fine aiming.`
    : `${game.title} is built around mouse and keyboard, so it is playable on a phone but a laptop or desktop is the better fit.`;

  return [
    {
      q: `Is ${game.title} free to play?`,
      a: `Yes. ${game.title} is free and runs entirely in your browser at ${SITE_HOST} — no account, no download, no install.`,
    },
    {
      q: `Do I need to install ${game.title} or download anything?`,
      a: `Nothing to install. ${game.title} is loaded as a web page and needs a browser with WebGL, which every current desktop and mobile browser ships with.`,
    },
    {
      q: `Can I play ${game.title} on a phone?`,
      a: phone,
    },
    {
      q: `Does ${game.title} save my best score?`,
      a: `Your best score is stored locally in this browser rather than on a server, so it survives a reload but not clearing site data or switching devices.`,
    },
    {
      q: `How long does a run of ${game.title} take?`,
      a: `Runs are short by design. This arcade is built for a few minutes at a time rather than long sessions, which is what makes a "one more try" loop possible.`,
    },
  ];
}

export function landingTips(game) {
  const tips = [];
  if (game.difficulty === 'Easy') {
    tips.push(
      'Nothing is on a clock here. Take one slow lap of the play space before you start chasing a score.'
    );
  } else if (game.difficulty === 'Medium') {
    tips.push(
      'Do one exploratory run before you compete with yourself — the scoring rules are quicker to see than to read.'
    );
  } else {
    tips.push(
      'Ignore the score for the first two attempts. Clean execution beats a fast, broken one at this difficulty.'
    );
  }
  tips.push(
    game.hasDirectionalPad
      ? 'On a phone the on-screen pad is fine for movement; switch to keyboard and mouse when you want precision.'
      : 'Movement and placement both run through mouse and keyboard, so a stable surface beats a laptop on your knees.'
  );
  tips.push(
    'If the frame rate drops, lower the graphics quality from the header. It trades detail for a steadier run.'
  );
  return tips;
}

export function landingBody({ game, games, categories, dailySlug, related }) {
  const label = categoryLabel(categories, game.category);
  const pairs = controlPairs(game.controlsHint);
  const controlRows = pairs
    .map((pair) => `<tr><td><kbd>${escapeHtml(pair.key)}</kbd></td><td>${escapeHtml(pair.action)}</td></tr>`)
    .join('');
  const seq = pairs
    .slice(0, 4)
    .map((pair) => `${pair.key} → ${pair.action}`)
    .join(' · ');
  const tips = landingTips(game)
    .map((tip) => `<li>${escapeHtml(tip)}</li>`)
    .join('');
  const faq = landingFaq(game)
    .map((item) => `<details><summary>${escapeHtml(item.q)}</summary><p>${escapeHtml(item.a)}</p></details>`)
    .join('');
  const relatedCards = related
    .map(
      (other) =>
        `<li><a href="/games/${escapeHtml(other.id)}"><h3>${escapeHtml(other.title)}</h3><small>${escapeHtml(other.genre)} · ${escapeHtml(other.difficulty)}</small></a></li>`
    )
    .join('');

  const body = `${bar(dailySlug)}
<main class="wrap">
<p class="crumb"><a href="/">Home</a> › <a href="/games">Games</a> › ${escapeHtml(label)}</p>
<h1>${escapeHtml(game.title)}</h1>
<p class="lede">${escapeHtml(game.description)}</p>
<p class="meta">#${String(game.index).padStart(2, '0')} of ${games.length} · ${escapeHtml(game.genre)} · ${escapeHtml(label)} · ${escapeHtml(game.difficulty)}</p>
<p class="stack"><a class="cta" href="/play/${escapeHtml(game.id)}" style="background:${escapeHtml(game.accentHex)}">▶ Play ${escapeHtml(game.title)} — free, no download</a></p>
<p class="hint">${escapeHtml(game.controlsHint)}</p>

<section aria-labelledby="about-heading">
<h2 id="about-heading">About ${escapeHtml(game.title)}</h2>
<p>${escapeHtml(CATEGORY_BLURB[game.category] ?? '')}</p>
<p>${escapeHtml(game.title)} is entry ${game.index} of 60 in ${SITE_NAME}, rated ${escapeHtml(game.difficulty)} and played with ${escapeHtml(inputSummary(game))}. Its genre is ${escapeHtml(game.genre)}, which puts it in the ${escapeHtml(label)} shelf of the arcade — the row to start from if you want more of the same feel.</p>
</section>

<section aria-labelledby="how-heading">
<h2 id="how-heading">How to play ${escapeHtml(game.title)}</h2>
<ol>
<li>Open the game. It runs on this page — no download, no install, no sign-in.</li>
<li>Learn the four core inputs: ${escapeHtml(seq || game.controlsHint)}.</li>
<li>Play one run to see how the HUD scores you, then restart and beat it. Your best is kept in this browser.</li>
</ol>
</section>

<section aria-labelledby="controls-heading">
<h2 id="controls-heading">Controls</h2>
<table><thead><tr><th style="width:34%">Input</th><th>Action</th></tr></thead><tbody>${controlRows}</tbody></table>
<p class="small">Controls are read from the game itself, so this table matches what the build ships.</p>
</section>

<section aria-labelledby="tips-heading">
<h2 id="tips-heading">Tips</h2>
<ul>${tips}</ul>
</section>

<section aria-labelledby="related-heading">
<h2 id="related-heading">More ${escapeHtml(label)} games</h2>
<ul class="cards">${relatedCards}</ul>
</section>

<section aria-labelledby="faq-heading">
<h2 id="faq-heading">${escapeHtml(game.title)} — questions</h2>
${faq}
</section>

<section aria-labelledby="link-heading">
<h2 id="link-heading">Share ${escapeHtml(game.title)}</h2>
<p>Send this link to a friend — it opens the game full-screen, with no lobby in the way:</p>
<pre><code>${escapeHtml(`https://${SITE_HOST}/play/${game.id}`)}</code></pre>
</section>

<p class="stack" style="margin-top:28px"><a class="cta" href="/play/${escapeHtml(game.id)}" style="background:${escapeHtml(game.accentHex)}">▶ Play ${escapeHtml(game.title)}</a><a class="cta secondary" href="/games">All ${games.length} games</a></p>
</main>
${footer(games)}`;
  return body;
}

// ---------------------------------------------------------------------------
// Structured data
// ---------------------------------------------------------------------------

export function ldJson(data) {
  return `<script type="application/ld+json">${JSON.stringify(data).replaceAll('</', '<\\/')}</script>`;
}

export function landingJsonLd({ game, origin, categories, related, imageUrl }) {
  const url = `${origin}/games/${game.id}`;
  const faq = landingFaq(game);
  return [
    {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'VideoGame',
          name: game.title,
          description: game.description,
          url,
          image: imageUrl,
          genre: game.genre,
          gamePlatform: ['Web browser'],
          applicationCategory: 'Game',
          operatingSystem: 'Any',
          playMode: 'SinglePlayer',
          ...(related.length
            ? { isSimilarTo: related.map((r) => ({ '@type': 'VideoGame', name: r.title })) }
            : {}),
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          publisher: { '@type': 'Organization', name: SITE_NAME, url: origin },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: 'Games', item: `${origin}/games` },
            {
              '@type': 'ListItem',
              position: 3,
              name: categoryLabel(categories, game.category),
              item: `${origin}/games`,
            },
            { '@type': 'ListItem', position: 4, name: game.title, item: url },
          ],
        },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faq.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    },
  ]
    .map(ldJson)
    .join('\n');
}

export function lobbyJsonLd({ games, origin, heading }) {
  return [
    ldJson({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE_NAME,
      url: `${origin}/`,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${origin}/games?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    }),
    ldJson({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: heading,
      numberOfItems: games.length,
      itemListElement: games.map((game, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: game.title,
        url: `${origin}/games/${game.id}`,
      })),
    }),
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Open Graph images (rasterised by sharp at build time)
// ---------------------------------------------------------------------------

function wrapTitle(title, maxChars, maxLines) {
  const words = title.split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1]}…`;
    return kept;
  }
  return lines;
}

const OG_FONT = 'Helvetica Neue, Helvetica, Arial, sans-serif';

export function ogSvg({ title, kicker, meta, footer, accent }) {
  const size = title.length <= 18 ? 98 : title.length <= 30 ? 76 : 62;
  const lines = wrapTitle(title, Math.floor(1000 / (size * 0.56)), 3);
  const startY = 300 - (lines.length - 1) * (size * 0.58);
  const titleLines = lines
    .map(
      (line, index) =>
        `<text x="80" y="${Math.round(startY + index * size * 1.12)}" font-family="${OG_FONT}" font-size="${size}" font-weight="800" fill="#F1F5F9" letter-spacing="-2">${escapeHtml(line)}</text>`
    )
    .join('');
  const metaY = Math.round(startY + (lines.length - 1) * size * 1.12 + 74);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs>
<radialGradient id="glow" cx="88%" cy="6%" r="72%">
<stop offset="0%" stop-color="${escapeHtml(accent)}" stop-opacity="0.42"/>
<stop offset="60%" stop-color="${escapeHtml(accent)}" stop-opacity="0.06"/>
<stop offset="100%" stop-color="#0B0F17" stop-opacity="0"/>
</radialGradient>
</defs>
<rect width="1200" height="630" fill="#0B0F17"/>
<rect width="1200" height="630" fill="url(#glow)"/>
<rect x="0" y="0" width="1200" height="6" fill="${escapeHtml(accent)}"/>
<g transform="translate(80,64)">
<polygon points="18,2 33,10.5 33,25.5 18,34 3,25.5 3,10.5" fill="none" stroke="${escapeHtml(accent)}" stroke-width="2.4"/>
<polygon points="18,9 27,14 18,19 9,14" fill="${escapeHtml(accent)}" fill-opacity="0.9"/>
<text x="48" y="24" font-family="${OG_FONT}" font-size="20" font-weight="700" fill="#CBD5E1" letter-spacing="3">POLYFORGE ARCADE</text>
</g>
<text x="80" y="164" font-family="${OG_FONT}" font-size="22" font-weight="700" fill="${escapeHtml(accent)}" letter-spacing="4">${escapeHtml(kicker)}</text>
${titleLines}
<text x="80" y="${metaY}" font-family="${OG_FONT}" font-size="32" fill="#94A3B8">${escapeHtml(meta)}</text>
<text x="80" y="566" font-family="${OG_FONT}" font-size="24" font-weight="600" fill="#64748B">${escapeHtml(footer)}</text>
<text x="1120" y="566" text-anchor="end" font-family="${OG_FONT}" font-size="24" font-weight="700" fill="${escapeHtml(accent)}">madeplay.fun</text>
</svg>`;
}

export function ogSvgForGame(game, categories, total) {
  return ogSvg({
    title: game.title,
    kicker: `#${String(game.index).padStart(2, '0')} / ${total} · ${categoryLabel(categories, game.category).toUpperCase()}`,
    meta: `${game.genre} · ${game.difficulty} · free in your browser`,
    footer: `Play free — no download, no install`,
    accent: game.accentHex,
  });
}

export function ogSvgForSite() {
  return ogSvg({
    title: 'Polyforge Arcade',
    kicker: '60 FREE 3D BROWSER GAMES',
    meta: 'Physics · Racing · Puzzles · Dispatch · Builders',
    footer: 'Runs instantly in the browser. Nothing to install.',
    accent: '#38BDF8',
  });
}

// ---------------------------------------------------------------------------
// 404
// ---------------------------------------------------------------------------

export function notFoundBody({ games, dailySlug }) {
  const picks = games.slice(0, 12);
  const cards = picks
    .map(
      (game) =>
        `<li><a href="/games/${escapeHtml(game.id)}"><h3>${escapeHtml(game.title)}</h3><small>${escapeHtml(game.genre)}</small></a></li>`
    )
    .join('');
  return `${bar(dailySlug)}
<main class="wrap">
<h1>That page does not exist</h1>
<p class="lede">The link is wrong, or the game moved. Every game in the arcade has its own page — try the catalog.</p>
<p class="stack"><a class="cta" href="/games">Browse all 60 games</a><a class="cta secondary" href="/">Home</a></p>
<section aria-labelledby="picks-heading">
<h2 id="picks-heading">Start with one of these</h2>
<ul class="cards">${cards}</ul>
</section>
</main>
${footer(games)}`;
}
