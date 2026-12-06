import type {
  CountdownState,
  HudState,
  InputBindings,
  LoadProgress,
  Outcome,
  QualityTier,
} from '@polyforge/game-sdk';

export type { CountdownState, HudState, InputBindings, LoadProgress, Outcome };

/** Mirror of the storage package's `Settings`, owned by the caller. */
export interface UiSettings {
  quality: 'auto' | QualityTier;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  muted: boolean;
  /** `null` follows the OS `prefers-reduced-motion`. */
  reducedMotion: boolean | null;
  showFps: boolean;
}

export const DEFAULT_UI_SETTINGS: UiSettings = {
  quality: 'auto',
  masterVolume: 0.8,
  sfxVolume: 0.9,
  musicVolume: 0.6,
  muted: false,
  reducedMotion: null,
  showFps: false,
};

export interface HudProps {
  state: HudState;
  /** Called when a HUD action button is clicked (map to `handle.action`). */
  onAction?: (id: string) => void;
  /** Bindings used to infer key hints for actions whose id matches an input action. */
  bindings?: InputBindings;
}

export interface CountdownProps {
  /** Live `handle.countdown` value; `null` renders nothing. */
  state: CountdownState | null;
}

export interface LoadingScreenProps {
  progress: LoadProgress;
  /** Game or site title shown under the mark. */
  title?: string;
  posterUrl?: string;
  tips?: string[];
  tipIntervalMs?: number;
}

export interface PauseMenuProps {
  onResume: () => void;
  onRestart: () => void;
  onSettings?: () => void;
  onExit: () => void;
}

export interface ResultsScreenProps {
  outcome: Outcome;
  /** Every action id goes through here — `replay`/`exit` are runtime ids. */
  onAction: (id: string) => void;
}

export interface TouchButtonDesc {
  action: string;
  label: string;
  side: 'left' | 'right';
  icon?: string;
}

export interface TouchStickDesc {
  xAction: string;
  yAction: string;
}

export interface TouchControlsProps {
  /** The game's `def.input`; entries with a `touch` description render a control. */
  bindings: InputBindings;
  /** Usually `services.input.virtual`. */
  virtual: { set(action: string, down: boolean): void; setAxis(action: string, value: number): void };
}

export interface SettingsPanelProps {
  settings: UiSettings;
  /** Receives a partial patch, e.g. `{ quality: 'low' }`. */
  onChange: (patch: Partial<UiSettings>) => void;
}

export interface FpsMeterProps {
  /** Element to mount into; defaults to a fixed bottom-left chip. */
  className?: string;
}

export interface ErrorScreenProps {
  message: string;
  title?: string;
  detail?: string;
  onRetry?: () => void;
  onExit?: () => void;
}
