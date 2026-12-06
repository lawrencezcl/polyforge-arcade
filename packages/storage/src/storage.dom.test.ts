// @vitest-environment jsdom
// DOM-only behaviour of the storage package: the real localStorage default
// backend and the OS reduced-motion fallback.
import { describe, expect, it, vi } from 'vitest';
import { createSettingsStore, resolveReducedMotion } from './index';

describe('default localStorage backend', () => {
  it('persists settings across store instances via window.localStorage', () => {
    const key = 'polyforge.save.settings';
    localStorage.removeItem(key);
    try {
      const store = createSettingsStore();
      store.set({ quality: 'high', musicVolume: 0.25 });
      const reloaded = createSettingsStore();
      expect(reloaded.get()).toMatchObject({ quality: 'high', musicVolume: 0.25 });
    } finally {
      localStorage.removeItem(key);
    }
  });

  it('survives garbage written directly into localStorage', () => {
    const key = 'polyforge.save.settings';
    localStorage.setItem(key, '{{{');
    try {
      const store = createSettingsStore();
      expect(store.get().quality).toBe('auto');
    } finally {
      localStorage.removeItem(key);
    }
  });
});

describe('resolveReducedMotion OS fallback', () => {
  it('null follows prefers-reduced-motion', () => {
    const original = window.matchMedia;
    try {
      window.matchMedia = vi.fn().mockReturnValue({ matches: true });
      expect(resolveReducedMotion({ reducedMotion: null })).toBe(true);
      window.matchMedia = vi.fn().mockReturnValue({ matches: false });
      expect(resolveReducedMotion({ reducedMotion: null })).toBe(false);
    } finally {
      window.matchMedia = original;
    }
  });
});
