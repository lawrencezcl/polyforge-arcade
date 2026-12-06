/**
 * Scheduled maintenance (wrangler `triggers.crons`).
 *
 * Scores feed three scopes from one table (all / daily / weekly), so rows can
 * NOT be pruned by age alone — that would erase the all-time board's history.
 * Instead, for every (game, mode) in the catalog, rows older than
 * SCORE_RETENTION_DAYS survive only when they sit inside that board's top 100
 * (direction per the mode's `scoring`; ties broken in favour of the earlier
 * score). Rate-limit events are pruned on a shorter window.
 */
import { catalog } from './catalog';
import { SCORE_RETENTION_DAYS, type Env } from './env';

const RATE_EVENT_RETENTION_MS = 2 * 60 * 60 * 1000;
const TOP_BOARD_ROWS = 100;

/**
 * @returns how many score rows were deleted (for tests).
 */
export async function cleanupOldScores(db: Env['DB'], now: number): Promise<number> {
  const scoreCutoff = now - SCORE_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  await db
    .prepare('DELETE FROM rate_events WHERE at < ?')
    .bind(now - RATE_EVENT_RETENTION_MS)
    .run();

  let deleted = 0;
  for (const game of catalog.games) {
    for (const mode of game.modes) {
      const order = mode.scoring === 'lower' ? 'score ASC' : 'score DESC';
      // LIMIT is a fixed constant, not user input, so string substitution is safe.
      const top = await db
        .prepare(
          `SELECT id FROM scores WHERE game_id = ? AND mode = ? ORDER BY ${order}, created_at ASC LIMIT ${TOP_BOARD_ROWS}`
        )
        .bind(game.id, mode.id)
        .all<{ id: number }>();
      const keepIds = (top.results ?? []).map((row) => row.id);
      const sql =
        keepIds.length > 0
          ? `DELETE FROM scores WHERE game_id = ? AND mode = ? AND created_at < ? AND id NOT IN (${keepIds
              .map(() => '?')
              .join(',')})`
          : 'DELETE FROM scores WHERE game_id = ? AND mode = ? AND created_at < ?';
      const result = await db
        .prepare(sql)
        .bind(game.id, mode.id, scoreCutoff, ...keepIds)
        .run();
      deleted += countDeleted(result?.meta);
    }
  }
  return deleted;
}

/** D1 reports `meta.changes` for writes; the fake reports success only. */
function countDeleted(meta: unknown): number {
  if (meta && typeof meta === 'object' && 'changes' in meta) {
    const changes = (meta as { changes?: unknown }).changes;
    return typeof changes === 'number' ? changes : 0;
  }
  return 0;
}
