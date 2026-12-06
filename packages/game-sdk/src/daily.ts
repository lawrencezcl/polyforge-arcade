/**
 * The one implementation of "which day is it" and "which seed belongs to a day".
 *
 * Clients reach these through `@polyforge/rng` (which re-exports them) and the
 * leaderboard API imports this file directly, so a daily course can be verified
 * without trusting the client. Keep it dependency-free and deterministic.
 */

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    const options: Intl.DateTimeFormatOptions = {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    };
    try {
      formatter = new Intl.DateTimeFormat('en-US', { ...options, timeZone });
    } catch {
      // An unknown zone name would make every call throw; fall back to UTC.
      formatter = new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' });
    }
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** 'YYYY-MM-DD' for `date` in `timeZone` (an IANA zone such as `Asia/Shanghai`; the local zone by default). */
export function dateKey(date: Date = new Date(), timeZone?: string): string {
  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
  const parts = formatterFor(zone).formatToParts(date);
  const field = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${field('year')}-${field('month')}-${field('day')}`;
}

/** FNV-1a over a string followed by a final avalanche; always a uint32. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  value ^= value >>> 16;
  value = Math.imul(value, 0x85ebca6b);
  value ^= value >>> 13;
  value = Math.imul(value, 0xc2b2ae35);
  value ^= value >>> 16;
  return value >>> 0;
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A stable uint32 for a game and a calendar day. The day is the UTC calendar
 * day, so every player and the server agree on today's course whatever their
 * time zone. Pass a 'YYYY-MM-DD' string to ask about that specific day.
 */
export function dailySeed(gameId: string, date: Date | string = new Date()): number {
  const day = typeof date === 'string' ? date : dateKey(date, 'UTC');
  if (!DAY_PATTERN.test(day)) throw new Error(`dailySeed: expected a 'YYYY-MM-DD' day, got "${day}"`);
  return hash(`${gameId}:${day}`);
}
