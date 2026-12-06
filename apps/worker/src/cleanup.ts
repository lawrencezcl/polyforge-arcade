/**
 * Scheduled maintenance (wrangler `triggers.crons`). Scores are kept for a
 * bounded window so daily/weekly boards stay meaningful and the database
 * stays inside the free tier; the rate-limit table is pruned more often.
 */
import { SCORE_RETENTION_DAYS, type Env } from './env';

const RATE_EVENT_RETENTION_MS = 2 * 60 * 60 * 1000;

/**
 * Deletes scores created more than SCORE_RETENTION_DAYS (90) days ago — a
 * score row feeds the all-time board and the daily/weekly boards alike, so
 * pruning the rows prunes every scope — plus stale rate-limit events.
 */
export async function cleanupOldScores(db: Env['DB'], now: number): Promise<void> {
  const scoreCutoff = now - SCORE_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  await db.prepare('DELETE FROM scores WHERE created_at < ?').bind(scoreCutoff).run();
  await db
    .prepare('DELETE FROM rate_events WHERE at < ?')
    .bind(now - RATE_EVENT_RETENTION_MS)
    .run();
}
