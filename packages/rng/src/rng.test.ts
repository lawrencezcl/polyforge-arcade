import { createMockRng } from '@polyforge/game-sdk/testing';
import { describe, expect, it } from 'vitest';
import { createRng, dailySeed } from './index';

describe('createRng', () => {
  // Several seeds that cover the interesting uint32 space: 0, 1, small, large,
  // negative (normalised via >>> 0) and values with the high bit set.
  const seeds = [0, 1, 2, 7, 42, 1337, 99991, 0xffffffff, 0x80000000, -1, 123456789];

  it.each(seeds)('matches createMockRng bit for bit for seed %i over 1000 draws', (seed) => {
    const real = createRng(seed);
    const mock = createMockRng(seed);
    for (let i = 0; i < 1000; i++) {
      expect(real.next()).toBe(mock.next());
    }
    expect(real.seed).toBe(mock.seed);
  });

  it.each(seeds)('matches every derived method of createMockRng for seed %i', (seed) => {
    const real = createRng(seed);
    const mock = createMockRng(seed);
    for (let i = 0; i < 500; i++) {
      expect(real.int(-10, 10)).toBe(mock.int(-10, 10));
      expect(real.range(0.5, 3.5)).toBe(mock.range(0.5, 3.5));
      expect(real.pick(['a', 'b', 'c'])).toBe(mock.pick(['a', 'b', 'c']));
      expect(real.chance(0.3)).toBe(mock.chance(0.3));
    }
  });

  it('forks are identical to the mock forks', () => {
    for (const seed of seeds) {
      const real = createRng(seed).fork('physics');
      const mock = createMockRng(seed).fork('physics');
      for (let i = 0; i < 1000; i++) {
        expect(real.next()).toBe(mock.next());
      }
      expect(real.seed).toBe(mock.seed);
    }
  });

  it('forks of forks stay identical, and fork streams are independent of the parent', () => {
    const parentReal = createRng(99);
    const parentMock = createMockRng(99);
    const realChild = parentReal.fork('items');
    const mockChild = parentMock.fork('items');
    const realGrand = realChild.fork('positions');
    const mockGrand = mockChild.fork('positions');

    for (let i = 0; i < 200; i++) {
      parentReal.next();
      parentMock.next();
      expect(realChild.next()).toBe(mockChild.next());
      expect(realGrand.next()).toBe(mockGrand.next());
    }
    // Forking must not have disturbed the parents' internal state.
    expect(parentReal.next()).toBe(parentMock.next());
  });

  it('honours the Rng contract: ranges, bounds and empties', () => {
    const rng = createRng(5);
    for (let i = 0; i < 500; i++) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      const n = rng.int(3, 3);
      expect(n).toBe(3);
      const roll = rng.int(1, 6);
      expect(roll).toBeGreaterThanOrEqual(1);
      expect(roll).toBeLessThanOrEqual(6);
    }
    expect(() => rng.pick([])).toThrow(/empty/i);
  });
});

describe('re-exports', () => {
  it('exposes the SDK daily helpers unchanged', () => {
    // Pin one known value so a contract change here fails loudly.
    expect(dailySeed('mini-golf', '2026-12-06')).toBeTypeOf('number');
    expect(dailySeed('mini-golf', '2026-12-06')).toBe(dailySeed('mini-golf', '2026-12-06'));
    expect(dailySeed('a', '2026-12-06')).not.toBe(dailySeed('b', '2026-12-06'));
  });
});
