/**
 * The one definition of the `/api/*` HTTP contract, shared by the game client
 * (`@polyforge/net`) and the Worker (`apps/worker`).
 *
 * The Worker imports this file with a RELATIVE path (see docs/CONTRACT.md), so
 * it must not import anything else — in particular not `@polyforge/game-sdk`,
 * even for types. Types that mirror SDK types are declared here and kept
 * structurally identical; a unit test in this package guards that.
 */
import { z } from 'zod';

/** API endpoint paths, relative to the site origin. */
export const ENDPOINTS = {
  health: '/api/health',
  leaderboard: '/api/leaderboard',
  scores: '/api/scores',
  dailySeed: '/api/daily-seed',
} as const;

/** Client → server error shape for every non-2xx answer. */
export interface ApiError {
  error: string;
}

// ---------------------------------------------------------------------------
// GET /api/health
// ---------------------------------------------------------------------------

export const HealthResponseSchema = z.object({
  ok: z.literal(true),
  /** Worker API version. */
  version: z.string().min(1),
  /** ISO-8601 UTC timestamp of the answer. */
  time: z.string().min(1),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

// ---------------------------------------------------------------------------
// GET /api/leaderboard
// ---------------------------------------------------------------------------

export const LEADERBOARD_SCOPES = ['all', 'daily', 'weekly'] as const;
export type LeaderboardScope = (typeof LEADERBOARD_SCOPES)[number];

/** Query parameters of `GET /api/leaderboard` (all optional except ids). */
export interface LeaderboardQuery {
  gameId: string;
  mode: string;
  scope?: LeaderboardScope;
  limit?: number;
}

/**
 * Structurally mirrors `LeaderboardEntry` from `@polyforge/game-sdk`. Kept
 * local because the Worker imports this file relatively.
 */
export interface LeaderboardEntry {
  rank: number;
  name: string;
  score: number;
  mode: string;
  /** ISO-8601 timestamp of when the score was achieved. */
  achievedAt: string;
  isSelf?: boolean;
}

export const LeaderboardEntrySchema = z.object({
  rank: z.number().int().min(1),
  name: z.string(),
  score: z.number(),
  mode: z.string().min(1),
  achievedAt: z.string().min(1),
  isSelf: z.boolean().optional(),
});

export const LeaderboardResponseSchema = z.object({
  entries: z.array(LeaderboardEntrySchema),
});

export type LeaderboardResponse = z.infer<typeof LeaderboardResponseSchema>;

// ---------------------------------------------------------------------------
// POST /api/scores
// ---------------------------------------------------------------------------

export const SCORE_NAME_MAX = 24;

/**
 * Body of `POST /api/scores`. `seed` is required for modes marked `seeded` in
 * the game catalog and must equal the server-computed daily seed for today
 * (UTC). `name` is an optional display name; the server stores a default when
 * it is missing.
 */
export interface ScoreSubmission {
  gameId: string;
  mode: string;
  score: number;
  seed?: number;
  name?: string;
}

export const ScoreSubmissionSchema = z.object({
  gameId: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'gameId must be kebab-case'),
  mode: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'mode must be kebab-case'),
  /** Any finite number; range checking happens against the catalog `scoreRange`. */
  score: z.number().refine(Number.isFinite, 'score must be a finite number'),
  /** uint32, matching `dailySeed()` output. */
  seed: z.number().int().min(0).max(4294967295).optional(),
  name: z.string().min(1).max(SCORE_NAME_MAX).optional(),
});

export const ScoreAcceptedSchema = z.object({
  accepted: z.literal(true),
  /** 1-based position on the all-time board for this game and mode. */
  rank: z.number().int().min(1),
});

export const ScoreRejectedSchema = z.object({
  accepted: z.literal(false),
  /** Machine-readable reason; clients must not branch on specific values. */
  reason: z.string().optional(),
});

export type ScoreAccepted = z.infer<typeof ScoreAcceptedSchema>;
export type ScoreRejected = z.infer<typeof ScoreRejectedSchema>;
export type ScoreResult = ScoreAccepted | ScoreRejected;

// ---------------------------------------------------------------------------
// GET /api/daily-seed
// ---------------------------------------------------------------------------

export const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface DailySeedQuery {
  gameId: string;
  /** 'YYYY-MM-DD' in UTC; today when omitted. */
  date?: string;
}

export const DailySeedResponseSchema = z.object({
  gameId: z.string().min(1),
  /** The UTC day the seed belongs to. */
  date: z.string().regex(DAY_KEY_PATTERN),
  /** uint32 seed, identical to what `dailySeed(gameId, date)` returns. */
  seed: z.number().int().min(0).max(4294967295),
});

export type DailySeedResponse = z.infer<typeof DailySeedResponseSchema>;

// ---------------------------------------------------------------------------
// Shared limits (enforced by the Worker, assumed by the client)
// ---------------------------------------------------------------------------

export const LIMITS = {
  /** Default number of leaderboard entries returned. */
  leaderboardLimitDefault: 10,
  /** Maximum number of leaderboard entries a client may request. */
  leaderboardLimitMax: 50,
} as const;

/**
 * Builds the query string for `GET /api/leaderboard`. Exported so the client
 * and the tests agree on parameter names.
 */
export function leaderboardSearchParams(query: LeaderboardQuery): URLSearchParams {
  const params = new URLSearchParams();
  params.set('gameId', query.gameId);
  params.set('mode', query.mode);
  params.set('scope', query.scope ?? 'all');
  params.set('limit', String(query.limit ?? LIMITS.leaderboardLimitDefault));
  return params;
}
