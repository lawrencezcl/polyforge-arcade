import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  clampDt,
  computeCrashImpactScore,
  CRASH_BAY_SPECS,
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
  type PortalLevel,
} from './rules';

function bfsSolvePortalLevel(level: PortalLevel): number {
  const start = createPortalState(level);
  const queue = [start];
  const visited = new Set<string>([`${start.x},${start.z}`]);
  const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.won) return cur.moves;
    for (const [dx, dz] of dirs) {
      const nxt = stepPortalMove(level, cur, dx, dz);
      if (nxt === cur || nxt.dead) continue;
      if (nxt.won) return nxt.moves;
      const key = `${nxt.x},${nxt.z}`;
      if (!visited.has(key)) {
        visited.add(key);
        queue.push(nxt);
      }
    }
  }
  return -1;
}

test('clampDt caps large tab-switch deltas safely', () => {
  assert.equal(clampDt(0.016), 0.016);
  assert.equal(clampDt(1.5), 0.05);
  assert.equal(clampDt(-0.2), 0);
});

test('Crash Lab bay specs escalate armor, moving blockers, and target ratios', () => {
  assert.equal(CRASH_BAY_SPECS.length, 4);
  assert.ok(CRASH_BAY_SPECS[3].requiredRatio > CRASH_BAY_SPECS[0].requiredRatio);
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

test('One More Jump procedural segments always leave at least 1 passable lane across high difficulty', () => {
  for (let i = 0; i < 160; i++) {
    const seg = generateRunnerSegment(i, 4242);
    const blockedCount = seg.lanes.filter((l) => l === 'barrier' || l === 'overhead').length;
    assert.ok(blockedCount <= 2, `Segment ${i} blocked all 3 lanes!`);
  }
});

test('Tiny Arena safe zone shrinks down to minimum floor radius', () => {
  assert.equal(computeArenaZoneRadius(0, 22, 4.5), 22);
  assert.ok(computeArenaZoneRadius(20, 22, 4.5) < 22);
  assert.equal(computeArenaZoneRadius(999, 22, 4.5), 4.5);
});

test('All 5 Portal Puzzler chambers are solvable via BFS and support undo', () => {
  assert.equal(PORTAL_LEVELS.length, 5);
  for (const lvl of PORTAL_LEVELS) {
    const minMoves = bfsSolvePortalLevel(lvl);
    assert.ok(minMoves > 0, `Portal level ${lvl.id} (${lvl.name}) has no valid solution!`);
  }
  const lvl = PORTAL_LEVELS[0];
  let s = createPortalState(lvl);
  s = stepPortalMove(lvl, s, 1, 0);
  assert.equal(s.x, 3);
  assert.equal(s.z, 2);
  const undone = undoPortalMove(s);
  assert.equal(undone.x, 0);
  assert.equal(undone.z, 2);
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

test('Deep Sea Salvage drains oxygen faster at depth and with stage multiplier', () => {
  const shallow = stepSubmarineSurvival(50, 50, 5, false, false, 1, 1);
  const deep = stepSubmarineSurvival(50, 50, 30, false, false, 1, 1.35);
  assert.ok(deep.oxygen < shallow.oxygen);
  const surf = stepSubmarineSurvival(50, 50, 0, false, true, 1);
  assert.ok(surf.oxygen > 50);
  assert.ok(surf.battery > 50);
});

test('Tower Tactics wave scaling and Pet Planet mood state', () => {
  assert.equal(computeWaveEnemyCount(1), 9);
  assert.equal(computeWaveEnemyCount(5), 21);
  assert.equal(computeNextPetMood(80, 80, false), 'follow');
  assert.equal(computeNextPetMood(40, 20, false), 'sleep');
  assert.equal(computeNextPetMood(40, 80, true), 'happy');
});
