import { describe, expect, it } from 'vitest';
import type { LeaderboardEntry as SdkLeaderboardEntry } from '@polyforge/game-sdk';
import {
  DailySeedResponseSchema,
  HealthResponseSchema,
  LeaderboardResponseSchema,
  ScoreSubmissionSchema,
  leaderboardSearchParams,
  ENDPOINTS,
  LIMITS,
} from './protocol';
import type { LeaderboardEntry } from './protocol';

// Assignability lock: the Worker validates rows against the protocol schema,
// the SDK owns the public type, and the two must stay interchangeable.
const asSdkEntry = (entry: LeaderboardEntry): SdkLeaderboardEntry => entry;

describe('protocol endpoints', () => {
  it('exposes stable endpoint paths', () => {
    expect(ENDPOINTS).toEqual({
      health: '/api/health',
      leaderboard: '/api/leaderboard',
      scores: '/api/scores',
      dailySeed: '/api/daily-seed',
    });
  });

  it('builds leaderboard query parameters with defaults', () => {
    const params = leaderboardSearchParams({ gameId: 'mini-golf', mode: 'daily-run' });
    expect(params.get('gameId')).toBe('mini-golf');
    expect(params.get('mode')).toBe('daily-run');
    expect(params.get('scope')).toBe('all');
    expect(params.get('limit')).toBe(String(LIMITS.leaderboardLimitDefault));
  });

  it('passes through explicit scope and limit', () => {
    const params = leaderboardSearchParams({ gameId: 'g', mode: 'm', scope: 'weekly', limit: 25 });
    expect(params.get('scope')).toBe('weekly');
    expect(params.get('limit')).toBe('25');
  });
});

describe('ScoreSubmissionSchema', () => {
  it('accepts a minimal submission', () => {
    const parsed = ScoreSubmissionSchema.safeParse({ gameId: 'mini-golf', mode: 'sprint', score: 12.5 });
    expect(parsed.success).toBe(true);
  });

  it('accepts seed, name and strips unknown fields', () => {
    const parsed = ScoreSubmissionSchema.safeParse({
      gameId: 'mini-golf',
      mode: 'sprint',
      score: 1,
      seed: 4294967295,
      name: 'abe',
      replay: { frames: [] },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).not.toHaveProperty('replay');
  });

  it('rejects non-kebab-case ids, NaN/Infinity scores and bad names', () => {
    const bad = [
      { gameId: 'Mini Golf', mode: 'm', score: 1 },
      { gameId: 'g', mode: '', score: 1 },
      { gameId: 'g', mode: 'm', score: Number.NaN },
      { gameId: 'g', mode: 'm', score: Number.POSITIVE_INFINITY },
      { gameId: 'g', mode: 'm', score: 1, seed: -1 },
      { gameId: 'g', mode: 'm', score: 1, seed: 1.5 },
      { gameId: 'g', mode: 'm', score: 1, name: '' },
      { gameId: 'g', mode: 'm', score: 1, name: 'x'.repeat(25) },
    ];
    for (const body of bad) {
      expect(ScoreSubmissionSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });
});

describe('response schemas', () => {
  it('parses a health response', () => {
    expect(
      HealthResponseSchema.safeParse({ ok: true, version: '1.0.0', time: '2026-12-06T00:00:00.000Z' }).success
    ).toBe(true);
    expect(HealthResponseSchema.safeParse({ ok: false, version: '1', time: 'x' }).success).toBe(false);
  });

  it('parses a leaderboard response and rejects garbage entries', () => {
    const ok = LeaderboardResponseSchema.safeParse({
      entries: [{ rank: 1, name: 'anon', score: 3, mode: 'm', achievedAt: '2026-12-06T00:00:00.000Z' }],
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      // Every parsed entry is directly usable as an SDK LeaderboardEntry.
      expect(asSdkEntry(ok.data.entries[0] as LeaderboardEntry).rank).toBe(1);
    }
    expect(LeaderboardResponseSchema.safeParse({ entries: [{ rank: 0 }] }).success).toBe(false);
    expect(LeaderboardResponseSchema.safeParse({}).success).toBe(false);
  });

  it('parses a daily seed response', () => {
    expect(DailySeedResponseSchema.safeParse({ gameId: 'g', date: '2026-12-06', seed: 7 }).success).toBe(
      true
    );
    expect(DailySeedResponseSchema.safeParse({ gameId: 'g', date: '20261206', seed: 7 }).success).toBe(false);
    expect(DailySeedResponseSchema.safeParse({ gameId: 'g', date: '2026-12-06', seed: 1.5 }).success).toBe(
      false
    );
  });
});
