/**
 * The `/api/*` handlers. Pure request/response functions: `handleApi` takes a
 * fixed `now` so tests can pin time; `src/index.ts` supplies `Date.now()`.
 *
 * Outbound requests: this Worker makes none. The only side effects are D1
 * binding calls and `crypto.subtle` HMAC over the client IP (the raw IP is
 * never logged, stored or returned).
 */
import { dailySeed } from '../../../packages/game-sdk/src/daily';
import {
  ENDPOINTS,
  LEADERBOARD_SCOPES,
  LeaderboardResponseSchema,
  LIMITS,
  ScoreSubmissionSchema,
  type LeaderboardScope,
} from '../../../packages/net/src/protocol';
import { API_VERSION, type Env } from './env';
import { findMode } from './catalog';
import { clientIp, ipHash, rateLimitPerGamePerHour, recordAttempt } from './rate';
import { errorResponse, jsonResponse, optionsResponse } from './respond';
import { isDayKey, utcDayKey, utcWeekKey } from './time';

export async function handleApi(request: Request, env: Env, now: number): Promise<Response> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) {
    return errorResponse(404, 'not found');
  }
  if (request.method === 'OPTIONS') {
    return optionsResponse('GET, POST, OPTIONS');
  }

  const route = `${request.method} ${url.pathname}`;
  switch (route) {
    case `GET ${ENDPOINTS.health}`:
      return jsonResponse({ ok: true, version: API_VERSION, time: new Date(now).toISOString() });
    case `GET ${ENDPOINTS.leaderboard}`:
      return getLeaderboard(env, url, now);
    case `POST ${ENDPOINTS.scores}`:
      return postScore(request, env, now);
    case `GET ${ENDPOINTS.dailySeed}`:
      return getDailySeed(url, now);
    default:
      return errorResponse(404, `no such endpoint: ${route}`);
  }
}

// ---------------------------------------------------------------------------
// GET /api/leaderboard
// ---------------------------------------------------------------------------

async function getLeaderboard(env: Env, url: URL, now: number): Promise<Response> {
  const gameId = url.searchParams.get('gameId') ?? '';
  const modeId = url.searchParams.get('mode') ?? '';
  const scopeParam = url.searchParams.get('scope') ?? 'all';
  const limitParam = Number(url.searchParams.get('limit') ?? LIMITS.leaderboardLimitDefault);

  if (!gameId || !modeId) return errorResponse(400, 'gameId and mode are required');
  const scope = (LEADERBOARD_SCOPES as readonly string[]).includes(scopeParam)
    ? (scopeParam as LeaderboardScope)
    : null;
  if (!scope) return errorResponse(400, `scope must be one of ${LEADERBOARD_SCOPES.join(', ')}`);
  if (!Number.isInteger(limitParam) || limitParam < 1)
    return errorResponse(400, 'limit must be a positive integer');
  const limit = Math.min(limitParam, LIMITS.leaderboardLimitMax);

  const mode = findMode(gameId, modeId);
  if (!mode) {
    // Unknown game, unknown mode, or an empty catalog: nothing to list.
    return errorResponse(404, `unknown game/mode: ${gameId}/${modeId}`);
  }

  const order = mode.scoring === 'lower' ? 'ASC' : 'DESC';
  let sql = 'SELECT score, name, mode, created_at AS achievedAtMs FROM scores WHERE game_id = ? AND mode = ?';
  const params: Array<string | number> = [gameId, modeId];
  if (scope === 'daily') {
    sql += ' AND day = ?';
    params.push(utcDayKey(now));
  } else if (scope === 'weekly') {
    sql += ' AND week = ?';
    params.push(utcWeekKey(now));
  }
  // Ties break in favour of the earlier score — same rule as the retention
  // job's top-100 and the rank computation.
  sql += ` ORDER BY score ${order}, created_at ASC LIMIT ?`;
  params.push(limit);

  return env.DB.prepare(sql)
    .bind(...params)
    .all<{ score: number; name: string; mode: string; achievedAtMs: number }>()
    .then(({ results }) => {
      const entries = (results ?? []).map((row, index) => ({
        rank: index + 1,
        name: row.name,
        score: row.score,
        mode: row.mode,
        achievedAt: new Date(row.achievedAtMs).toISOString(),
      }));
      // Self-check: an entry that would violate the shared contract is a bug.
      const parsed = LeaderboardResponseSchema.safeParse({ entries });
      if (!parsed.success) return errorResponse(500, 'leaderboard row failed schema validation');
      return jsonResponse(parsed.data, 200, { 'Cache-Control': 'public, max-age=30' });
    })
    .catch((cause: unknown) => {
      console.error('[leaderboard] d1 failure', cause);
      return errorResponse(500, 'storage failure');
    });
}

// ---------------------------------------------------------------------------
// POST /api/scores
// ---------------------------------------------------------------------------

/** True when `candidate` beats `incumbent` on the mode's board (no tie win). */
function isBetter(
  candidate: number,
  incumbent: number | undefined | null,
  scoring: 'higher' | 'lower'
): boolean {
  if (incumbent === undefined || incumbent === null) return true;
  return scoring === 'lower' ? candidate < incumbent : candidate > incumbent;
}

/** Row filter + params for one leaderboard scope at time `now`. */
function scopeFilter(scope: LeaderboardScope, now: number): { sql: string; params: Array<string | number> } {
  if (scope === 'daily') return { sql: 'AND day = ?', params: [utcDayKey(now)] };
  if (scope === 'weekly') return { sql: 'AND week = ?', params: [utcWeekKey(now)] };
  return { sql: '', params: [] };
}

