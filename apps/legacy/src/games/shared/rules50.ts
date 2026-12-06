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
// #07 Micro Golf Worlds & #09 Cannonball Reflection Physics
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

export interface GolfHoleSpec {
  hole: number;
  name: string;
  par: number;
  maxStrokes: number;
  start: [number, number];
  cup: [number, number];
  walls: Array<{ x: number; z: number; w: number; d: number }>;
  sands: Array<{ x: number; z: number; r: number }>;
  waters: Array<{ x: number; z: number; w: number; d: number }>;
  movingGate?: { x: number; z: number; ampX: number; speed: number; w: number; d: number };
}

export const GOLF_HOLE_SPECS: GolfHoleSpec[] = [
  {
    hole: 1,
    name: 'Hole 1 · Bunker Gate',
    par: 3,
    maxStrokes: 6,
    start: [0, 6.8],
    cup: [0, -6.5],
    walls: [{ x: 0, z: 0.4, w: 3.4, d: 0.8 }],
    sands: [{ x: -2.6, z: -2.2, r: 1.5 }, { x: 2.6, z: -2.2, r: 1.5 }],
    waters: [],
  },
  {
    hole: 2,
    name: 'Hole 2 · Twin Water Dogleg',
    par: 3,
    maxStrokes: 6,
    start: [-3.0, 6.8],
    cup: [3.0, -6.5],
    walls: [{ x: -0.8, z: -0.5, w: 4.8, d: 0.8 }],
    sands: [{ x: 3.2, z: 2.5, r: 1.4 }],
    waters: [{ x: -3.1, z: -3.6, w: 3.2, d: 4.0 }],
  },
  {
    hole: 3,
    name: 'Hole 3 · Moving Windmill',
    par: 4,
    maxStrokes: 7,
    start: [2.8, 6.8],
    cup: [-2.8, -6.5],
    walls: [{ x: 1.8, z: 1.8, w: 4.5, d: 0.7 }, { x: -2.0, z: -2.6, w: 3.8, d: 0.7 }],
    sands: [{ x: 0, z: 0, r: 1.4 }],
    waters: [{ x: 3.2, z: -4.2, w: 2.8, d: 3.6 }],
    movingGate: { x: 0, z: -0.5, ampX: 3.0, speed: 1.8, w: 2.4, d: 0.6 },
  },
  {
    hole: 4,
    name: 'Hole 4 · Island Gauntlet',
    par: 4,
    maxStrokes: 7,
    start: [0, 7.0],
    cup: [0, -6.8],
    walls: [{ x: -2.4, z: 1.0, w: 3.2, d: 0.7 }, { x: 2.4, z: -2.5, w: 3.2, d: 0.7 }],
    sands: [{ x: 2.6, z: 2.8, r: 1.3 }, { x: -2.6, z: -3.2, r: 1.3 }],
    waters: [{ x: -3.3, z: -0.5, w: 2.6, d: 3.5 }, { x: 3.3, z: -5.4, w: 2.6, d: 2.8 }],
    movingGate: { x: 0, z: -4.2, ampX: 2.5, speed: 2.4, w: 2.2, d: 0.6 },
  },
];

// ============================================================================
// #18 Color Circuit: Real 2D Pipe Propagation & Mixing Solver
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

// Ports bitmask / array: [North, East, South, West] => [0, 1, 2, 3]
export type CircuitCellKind = 'emitter' | 'straight' | 'corner' | 'tee' | 'cross' | 'receiver' | 'blocker';

export interface CircuitCellSpec {
  gx: number;
  gz: number;
  kind: CircuitCellKind;
  initRot: number; // 0..3 quarter turns clockwise
  locked?: boolean;
  emitColor?: CircuitColor;
  targetColor?: CircuitColor;
}

export interface CircuitPuzzleSpec {
  id: number;
  name: string;
  cols: number;
  rows: number;
  maxMoves: number;
  cells: CircuitCellSpec[];
}

