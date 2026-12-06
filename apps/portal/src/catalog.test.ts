import { describe, expect, it } from 'vitest';
import type { GameMetaInput } from '@polyforge/game-sdk';
import { resolveGameMeta } from './catalog';

export function makeMeta(overrides: Partial<GameMetaInput> = {}): GameMetaInput {
  return {
    id: 'demo-game',
    title: 'Demo Game',
    tagline: 'A demo',
    description: 'A demo game for tests.',
    howToPlay: ['Press start'],
    controls: [{ device: 'keyboard', label: 'Arrows to move' }],
    category: 'physics',
    tags: ['demo'],
    difficulty: 'easy',
    media: { poster: 'poster.jpg', thumbnail: 'thumb.jpg', screenshots: ['shot-1.jpg'] },
    theme: { accent: '#000', accent2: '#111', surface: '#222' },
    modes: [{ id: 'classic', name: 'Classic' }],
    version: '1.0.0',
    status: 'flagship',
    devices: ['desktop'],
    orientation: 'landscape',
    ...overrides,
  };
}

describe('resolveGameMeta', () => {
  const files = new Map([
    ['poster.jpg', '/next/assets/poster-abc.jpg'],
    ['thumb.jpg', '/next/assets/thumb-def.jpg'],
    ['shot-1.jpg', '/next/assets/shot-123.jpg'],
  ]);
  const resolve = (file: string): string => files.get(file) ?? '';

  it('maps plain media file names to URLs', () => {
    const input = makeMeta();
    const meta = resolveGameMeta(input, resolve);
    expect(meta.posterUrl).toBe('/next/assets/poster-abc.jpg');
    expect(meta.thumbnailUrl).toBe('/next/assets/thumb-def.jpg');
    expect(meta.screenshotUrls).toEqual(['/next/assets/shot-123.jpg']);
    // The input is not mutated (media stays plain file names).
    expect(input.media.poster).toBe('poster.jpg');
  });

  it('falls back to the poster when no thumbnail exists', () => {
    const meta = resolveGameMeta(makeMeta({ media: { poster: 'poster.jpg' } }), resolve);
    expect(meta.thumbnailUrl).toBe(meta.posterUrl);
    expect(meta.screenshotUrls).toEqual([]);
  });

  it('keeps the rest of the meta untouched', () => {
    const input = makeMeta({ title: 'Kept' });
    const meta = resolveGameMeta(input, resolve);
    expect(meta.title).toBe('Kept');
    expect(meta.modes).toEqual(input.modes);
    expect(meta.theme).toEqual(input.theme);
  });

  it('resolves to empty URLs when media files are missing', () => {
    const meta = resolveGameMeta(makeMeta(), () => '');
    expect(meta.posterUrl).toBe('');
    expect(meta.thumbnailUrl).toBe('');
    expect(meta.screenshotUrls).toEqual(['']);
  });
});
