import type { CategoryId, GameMeta, GameMetaInput } from '@polyforge/game-sdk';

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
