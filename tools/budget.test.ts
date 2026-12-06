import { describe, expect, it } from 'vitest';
import {
  brotliSize,
  budgets,
  collectManifestFiles,
  evaluateBudgets,
  findNamedChunkFiles,
  formatBudgetReport,
  mediaFilesByGame,
} from './budget.mjs';

const KB = 1024;

describe('evaluateBudgets', () => {
  it('passes when hard budgets are within limits and targets are met', () => {
    const { rows, ok } = evaluateBudgets({
      firstScreen: [{ name: 'index.html', bytes: 60 * KB }],
      engineBlock: [{ name: 'engine.js', bytes: 300 * KB }],
      flagship: [{ name: 'mini-golf', bytes: 4 * KB * KB }],
    });
    expect(ok).toBe(true);
    expect(rows.map((row) => row.status)).toEqual(['pass', 'pass', 'pass']);
  });

  it('fails only on hard budgets, reports target overflow separately', () => {
    const { rows, ok } = evaluateBudgets({
      firstScreen: [{ name: 'index.html', bytes: 200 * KB }],
      engineBlock: [{ name: 'engine.js', bytes: 400 * KB }],
      flagship: [],
    });
    expect(ok).toBe(false);
    expect(rows[0]?.status).toBe('fail');
    expect(rows[1]?.status).toBe('over-target');
    expect(rows[2]?.status).toBe('empty');
  });

  it('treats empty groups as n/a, not failures', () => {
    const { rows, ok } = evaluateBudgets({});
    expect(ok).toBe(true);
    expect(rows.every((row) => row.status === 'empty')).toBe(true);
  });

  it('fails the flagship budget when one game exceeds 5 MB', () => {
    const { rows, ok } = evaluateBudgets({
      flagship: [
        { name: 'mini-golf', bytes: 3 * KB * KB },
        { name: 'neon-drift', bytes: 6 * KB * KB },
      ],
    });
    expect(ok).toBe(false);
    expect(rows[2]?.status).toBe('fail');
  });

  it('keeps the documented thresholds', () => {
    const byId = Object.fromEntries(budgets().map((budget) => [budget.id, budget]));
    expect(byId.firstScreen?.limitBytes).toBe(150 * KB);
    expect(byId.engineBlock?.targetBytes).toBe(350 * KB);
    expect(byId.flagship?.limitBytes).toBe(5 * KB * KB);
    expect(byId.firstScreen?.severity).toBe('hard');
    expect(byId.engineBlock?.severity).toBe('target');
  });
});

describe('formatBudgetReport', () => {
  it('prints items and verdicts', () => {
    const report = formatBudgetReport(
      evaluateBudgets({ firstScreen: [{ name: 'assets/index.js', bytes: 200 * KB }] })
    );
    expect(report).toContain('FAIL');
    expect(report).toContain('assets/index.js');
    expect(report).toContain('200.0 KB');
    const passing = formatBudgetReport(
      evaluateBudgets({ firstScreen: [{ name: 'assets/index.js', bytes: 2 * KB }] })
    );
    expect(passing).toContain('pass');
  });
});

describe('manifest helpers', () => {
  const manifest = {
    'index.html': {
      file: 'assets/index-a.js',
      isEntry: true,
      imports: ['_shared-b.js'],
      css: ['assets/index.css'],
    },
    'src/heavy.ts': { file: 'assets/heavy-c.js', name: 'engine', imports: [] },
    '_shared-b.js': {
      file: 'assets/shared-b.js',
      name: 'shared',
      imports: ['src/heavy.ts'],
      assets: ['assets/pic.png'],
    },
    'games/demo/media/poster.jpg': { file: 'assets/poster-abc.jpg' },
    'games/demo/media/shot.jpg': { file: 'assets/shot-def.jpg' },
  };

  it('collects transitive files from the entry', () => {
    expect(collectManifestFiles(manifest, 'index.html')).toEqual([
      'assets/index-a.js',
      'assets/index.css',
      'assets/shared-b.js',
      'assets/pic.png',
      'assets/heavy-c.js',
    ]);
  });

  it('returns [] for unknown keys', () => {
    expect(collectManifestFiles(manifest, 'nope')).toEqual([]);
  });

  it('finds named chunks', () => {
    expect(findNamedChunkFiles(manifest, 'engine')).toEqual(['assets/heavy-c.js']);
    expect(findNamedChunkFiles(manifest, 'missing')).toEqual([]);
  });

  it('attributes media files to games via manifest keys', () => {
    const map = mediaFilesByGame(manifest, [
      { slug: 'demo', meta: { media: { poster: 'poster.jpg', screenshots: ['shot.jpg'] } } },
    ]);
    expect(map.get('demo')).toEqual(['assets/poster-abc.jpg', 'assets/shot-def.jpg']);
  });

  it('falls back to name-prefix matching when manifest keys are absent', () => {
    const partial = {
      'games/demo/media/poster.jpg': { file: 'assets/poster-abc.jpg' },
      'other.js': { file: 'assets/shot-999.jpg' },
    };
    const map = mediaFilesByGame(partial, [
      { slug: 'demo', meta: { media: { poster: 'poster.jpg', screenshots: ['shot.jpg'] } } },
    ]);
    expect(map.get('demo')).toEqual(['assets/poster-abc.jpg', 'assets/shot-999.jpg']);
  });
});

describe('brotliSize', () => {
  it('compresses repetitive content well and reports bytes', () => {
    const text = Buffer.from('x'.repeat(10_000));
    expect(brotliSize(text)).toBeLessThan(100);
    expect(brotliSize(Buffer.from(''))).toBe(1);
  });
});