function rotatePorts(base: [boolean, boolean, boolean, boolean], rot: number): [boolean, boolean, boolean, boolean] {
  const r = ((rot % 4) + 4) % 4;
  return [
    base[(4 - r) % 4],
    base[(5 - r) % 4],
    base[(6 - r) % 4],
    base[(7 - r) % 4],
  ];
}

export function getCellOpenPorts(kind: CircuitCellKind, rot: number): [boolean, boolean, boolean, boolean] {
  switch (kind) {
    case 'emitter':
      // Emits East at rot=0
      return rotatePorts([false, true, false, false], rot);
    case 'receiver':
      // Receives from West at rot=0 (or all 4 sides if omnidirectional receiver)
      return [true, true, true, true];
    case 'straight':
      // East-West at rot=0
      return rotatePorts([false, true, false, true], rot);
    case 'corner':
      // North-East at rot=0
      return rotatePorts([true, true, false, false], rot);
    case 'tee':
      // North-East-South at rot=0
      return rotatePorts([true, true, true, false], rot);
    case 'cross':
      return [true, true, true, true];
    case 'blocker':
      return [false, false, false, false];
  }
}

export function evaluateCircuitBoard(
  cols: number,
  rows: number,
  cells: Array<{ gx: number; gz: number; kind: CircuitCellKind; rot: number; emitColor?: CircuitColor; targetColor?: CircuitColor }>,
): { colors: CircuitColor[]; receiversLit: number; receiversTotal: number; solved: boolean } {
  const idxMap = new Map<string, number>();
  const colors: CircuitColor[] = cells.map((c, idx) => {
    idxMap.set(`${c.gx},${c.gz}`, idx);
    return c.kind === 'emitter' ? (c.emitColor ?? 'none') : 'none';
  });

  const dirs: Array<[number, number, number, number]> = [
    [0, -1, 0, 2], // North -> neighbor South
    [1, 0, 1, 3],  // East -> neighbor West
    [0, 1, 2, 0],  // South -> neighbor North
    [-1, 0, 3, 1], // West -> neighbor East
  ];

  // Iterative fixed-point relaxation propagates and mixes colors cleanly through junctions
  let changed = true;
  let guard = 0;
  while (changed && guard < cols * rows * 4 + 4) {
    changed = false;
    guard++;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.kind === 'blocker' || c.kind === 'receiver') continue;
      const myColor = colors[i];
      if (myColor === 'none') continue;
      const myPorts = getCellOpenPorts(c.kind, c.rot);
      for (const [dx, dz, myDir, oppDir] of dirs) {
        if (!myPorts[myDir]) continue;
        const nIdx = idxMap.get(`${c.gx + dx},${c.gz + dz}`);
        if (nIdx === undefined) continue;
        const nCell = cells[nIdx];
        if (nCell.kind === 'blocker' || nCell.kind === 'emitter') continue;
        const nPorts = getCellOpenPorts(nCell.kind, nCell.rot);
        if (!nPorts[oppDir]) continue;
        const mixed = mixCircuitColors(colors[nIdx], myColor);
        if (mixed !== colors[nIdx]) {
          colors[nIdx] = mixed;
          changed = true;
        }
      }
    }
  }

  let receiversLit = 0;
  let receiversTotal = 0;
  cells.forEach((c, idx) => {
    if (c.kind === 'receiver') {
      receiversTotal++;
      if (colors[idx] === c.targetColor) receiversLit++;
    }
  });

  return {
    colors,
    receiversLit,
    receiversTotal,
    solved: receiversTotal > 0 && receiversLit === receiversTotal,
  };
}

