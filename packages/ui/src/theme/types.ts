import type { GameTheme } from '@polyforge/game-sdk';

/** `auto` follows the OS `prefers-color-scheme`. */
export type ThemePreference = 'dark' | 'light' | 'auto';

/** What the preference resolved to after applying the OS setting. */
export type ResolvedTheme = 'dark' | 'light';

export interface ThemeContextValue {
  /** The preference as given to {@link ThemeProvider}. */
  theme: ThemePreference;
  /** `dark` or `light`, with `auto` resolved against the OS. */
  resolvedTheme: ResolvedTheme;
}

/**
 * The subset of `meta.theme` the portal injects as CSS variables. Values are
 * any CSS color; the provider writes `--pf-game-accent`, `--pf-game-accent-2`
 * and `--pf-game-surface` on `document.documentElement`.
 */
export type GameThemeVars = Partial<GameTheme>;
