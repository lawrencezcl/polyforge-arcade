import { test } from 'vitest';
import assert from 'node:assert/strict';
import { GAME_CATALOG, filterCatalog, getDailyFeaturedGame } from './catalog';
import {
  getDailySeed,
  reflectVelocity2D,
  computeGolfParRating,
  GOLF_HOLE_SPECS,
  mixCircuitColors,
  CIRCUIT_PUZZLES,
  evaluateCircuitBoard,
  computeShadowMatchScore,
  SHADOW_STAGE_SPECS,
  evaluateBridgeSpan,
  evaluateBridgeAxleLoads,
  BRIDGE_STAGE_SPECS,
  evaluatePowerGridBalance,
  MIRROR_LEVELS,
  stepMirrorPair,
  resolvePotionRecipe,
  WEATHER_TARGET_SPECS,
  matchesWeatherTarget,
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

test('Micro Golf holes include 4 distinct layouts with sand/water/moving gates', () => {
  assert.equal(GOLF_HOLE_SPECS.length, 4);
  assert.ok(GOLF_HOLE_SPECS.some((h) => h.waters.length > 0));
  assert.ok(GOLF_HOLE_SPECS.some((h) => h.movingGate !== undefined));
  const bounced = reflectVelocity2D(10, 0, -1, 0, 0.9);
  assert.ok(Math.abs(bounced.vx - -9) < 1e-6);
  assert.equal(computeGolfParRating(1, 3).label, 'Hole in One!');
  assert.equal(computeGolfParRating(2, 3).label, 'Birdie');
});

test('Color Circuit RGB mixing and all 3 logic puzzle boards are solvable', () => {
  assert.equal(mixCircuitColors('red', 'green'), 'yellow');
  assert.equal(mixCircuitColors('red', 'blue'), 'magenta');
  assert.equal(mixCircuitColors('green', 'blue'), 'cyan');
  assert.equal(mixCircuitColors('yellow', 'blue'), 'white');

  // Verify Board 1 solution: (1,0)=0, (2,0)=2, (2,1)=2 (N-S-W)
  const b1 = CIRCUIT_PUZZLES[0];
  const s1 = b1.cells.map((c) => ({
    ...c,
    rot: c.gx === 1 && c.gz === 0 ? 0 : c.gx === 2 && c.gz === 0 ? 2 : c.gx === 2 && c.gz === 1 ? 2 : c.initRot,
  }));
  assert.equal(evaluateCircuitBoard(b1.cols, b1.rows, s1).solved, true);

  // Verify Board 2 solution: (1,0)=3 (N-E-W), (2,0)=0, (1,1)=1 (E-S-W), (2,1)=0, (1,2)=3 (W-N)
  const b2 = CIRCUIT_PUZZLES[1];
  const s2 = b2.cells.map((c) => ({
    ...c,
    rot:
      c.gx === 1 && c.gz === 0
        ? 3
        : c.gx === 2 && c.gz === 0
          ? 0
          : c.gx === 1 && c.gz === 1
            ? 1
            : c.gx === 2 && c.gz === 1
              ? 0
              : c.gx === 1 && c.gz === 2
                ? 3
                : c.initRot,
  }));
  assert.equal(evaluateCircuitBoard(b2.cols, b2.rows, s2).solved, true);

  // Verify Board 3 solution: straight=0, (2,0)=2, (2,2)=3
  const b3 = CIRCUIT_PUZZLES[2];
  const s3 = b3.cells.map((c) => ({
    ...c,
    rot:
      c.kind === 'straight'
        ? 0
        : c.gx === 2 && c.gz === 0
          ? 2
          : c.gx === 2 && c.gz === 2
            ? 3
            : c.initRot,
  }));
  assert.equal(evaluateCircuitBoard(b3.cols, b3.rows, s3).solved, true);
});

test('Shadow Switch stages tighten thresholds across 4 glyphs', () => {
  assert.equal(SHADOW_STAGE_SPECS.length, 4);
  assert.ok(SHADOW_STAGE_SPECS[3].threshold > SHADOW_STAGE_SPECS[0].threshold);
  assert.equal(computeShadowMatchScore(1.2, 1.2, 0.4, 0.4), 100);
  assert.ok(computeShadowMatchScore(1.2, 2.5, 0.4, 0.4) < 85);
});

test('Bridge Builder multi-stage contracts force selective steel/cable budgeting', () => {
  assert.equal(BRIDGE_STAGE_SPECS.length, 3);
  const [s1, s2, s3] = BRIDGE_STAGE_SPECS;

  // Stage 1: timber+cable+cable+timber = $100 <= $115 passes; all-steel = $180 fails budget
  assert.equal(evaluateBridgeAxleLoads(['timber', 'cable', 'cable', 'timber'], s1.budget, s1.axleLoads).valid, true);
  assert.equal(evaluateBridgeAxleLoads(['steel', 'steel', 'steel', 'steel'], s1.budget, s1.axleLoads).valid, false);
  assert.equal(evaluateBridgeAxleLoads(['timber', 'timber', 'timber', 'timber'], s1.budget, s1.axleLoads).valid, false);

  // Stage 2: cable+steel+steel+cable = $150 <= $155 passes; all-steel = $180 fails budget; cable in center fails
  assert.equal(evaluateBridgeAxleLoads(['cable', 'steel', 'steel', 'cable'], s2.budget, s2.axleLoads).valid, true);
  assert.equal(evaluateBridgeAxleLoads(['steel', 'steel', 'steel', 'steel'], s2.budget, s2.axleLoads).valid, false);
  assert.equal(evaluateBridgeAxleLoads(['cable', 'cable', 'cable', 'cable'], s2.budget, s2.axleLoads).valid, false);

  // Stage 3: cable+steel+steel+steel+cable = $195 <= $205 passes; all-steel = $225 fails budget; timber fails
  assert.equal(
    evaluateBridgeAxleLoads(['cable', 'steel', 'steel', 'steel', 'cable'], s3.budget, s3.axleLoads).valid,
    true,
  );
  assert.equal(
    evaluateBridgeAxleLoads(['steel', 'steel', 'steel', 'steel', 'steel'], s3.budget, s3.axleLoads).valid,
    false,
  );
  const midPass = evaluateBridgeSpan(['steel', 'steel'], 100, s2.axleLoads[1]);
  assert.equal(midPass.valid, true);
});

test('Power Grid balance detects overload and battery discharge', () => {
  const ok = evaluatePowerGridBalance(110, 100, 50);
  assert.equal(ok.stable, true);
  const blackOut = evaluatePowerGridBalance(50, 100, 10);
  assert.equal(blackOut.stable, false);
  assert.equal(blackOut.deficit, 40);
});

test('Mirror Dimension provides 3 escalating solvable puzzles without stepping on hazards', () => {
  assert.equal(MIRROR_LEVELS.length, 3);
  for (const level of MIRROR_LEVELS) {
    const leftSet = new Set(level.leftWalls);
    const rightSet = new Set(level.rightWalls);
    const hazardSet = new Set(level.hazards);
    const seen = new Set<string>();
    const queue: Array<{ l: { x: number; z: number }; r: { x: number; z: number }; steps: number }> = [
      { l: level.leftStart, r: level.rightStart, steps: 0 },
    ];
    let solvedAt = -1;
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (
        cur.l.x === level.leftGoal.x &&
        cur.l.z === level.leftGoal.z &&
        cur.r.x === level.rightGoal.x &&
        cur.r.z === level.rightGoal.z
      ) {
        solvedAt = cur.steps;
        break;
      }
      for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const next = stepMirrorPair(
          cur.l,
          cur.r,
          dx,
          dz,
          level.size,
          (x, z) => leftSet.has(`${x},${z}`),
          (x, z) => rightSet.has(`${x},${z}`),
        );
        if (hazardSet.has(`${next.left.x},${next.left.z}`) || hazardSet.has(`${next.right.x},${next.right.z}`)) {
          continue;
        }
        const key = `${next.left.x},${next.left.z}|${next.right.x},${next.right.z}`;
        if (!seen.has(key)) {
          seen.add(key);
          queue.push({ l: next.left, r: next.right, steps: cur.steps + 1 });
        }
      }
    }
    assert.ok(solvedAt > 0, `Mirror level ${level.level} (${level.name}) should be solvable cleanly`);
  }
});

test('Weather contracts, Potion Lab recipes, and Beat Blocks rhythm judgment work accurately', () => {
  assert.equal(matchesWeatherTarget(28, 80, 55, WEATHER_TARGET_SPECS[0]), true);
  assert.equal(matchesWeatherTarget(0, 80, 55, WEATHER_TARGET_SPECS[0]), false);
  const phoenix = resolvePotionRecipe(['emberdust', 'sunherb'], true);
  assert.equal(phoenix.name, 'Phoenix Elixir');
  assert.equal(judgeBeatTiming(0.04).grade, 'Perfect');
  assert.equal(judgeBeatTiming(0.13).grade, 'Great');
  assert.equal(judgeBeatTiming(0.35).grade, 'Miss');
});
