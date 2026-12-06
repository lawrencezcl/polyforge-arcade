import type * as THREE from 'three';
import type { SoundFX } from './shared/audio';
import type { InputHub } from './shared/input';

export type OriginalGameId =
  | 'crash-lab'
  | 'neon-drift'
  | 'one-more-jump'
  | 'tiny-arena'
  | 'portal-puzzler'
  | 'island-forge'
  | 'blob-brawl'
  | 'deep-sea-salvage'
  | 'tower-tactics'
  | 'pet-planet';

export type ExpansionGameId =
  | 'skyhook-courier'
  | 'magnet-mayhem'
  | 'micro-golf-worlds'
  | 'pinball-planet'
  | 'hoverboard-halfpipe'
  | 'orbit-salvagers'
  | 'rooftop-parkour-trials'
  | 'mech-workshop-duel'
  | 'cannonball-architect'
  | 'marble-factory'
  | 'shadow-switch'
  | 'folded-city'
  | 'color-circuit'
  | 'echo-maze'
  | 'tiny-detective-3d'
  | 'kitchen-rush-3d'
  | 'train-dispatcher'
  | 'airport-ground-crew'
  | 'mall-manager-mini'
  | 'theme-park-queue'
  | 'creature-courier'
  | 'dino-dig-site'
  | 'crystal-cavern-miner'
  | 'wildlife-photo-safari'
  | 'robot-repair-bay'
  | 'battle-chef-arena'
  | 'beat-blocks-3d'
  | 'light-painter'
  | 'mini-golf-course-builder'
  | 'dungeon-room-designer'
  | 'stack-architect'
  | 'bridge-builder-blitz'
  | 'balance-bistro'
  | 'snowplow-rescue'
  | 'subway-signal-sprint'
  | 'ant-colony-architect'
  | 'weather-lab'
  | 'volcano-island-evacuation'
  | 'city-waterworks'
  | 'power-grid-panic'
  | 'treasure-map-cartographer'
  | 'museum-heist-puzzle'
  | 'time-loop-workshop'
  | 'mirror-dimension'
  | 'blocksmith-arena'
  | 'potion-lab-3d'
  | 'fossil-sorter'
  | 'starship-crew-manager'
  | 'robo-rescue-dispatch'
  | 'world-seed-challenge';

export type GameId = OriginalGameId | ExpansionGameId;

export type GameCategory =
  | 'physics'
  | 'action'
  | 'puzzle'
  | 'builder'
  | 'strategy'
  | 'creative';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type QualityPreset = 'low' | 'medium' | 'high';

export interface GameMeta {
  id: GameId;
  index: number;
  title: string;
  genre: string;
  category: GameCategory;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  description: string;
  controlsHint: string;
  accentHex: string;
  secondaryHex: string;
  iconKind: string;
  badge?: 'Popular' | 'Daily' | 'New' | 'Classic';
  hasBottomDock: boolean;
  hasDirectionalPad: boolean;
}

export interface HudToolItem {
  id: string;
  label: string;
  keyHint: string;
  badgeText: string;
  roleHint: string;
  active: boolean;
  disabled?: boolean;
}

export interface HudActionItem {
  id: string;
  label: string;
  keyHint?: string;
  primary?: boolean;
  disabled?: boolean;
}

export interface HudSummaryMetric {
  label: string;
  value: string;
}

export interface HudSnapshot {
  score: number;
  best: number;
  primaryLabel: string;
  primaryValue: string;
  secondaryLabel: string;
  secondaryValue: string;
  tertiaryLabel?: string;
  tertiaryValue?: string;
  healthPct?: number;
  energyPct?: number;
  statusBanner?: string;
  outcomeTitle?: string;
  victory?: boolean;
  summaryMetrics?: HudSummaryMetric[];
  tools?: HudToolItem[];
  actions?: HudActionItem[];
}

export interface GameContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  isSoftwareGl: boolean;
  quality: QualityPreset;
  audio: SoundFX;
  input: InputHub;
  bestScore: number;
  dailySeed?: number;
  onFinishRun: (finalScore: number, victory: boolean, snapshot: HudSnapshot) => void;
  onScoreUpdate?: (bestScore: number) => void;
}

export interface IGameModule {
  readonly id: GameId;
  mount(ctx: GameContext): void;
  start(): void;
  update(dt: number, elapsed: number, phase: GamePhase): void;
  handleKeyDown(code: string): void;
  handlePointerDown?(ndcX: number, ndcY: number, button: number): void;
  handlePointerMove?(ndcX: number, ndcY: number): void;
  handleAction?(actionId: string): void;
  selectTool?(toolId: string): void;
  getHudSnapshot(): HudSnapshot;
  dispose(): void;
}
