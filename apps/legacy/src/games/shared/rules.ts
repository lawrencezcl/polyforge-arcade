import type { GameId } from '../types';

export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt < 0) return 0;
  return Math.min(rawDt, 0.05);
}

// ============================================================================
// #01 Crash Lab: Deterministic Scoring, Stage Specs & Replay Event Builder
// ============================================================================

export type CrashReplayEvent =
  | { t: number; type: 'spawn'; entityId: string; x: number; y: number; z: number }
  | { t: number; type: 'impulse'; entityId: string; impulse: number }
  | { t: number; type: 'collision'; targetId: string; impulse: number }
  | { t: number; type: 'score'; delta: number };

export interface CrashBaySpec {
  bay: number;
  name: string;
  budget: number;
  rows: number;
  cols: number;
  baseX: number;
  shieldWall: boolean;
  movingBlocker: boolean;
  requiredRatio: number;
}

export const CRASH_BAY_SPECS: CrashBaySpec[] = [
  { bay: 1, name: 'Bay 1 · Calibration Stack', budget: 4, rows: 3, cols: 3, baseX: 5.5, shieldWall: false, movingBlocker: false, requiredRatio: 0.6 },
  { bay: 2, name: 'Bay 2 · Blast Bunker', budget: 4, rows: 4, cols: 3, baseX: 6.5, shieldWall: true, movingBlocker: false, requiredRatio: 0.7 },
  { bay: 3, name: 'Bay 3 · Sweeper Fortress', budget: 3, rows: 4, cols: 3, baseX: 7.5, shieldWall: true, movingBlocker: true, requiredRatio: 0.75 },
  { bay: 4, name: 'Bay 4 · Citadel Core', budget: 3, rows: 4, cols: 4, baseX: 8.2, shieldWall: true, movingBlocker: true, requiredRatio: 0.8 },
];

export function computeCrashImpactScore(impulse: number, comboMultiplier: number, isTargetRing: boolean): number {
  if (impulse < 1.5) return 0;
  const base = Math.round(impulse * 12);
  const targetBonus = isTargetRing ? 150 : 0;
  return Math.round((base + targetBonus) * Math.max(1, comboMultiplier));
}

// ============================================================================
// #02 Neon Drift Rush: Arcade Drift Physics & Scoring
// ============================================================================

export interface DriftScoreInput {
  speed: number;
  slipAngleRad: number;
  drifting: boolean;
  combo: number;
  dt: number;
}

export function stepDriftScoring(input: DriftScoreInput): { pointsDelta: number; nextCombo: number; nitroGain: number } {
  const absSlip = Math.abs(input.slipAngleRad);
  if (!input.drifting || input.speed < 8 || absSlip < 0.14) {
    return {
      pointsDelta: 0,
      nextCombo: Math.max(1, input.combo - input.dt * 0.6),
      nitroGain: 0,
    };
  }
  const intensity = Math.min(2.5, absSlip * 2.4) * (input.speed / 24);
  const nextCombo = Math.min(5, input.combo + input.dt * 0.85);
  const pointsDelta = Math.round(intensity * nextCombo * 90 * input.dt);
  const nitroGain = Math.min(100, intensity * 18 * input.dt);
  return { pointsDelta, nextCombo, nitroGain };
}

// ============================================================================
// #03 One More Jump: Verified Procedural Runner Segments (Always >= 1 open lane)
// ============================================================================

export type LaneObstacle = 'none' | 'barrier' | 'overhead' | 'coin' | 'shield' | 'magnet';