export const CIRCUIT_PUZZLES: CircuitPuzzleSpec[] = [
  {
    id: 1,
    name: 'Board 1 · Yellow Junction',
    cols: 3,
    rows: 3,
    maxMoves: 10,
    cells: [
      { gx: 0, gz: 0, kind: 'emitter', initRot: 0, locked: true, emitColor: 'red' },
      { gx: 1, gz: 0, kind: 'straight', initRot: 1 }, // needs 0
      { gx: 2, gz: 0, kind: 'corner', initRot: 0 }, // needs 2 (South-West)
      { gx: 0, gz: 1, kind: 'blocker', initRot: 0, locked: true },
      { gx: 1, gz: 1, kind: 'emitter', initRot: 0, locked: true, emitColor: 'green' },
      { gx: 2, gz: 1, kind: 'tee', initRot: 1 }, // needs 3 (South-West-North)
      { gx: 0, gz: 2, kind: 'blocker', initRot: 0, locked: true },
      { gx: 1, gz: 2, kind: 'corner', initRot: 3 }, // needs 0 (North-East) -> optional
      { gx: 2, gz: 2, kind: 'receiver', initRot: 0, locked: true, targetColor: 'yellow' },
    ],
  },
  {
    id: 2,
    name: 'Board 2 · Twin Spectrum',
    cols: 4,
    rows: 3,
    maxMoves: 14,
    cells: [
      { gx: 0, gz: 0, kind: 'emitter', initRot: 0, locked: true, emitColor: 'red' },
      { gx: 1, gz: 0, kind: 'tee', initRot: 1 }, // needs 3 (N-E-W) so Red does NOT leak South!
      { gx: 2, gz: 0, kind: 'straight', initRot: 1 }, // needs 0 (E-W)
      { gx: 3, gz: 0, kind: 'receiver', initRot: 0, locked: true, targetColor: 'red' },

      { gx: 0, gz: 1, kind: 'emitter', initRot: 0, locked: true, emitColor: 'green' },
      { gx: 1, gz: 1, kind: 'tee', initRot: 0 }, // needs 1 (E-S-W) so Green+Blue mix to Cyan without touching Red!
      { gx: 2, gz: 1, kind: 'straight', initRot: 1 }, // needs 0 (E-W)
      { gx: 3, gz: 1, kind: 'receiver', initRot: 0, locked: true, targetColor: 'cyan' },

      { gx: 0, gz: 2, kind: 'emitter', initRot: 0, locked: true, emitColor: 'blue' },
      { gx: 1, gz: 2, kind: 'corner', initRot: 1 }, // needs 3 (W-N)
      { gx: 2, gz: 2, kind: 'blocker', initRot: 0, locked: true },
      { gx: 3, gz: 2, kind: 'blocker', initRot: 0, locked: true },
    ],
  },
  {
    id: 3,
    name: 'Board 3 · Prism Core (White)',
    cols: 4,
    rows: 3,
    maxMoves: 18,
    cells: [
      { gx: 0, gz: 0, kind: 'emitter', initRot: 0, locked: true, emitColor: 'red' },
      { gx: 1, gz: 0, kind: 'straight', initRot: 1 },
      { gx: 2, gz: 0, kind: 'corner', initRot: 1 }, // needs 2 (S-W)
      { gx: 3, gz: 0, kind: 'blocker', initRot: 0, locked: true },

      { gx: 0, gz: 1, kind: 'emitter', initRot: 0, locked: true, emitColor: 'green' },
      { gx: 1, gz: 1, kind: 'straight', initRot: 1 },
      { gx: 2, gz: 1, kind: 'cross', initRot: 0, locked: true },
      { gx: 3, gz: 1, kind: 'receiver', initRot: 0, locked: true, targetColor: 'white' },

      { gx: 0, gz: 2, kind: 'emitter', initRot: 0, locked: true, emitColor: 'blue' },
      { gx: 1, gz: 2, kind: 'straight', initRot: 1 },
      { gx: 2, gz: 2, kind: 'corner', initRot: 2 }, // needs 3 (W-N)
      { gx: 3, gz: 2, kind: 'blocker', initRot: 0, locked: true },
    ],
  },
];

// ============================================================================
// #11 Shadow Switch: Silhouette Orientation Match & Stage Specs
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

