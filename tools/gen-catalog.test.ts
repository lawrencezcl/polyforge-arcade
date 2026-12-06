import { describe, expect, it } from 'vitest';
import { buildCatalogJson } from './gen-catalog.mjs';
import { makeMeta } from '../apps/portal/src/catalog.test';

describe('buildCatalogJson', () => {
  it('normalizes modes with defaults and sorts games and modes', () => {
    const now = new Date('2026-12-06T00:00:00Z');
    const json = buildCatalogJson(
      [
        {
          slug: 'zeta-game',
          meta: makeMeta({
            id: 'zeta-game',
            modes: [
              { id: 'survival', name: 'Survival' },
              { id: 'classic', name: 'Classic' },
            ],
          }),
        },
        {
          slug: 'alpha-game',
          meta: makeMeta({
            id: 'alpha-game',
            title: 'Alpha',
            modes: [
              {
                id: 'daily-run',
                name: 'Daily Run',
                seeded: true,
                leaderboard: true,
                scoring: 'lower',
                scoreRange: { min: 1, max: 200 },
              },
            ],
          }),
        },
      ],
      now
    );
    expect(json.version).toBe(1);
    expect(json.generatedAt).toBe('2026-12-06T00:00:00.000Z');
    expect(json.games.map((game: { id: string }) => game.id)).toEqual(['alpha-game', 'zeta-game']);

    const [daily] = json.games[0]?.modes ?? [];
    expect(daily).toEqual({
      id: 'daily-run',
      name: 'Daily Run',
      scoring: 'lower',
      seeded: true,
      leaderboard: true,
      scoreRange: { min: 1, max: 200 },
    });
    // Defaults applied, modes sorted by id.
    expect(json.games[1].modes).toEqual([
      { id: 'classic', name: 'Classic', scoring: 'higher', seeded: false, leaderboard: false },
      { id: 'survival', name: 'Survival', scoring: 'higher', seeded: false, leaderboard: false },
    ]);
  });

  it('produces an empty games list for an empty catalog', () => {
    const json = buildCatalogJson([], new Date('2026-12-06T00:00:00Z'));
    expect(json.games).toEqual([]);
  });
});
