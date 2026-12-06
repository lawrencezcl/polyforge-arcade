/**
 * Worker bindings. `DB` and `ASSETS` come from `infra/wrangler.jsonc`; `SALT`
 * is a secret (`wrangler secret put SALT`), never a var.
 */
export interface Env {
  /** D1 database (scores + rate-limit events). */
  readonly DB: D1Database;
  /** Secret; the HMAC key for IP hashing. Required for score submission. */
  readonly SALT: string;
  /** Workers Static Assets binding; non-API paths are served by the platform. */
  readonly ASSETS: Fetcher;
  /** Optional override; submissions per game per IP per hour. Default 20. */
  readonly RATE_LIMIT_PER_GAME_PER_HOUR?: string;
}

/** The Worker's own API version, reported by /api/health. */
export const API_VERSION = '1.0.0';

/** Scores older than this are removed by the scheduled job. */
export const SCORE_RETENTION_DAYS = 90;
