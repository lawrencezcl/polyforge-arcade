/**
 * Sliding-window rate limit, per client-IP hash and per game.
 *
 * The client IP never leaves this function: it is keyed with HMAC-SHA256
 * under the `SALT` secret and only the hex digest is stored or counted.
 */
import type { Env } from './env';

const WINDOW_MS = 60 * 60 * 1000;

export function rateLimitPerGamePerHour(env: Env): number {
  const parsed = Number(env.RATE_LIMIT_PER_GAME_PER_HOUR ?? 20);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 20;
}

/** HMAC-SHA256(SALT, ip) as lowercase hex. */
export async function ipHash(env: Env, ip: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(env.SALT),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ip));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Records one attempt and returns the number of attempts by the same hash
 * for the same game inside the sliding one-hour window (including this one).
 */
export async function recordAttempt(
  db: Env['DB'],
  hash: string,
  gameId: string,
  epochMs: number
): Promise<number> {
  await db
    .prepare('INSERT INTO rate_events (ip_hash, game_id, at) VALUES (?, ?, ?)')
    .bind(hash, gameId, epochMs)
    .run();
  const row = await db
    .prepare('SELECT COUNT(*) AS attempts FROM rate_events WHERE ip_hash = ? AND game_id = ? AND at > ?')
    .bind(hash, gameId, epochMs - WINDOW_MS)
    .first<{ attempts: number }>();
  return row?.attempts ?? 0;
}

/** The client IP as Cloudflare reports it; tests set the header explicitly. */
export function clientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') ?? 'unknown';
}
