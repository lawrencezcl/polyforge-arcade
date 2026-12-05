import type { GameId } from '../types';

// ============================================================================
// Daily Seed & Deterministic Portal Challenge
// ============================================================================

export function getDateKey(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailySeed(dateKey = getDateKey()): number {
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getDailyFeaturedIndex(totalGames: number, dateKey = getDateKey()): number {
  if (totalGames <= 0) return 0;
  return getDailySeed(dateKey) % totalGames;
}

// ============================================================================
// #03 Micro Golf & #09 Cannonball Reflection Physics
// ============================================================================

export function reflectVelocity2D(
  vx: number,
  vz: number,
  nx: number,
  nz: number,
  restitution = 0.86,
): { vx: number; vz: number } {
  const len = Math.hypot(nx, nz) || 1;
  const unx = nx / len;
  const unz = nz / len;
  const dot = vx * unx + vz * unz;
  if (dot >= 0) return { vx, vz };
  return {
    vx: (vx - 2 * dot * unx) * restitution,
    vz: (vz - 2 * dot * unz) * restitution,
  };
}

export function computeGolfParRating(strokes: number, par: number): { label: string; score: number } {
  const diff = strokes - par;
  if (strokes === 1) return { label: 'Hole in One!', score: 500 };
  if (diff <= -2) return { label: 'Eagle', score: 350 };
  if (diff === -1) return { label: 'Birdie', score: 250 };
  if (diff === 0) return { label: 'Par', score: 150 };
  if (diff === 1) return { label: 'Bogey', score: 90 };
  return { label: 'Over Par', score: 50 };
}

// ============================================================================
// #13 Color Circuit: Color Mixing & Power Flow
// ============================================================================

export type CircuitColor = 'none' | 'red' | 'green' | 'blue' | 'yellow' | 'magenta' | 'cyan' | 'white';

export function mixCircuitColors(a: CircuitColor, b: CircuitColor): CircuitColor {
  if (a === 'none') return b;
  if (b === 'none') return a;
  if (a === b) return a;
  const hasR = a === 'red' || a === 'yellow' || a === 'magenta' || a === 'white' || b === 'red' || b === 'yellow' || b === 'magenta' || b === 'white';
  const hasG = a === 'green' || a === 'yellow' || a === 'cyan' || a === 'white' || b === 'green' || b === 'yellow' || b === 'cyan' || b === 'white';
  const hasB = a === 'blue' || a === 'magenta' || a === 'cyan' || a === 'white' || b === 'blue' || b === 'magenta' || b === 'cyan' || b === 'white';
  if (hasR && hasG && hasB) return 'white';
  if (hasR && hasG) return 'yellow';
  if (hasR && hasB) return 'magenta';
  if (hasG && hasB) return 'cyan';
  if (hasR) return 'red';
  if (hasG) return 'green';
  return 'blue';
}

// ============================================================================
// #11 Shadow Switch: Silhouette Orientation Match
// ============================================================================

export function computeShadowMatchScore(
  currentYaw: number,
  targetYaw: number,
  currentPitch: number,
  targetPitch: number,
): number {
  const norm = (rad: number) => {
    let a = rad % (Math.PI * 2);
    if (a > Math.PI) a -= Math.PI * 2;
    if (a < -Math.PI) a += Math.PI * 2;
    return Math.abs(a);
  };
  const dy = norm(currentYaw - targetYaw);
  const dp = norm(currentPitch - targetPitch);
  const err = (dy + dp) / (Math.PI * 2);
  return Math.max(0, Math.min(100, Math.round((1 - err * 1.45) * 100)));
}

// ============================================================================
// #32 Bridge Builder Blitz: Structural Stress & Budget Check
// ============================================================================

export type BridgeMaterial = 'timber' | 'steel' | 'cable';

export const BRIDGE_COSTS: Record<BridgeMaterial, { cost: number; maxLoad: number }> = {
  timber: { cost: 20, maxLoad: 1.0 },
  steel: { cost: 45, maxLoad: 2.4 },
  cable: { cost: 30, maxLoad: 1.75 },
};

export function evaluateBridgeSpan(
  segments: BridgeMaterial[],
  budget: number,
  truckWeight: number,
): { valid: boolean; totalCost: number; minSafetyRatio: number } {
  const totalCost = segments.reduce((acc, s) => acc + BRIDGE_COSTS[s].cost, 0);
  if (segments.length === 0 || totalCost > budget) {
    return { valid: false, totalCost, minSafetyRatio: 0 };
  }
  let minSafetyRatio = 99;
  for (const s of segments) {
    const ratio = BRIDGE_COSTS[s].maxLoad / Math.max(0.2, truckWeight);
    if (ratio < minSafetyRatio) minSafetyRatio = ratio;
  }
  return {
    valid: minSafetyRatio >= 1.0,
    totalCost,
    minSafetyRatio,
  };
}

// ============================================================================
// #40 Power Grid Panic: Supply vs Demand Stability
// ============================================================================

export function evaluatePowerGridBalance(
  supplyMw: number,
  demandMw: number,
  batteryMw: number,
): { deficit: number; overload: number; stable: boolean; nextBattery: number } {
  const diff = supplyMw - demandMw;
  if (diff >= 0 && diff <= 30) {
    return {
      deficit: 0,
      overload: 0,
      stable: true,
      nextBattery: Math.min(100, batteryMw + diff * 0.25),
    };
  }
  if (diff > 30) {
    return {
      deficit: 0,
      overload: diff - 30,
      stable: false,
      nextBattery: Math.min(100, batteryMw + 5),
    };
  }
  const needed = -diff;
  if (batteryMw >= needed) {
    return {
      deficit: 0,
      overload: 0,
      stable: true,
      nextBattery: batteryMw - needed,
    };
  }
  return {
    deficit: needed - batteryMw,
    overload: 0,
    stable: false,
    nextBattery: 0,
  };
}

// ============================================================================
// #44 Mirror Dimension: Symmetrical Dual-Room Stepper
// ============================================================================

export function stepMirrorPair(
  left: { x: number; z: number },
  right: { x: number; z: number },
  dx: number,
  dz: number,
  size: number,
  leftBlocked: (x: number, z: number) => boolean,
  rightBlocked: (x: number, z: number) => boolean,
): { left: { x: number; z: number }; right: { x: number; z: number }; moved: boolean } {
  const nlx = left.x + dx;
  const nlz = left.z + dz;
  // Right chamber mirrors X horizontally
  const nrx = right.x - dx;
  const nrz = right.z + dz;

  const leftOk = nlx >= 0 && nlz >= 0 && nlx < size && nlz < size && !leftBlocked(nlx, nlz);
  const rightOk = nrx >= 0 && nrz >= 0 && nrx < size && nrz < size && !rightBlocked(nrx, nrz);

  const nextLeft = leftOk ? { x: nlx, z: nlz } : left;
  const nextRight = rightOk ? { x: nrx, z: nrz } : right;
  return {
    left: nextLeft,
    right: nextRight,
    moved: leftOk || rightOk,
  };
}

// ============================================================================
// #46 Potion Lab 3D: Ingredient Brewing
// ============================================================================

export type ReagentKind = 'sunherb' | 'mooncrystal' | 'emberdust' | 'dewdrop';

export function resolvePotionRecipe(reagents: ReagentKind[], heated: boolean): {
  name: string;
  colorHex: number;
  points: number;
} {
  const counts: Record<ReagentKind, number> = {
    sunherb: 0,
    mooncrystal: 0,
    emberdust: 0,
    dewdrop: 0,
  };
  for (const r of reagents) counts[r]++;
  if (counts.emberdust >= 1 && counts.sunherb >= 1 && heated) {
    return { name: 'Phoenix Elixir', colorHex: 0xf97316, points: 220 };
  }
  if (counts.mooncrystal >= 1 && counts.dewdrop >= 1 && !heated) {
    return { name: 'Astral Tonic', colorHex: 0x38bdf8, points: 200 };
  }
  if (counts.sunherb >= 1 && counts.dewdrop >= 1) {
    return { name: 'Verdant Draught', colorHex: 0x10b981, points: 170 };
  }
  if (counts.emberdust >= 1 && counts.mooncrystal >= 1 && heated) {
    return { name: 'Nebula Brew', colorHex: 0xa855f7, points: 240 };
  }
  return { name: 'Sparkling Vial', colorHex: 0xfbbf24, points: 90 };
}

// ============================================================================
// #27 Beat Blocks 3D: Rhythm Timing Judgment
// ============================================================================

export function judgeBeatTiming(deltaSec: number): { grade: 'Perfect' | 'Great' | 'Good' | 'Miss'; points: number } {
  const abs = Math.abs(deltaSec);
  if (abs <= 0.08) return { grade: 'Perfect', points: 150 };
  if (abs <= 0.16) return { grade: 'Great', points: 100 };
  if (abs <= 0.25) return { grade: 'Good', points: 50 };
  return { grade: 'Miss', points: 0 };
}

export function isValidExpansionGameId(id: string): id is GameId {
  return id.length > 0;
}
