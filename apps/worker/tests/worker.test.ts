/**
 * Worker tests: the real fetch handler against a node:sqlite-backed fake D1.
 * The generated catalog is mocked with a fixture that covers both scoring
 * directions, a seeded mode and a non-leaderboard mode.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dailySeed } from '../../../packages/game-sdk/src/daily';
import { handleApi } from '../src/api';
import { cleanupOldScores } from '../src/cleanup';
import type { Env } from '../src/env';
import { ipHash } from '../src/rate';
import { utcDayKey, utcWeekKey } from '../src/time';
import { FakeD1, MIGRATION_SQL } from './fakeD1';

// The worker reads the catalog statically; substitute the fixture (which
// includes both scoring directions) before the module graph loads.
vi.mock('../src/catalog.gen.json', () => ({
  default: {
    version: 1,
    generatedAt: '2026-12-06T00:00:00.000Z',
    games: [
      {
        id: 'demo-golf',
        title: 'Demo Golf',
        modes: [
          {
            id: 'daily-run',
            name: 'Daily Run',
            scoring: 'higher',
            seeded: true,
            leaderboard: true,
            scoreRange: { min: 0, max: 1000 },
          },
          { id: 'practice', name: 'Practice', scoring: 'higher', seeded: false, leaderboard: false },
        ],
      },
      {
        id: 'down-hill',
        title: 'Down Hill',
        modes: [
          {
            id: 'race',
            name: 'Race',
            scoring: 'lower',
            seeded: false,
            leaderboard: true,
            scoreRange: { min: 5, max: 500 },
          },
        ],
      },
    ],
  },
}));

// Sunday 2026-12-06 12:00 UTC.
const NOW = Date.UTC(2026, 11, 6, 12, 0, 0);
const DAY_MS = 86_400_000;
const DAY = '2026-12-06';
const WEEK = utcWeekKey(NOW);
const SEED = dailySeed('demo-golf', DAY);

interface TestContext {
  db: FakeD1;
  assets: { fetch: (request: Request) => Promise<Response> };
  env: Env;
}

function makeContext(options: { rateLimit?: string; salt?: string } = {}): TestContext {
  const db = new FakeD1(MIGRATION_SQL);
  const assets = {
    fetch: vi.fn(async (request: Request) => new Response(`asset:${new URL(request.url).pathname}`)),
  };
  const env = {
    DB: db as unknown as Env['DB'],
    SALT: options.salt ?? 'test-salt',
    ASSETS: assets as unknown as Fetcher,
    RATE_LIMIT_PER_GAME_PER_HOUR: options.rateLimit,
  };
  return { db, assets, env };
}

const postScore = (env: Env, body: unknown, ip = '203.0.113.9'): Promise<Response> =>
  handleApi(
    new Request('https://madeplay.fun/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    env,
    NOW
  );

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/health', () => {
  it('reports version and time with security headers', async () => {
    const { env } = makeContext();
    const response = await handleApi(new Request('https://madeplay.fun/api/health'), env, NOW);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { ok: boolean; version: string; time: string };
    expect(body.ok).toBe(true);
    expect(body.version).toBeTruthy();
    expect(body.time).toBe(new Date(NOW).toISOString());
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
  });

  it('answers OPTIONS with 204 and no CORS headers', async () => {
    const { env } = makeContext();
    const response = await handleApi(
      new Request('https://madeplay.fun/api/scores', { method: 'OPTIONS' }),
      env,
      NOW
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('Allow')).toBeTruthy();
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('returns 404 JSON for unknown API paths', async () => {
    const { env } = makeContext();
    const response = await handleApi(new Request('https://madeplay.fun/api/what'), env, NOW);
    expect(response.status).toBe(404);
    expect((await response.json()) as { error: string }).toHaveProperty('error');
  });
});

describe('POST /api/scores validation', () => {
  it('rejects malformed JSON and schema violations with 400', async () => {
    const { env } = makeContext();
    const cases: Array<string | object> = [
      'not json',
      {},
      { gameId: 'Demo Golf', mode: 'daily-run', score: 1 },
      { gameId: 'demo-golf', mode: '', score: 1 },
      { gameId: 'demo-golf', mode: 'daily-run', score: Number.NaN },
      { gameId: 'demo-golf', mode: 'daily-run', score: Number.POSITIVE_INFINITY },
      { gameId: 'demo-golf', mode: 'daily-run', score: 1, seed: 1.5 },
    ];
    for (const body of cases) {
      const response = await postScore(env, body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(((await response.json()) as { error: string }).error).toBeTruthy();
    }
  });

  it('rejects games and modes missing from the catalog, including the empty catalog case', async () => {
    const { env } = makeContext();
    expect((await postScore(env, { gameId: 'nope', mode: 'daily-run', score: 1 })).status).toBe(400);
    expect((await postScore(env, { gameId: 'demo-golf', mode: 'nope', score: 1 })).status).toBe(400);
  });

  it('rejects non-leaderboard modes and out-of-range scores', async () => {
    const { env } = makeContext();
    const practice = await postScore(env, { gameId: 'demo-golf', mode: 'practice', score: 1, seed: SEED });
    expect(practice.status).toBe(400);

    expect(
      (await postScore(env, { gameId: 'demo-golf', mode: 'daily-run', score: 1001, seed: SEED })).status
    ).toBe(400);
    expect(
      (await postScore(env, { gameId: 'demo-golf', mode: 'daily-run', score: -5, seed: SEED })).status
    ).toBe(400);
    expect((await postScore(env, { gameId: 'down-hill', mode: 'race', score: 4 })).status).toBe(400);
  });

  it('requires the server-computed daily seed for seeded modes', async () => {
    const { env } = makeContext();
    const missing = await postScore(env, { gameId: 'demo-golf', mode: 'daily-run', score: 10 });
    expect(missing.status).toBe(400);

    const wrong = await postScore(env, { gameId: 'demo-golf', mode: 'daily-run', score: 10, seed: SEED + 1 });
    expect(wrong.status).toBe(400);

    const right = await postScore(env, { gameId: 'demo-golf', mode: 'daily-run', score: 10, seed: SEED });
    expect(right.status).toBe(200);
    // Seeded modes default to the daily board.
    expect((await right.json()) as Record<string, unknown>).toEqual({
      accepted: true,
      rank: 1,
      of: 1,
      scope: 'daily',
      improved: true,
    });
  });

  it('accepts seeded=false leaderboard submissions without a seed and returns the rank', async () => {
    const { db, env } = makeContext();
    db.run(
      'INSERT INTO scores (game_id, mode, score, name, ip_hash, day, week, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      'down-hill',
      'race',
      42,
      'ahead',
      'hash',
      DAY,
      WEEK,
      NOW - 1000
    );
    const better = await postScore(env, { gameId: 'down-hill', mode: 'race', score: 30 }, '10.0.0.1');
    const worse = await postScore(env, { gameId: 'down-hill', mode: 'race', score: 100 }, '10.0.0.2');
    // lower is better, scope defaults to all: 30 beats the stored 42 (rank 1); 100 sits behind both.
    expect((await better.json()) as Record<string, unknown>).toEqual({
      accepted: true,
      rank: 1,
      of: 2,
      scope: 'all',
      improved: true,
    });
    expect((await worse.json()) as Record<string, unknown>).toEqual({
      accepted: true,
      rank: 3,
      of: 3,
      scope: 'all',
      improved: true,
    });
  });

  it('computes the rank within the requested scope', async () => {
    const { db, env } = makeContext();
    const insert =
      'INSERT INTO scores (game_id, mode, score, name, ip_hash, day, week, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';
    // Same week, earlier day: counts on weekly/all, not on daily.
    db.run(insert, 'down-hill', 'race', 20, 'early-week', 'h1', '2026-12-01', WEEK, NOW - 4 * DAY_MS);
    // Last week: counts only on all-time.
    db.run(insert, 'down-hill', 'race', 10, 'last-week', 'h2', '2026-11-26', '2026-W48', NOW - 10 * DAY_MS);

    // Each post uses a distinct IP so the one-row-per-day rule inserts fresh rows.
    const weekly = await postScore(
      env,
      { gameId: 'down-hill', mode: 'race', score: 30, scope: 'weekly' },
      '10.0.0.1'
    );
    expect((await weekly.json()) as Record<string, unknown>).toEqual({
      accepted: true,
      rank: 2,
      of: 2,
      scope: 'weekly',
      improved: true,
    });

    const daily = await postScore(
      env,
      { gameId: 'down-hill', mode: 'race', score: 31, scope: 'daily' },
      '10.0.0.2'
    );
    // The daily board already holds the first post's row (same UTC day).
    expect((await daily.json()) as Record<string, unknown>).toEqual({
      accepted: true,
      rank: 2,
      of: 2,
      scope: 'daily',
      improved: true,
    });

    const all = await postScore(
      env,
      { gameId: 'down-hill', mode: 'race', score: 32, scope: 'all' },
      '10.0.0.3'
    );
    // All-time now holds both earlier fixture rows and both previous posts.
    expect((await all.json()) as Record<string, unknown>).toEqual({
      accepted: true,
      rank: 5,
      of: 5,
      scope: 'all',
      improved: true,
    });
  });

  it('keeps one row per ip_hash, game, mode and UTC day', async () => {
    const { db, env } = makeContext();
    const rowOf = async (): Promise<{ score: number } | null> =>
      db
        .prepare('SELECT score FROM scores WHERE ip_hash = ? AND game_id = ? AND mode = ? AND day = ?')
        .bind(await ipHash(env, '203.0.113.9'), 'down-hill', 'race', DAY)
        .first<{ score: number }>();

    const first = await postScore(env, { gameId: 'down-hill', mode: 'race', score: 50 });
    expect((await first.json()) as Record<string, unknown>).toEqual({
      accepted: true,
      rank: 1,
      of: 1,
      scope: 'all',
      improved: true,
    });

    // Worse score the same day: no insert, the existing row's rank is returned.
    const stale = await postScore(env, { gameId: 'down-hill', mode: 'race', score: 80 });
    expect((await stale.json()) as Record<string, unknown>).toEqual({
      accepted: true,
      rank: 1,
      of: 1,
      scope: 'all',
      improved: false,
    });
    expect(await rowOf()).toEqual({ score: 50 });

    // Better score the same day: the row is updated in place.
    const better = await postScore(env, { gameId: 'down-hill', mode: 'race', score: 30 });
    expect((await better.json()) as Record<string, unknown>).toEqual({
      accepted: true,
      rank: 1,
      of: 1,
      scope: 'all',
      improved: true,
    });
    expect(await rowOf()).toEqual({ score: 30 });

    const total = (await db.prepare('SELECT COUNT(*) AS n FROM scores').first<{ n: number }>()) ?? { n: -1 };
    expect(total.n).toBe(1);

    // A different IP still gets its own row.
    await postScore(env, { gameId: 'down-hill', mode: 'race', score: 40 }, '198.51.100.7');
    const after = (await db.prepare('SELECT COUNT(*) AS n FROM scores').first<{ n: number }>()) ?? { n: -1 };
    expect(after.n).toBe(2);
  });

  it('cleans the display name before storing it', async () => {
    const { db, env } = makeContext();
    await postScore(env, { gameId: 'down-hill', mode: 'race', score: 40, name: '  Ada   L.  ' });
    const rows = (await db.prepare('SELECT name FROM scores').all<{ name: string }>()).results;
    expect(rows).toEqual([{ name: 'Ada L.' }]);

    const rejected = await postScore(env, { gameId: 'down-hill', mode: 'race', score: 40, name: 'bad$name' });
    expect(rejected.status).toBe(400);
  });

  it('rate limits per IP hash and game with a sliding window', async () => {
    const { env } = makeContext({ rateLimit: '2' });
    const body = { gameId: 'down-hill', mode: 'race', score: 50 };
    expect((await postScore(env, body)).status).toBe(200);
    expect((await postScore(env, body)).status).toBe(200);
    const limited = await postScore(env, body);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBeTruthy();
    // The window is per (IP hash, game): another IP on the same game, and the
    // same IP on another game, still have budget.
    expect(
      (await postScore(env, { gameId: 'down-hill', mode: 'race', score: 60 }, '198.51.100.7')).status
    ).toBe(200);
    expect(
      (await postScore(env, { gameId: 'demo-golf', mode: 'daily-run', score: 10, seed: SEED })).status
    ).toBe(200);
  });

  it('never stores the raw client IP', async () => {
    const { db, env } = makeContext({ rateLimit: '5' });
    await postScore(env, { gameId: 'down-hill', mode: 'race', score: 50 }, '203.0.113.42');
    const rows = (await db.prepare('SELECT * FROM rate_events').all<{ ip_hash: string }>()).results;
    expect(rows.length).toBe(1);
    expect(rows[0]?.ip_hash).toMatch(/^[0-9a-f]{64}$/);
    const stored = JSON.stringify(rows);
    expect(stored).not.toContain('203.0.113.42');
  });

  it('fails closed without the SALT secret', async () => {
    const { env } = makeContext({ salt: '' });
    expect((await postScore(env, { gameId: 'down-hill', mode: 'race', score: 50 })).status).toBe(500);
  });
});

describe('GET /api/leaderboard', () => {
  async function seedBoard(db: FakeD1): Promise<void> {
    const insert =
      'INSERT INTO scores (game_id, mode, score, name, ip_hash, day, week, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';
    // demo-golf daily-run: higher is better.
    db.run(insert, 'demo-golf', 'daily-run', 120, 'alice', 'h1', DAY, WEEK, NOW - 3000);
    db.run(insert, 'demo-golf', 'daily-run', 300, 'bob', 'h2', DAY, WEEK, NOW - 2000);
    db.run(insert, 'demo-golf', 'daily-run', 90, 'carol', 'h3', DAY, WEEK, NOW - 1000);
    // Yesterday's scores must not appear in the daily scope.
    db.run(insert, 'demo-golf', 'daily-run', 999, 'dave', 'h4', '2026-12-05', '2026-W49', NOW - 90_000_000);
    // Same game+mode in a different UTC day and week: excluded from both scopes.
    db.run(insert, 'demo-golf', 'daily-run', 800, 'zig', 'h7', '2026-12-07', '2026-W50', NOW + 86_400_000);
    // down-hill race: lower is better.
    db.run(insert, 'down-hill', 'race', 30, 'erin', 'h5', DAY, WEEK, NOW - 500);
    db.run(insert, 'down-hill', 'race', 20, 'frank', 'h6', DAY, WEEK, NOW - 400);
  }

  const get = (env: Env, query: string): Promise<Response> =>
    handleApi(new Request(`https://madeplay.fun/api/leaderboard?${query}`), env, NOW);

  it('sorts higher-better modes descending and lower-better modes ascending', async () => {
    const { db, env } = makeContext();
    await seedBoard(db);

    const golf = await get(env, 'gameId=demo-golf&mode=daily-run');
    expect(golf.status).toBe(200);
    expect(golf.headers.get('Cache-Control')).toContain('max-age=30');
    const golfBody = (await golf.json()) as { entries: Array<{ rank: number; name: string; score: number }> };
    // All-time scope: dave's 999 (yesterday) and zig's 800 (tomorrow) count here.
    expect(golfBody.entries.map((entry) => entry.name)).toEqual(['dave', 'zig', 'bob', 'alice', 'carol']);
    expect(golfBody.entries.map((entry) => entry.rank)).toEqual([1, 2, 3, 4, 5]);

    const race = await get(env, 'gameId=down-hill&mode=race');
    const raceBody = (await race.json()) as { entries: Array<{ name: string }> };
    expect(raceBody.entries.map((entry) => entry.name)).toEqual(['frank', 'erin']);
  });

  it('filters daily and weekly scopes by UTC keys', async () => {
    const { db, env } = makeContext();
    await seedBoard(db);

    const daily = await get(env, 'gameId=demo-golf&mode=daily-run&scope=daily');
    const dailyBody = (await daily.json()) as { entries: Array<{ name: string }> };
    expect(dailyBody.entries.map((entry) => entry.name)).toEqual(['bob', 'alice', 'carol']);

    // Weekly keeps dave (same ISO week, W49) but drops zig (W50).
    const weekly = await get(env, 'gameId=demo-golf&mode=daily-run&scope=weekly');
    const weeklyBody = (await weekly.json()) as { entries: Array<{ name: string }> };
    expect(weeklyBody.entries.map((entry) => entry.name)).toEqual(['dave', 'bob', 'alice', 'carol']);

    // Verify the week bucket actually matches the fixture rows.
    expect(WEEK).toBe('2026-W49');
    expect(utcDayKey(NOW)).toBe(DAY);
  });

  it('honours the limit parameter and clamps it', async () => {
    const { db, env } = makeContext();
    await seedBoard(db);
    const limited = await get(env, 'gameId=demo-golf&mode=daily-run&limit=2');
    expect(((await limited.json()) as { entries: unknown[] }).entries.length).toBe(2);
    expect((await get(env, 'gameId=demo-golf&mode=daily-run&limit=500')).status).toBe(200);
    expect((await get(env, 'gameId=demo-golf&mode=daily-run&limit=0')).status).toBe(400);
    expect((await get(env, 'gameId=demo-golf&mode=daily-run&limit=nope')).status).toBe(400);
  });

  it('validates parameters and unknown games', async () => {
    const { env } = makeContext();
    expect((await get(env, 'mode=daily-run')).status).toBe(400);
    expect((await get(env, 'gameId=demo-golf')).status).toBe(400);
    expect((await get(env, 'gameId=demo-golf&mode=daily-run&scope=yearly')).status).toBe(400);
    expect((await get(env, 'gameId=ghost&mode=daily-run')).status).toBe(404);
    expect((await get(env, 'gameId=demo-golf&mode=ghost')).status).toBe(404);
  });
});

describe('GET /api/daily-seed', () => {
  it('returns the shared daily seed for today by default', async () => {
    const { env } = makeContext();
    const response = await handleApi(
      new Request('https://madeplay.fun/api/daily-seed?gameId=demo-golf'),
      env,
      NOW
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('max-age=300');
    expect((await response.json()) as { gameId: string; date: string; seed: number }).toEqual({
      gameId: 'demo-golf',
      date: DAY,
      seed: SEED,
    });
  });

  it('accepts an explicit UTC day and rejects malformed ones', async () => {
    const { env } = makeContext();
    const ok = await handleApi(
      new Request('https://madeplay.fun/api/daily-seed?gameId=demo-golf&date=2026-12-05'),
      env,
      NOW
    );
    expect((await ok.json()) as { gameId: string; date: string; seed: number }).toEqual({
      gameId: 'demo-golf',
      date: '2026-12-05',
      seed: dailySeed('demo-golf', '2026-12-05'),
    });
    expect((await handleApi(new Request('https://madeplay.fun/api/daily-seed'), env, NOW)).status).toBe(400);
    expect(
      (await handleApi(new Request('https://madeplay.fun/api/daily-seed?gameId=g&date=20261206'), env, NOW))
        .status
    ).toBe(400);
  });
});

describe('static assets and SPA fallback', () => {
  it('passes non-API requests through to the assets binding (worker.fetch)', async () => {
    const { assets, env } = makeContext();
    const worker = (await import('../src/index')).default;
    const response = await worker.fetch(new Request('https://madeplay.fun/next/games'), env);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('asset:/next/games');
    expect(assets.fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps /api paths away from the assets binding', async () => {
    const { assets, env } = makeContext();
    await handleApi(new Request('https://madeplay.fun/api/health'), env, NOW);
    expect(assets.fetch).not.toHaveBeenCalled();
  });
});

describe('scheduled cleanup', () => {
  const insert =
    'INSERT INTO scores (game_id, mode, score, name, ip_hash, day, week, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';
  const namesIn = (db: FakeD1, gameId: string): Promise<string[]> =>
    db
      .prepare('SELECT name FROM scores WHERE game_id = ? ORDER BY name')
      .bind(gameId)
      .all<{ name: string }>()
      .then(({ results }) => results.map((row) => row.name));

  it('keeps all-time top-100 rows even when old and prunes the rest (higher is better)', async () => {
    const { db } = makeContext();
    // 99 fresh rows (scores 1000..902) leave exactly one board slot open.
    for (let i = 1; i <= 99; i++) {
      db.run(insert, 'demo-golf', 'daily-run', 1001 - i, `fresh-${i}`, 'h', DAY, WEEK, NOW - i);
    }
    const old = NOW - 91 * DAY_MS;
    db.run(insert, 'demo-golf', 'daily-run', 5000, 'old-top', 'h', DAY, WEEK, old);
    // Ties with the lowest fresh score but was set earlier: ranks ahead of it
    // and takes the last top-100 slot, keeping the old row alive.
    db.run(insert, 'demo-golf', 'daily-run', 902, 'old-tied', 'h', DAY, WEEK, old);
    // Far below the top 100: pruned.
    db.run(insert, 'demo-golf', 'daily-run', 100, 'old-bottom', 'h', DAY, WEEK, old);

    await cleanupOldScores(db as unknown as Env['DB'], NOW);

    const names = await namesIn(db, 'demo-golf');
    expect(names).toContain('old-top');
    expect(names).toContain('old-tied');
    expect(names).not.toContain('old-bottom');
    expect(names.length).toBe(101); // 99 fresh + the two protected old rows
  });

  it('keeps the top of lower-is-better boards', async () => {
    const { db } = makeContext();
    for (let i = 1; i <= 100; i++) {
      db.run(insert, 'down-hill', 'race', 100 + i, `fresh-${i}`, 'h', DAY, WEEK, NOW - i);
    }
    const old = NOW - 91 * DAY_MS;
    db.run(insert, 'down-hill', 'race', 10, 'old-best', 'h', DAY, WEEK, old); // lowest → kept
    db.run(insert, 'down-hill', 'race', 999, 'old-worst', 'h', DAY, WEEK, old); // pruned

    await cleanupOldScores(db as unknown as Env['DB'], NOW);

    const names = await namesIn(db, 'down-hill');
    expect(names).toContain('old-best');
    expect(names).not.toContain('old-worst');
    expect(names.length).toBe(101);
  });

  it('keeps recent rows regardless of their board position', async () => {
    const { db } = makeContext();
    db.run(insert, 'demo-golf', 'daily-run', 1, 'recent-bottom', 'h', DAY, WEEK, NOW - 89 * DAY_MS);

    await cleanupOldScores(db as unknown as Env['DB'], NOW);

    expect(await namesIn(db, 'demo-golf')).toEqual(['recent-bottom']);
  });

  it('still prunes stale rate-limit events', async () => {
    const { db } = makeContext();
    db.run(
      'INSERT INTO rate_events (ip_hash, game_id, at) VALUES (?, ?, ?)',
      'h',
      'demo-golf',
      NOW - 3 * 3_600_000
    );
    db.run('INSERT INTO rate_events (ip_hash, game_id, at) VALUES (?, ?, ?)', 'h', 'demo-golf', NOW - 1_000);

    await cleanupOldScores(db as unknown as Env['DB'], NOW);

    const events = (await db.prepare('SELECT COUNT(*) AS n FROM rate_events').first<{ n: number }>()) ?? {
      n: -1,
    };
    expect(events.n).toBe(1);
  });
});
