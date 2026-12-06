import { describe, expect, it } from 'vitest';
import type { LeaderboardEntry as SdkLeaderboardEntry } from '@polyforge/game-sdk';
import {
  DailySeedResponseSchema,
  HealthResponseSchema,
  LeaderboardResponseSchema,
  ScoreAcceptedSchema,
  ScoreRejectedSchema,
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
      scope: 'weekly',
      seed: 4294967295,
      name: 'abe',
      replay: { frames: [] },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).not.toHaveProperty('replay');
      expect(parsed.data.scope).toBe('weekly');
      expect(parsed.data.name).toBe('abe');
    }
  });

  it('defaults scope to undefined so the server can pick the board', () => {
    const parsed = ScoreSubmissionSchema.safeParse({ gameId: 'g', mode: 'm', score: 1 });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.scope).toBeUndefined();
    expect(
      ScoreSubmissionSchema.safeParse({ gameId: 'g', mode: 'm', score: 1, scope: 'yearly' }).success
    ).toBe(false);
  });

  it('cleans display names: trims, collapses whitespace, keeps documented punctuation', () => {
    const cleaned = (name: string): string | undefined => {
      const parsed = ScoreSubmissionSchema.safeParse({ gameId: 'g', mode: 'm', score: 1, name });
      if (!parsed.success) return '<rejected>';
      return parsed.data.name;
    };
    expect(cleaned('  Abe   Smith  ')).toBe('Abe Smith');
    expect(cleaned("Ada_L. O'Neil?! ")).toBe("Ada_L. O'Neil?!");
    // Documents that the allowed punctuation alone is fine.
    expect(cleaned("_-.'!?")).toBe("_-.'!?");
  });

  it('omits names that are empty after trimming', () => {
    for (const name of ['', '   ', ' \t\n ']) {
      const parsed = ScoreSubmissionSchema.safeParse({ gameId: 'g', mode: 'm', score: 1, name });
      expect(parsed.success, JSON.stringify(name)).toBe(true);
      if (parsed.success) expect(parsed.data.name).toBeUndefined();
    }
  });

  it('rejects names with disallowed characters or too much length', () => {
    const bad = ['%%%$$$\\/', 'bad<name>', 'a'.repeat(25), 'html<script>alert(1)</script>'];
    for (const name of bad) {
      const parsed = ScoreSubmissionSchema.safeParse({ gameId: 'g', mode: 'm', score: 1, name });
      expect(parsed.success, JSON.stringify(name)).toBe(false);
    }
    expect(
      ScoreSubmissionSchema.safeParse({ gameId: 'g', mode: 'm', score: 1, name: 'a'.repeat(24) }).success
    ).toBe(true);
  });

  it('rejects non-kebab-case ids, NaN/Infinity scores and bad seeds', () => {
    const bad = [
      { gameId: 'Mini Golf', mode: 'm', score: 1 },
      { gameId: 'g', mode: '', score: 1 },
      { gameId: 'g', mode: 'm', score: Number.NaN },
      { gameId: 'g', mode: 'm', score: Number.POSITIVE_INFINITY },
      { gameId: 'g', mode: 'm', score: 1, seed: -1 },
      { gameId: 'g', mode: 'm', score: 1, seed: 1.5 },
    ];
    for (const body of bad) {
      expect(ScoreSubmissionSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });
});

describe('score result schemas', () => {
  it('parses the enriched accepted response with rank, of, scope and improved', () => {
    const ok = ScoreAcceptedSchema.safeParse({
      accepted: true,
      rank: 2,
      of: 5,
      scope: 'daily',
      improved: false,
    });
    expect(ok.success).toBe(true);
    for (const missing of [
      { accepted: true, rank: 2, of: 5, scope: 'daily' },
      { accepted: true, rank: 2, scope: 'daily', improved: true },
      { accepted: true, rank: 2, of: 5, improved: true },
      { accepted: true, rank: 2, of: 5, scope: 'yearly', improved: true },
      { accepted: true, rank: 0, of: 5, scope: 'daily', improved: true },
    ]) {
      expect(ScoreAcceptedSchema.safeParse(missing).success, JSON.stringify(missing)).toBe(false);
    }
  });

  it('keeps the rejected shape optional and small', () => {
    expect(ScoreRejectedSchema.safeParse({ accepted: false }).success).toBe(true);
    expect(ScoreRejectedSchema.safeParse({ accepted: false, reason: 'rate limited' }).success).toBe(true);
    expect(ScoreRejectedSchema.safeParse({ accepted: true }).success).toBe(false);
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
