import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CATALOG, filterCatalog, getDailyFeaturedGame } from './catalog';
import {
  getDailySeed,
  reflectVelocity2D,
  computeGolfParRating,
  mixCircuitColors,
  computeShadowMatchScore,
  evaluateBridgeSpan,
  evaluatePowerGridBalance,
  stepMirrorPair,
  resolvePotionRecipe,
  judgeBeatTiming,
} from './rules50';

test('Catalog contains exactly 60 unique Three.js games across all categories', () => {
  assert.equal(GAME_CATALOG.length, 60);
  const ids = new Set(GAME_CATALOG.map((g) => g.id));
  assert.equal(ids.size, 60);
  const categories = new Set(GAME_CATALOG.map((g) => g.category));
  assert.ok(categories.has('physics'));
  assert.ok(categories.has('action'));
  assert.ok(categories.has('puzzle'));
  assert.ok(categories.has('builder'));
  assert.ok(categories.has('strategy'));
  assert.ok(categories.has('creative'));
});

test('Daily seed and featured game are deterministic for a given date', () => {
  const s1 = getDailySeed('2026-12-05');
  const s2 = getDailySeed('2026-12-05');
  const s3 = getDailySeed('2026-12-06');
  assert.equal(s1, s2);
  assert.notEqual(s1, s3);
  assert.equal(getDailyFeaturedGame('2026-12-05').id, getDailyFeaturedGame('2026-12-05').id);
});

test('Portal filterCatalog filters by category, query, favorites, and recent', () => {
  const puzzles = filterCatalog({ category: 'puzzle', query: '', favorites: [], recent: [] });
  assert.ok(puzzles.length >= 10);
  const magnet = filterCatalog({ category: 'all', query: 'magnet', favorites: [], recent: [] });
  assert.equal(magnet.length, 1);
  assert.equal(magnet[0].id, 'magnet-mayhem');
  const favs = filterCatalog({
    category: 'favorites',
    query: '',
    favorites: ['color-circuit', 'pinball-planet'],
    recent: [],
  });
  assert.equal(favs.length, 2);
});

test('Golf reflection physics and par scoring compute expected outputs', () => {
  const bounced = reflectVelocity2D(10, 0, -1, 0, 0.9);
  assert.ok(Math.abs(bounced.vx - -9) < 1e-6);
  assert.equal(computeGolfParRating(1, 3).label, 'Hole in One!');
  assert.equal(computeGolfParRating(2, 3).label, 'Birdie');
});

test('Color Circuit mixes RGB beams accurately', () => {
  assert.equal(mixCircuitColors('red', 'green'), 'yellow');
  assert.equal(mixCircuitColors('red', 'blue'), 'magenta');
  assert.equal(mixCircuitColors('green', 'blue'), 'cyan');
  assert.equal(mixCircuitColors('yellow', 'blue'), 'white');
});

test('Shadow Switch silhouette alignment yields 100 on exact match', () => {
  assert.equal(computeShadowMatchScore(1.2, 1.2, 0.4, 0.4), 100);
  assert.ok(computeShadowMatchScore(1.2, 2.5, 0.4, 0.4) < 85);
});

test('Bridge Builder evaluates budget and structural capacity', () => {
  const pass = evaluateBridgeSpan(['steel', 'cable', 'steel'], 150, 1.4);
  assert.equal(pass.valid, true);
  const fail = evaluateBridgeSpan(['timber', 'timber'], 150, 1.5);
  assert.equal(fail.valid, false);
});

test('Power Grid balance detects overload and battery discharge', () => {
  const ok = evaluatePowerGridBalance(110, 100, 50);
  assert.equal(ok.stable, true);
  const blackOut = evaluatePowerGridBalance(50, 100, 10);
  assert.equal(blackOut.stable, false);
  assert.equal(blackOut.deficit, 40);
});

test('Mirror Dimension moves twin avatars symmetrically in X', () => {
  const res = stepMirrorPair(
    { x: 1, z: 2 },
    { x: 3, z: 2 },
    1,
    0,
    5,
    () => false,
    () => false,
  );
  assert.deepEqual(res.left, { x: 2, z: 2 });
  assert.deepEqual(res.right, { x: 2, z: 2 });
  assert.equal(res.moved, true);
});

test('Potion Lab recipes and Beat Blocks rhythm judgment return expected tiers', () => {
  const phoenix = resolvePotionRecipe(['emberdust', 'sunherb'], true);
  assert.equal(phoenix.name, 'Phoenix Elixir');
  assert.equal(judgeBeatTiming(0.04).grade, 'Perfect');
  assert.equal(judgeBeatTiming(0.13).grade, 'Great');
  assert.equal(judgeBeatTiming(0.35).grade, 'Miss');
});
