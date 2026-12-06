-- Polyforge scores schema (D1 / SQLite).
-- Idempotent enough for wrangler d1 migrations (they run once, tracked).

CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  -- REAL: scoreRange bounds may be fractional.
  score REAL NOT NULL,
  name TEXT NOT NULL DEFAULT 'anon',
  -- HMAC-SHA256(SALT, client IP); the raw IP is never stored.
  ip_hash TEXT NOT NULL,
  -- UTC bucket keys, precomputed at write time: 'YYYY-MM-DD' / 'YYYY-Www'.
  day TEXT NOT NULL,
  week TEXT NOT NULL,
  -- Epoch milliseconds.
  created_at INTEGER NOT NULL
);

-- All-time board: (game, mode) then ordered scan on score.
CREATE INDEX IF NOT EXISTS idx_scores_board ON scores (game_id, mode, score);

-- Daily board and the "better scores" rank query within a day.
CREATE INDEX IF NOT EXISTS idx_scores_day ON scores (game_id, mode, day, score);

-- Weekly board.
CREATE INDEX IF NOT EXISTS idx_scores_week ON scores (game_id, mode, week, score);

-- Retention job (90 days), covered by created_at.
CREATE INDEX IF NOT EXISTS idx_scores_created ON scores (created_at);

CREATE TABLE IF NOT EXISTS rate_events (
  ip_hash TEXT NOT NULL,
  game_id TEXT NOT NULL,
  at INTEGER NOT NULL
);

-- Sliding-window count for one IP hash and game.
CREATE INDEX IF NOT EXISTS idx_rate_window ON rate_events (ip_hash, game_id, at);

-- Cron pruning of old rate events.
CREATE INDEX IF NOT EXISTS idx_rate_at ON rate_events (at);
