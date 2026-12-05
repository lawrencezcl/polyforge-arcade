import type * as THREE from 'three';
import type { SoundFX } from './shared/audio';
import type { InputHub } from './shared/input';

export type GameId =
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

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type QualityPreset = 'low' | 'medium' | 'high';

export interface GameMeta {
  id: GameId;
  index: number;
  title: string;
  genre: string;
  description: string;
  controlsHint: string;
  accentHex: string;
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
