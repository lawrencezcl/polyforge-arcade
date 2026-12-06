import { describe, expect, it } from 'vitest';
import { isDayKey, utcDayKey, utcWeekKey } from '../src/time';

describe('utcDayKey', () => {
  it('formats the UTC calendar day', () => {
    expect(utcDayKey(Date.UTC(2026, 11, 6, 12, 0))).toBe('2026-12-06');
    // 23:59 UTC and 00:01 UTC of the next instant share/straddle days correctly.
    expect(utcDayKey(Date.UTC(2026, 11, 6, 23, 59))).toBe('2026-12-06');
    expect(utcDayKey(Date.UTC(2026, 11, 7, 0, 1))).toBe('2026-12-07');
    // Local-time offsets must not leak into the key.
    expect(utcDayKey(new Date('2026-12-06T00:30:00+09:00').getTime())).toBe('2026-12-05');
  });
});

describe('utcWeekKey', () => {
  it('uses ISO-8601 weeks (Monday start, week 1 contains the first Thursday)', () => {
    expect(utcWeekKey(Date.UTC(2026, 0, 4))).toBe('2026-W01'); // Jan 4 2026, Sunday
    expect(utcWeekKey(Date.UTC(2026, 11, 6))).toBe('2026-W49'); // Dec 6 2026, Sunday
    expect(utcWeekKey(Date.UTC(2026, 11, 7))).toBe('2026-W50'); // Dec 7 2026, Monday
    // A Monday at the year end belongs to the next ISO year.
    expect(utcWeekKey(Date.UTC(2025, 11, 29))).toBe('2026-W01');
    // Thursday rule: Jan 1 2027 is a Friday, so week 1 starts Jan 4.
    expect(utcWeekKey(Date.UTC(2027, 0, 3))).toBe('2026-W53');
    expect(utcWeekKey(Date.UTC(2027, 0, 4))).toBe('2027-W01');
  });

  it('pads the week number', () => {
    expect(utcWeekKey(Date.UTC(2026, 1, 9))).toBe('2026-W07'); // Feb 9 2026, Monday
  });
});

describe('isDayKey', () => {
  it('accepts YYYY-MM-DD only', () => {
    expect(isDayKey('2026-12-06')).toBe(true);
    expect(isDayKey('20261206')).toBe(false);
    expect(isDayKey('2026-12-6')).toBe(false);
    expect(isDayKey('')).toBe(false);
  });
});
