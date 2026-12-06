import type { ReactNode } from 'react';
import type { CategoryId, GameMeta, GameMetaInput, StartOptions } from '@polyforge/game-sdk';

export type { CategoryId, GameMeta };

export type Difficulty = GameMetaInput['difficulty'];
export type GameStatus = GameMetaInput['status'];

/** One chip in the CategoryFilter. */
export interface CategoryOption {
  id: CategoryId | 'all';
  label: string;
  count?: number;
}

export interface SiteFooterLink {
  label: string;
  href: string;
}

export interface SiteFooterColumn {
  title: string;
  links: SiteFooterLink[];
}

export interface SiteHeaderProps {
  brandHref?: string;
  /** Controlled search box; the header renders no search when omitted. */
  query?: string;
  onQueryChange?: (query: string) => void;
  onSearchSubmit?: (query: string) => void;
  searchPlaceholder?: string;
  onSettings?: () => void;
}

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: (value: string) => void;
  placeholder?: string;
  label?: string;
  autoFocus?: boolean;
}

export interface HeroFeatureProps {
  meta: GameMeta;
  playLabel?: string;
  onPlay?: (meta: GameMeta) => void;
  href?: string;
  eyebrow?: string;
}

export interface GameCardProps {
  game: GameMeta;
  /** Called on click / Enter. Provide `href` instead for plain links. */
  onOpen?: (game: GameMeta) => void;
  href?: string;
}

export interface GameGridProps {
  games: GameMeta[];
  onOpen?: (game: GameMeta) => void;
  /** When set, cards render as links to `${href}${game.id}`. */
  hrefBase?: string;
  /** Escape hatch: render custom cards instead of the default GameCard. */
  renderCard?: (game: GameMeta) => ReactNode;
  /** Small note shown when `games` is empty. */
  emptyMessage?: string;
}

export interface CategoryFilterProps {
  categories: CategoryOption[];
  value: CategoryId | 'all';
  onChange: (value: CategoryId | 'all') => void;
  ariaLabel?: string;
}

export interface GameDetailPanelProps {
  meta: GameMeta;
  /** Called with the chosen mode and player count when Play is pressed. */
  onPlay?: (options: StartOptions) => void;
  playLabel?: string;
  className?: string;
}

export interface ScreenshotGalleryProps {
  screenshots: string[];
  alt: string;
}

export interface SiteFooterProps {
  columns?: SiteFooterColumn[];
  note?: string;
}

export const CATEGORY_LABELS: Record<CategoryId, string> = {
  physics: 'Physics',
  action: 'Action',
  puzzle: 'Puzzle',
  builder: 'Builder',
  strategy: 'Strategy',
  creative: 'Creative',
};

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

export const DIFFICULTY_LEVELS: Record<Difficulty, number> = {
  easy: 1,
  medium: 2,
  hard: 3,
};

export const STATUS_LABELS: Record<GameStatus, string> = {
  flagship: 'Flagship',
  classic: 'Classic',
  beta: 'Beta',
};
