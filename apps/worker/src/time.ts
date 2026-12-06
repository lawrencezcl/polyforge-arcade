/**
 * UTC time keys used by the leaderboard scopes and the daily seed. The daily
 * seed itself comes from `packages/game-sdk/src/daily.ts` (the one shared
 * implementation); these helpers only name the buckets rows are stored in.
 */

/** 'YYYY-MM-DD' for the UTC day containing `epochMs`. */
export function utcDayKey(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 10);
}

/**
 * 'YYYY-Www' ISO-8601 week (weeks start Monday; week 1 contains the first
 * Thursday of the year) for the UTC instant.
 */
export function utcWeekKey(epochMs: number): string {
  const date = new Date(epochMs);
  // UTC calendar date, then find the Thursday of that ISO week.
  const day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const dayOfWeek = (new Date(day).getUTCDay() + 6) % 7; // Monday = 0
  const thursday = day + (3 - dayOfWeek) * 86_400_000;
  const thursdayDate = new Date(thursday);
  const isoYear = thursdayDate.getUTCFullYear();
  const week1Thursday = utcThursdayOfIsoYear(isoYear);
  const week = Math.round((thursday - week1Thursday) / (7 * 86_400_000)) + 1;
  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

function utcThursdayOfIsoYear(isoYear: number): number {
  // Jan 4 is always in ISO week 1; find that week's Thursday.
  const jan4 = Date.UTC(isoYear, 0, 4);
  const dayOfWeek = (new Date(jan4).getUTCDay() + 6) % 7;
  return jan4 + (3 - dayOfWeek) * 86_400_000;
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** True for strings a client may pass as a `date` parameter. */
export function isDayKey(value: string): boolean {
  return DAY_PATTERN.test(value);
}