export interface ShadowStageSpec {
  stage: number;
  name: string;
  targetYaw: number;
  targetPitch: number;
  threshold: number;
  timeLimit: number;
}

export const SHADOW_STAGE_SPECS: ShadowStageSpec[] = [
  { stage: 1, name: 'Glyph I · L-Bracket', targetYaw: 0.35, targetPitch: 0.0, threshold: 88, timeLimit: 40 },
  { stage: 2, name: 'Glyph II · Cross Spire', targetYaw: -0.95, targetPitch: 0.45, threshold: 90, timeLimit: 36 },
  { stage: 3, name: 'Glyph III · Z-Monolith', targetYaw: 1.45, targetPitch: -0.55, threshold: 92, timeLimit: 34 },
  { stage: 4, name: 'Glyph IV · Astral Key', targetYaw: -2.15, targetPitch: 0.72, threshold: 94, timeLimit: 32 },
];

// ============================================================================
// #13 Bridge Builder Blitz: Multi-Stage Structural Stress & Budget Check
// ============================================================================

export type BridgeMaterial = 'timber' | 'steel' | 'cable';

export const BRIDGE_COSTS: Record<BridgeMaterial, { cost: number; maxLoad: number }> = {
  timber: { cost: 20, maxLoad: 1.0 },
  steel: { cost: 45, maxLoad: 2.4 },
  cable: { cost: 30, maxLoad: 1.75 },
};

export interface BridgeStageSpec {
  stage: number;
  name: string;
  spanCount: number;
  budget: number;
  axleLoads: number[]; // per-span effective truck weight (mid-span is heavier!)
}

export const BRIDGE_STAGE_SPECS: BridgeStageSpec[] = [
  { stage: 1, name: 'Canyon I · Light Convoy', spanCount: 4, budget: 115, axleLoads: [1.0, 1.6, 1.6, 1.0] },
  { stage: 2, name: 'Canyon II · Heavy Hauler', spanCount: 4, budget: 155, axleLoads: [1.5, 2.1, 2.1, 1.5] },
  { stage: 3, name: 'Canyon III · Abyssal Megatruck', spanCount: 5, budget: 205, axleLoads: [1.6, 2.2, 2.35, 2.2, 1.6] },
];