export interface RunnerSegment {
  index: number;
  lanes: [LaneObstacle, LaneObstacle, LaneObstacle];
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateRunnerSegment(index: number, seed = 20261205): RunnerSegment {
  if (index <= 1) {
    // Brief opening runway: coins in center, zero obstacles in first 2 seconds
    return { index, lanes: ['none', 'coin', 'none'] };
  }
  const rng = mulberry32(seed + index * 7919);
  const lanes: [LaneObstacle, LaneObstacle, LaneObstacle] = ['none', 'none', 'none'];
  const difficulty = Math.min(1, index / 32);
  const blockCount = rng() < 0.45 + difficulty * 0.48 ? 2 : 1;

  // Pick a guaranteed safe open lane
  const safeLane = Math.floor(rng() * 3);
  let placed = 0;
  for (let l = 0; l < 3; l++) {
    if (l === safeLane) continue;
    if (placed < blockCount && rng() < 0.86) {
      lanes[l] = rng() < 0.42 ? 'overhead' : 'barrier';
      placed++;
    }
  }

  // Place coin or powerup in the safe lane
  const roll = rng();
  if (roll < 0.05) {
    lanes[safeLane] = 'shield';
  } else if (roll < 0.09) {
    lanes[safeLane] = 'magnet';
  } else if (roll < 0.72) {
    lanes[safeLane] = 'coin';
  }

  return { index, lanes };
}

// ============================================================================
// #04 Tiny Arena: Shrinking Safe Zone & Round Scaling
// ============================================================================

export function computeArenaZoneRadius(
  elapsedSec: number,
  initialRadius = 22,
  minRadius = 4.5,
  shrinkRate = 0.28,
): number {
  return Math.max(minRadius, initialRadius - elapsedSec * shrinkRate);
}

// ============================================================================
// #05 Portal Puzzler: Discrete Grid Logic, Portals & 5 Curated Chambers
// ============================================================================

export type TileKind = 'floor' | 'wall' | 'goal' | 'portalA' | 'portalB' | 'hazard';

export interface PortalLevel {
  id: number;
  name: string;
  size: number;
  start: { x: number; z: number };
  grid: TileKind[][];
  parMoves: number;
}

export interface PortalState {
  x: number;
  z: number;
  moves: number;
  won: boolean;
  dead: boolean;
  history: Array<{ x: number; z: number }>;
}

export const PORTAL_LEVELS: PortalLevel[] = [
  {
    id: 1,
    name: 'Twin Gateway',
    size: 5,
    start: { x: 0, z: 2 },
    parMoves: 5,
    grid: [
      ['floor', 'floor', 'wall', 'floor', 'goal'],
      ['floor', 'wall', 'wall', 'floor', 'floor'],
      ['floor', 'portalA', 'wall', 'portalB', 'floor'],
      ['floor', 'wall', 'wall', 'floor', 'floor'],
      ['floor', 'floor', 'wall', 'floor', 'floor'],
    ],
  },
  {
    id: 2,
    name: 'Crosswind Vault',
    size: 6,
    start: { x: 0, z: 5 },
    parMoves: 8,
    grid: [
      ['floor', 'floor', 'hazard', 'portalB', 'floor', 'goal'],
      ['floor', 'wall', 'wall', 'wall', 'floor', 'floor'],
      ['floor', 'floor', 'floor', 'wall', 'hazard', 'floor'],
      ['hazard', 'wall', 'floor', 'wall', 'floor', 'floor'],
      ['floor', 'wall', 'portalA', 'wall', 'floor', 'hazard'],
      ['floor', 'floor', 'floor', 'wall', 'floor', 'floor'],
    ],
  },
  {
    id: 3,
    name: 'Laser Labyrinth',
    size: 6,
    start: { x: 1, z: 5 },
    parMoves: 9,
    grid: [
      ['goal', 'floor', 'hazard', 'floor', 'portalB', 'floor'],
      ['wall', 'floor', 'wall', 'floor', 'wall', 'floor'],
      ['floor', 'floor', 'floor', 'hazard', 'floor', 'floor'],
      ['floor', 'hazard', 'wall', 'wall', 'wall', 'floor'],
      ['floor', 'portalA', 'floor', 'floor', 'hazard', 'floor'],
      ['floor', 'floor', 'floor', 'wall', 'floor', 'floor'],
    ],
  },
  {
    id: 4,
    name: 'Paradox Engine',
    size: 7,
    start: { x: 0, z: 6 },
    parMoves: 13,
    grid: [
      ['portalB', 'floor', 'hazard', 'floor', 'floor', 'wall', 'goal'],
      ['floor', 'wall', 'wall', 'floor', 'hazard', 'wall', 'floor'],
      ['floor', 'floor', 'floor', 'floor', 'floor', 'floor', 'floor'],
      ['hazard', 'wall', 'wall', 'wall', 'wall', 'hazard', 'floor'],
      ['floor', 'floor', 'portalA', 'wall', 'floor', 'floor', 'floor'],
      ['floor', 'wall', 'hazard', 'wall', 'floor', 'wall', 'hazard'],
      ['floor', 'wall', 'floor', 'floor', 'floor', 'wall', 'floor'],
    ],
  },
  {
    id: 5,
    name: 'Singularity Core',
    size: 7,
    start: { x: 3, z: 6 },
    parMoves: 10,
    grid: [
      ['goal', 'floor', 'wall', 'portalB', 'floor', 'floor', 'hazard'],
      ['wall', 'floor', 'wall', 'floor', 'wall', 'floor', 'floor'],
      ['floor', 'floor', 'floor', 'floor', 'wall', 'hazard', 'floor'],
      ['floor', 'hazard', 'wall', 'floor', 'floor', 'floor', 'floor'],
      ['floor', 'wall', 'floor', 'hazard', 'wall', 'wall', 'floor'],
      ['floor', 'floor', 'floor', 'wall', 'portalA', 'floor', 'floor'],
      ['hazard', 'wall', 'floor', 'floor', 'floor', 'wall', 'floor'],
    ],
  },
];

export function createPortalState(level: PortalLevel): PortalState {
  return {
    x: level.start.x,
    z: level.start.z,
    moves: 0,
    won: false,
    dead: false,
    history: [],
  };
}

export function stepPortalMove(level: PortalLevel, state: PortalState, dx: number, dz: number): PortalState {
  if (state.won || state.dead) return state;
  const nx = state.x + dx;
  const nz = state.z + dz;
  if (nx < 0 || nz < 0 || nx >= level.size || nz >= level.size) return state;
  const tile = level.grid[nz][nx];
  if (tile === 'wall') return state;

  const history = [...state.history, { x: state.x, z: state.z }];
  let fx = nx;
  let fz = nz;

  if (tile === 'portalA' || tile === 'portalB') {
    const targetKind: TileKind = tile === 'portalA' ? 'portalB' : 'portalA';
    for (let z = 0; z < level.size; z++) {
      for (let x = 0; x < level.size; x++) {
        if (level.grid[z][x] === targetKind) {
          fx = x;
          fz = z;
        }
      }
    }
  }

  const finalTile = level.grid[fz][fx];
  return {
    x: fx,
    z: fz,
    moves: state.moves + 1,
    won: finalTile === 'goal',
    dead: finalTile === 'hazard',
    history,
  };
}

export function undoPortalMove(state: PortalState): PortalState {
  if (state.history.length === 0) return state;
  const prev = state.history[state.history.length - 1];
  return {
    x: prev.x,
    z: prev.z,
    moves: Math.max(0, state.moves - 1),
    won: false,
    dead: false,
    history: state.history.slice(0, -1),
  };
}

// ============================================================================
// #06 Island Forge: Production, Storm Upkeep & Building Cost Rules
// ============================================================================

export type BuildingKind = 'mill' | 'quarry' | 'spire' | 'garden';

export const BUILDING_SPECS: Record<
  BuildingKind,
  { name: string; woodCost: number; stoneCost: number; woodRate: number; stoneRate: number; crystalRate: number }
> = {
  mill: { name: 'Lumber Mill', woodCost: 10, stoneCost: 0, woodRate: 3, stoneRate: 0, crystalRate: 0 },
  quarry: { name: 'Sky Quarry', woodCost: 15, stoneCost: 5, woodRate: 0, stoneRate: 2.5, crystalRate: 0 },
  spire: { name: 'Wind Spire', woodCost: 20, stoneCost: 15, woodRate: 0, stoneRate: 0, crystalRate: 2 },
  garden: { name: 'Sky Garden', woodCost: 12, stoneCost: 10, woodRate: 1.5, stoneRate: 1, crystalRate: 1 },
};

export function canAffordBuilding(
  res: { wood: number; stone: number },
  kind: BuildingKind,
): boolean {
  const spec = BUILDING_SPECS[kind];
  return res.wood >= spec.woodCost && res.stone >= spec.stoneCost;
}

// ============================================================================
// #07 Blob Brawl: Elastic Collision Impulse
// ============================================================================

export function computeElasticKnockback(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  strength = 12,
): { nx: number; nz: number; impulse: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const dist = Math.hypot(dx, dz) || 0.001;
  return {
    nx: dx / dist,
    nz: dz / dist,
    impulse: strength,
  };
}

// ============================================================================
// #08 Deep Sea Salvage: Oxygen / Battery Drain & Recharge
// ============================================================================

export function stepSubmarineSurvival(
  oxygen: number,
  battery: number,
  depth: number,
  sonarActive: boolean,
  atSurface: boolean,
  dt: number,
  stageFactor = 1,
): { oxygen: number; battery: number; drowned: boolean } {
  if (atSurface) {
    return {
      oxygen: Math.min(100, oxygen + 45 * dt),
      battery: Math.min(100, battery + 35 * dt),
      drowned: false,
    };
  }
  const depthFactor = (1 + Math.max(0, depth) * 0.042) * stageFactor;
  const nextOxygen = Math.max(0, oxygen - 2.9 * depthFactor * dt);
  const nextBattery = Math.max(0, battery - (sonarActive ? 9 : 1.7) * dt);
  return {
    oxygen: nextOxygen,
    battery: nextBattery,
    drowned: nextOxygen <= 0,
  };
}

// ============================================================================
// #09 Tower Tactics 3D: Tower Cost & Wave Scaling
// ============================================================================

export type TowerKind = 'pulse' | 'frost' | 'mortar';

export const TOWER_SPECS: Record<
  TowerKind,
  { name: string; cost: number; range: number; damage: number; fireRate: number; role: string }
> = {
  pulse: { name: 'Pulse Turret', cost: 40, range: 6.5, damage: 18, fireRate: 2.8, role: 'Rapid Single' },
  frost: { name: 'Frost Spire', cost: 55, range: 5.5, damage: 10, fireRate: 1.4, role: 'Slows Enemies' },
  mortar: { name: 'Mortar Cannon', cost: 75, range: 8.5, damage: 45, fireRate: 0.75, role: 'Splash Blast' },
};

export function computeWaveEnemyCount(wave: number): number {
  return 6 + wave * 3;
}

// ============================================================================
// #10 Pet Planet: Companion Mood & Hatching
// ============================================================================

export type PetMood = 'idle' | 'follow' | 'happy' | 'sleep';

export function computeNextPetMood(happiness: number, energy: number, interacted: boolean): PetMood {
  if (interacted) return 'happy';
  if (energy < 25) return 'sleep';
  if (happiness >= 65) return 'follow';
  return 'idle';
}

// ============================================================================
// Persistent Local Best Score, Favorites & Recent Store (Versioned Schema)
// ============================================================================

const STORAGE_KEY = 'polyforge_arcade_save_v1';

export interface ArcadeSaveData {
  schemaVersion: number;
  bestScores: Partial<Record<GameId, number>>;
  favorites: GameId[];
  recentGames: GameId[];
  dailyCompletedDate?: string;
}

const DEFAULT_SAVE: ArcadeSaveData = {
  schemaVersion: 2,
  bestScores: {},
  favorites: [],
  recentGames: [],
};

export function loadArcadeSave(): ArcadeSaveData {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_SAVE, bestScores: {}, favorites: [], recentGames: [] };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, bestScores: {}, favorites: [], recentGames: [] };
    const parsed = JSON.parse(raw) as Partial<ArcadeSaveData>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_SAVE, bestScores: {}, favorites: [], recentGames: [] };
    }
    return {
      schemaVersion: 2,
      bestScores: parsed.bestScores && typeof parsed.bestScores === 'object' ? parsed.bestScores : {},
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      recentGames: Array.isArray(parsed.recentGames) ? parsed.recentGames : [],
      dailyCompletedDate: typeof parsed.dailyCompletedDate === 'string' ? parsed.dailyCompletedDate : undefined,
    };
  } catch {
    return { ...DEFAULT_SAVE, bestScores: {}, favorites: [], recentGames: [] };
  }
}

function writeArcadeSave(data: ArcadeSaveData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function saveBestScore(gameId: GameId, score: number): number {
  const data = loadArcadeSave();
  const prev = data.bestScores[gameId] ?? 0;
  const next = Math.max(prev, Math.round(score));
  data.bestScores[gameId] = next;
  writeArcadeSave(data);
  return next;
}

export function toggleFavoriteGame(gameId: GameId): GameId[] {
  const data = loadArcadeSave();
  const exists = data.favorites.includes(gameId);
  data.favorites = exists ? data.favorites.filter((id) => id !== gameId) : [gameId, ...data.favorites];
  writeArcadeSave(data);
  return data.favorites;
}

export function recordRecentGame(gameId: GameId, maxEntries = 10): GameId[] {
  const data = loadArcadeSave();
  data.recentGames = [gameId, ...data.recentGames.filter((id) => id !== gameId)].slice(0, maxEntries);
  writeArcadeSave(data);
  return data.recentGames;
}

export function markDailyCompleted(dateKey: string): void {
  const data = loadArcadeSave();
  data.dailyCompletedDate = dateKey;
  writeArcadeSave(data);
}
