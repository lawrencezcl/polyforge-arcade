/**
 * `createNet` — the `NetApi` implementation from `@polyforge/game-sdk`.
 *
 * Hard rules:
 *  - Never throws. Every failure (offline, timeout, HTTP error, schema
 *    mismatch) degrades to `{ accepted: false }`, `[]` or `null`.
 *  - `online` follows `navigator.onLine`; without a `navigator` (Workers,
 *    tests, prerender) it is `false`.
 *  - Requests are aborted after `timeoutMs`.
 */
import type { LeaderboardEntry, NetApi } from '@polyforge/game-sdk';
import {
  ENDPOINTS,
  DailySeedResponseSchema,
  LeaderboardResponseSchema,
  ScoreAcceptedSchema,
  ScoreRejectedSchema,
  leaderboardSearchParams,
  LIMITS,
} from './protocol';

export interface CreateNetOptions {
  /** Origin of the API; '' means same-origin (the default for the portal). */
  baseUrl?: string;
  /** Request timeout in milliseconds. Default 8000. */
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 8000;

/** `navigator.onLine` when a navigator exists, otherwise `false`. */
function detectOnline(): boolean {
  if (typeof navigator === 'undefined') return false;
  return typeof navigator.onLine === 'boolean' ? navigator.onLine : false;
}

/**
 * Runs `fetch` with an AbortController timeout and maps every possible
 * failure to `null`, so callers never see an exception.
 */
async function fetchJson(url: string, timeoutMs: number, init?: RequestInit): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    if (!response.ok) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function createNet(options: CreateNetOptions = {}): NetApi {
  const baseUrl = options.baseUrl ?? '';
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    get online(): boolean {
      return detectOnline();
    },

    async submitScore(input): Promise<{ accepted: boolean; rank?: number }> {
      if (!detectOnline()) return { accepted: false };
      let body: string;
      try {
        body = JSON.stringify({
          gameId: input.gameId,
          mode: input.mode,
          score: input.score,
          ...(input.seed !== undefined ? { seed: input.seed } : {}),
          ...(input.replay !== undefined ? { replay: input.replay } : {}),
        });
      } catch {
        return { accepted: false };
      }
      const data = await fetchJson(baseUrl + ENDPOINTS.scores, timeoutMs, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      const accepted = ScoreAcceptedSchema.safeParse(data);
      if (accepted.success) return { accepted: true, rank: accepted.data.rank };
      // A structured rejection (429, catalog miss, …) is still "parsed"; both
      // paths degrade to the same client-visible result.
      ScoreRejectedSchema.safeParse(data);
      return { accepted: false };
    },

    async leaderboard(input): Promise<LeaderboardEntry[]> {
      if (!detectOnline()) return [];
      const url = `${baseUrl}${ENDPOINTS.leaderboard}?${leaderboardSearchParams(input).toString()}`;
      const data = await fetchJson(url, timeoutMs);
      const parsed = LeaderboardResponseSchema.safeParse(data);
      if (!parsed.success) return [];
      // The worker omits `isSelf`; the SDK type keeps it optional.
      return parsed.data.entries.map((entry) => ({
        rank: entry.rank,
        name: entry.name,
        score: entry.score,
        mode: entry.mode,
        achievedAt: entry.achievedAt,
        ...(entry.isSelf !== undefined ? { isSelf: entry.isSelf } : {}),
      }));
    },

    async dailySeed(gameId, dateKey): Promise<number | null> {
      if (!detectOnline()) return null;
      const params = new URLSearchParams({ gameId });
      if (dateKey !== undefined) params.set('date', dateKey);
      const data = await fetchJson(`${baseUrl}${ENDPOINTS.dailySeed}?${params.toString()}`, timeoutMs);
      const parsed = DailySeedResponseSchema.safeParse(data);
      if (!parsed.success) return null;
      return parsed.data.seed;
    },
  };
}

export { ENDPOINTS, LIMITS } from './protocol';