export function evaluateBridgeAxleLoads(
  segments: BridgeMaterial[],
  budget: number,
  axleLoads: number[],
): { valid: boolean; totalCost: number; minSafetyRatio: number; failedSpanIndex: number } {
  const totalCost = segments.reduce((acc, s) => acc + BRIDGE_COSTS[s].cost, 0);
  if (segments.length === 0 || segments.length !== axleLoads.length || totalCost > budget) {
    return { valid: false, totalCost, minSafetyRatio: 0, failedSpanIndex: -1 };
  }
  let minSafetyRatio = 99;
  let failedSpanIndex = -1;
  for (let i = 0; i < segments.length; i++) {
    const ratio = BRIDGE_COSTS[segments[i]].maxLoad / Math.max(0.2, axleLoads[i]);
    if (ratio < minSafetyRatio) minSafetyRatio = ratio;
    if (ratio < 1.0 && failedSpanIndex === -1) failedSpanIndex = i;
  }
  return {
    valid: failedSpanIndex === -1,
    totalCost,
    minSafetyRatio,
    failedSpanIndex,
  };
}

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
  if (diff >= 0 && diff <= 25) {
    return {
      deficit: 0,
      overload: 0,
      stable: true,
      nextBattery: Math.min(100, batteryMw + diff * 0.25),
    };
  }
  if (diff > 25) {
    return {
      deficit: 0,
      overload: diff - 25,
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
// #44 Mirror Dimension: Symmetrical Dual-Room Stepper & Multi-Stage Puzzles
// ============================================================================

export interface MirrorLevelSpec {
  level: number;
  name: string;
  size: number;
  leftStart: { x: number; z: number };
  rightStart: { x: number; z: number };
  leftGoal: { x: number; z: number };
  rightGoal: { x: number; z: number };
  leftWalls: string[];
  rightWalls: string[];
  hazards: string[]; // shared coordinates on floor
  parMoves: number;
}

export const MIRROR_LEVELS: MirrorLevelSpec[] = [
  {
    level: 1,
    name: 'Chamber I · Twin Offset',
    size: 5,
    leftStart: { x: 0, z: 4 },
    rightStart: { x: 4, z: 4 },
    leftGoal: { x: 4, z: 0 },
    rightGoal: { x: 0, z: 0 },
    leftWalls: ['2,2', '2,3', '1,1', '3,1'],
    rightWalls: ['2,1', '2,2', '3,3', '0,2'],
    hazards: [],
    parMoves: 10,
  },
  {
    level: 2,
    name: 'Chamber II · Laser Shards',
    size: 5,
    leftStart: { x: 0, z: 4 },
    rightStart: { x: 4, z: 4 },
    leftGoal: { x: 3, z: 0 },
    rightGoal: { x: 1, z: 0 },
    leftWalls: ['1,3', '2,1', '3,3', '2,0'],
    rightWalls: ['3,2', '1,2', '2,3'],
    hazards: ['2,4', '3,1'],
    parMoves: 12,
  },
  {
    level: 3,
    name: 'Chamber III · Grand Parallax',
    size: 6,
    leftStart: { x: 0, z: 5 },
    rightStart: { x: 5, z: 5 },
    leftGoal: { x: 5, z: 0 },
    rightGoal: { x: 0, z: 0 },
    leftWalls: ['2,4', '2,3', '3,3', '1,1', '4,2'],
    rightWalls: ['3,4', '1,3', '4,1', '2,1', '3,2'],
    hazards: ['0,2', '5,3', '3,0'],
    parMoves: 15,
  },
];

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
// #46 Potion Lab 3D: Ingredient Brewing & Guild Orders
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

export interface PotionOrderSpec {
  targetName: string;
  hint: string;
  colorHex: number;
}

export const POTION_ORDERS: PotionOrderSpec[] = [
  { targetName: 'Phoenix Elixir', hint: 'Emberdust + Sunherb + Burner ON', colorHex: 0xf97316 },
  { targetName: 'Astral Tonic', hint: 'Mooncrystal + Dewdrop + Burner OFF', colorHex: 0x38bdf8 },
  { targetName: 'Nebula Brew', hint: 'Emberdust + Mooncrystal + Burner ON', colorHex: 0xa855f7 },
  { targetName: 'Verdant Draught', hint: 'Sunherb + Dewdrop', colorHex: 0x10b981 },
];

// ============================================================================
// #42 Weather Lab: Meteorological Contracts
// ============================================================================

export interface WeatherTargetSpec {
  name: string;
  minTemp: number;
  maxTemp: number;
  minHumid: number;
  maxHumid: number;
  minWind: number;
  maxWind: number;
}

export const WEATHER_TARGET_SPECS: WeatherTargetSpec[] = [
  { name: 'Tropical Monsoon', minTemp: 24, maxTemp: 36, minHumid: 75, maxHumid: 100, minWind: 45, maxWind: 90 },
  { name: 'Arctic Blizzard', minTemp: -10, maxTemp: 4, minHumid: 65, maxHumid: 100, minWind: 50, maxWind: 90 },
  { name: 'Coastal Rainbow', minTemp: 14, maxTemp: 26, minHumid: 50, maxHumid: 72, minWind: 10, maxWind: 35 },
];

export function matchesWeatherTarget(temp: number, humidity: number, wind: number, target: WeatherTargetSpec): boolean {
  return (
    temp >= target.minTemp &&
    temp <= target.maxTemp &&
    humidity >= target.minHumid &&
    humidity <= target.maxHumid &&
    wind >= target.minWind &&
    wind <= target.maxWind
  );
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
