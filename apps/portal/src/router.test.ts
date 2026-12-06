import { describe, expect, it } from 'vitest';
import { matchRoute, stripBase } from './router';

describe('stripBase', () => {
  it('removes the /next/ prefix', () => {
    expect(stripBase('/next/', '/next/')).toBe('');
    expect(stripBase('/next/games', '/next/')).toBe('games');
    expect(stripBase('/next/game/mg/extra-slashes/', '/next/')).toBe('game/mg/extra-slashes');
  });

  it('handles the root base', () => {
    expect(stripBase('/', '/')).toBe('');
    expect(stripBase('/games', '/')).toBe('games');
  });

  it('drops query and hash parts', () => {
    expect(stripBase('/next/games?x=1#top', '/next/')).toBe('games');
  });

  it('leaves foreign paths untouched', () => {
    expect(stripBase('/other/games', '/next/')).toBe('/other/games');
  });
});

describe('matchRoute', () => {
  it('matches all portal routes', () => {
    expect(matchRoute('/next/', '/next/')).toEqual({ name: 'home' });
    expect(matchRoute('/next', '/next/')).toEqual({ name: 'home' });
    expect(matchRoute('/next/games', '/next/')).toEqual({ name: 'games' });
    expect(matchRoute('/next/game/mini-golf', '/next/')).toEqual({ name: 'game', slug: 'mini-golf' });
    expect(matchRoute('/next/category/physics', '/next/')).toEqual({ name: 'category', slug: 'physics' });
  });

  it('falls back to notFound for unknown shapes', () => {
    expect(matchRoute('/next/what/is/this', '/next/')).toEqual({ name: 'notFound' });
    expect(matchRoute('/next/game/', '/next/')).toEqual({ name: 'notFound' });
    expect(matchRoute('/next/gamified', '/next/')).toEqual({ name: 'notFound' });
  });

  it('matches deep links without trailing slash', () => {
    expect(matchRoute('/next/game/x', '/next/')).toEqual({ name: 'game', slug: 'x' });
    expect(matchRoute('/next/games/', '/next/')).toEqual({ name: 'games' });
  });
});
