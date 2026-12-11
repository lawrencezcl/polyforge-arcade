import { describe, expect, it } from 'vitest';
import { loadLegacyCatalog } from './legacy-games.mjs';
import {
  categoryLabel,
  controlPairs,
  landingBody,
  landingFaq,
  lobbyBody,
  ogSvg,
  relatedGames,
} from './legacy-pages.mjs';

const { games, categories } = await loadLegacyCatalog();
const crashLab = games.find((game) => game.id === 'crash-lab')!;

describe('controlPairs', () => {
  it('splits a controls hint into input/action pairs', () => {
    expect(controlPairs('Click Floor Place · 1-4 Tool · Space Launch · R Reset')).toEqual([
      { key: 'Click', action: 'Floor Place' },
      { key: '1-4', action: 'Tool' },
      { key: 'Space', action: 'Launch' },
      { key: 'R', action: 'Reset' },
    ]);
  });

  it('folds a slash alternative into the key', () => {
    expect(controlPairs('W/Space Jump')).toEqual([{ key: 'W/Space', action: 'Jump' }]);
  });

  it('parses every shipped hint without falling back', () => {
    const unmatched = games.flatMap((game) =>
      controlPairs(game.controlsHint)
        .filter((pair) => pair.key === '—')
        .map((pair) => `${game.id}: ${pair.action}`)
    );
    expect(unmatched).toEqual([]);
  });
});

describe('catalog helpers', () => {
  it('returns three related games that are never the game itself', () => {
    for (const game of games) {
      const related = relatedGames(games, game);
      expect(related).toHaveLength(3);
      expect(related.map((entry) => entry.id)).not.toContain(game.id);
    }
  });

  it('prefers same-category neighbours', () => {
    const related = relatedGames(games, crashLab);
    expect(related[0].category).toBe(crashLab.category);
  });

  it('labels every category used by the catalog', () => {
    for (const game of games) {
      expect(categoryLabel(categories, game.category)).not.toBe(game.category);
    }
  });
});

describe('lobbyBody', () => {
  it('links every game to its own page', () => {
    const html = lobbyBody({
      games,
      categories,
      dailySlug: crashLab.id,
      heading: 'All games',
      lede: 'test',
    });
    for (const game of games) {
      expect(html).toContain(`href="/games/${game.id}"`);
    }
    // Catalog cards + the footer index both point at all 60 pages.
    const gameLinks = new Set(html.match(/href="\/games\/[a-z0-9-]+"/g));
    expect(gameLinks.size).toBe(60);
    expect(html.match(/<a /g)!.length).toBeGreaterThan(60);
  });
});

describe('landingBody', () => {
  const html = landingBody({
    game: crashLab,
    games,
    categories,
    dailySlug: games[1]!.id,
    related: relatedGames(games, crashLab),
  });

  it('carries the real description, controls and FAQ', () => {
    expect(html).toContain(crashLab.description);
    expect(html).toContain(crashLab.controlsHint);
    expect(html).toContain('/play/crash-lab');
    for (const item of landingFaq(crashLab)) expect(html).toContain(item.q);
  });

  it('has enough prose to stand on its own', () => {
    const words = html
      .replace(/<[^>]+>/g, ' ')
      .split(/\s+/)
      .filter((word) => /\w/.test(word));
    expect(words.length).toBeGreaterThan(250);
  });
});

describe('ogSvg', () => {
  it('escapes the title and keeps the card inside 1200×630', () => {
    const svg = ogSvg({
      title: 'Tom & Jerry <3',
      kicker: 'K',
      meta: 'M',
      footer: 'F',
      accent: '#F59E0B',
    });
    expect(svg).toContain('Tom &amp; Jerry &lt;3');
    expect(svg).toContain('width="1200" height="630"');
  });
});
