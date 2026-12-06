import type {
  GameDefinition,
  GameHandle,
  GameServices,
  MountOptions,
  QualityTier,
  Stage,
  StartOptions,
} from '@polyforge/game-sdk';
import type { UiSettings } from '../game/types';

export type { GameDefinition, GameHandle, GameServices, MountOptions, Stage, StartOptions };

/**
 * Mirror of the contract's `StageOptions` (CONTRACT.md §2). The SDK does not
 * export the type yet, so the host defines it structurally; the engine's
 * real `StageOptions` accepts these fields.
 */
export interface StageOptionsLike {
  quality?: QualityTier;
  post?: 'none' | 'soft' | 'neon' | 'flat';
  environment?: 'studio' | 'day' | 'sunset' | 'night';
  antialias?: boolean;
  maxDpr?: number;
  shadows?: boolean;
}

/** Signature of the engine's `mountGame`. Injected so the UI never imports the engine. */
export type MountGame = (
  def: GameDefinition,
  services: GameServices,
  options: MountOptions
) => Promise<GameHandle>;

/** Signature of the engine's `createStage`. Injected for the same reason. */
export type CreateStage = (container: HTMLElement, options?: StageOptionsLike) => Stage;

export interface GameHostProps {
  def: GameDefinition;
  services: GameServices;
  mount: MountGame;
  createStage: CreateStage;
  stageOptions?: StageOptionsLike;
  /** Seconds between `start` and the first simulation step. Passed through to the runtime. */
  countdownSeconds?: number;
  startOptions?: StartOptions;
  onExit?: () => void;
  /** Owned by the caller (portal storage); the host only applies it. */
  settings?: UiSettings;
  onSettingsChange?: (patch: Partial<UiSettings>) => void;
  /** Loading screen holds for at least this long; 0 disables (tests, previews). Default 400. */
  minLoadingMs?: number;
  /** Extra rotating lines for the loading screen. */
  loadingTips?: string[];
  /** Render touch controls even without a touch pointer (dev previews). */
  forceTouchControls?: boolean;
}
