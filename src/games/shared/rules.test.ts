import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampDt,
  computeCrashImpactScore,
  stepDriftScoring,
  generateRunnerSegment,
  computeArenaZoneRadius,
  PORTAL_LEVELS,
  createPortalState,
  stepPortalMove,
  undoPortalMove,
  canAffordBuilding,
  computeElasticKnockback,
  stepSubmarineSurvival,
  computeWaveEnemyCount,
  computeNextPetMood,
} from './rules';

test('clampDt caps large tab-switch deltas safely', () => {
  assert.equal(clampDt(0.016), 0.016);
  assert.equal(clampDt(1.5), 0.05);
  assert.equal(clampDt(-0.2), 0);
});

test('Crash Lab impact score ignores micro taps and scales target rings', () => {
  assert.equal(computeCrashImpactScore(0.8, 2, false), 0);
  assert.equal(computeCrashImpactScore(10, 2, false), 240);
  assert.equal(computeCrashImpactScore(10, 2, true), 540);
});

test('Neon Drift scoring builds combo while drifting at speed', () => {
  const res = stepDriftScoring({ speed: 24, slipAngleRad: 0.4, drifting: true, combo: 1, dt: 0.5 });
  assert.ok(res.pointsDelta > 0);
  assert.ok(res.nextCombo > 1);
  assert.ok(res.nitroGain > 0);
});

test('One More Jump procedural segments always leave at least 1 passable lane', () => {
  for (let i = 0; i < 120; i++) {
    const seg = generateRunnerSegment(i, 4242);
    const blockedCount = seg.lanes.filter((l) => l === 'barrier' || l === 'overhead').length;
    assert.ok(blockedCount <= 2, `Segment ${i} blocked all 3 lanes!`);
  }
});

test('Tiny Arena safe zone shrinks down to minimum floor radius', () => {
  assert.equal(computeArenaZoneRadius(0, 22, 5.5), 22);
  assert.ok(computeArenaZoneRadius(20, 22, 5.5) < 22);
  assert.equal(computeArenaZoneRadius(999, 22, 5.5), 5.5);
});

test('Portal Puzzler teleports across linked portals, reaches goal, and supports undo', () => {
  const lvl = PORTAL_LEVELS[0];
  let s = createPortalState(lvl);
  // Move right onto portalA at (1, 2) -> teleports to portalB at (3, 2)
  s = stepPortalMove(lvl, s, 1, 0);
  assert.equal(s.x, 3);
  assert.equal(s.z, 2);
  assert.equal(s.moves, 1);

  // Move up twice and right once to goal at (4, 0)
  s = stepPortalMove(lvl, s, 0, -1);
  s = stepPortalMove(lvl, s, 0, -1);
  s = stepPortalMove(lvl, s, 1, 0);
  assert.equal(s.won, true);

  // Undo restores previous tile
  const undone = undoPortalMove(s);
  assert.equal(undone.won, false);
  assert.equal(undone.x, 3);
  assert.equal(undone.z, 0);
});

test('Island Forge affordability check respects wood and stone costs', () => {
  assert.equal(canAffordBuilding({ wood: 10, stone: 0 }, 'mill'), true);
  assert.equal(canAffordBuilding({ wood: 15, stone: 4 }, 'quarry'), false);
  assert.equal(canAffordBuilding({ wood: 20, stone: 15 }, 'spire'), true);
});

test('Blob Brawl elastic knockback yields normalized direction vector', () => {
  const kb = computeElasticKnockback(0, 0, 3, 4, 15);
  assert.ok(Math.abs(kb.nx - 0.6) < 1e-6);
  assert.ok(Math.abs(kb.nz - 0.8) < 1e-6);
  assert.equal(kb.impulse, 15);
});

test('Deep Sea Salvage drains oxygen faster at depth and refills at surface', () => {
  const deep = stepSubmarineSurvival(50, 50, 30, false, false, 1);
  assert.ok(deep.oxygen < 50);
  const surf = stepSubmarineSurvival(50, 50, 0, false, true, 1);
  assert.ok(surf.oxygen > 50);
  assert.ok(surf.battery > 50);
});

test('Tower Tactics wave scaling and Pet Planet mood state', () => {
  assert.equal(computeWaveEnemyCount(1), 8);
  assert.equal(computeWaveEnemyCount(5), 20);
  assert.equal(computeNextPetMood(80, 80, false), 'follow');
  assert.equal(computeNextPetMood(40, 20, false), 'sleep');
  assert.equal(computeNextPetMood(40, 80, true), 'happy');
});