/** Rank of `score` on the scope's board (strictly better rows + 1) and the board size. */
async function rankOnBoard(
  db: Env['DB'],
  gameId: string,
  modeId: string,
  scoring: 'higher' | 'lower',
  scope: LeaderboardScope,
  score: number,
  now: number
): Promise<{ rank: number; of: number }> {
  const { sql, params } = scopeFilter(scope, now);
  const op = scoring === 'lower' ? '<' : '>';
  const better = await db
    .prepare(`SELECT COUNT(*) AS count FROM scores WHERE game_id = ? AND mode = ? ${sql} AND score ${op} ?`)
    .bind(gameId, modeId, ...params, score)
    .first<{ count: number }>();
  const total = await db
    .prepare(`SELECT COUNT(*) AS count FROM scores WHERE game_id = ? AND mode = ? ${sql}`)
    .bind(gameId, modeId, ...params)
    .first<{ count: number }>();
  return { rank: (better?.count ?? 0) + 1, of: Math.max(total?.count ?? 0, 1) };
}

async function postScore(request: Request, env: Env, now: number): Promise<Response> {
  if (!env.SALT) return errorResponse(500, 'server is not configured: missing SALT');

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return errorResponse(400, 'request body must be JSON');
  }
  const parsedBody = ScoreSubmissionSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    const issue = parsedBody.error.issues[0];
    return errorResponse(400, issue ? `${issue.path.join('.') || 'body'}: ${issue.message}` : 'invalid body');
  }
  const { gameId, mode: modeId, score, seed, name } = parsedBody.data;

  const mode = findMode(gameId, modeId);
  if (!mode) {
    // This also fires when the catalog is empty — correct before games ship.
    return errorResponse(400, `unknown game/mode: ${gameId}/${modeId}`);
  }
  if (!mode.leaderboard) return errorResponse(400, `mode "${modeId}" does not accept scores`);
  const range = mode.scoreRange;
  if (!range) return errorResponse(400, `mode "${modeId}" has no scoreRange configured`);

  if (score < range.min || score > range.max) {
    return errorResponse(400, `score out of range: ${range.min}..${range.max}`);
  }
  if (mode.seeded) {
    const expected = dailySeed(gameId, utcDayKey(now));
    if (seed === undefined) return errorResponse(400, 'seed is required for this daily-seeded mode');
    if (seed !== expected) return errorResponse(400, 'seed does not match the current daily seed');
  }
  // Default board: seeded modes compete on the daily board, everything else on all-time.
  const scope: LeaderboardScope = parsedBody.data.scope ?? (mode.seeded ? 'daily' : 'all');

  try {
    const hash = await ipHash(env, clientIp(request));
    const attempts = await recordAttempt(env.DB, hash, gameId, now);
    if (attempts > rateLimitPerGamePerHour(env)) {
      return errorResponse(429, 'too many submissions; try again later', { 'Retry-After': '3600' });
    }

    const day = utcDayKey(now);
    const week = utcWeekKey(now);

    // One row per (ip_hash, game, mode, UTC day): a player can never flood the
    // board with a row per attempt.
    const existing = await env.DB.prepare(
      'SELECT id, score FROM scores WHERE ip_hash = ? AND game_id = ? AND mode = ? AND day = ? LIMIT 1'
    )
      .bind(hash, gameId, modeId, day)
      .first<{ id: number; score: number }>();

    if (existing && !isBetter(score, existing.score, mode.scoring)) {
      const { rank, of } = await rankOnBoard(
        env.DB,
        gameId,
        modeId,
        mode.scoring,
        scope,
        existing.score,
        now
      );
      return jsonResponse({ accepted: true, rank, of, scope, improved: false });
    }

    if (existing) {
      // Same UTC day -> same `day`/`week` keys; refresh score and recency.
      await env.DB.prepare('UPDATE scores SET score = ?, created_at = ?, week = ? WHERE id = ?')
        .bind(score, now, week, existing.id)
        .run();
    } else {
      await env.DB.prepare(
        'INSERT INTO scores (game_id, mode, score, name, ip_hash, day, week, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
        .bind(gameId, modeId, score, name ?? 'anon', hash, day, week, now)
        .run();
    }

    const { rank, of } = await rankOnBoard(env.DB, gameId, modeId, mode.scoring, scope, score, now);
    return jsonResponse({ accepted: true, rank, of, scope, improved: true });
  } catch (cause) {
    console.error('[scores] d1 failure', cause);
    return errorResponse(500, 'storage failure');
  }
}

// ---------------------------------------------------------------------------
// GET /api/daily-seed
// ---------------------------------------------------------------------------

function getDailySeed(url: URL, now: number): Response {
  const gameId = url.searchParams.get('gameId') ?? '';
  if (!gameId) return errorResponse(400, 'gameId is required');
  const dateParam = url.searchParams.get('date');
  if (dateParam !== null && !isDayKey(dateParam)) {
    return errorResponse(400, 'date must be a YYYY-MM-DD UTC day');
  }
  const date = dateParam ?? utcDayKey(now);
  const seed = dailySeed(gameId, date);
  return jsonResponse({ gameId, date, seed }, 200, { 'Cache-Control': 'public, max-age=300' });
}
