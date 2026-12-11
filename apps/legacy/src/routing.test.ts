import { describe, expect, it } from 'vitest';
import { parseLegacyRoute, canonicalDeepLink, gamePagePath, playPagePath } from './routing';

describe('parseLegacyRoute', () => {
  it('serves the lobby at / and /games', () => {
    expect(parseLegacyRoute('https://madeplay.fun/').kind).toBe('lobby');
    expect(parseLegacyRoute('https://madeplay.fun/games').kind).toBe('lobby');
    expect(parseLegacyRoute('https://madeplay.fun/games/').kind).toBe('lobby');
  });

  it('treats /play/<slug> as a game, with or without a trailing slash', () => {
    expect(parseLegacyRoute('https://madeplay.fun/play/neon-drift')).toEqual({
      kind: 'play',
      gameId: 'neon-drift',
    });
    expect(parseLegacyRoute('https://madeplay.fun/play/neon-drift/')).toEqual({
      kind: 'play',
      gameId: 'neon-drift',
    });
  });

  it('keeps the app out of prerendered landing pages', () => {
    expect(parseLegacyRoute('https://madeplay.fun/games/crash-lab')).toEqual({
      kind: 'landing',
      slug: 'crash-lab',
    });
  });

  it('does not treat an unknown slug as a game', () => {
    expect(parseLegacyRoute('https://madeplay.fun/play/not-a-game')).toEqual({ kind: 'lobby' });
    expect(parseLegacyRoute('https://madeplay.fun/games/not-a-game')).toEqual({ kind: 'lobby' });
  });

  it('still understands the legacy ?game= deep link', () => {
    expect(parseLegacyRoute('https://madeplay.fun/?game=tiny-arena')).toEqual({
      kind: 'play',
      gameId: 'tiny-arena',
    });
    expect(parseLegacyRoute('https://madeplay.fun/?game=nope')).toEqual({ kind: 'lobby' });
  });

  it('survives malformed input', () => {
    expect(parseLegacyRoute('http://[::1').kind).toBe('lobby');
  });
});

describe('canonicalDeepLink', () => {
  it('rewrites a known ?game= link to its play URL', () => {
    expect(canonicalDeepLink('https://madeplay.fun/?game=crash-lab')).toBe('/play/crash-lab');
    expect(canonicalDeepLink('https://madeplay.fun/?game=crash-lab&autostart=1')).toBe(
      '/play/crash-lab'
    );
  });

  it('leaves canonical URLs alone', () => {
    expect(canonicalDeepLink('https://madeplay.fun/')).toBeNull();
    expect(canonicalDeepLink('https://madeplay.fun/play/crash-lab')).toBeNull();
    expect(canonicalDeepLink('https://madeplay.fun/?game=unknown')).toBeNull();
  });
});

describe('path builders', () => {
  it('uses one URL shape everywhere', () => {
    expect(gamePagePath('crash-lab')).toBe('/games/crash-lab');
    expect(playPagePath('crash-lab')).toBe('/play/crash-lab');
  });
});
