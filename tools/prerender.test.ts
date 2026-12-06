import { describe, expect, it } from 'vitest';
import {
  absoluteUrl,
  assetUrl,
  escapeHtml,
  injectPage,
  jsonLdGame,
  jsonLdItemList,
  renderGameBody,
  renderHomeBody,
} from './prerender.mjs';

const TEMPLATE =
  '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>Old title</title><meta name="description" content="old desc" /></head><body><div id="root"></div><script type="module" src="/x.js"></script></body></html>';

const game = {
  id: 'demo-golf',
  title: 'Demo Golf <Pro>',
  tagline: 'Sink putts "under pressure"',
  description: 'A demo game about putting.',
  howToPlay: ['Aim & drag', 'Release'],
  controls: [{ device: 'mouse', label: 'Drag to aim' }],
  tips: ['Read the slope'],
  modes: [{ id: 'daily', name: 'Daily', seeded: true, leaderboard: true }],
  category: 'physics',
  media: { poster: 'poster.jpg' },
};

describe('escapeHtml / url helpers', () => {
  it('escapes HTML-sensitive characters', () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  });

  it('builds absolute page URLs with base and trailing slash', () => {
    expect(absoluteUrl('https://madeplay.fun', '/next/', '')).toBe('https://madeplay.fun/next/');
    expect(absoluteUrl('https://madeplay.fun/', '/next/', 'game/demo-golf')).toBe(
      'https://madeplay.fun/next/game/demo-golf/'
    );
    expect(absoluteUrl('https://madeplay.fun', '/', 'games')).toBe('https://madeplay.fun/games/');
  });

  it('builds absolute asset URLs', () => {
    expect(assetUrl('https://madeplay.fun', '/next/', 'assets/poster-1.jpg')).toBe(
      'https://madeplay.fun/next/assets/poster-1.jpg'
    );
  });
});

describe('JSON-LD builders', () => {
  it('emits VideoGame, WebApplication and BreadcrumbList in one graph', () => {
    const graph = jsonLdGame(
      'https://madeplay.fun',
      '/next/',
      game,
      'https://madeplay.fun/next/assets/p.jpg'
    );
    const nodes = graph['@graph'] as Array<{ '@type': string; image?: string; gamePlatform?: string }>;
    expect(nodes.map((node) => node['@type'])).toEqual(['VideoGame', 'WebApplication', 'BreadcrumbList']);
    expect(nodes[0]?.image).toBe('https://madeplay.fun/next/assets/p.jpg');
    expect(nodes[0]?.gamePlatform).toBe('Web browser');
  });

  it('lists games as an ItemList', () => {
    const list = jsonLdItemList('https://madeplay.fun', '/next/', [game], 'All games');
    expect(list.itemListElement[0]?.url).toBe('https://madeplay.fun/next/game/demo-golf/');
    expect(list.numberOfItems).toBe(1);
  });
});

describe('injectPage', () => {
  it('replaces title, description, injects head and body content', () => {
    const html = injectPage(TEMPLATE, {
      title: 'New <title>',
      description: 'New "desc"',
      canonical: 'https://madeplay.fun/next/game/demo-golf/',
      head: '<meta property="og:image" content="/next/assets/p.jpg" />',
      body: '<h1>Hello</h1>',
    });
    expect(html).toContain('<title>New &lt;title&gt;</title>');
    expect(html).toContain('content="New &quot;desc&quot;"');
    expect(html).toContain('<link rel="canonical" href="https://madeplay.fun/next/game/demo-golf/" />');
    expect(html).toContain('<meta property="og:image" content="/next/assets/p.jpg" /></head>');
    expect(html).toContain('<div id="root"><h1>Hello</h1></div>');
    // The template's own script tag survives.
    expect(html).toContain('<script type="module" src="/x.js"></script>');
  });
});

describe('static bodies', () => {
  it('renders real content sections for a game page', () => {
    const body = renderGameBody(game, '/next/');
    expect(body).toContain('<h1>Demo Golf &lt;Pro&gt;</h1>');
    expect(body).toContain('Sink putts &quot;under pressure&quot;');
    expect(body).toContain('<h2 id="how-heading">How to play</h2>');
    expect(body).toContain('<li>Aim &amp; drag</li>');
    expect(body).toContain('<li><strong>mouse</strong>: Drag to aim</li>');
    expect(body).toContain('<li>Read the slope</li>');
    expect(body).toContain('href="/next/games"');
  });

  it('renders a list of games on the home page', () => {
    const body = renderHomeBody([game], '/next/');
    expect(body).toContain('<h1>Polyforge Arcade</h1>');
    expect(body).toContain('Demo Golf');
    expect(body).toContain('href="/next/game/demo-golf"');
  });

  it('renders an empty-catalog placeholder', () => {
    expect(renderHomeBody([], '/next/')).toContain('catalog is being rebuilt');
  });
});
