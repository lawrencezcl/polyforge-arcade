/**
 * Polyforge UI — the public entry of `@polyforge/ui`.
 *
 * Design system (tokens + theming), lobby building blocks, in-game HUD and
 * overlays, and the `GameHost` React adapter around the engine runtime.
 * Types live in `.ts` modules; every `.tsx` exports components only. Styling
 * is plain CSS driven by custom properties from `theme/tokens.css`, loaded
 * automatically when `ThemeProvider` renders.
 */

// --- theme + hooks ---------------------------------------------------------

export { ThemeProvider } from './theme/ThemeProvider';
export { applyMotionPreference } from './theme/motion';
export { useTheme } from './theme/useTheme';
export { useStore } from './hooks/useStore';
export { useHeldTrue } from './hooks/useHeldTrue';
export type { ThemePreference, ResolvedTheme, ThemeContextValue, GameThemeVars } from './theme/types';

// --- base components ---------------------------------------------------------

export { Button } from './components/Button';
export { IconButton } from './components/IconButton';
export { Badge } from './components/Badge';
export { ProgressBar } from './components/ProgressBar';
export { Toggle } from './components/Toggle';
export { Slider } from './components/Slider';
export { SegmentedControl } from './components/SegmentedControl';
export { Modal } from './components/Modal';
export { Spinner } from './components/Spinner';
export type {
  ButtonProps,
  ButtonVariant,
  ControlSize,
  IconButtonProps,
  BadgeProps,
  BadgeTone,
  ProgressBarProps,
  ToggleProps,
  SliderProps,
  SegmentedControlProps,
  SegmentedOption,
  ModalProps,
  SpinnerProps,
} from './components/types';

// --- lobby ---------------------------------------------------------------------

export { SiteHeader } from './lobby/SiteHeader';
export { HeroFeature } from './lobby/HeroFeature';
export { GameCard } from './lobby/GameCard';
export { GameGrid } from './lobby/GameGrid';
export { CategoryFilter } from './lobby/CategoryFilter';
export { SearchInput } from './lobby/SearchInput';
export { GameDetailPanel } from './lobby/GameDetailPanel';
export { ScreenshotGallery } from './lobby/ScreenshotGallery';
export { SiteFooter } from './lobby/SiteFooter';
export { BrandMark } from './lobby/BrandMark';
export type {
  SiteHeaderProps,
  SearchInputProps,
  HeroFeatureProps,
  GameCardProps,
  GameGridProps,
  CategoryFilterProps,
  CategoryOption,
  GameDetailPanelProps,
  ScreenshotGalleryProps,
  SiteFooterProps,
  SiteFooterColumn,
  SiteFooterLink,
  Difficulty,
  GameStatus,
} from './lobby/types';
export { CATEGORY_LABELS, DIFFICULTY_LABELS, DIFFICULTY_LEVELS, STATUS_LABELS } from './lobby/types';

// --- in-game -------------------------------------------------------------------

export { Hud } from './game/Hud';
export { Countdown } from './game/Countdown';
export { LoadingScreen } from './game/LoadingScreen';
export { PauseMenu } from './game/PauseMenu';
export { ResultsScreen } from './game/ResultsScreen';
export { TouchControls } from './game/TouchControls';
export { SettingsPanel } from './game/SettingsPanel';
export { FpsMeter } from './game/FpsMeter';
export { ErrorScreen } from './game/ErrorScreen';
export { formatKey, keyHintForAction } from './game/keys';
export type {
  HudProps,
  CountdownProps,
  LoadingScreenProps,
  PauseMenuProps,
  ResultsScreenProps,
  TouchControlsProps,
  SettingsPanelProps,
  FpsMeterProps,
  ErrorScreenProps,
  UiSettings,
} from './game/types';
export { DEFAULT_UI_SETTINGS } from './game/types';

// --- contract types the kit renders ---------------------------------------------

export type {
  CategoryId,
  ControlHint,
  CountdownState,
  GameMeta,
  GameMetaInput,
  GameModeMeta,
  GamePhase,
  GameTheme,
  HudState,
  HudAction,
  HudBar,
  HudMetric,
  HudToast,
  InputBindings,
  LoadProgress,
  Outcome,
  OutcomeAction,
  OutcomeMetric,
  QualityTier,
  ReadOnlyStore,
  StartOptions,
  TouchControl,
} from '@polyforge/game-sdk';

// --- host ---------------------------------------------------------------------------

export { GameHost } from './host/GameHost';
export type { GameHostProps, MountGame, CreateStage, StageOptionsLike } from './host/types';
