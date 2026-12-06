import type {
  GameDefinition,
  GameHandle,
  GameServices,
  MountOptions,
  Stage,
  StageOptions,
  StartOptions,
} from '@polyforge/game-sdk';
import type { UiSettings } from '../game/types';

export type { GameDefinition, GameHandle, GameServices, MountOptions, Stage, StageOptions, StartOptions };

/** Signature of the engine's `mountGame`. Injected so the UI never imports the engine. */
export type MountGame = (
  def: GameDefinition,
  services: GameServices,
  options: MountOptions
) => Promise<GameHandle>;

/** Signature of the engine's `createStage`. Injected for the same reason. */
export type CreateStage = (container: HTMLElement, options?: StageOptions) => Stage;

export interface GameHostProps {
  def: GameDefinition;
  services: GameServices;
  mount: MountGame;
  createStage: CreateStage;
  stageOptions?: StageOptions;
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
