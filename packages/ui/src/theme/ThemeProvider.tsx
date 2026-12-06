import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ThemeContext } from './context';
import type { GameThemeVars, ResolvedTheme, ThemeContextValue, ThemePreference } from './types';
import './tokens.css';
import './base.css';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/nunito-sans';

function preferredDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export interface ThemeProviderProps {
  /** `auto` follows the OS color scheme and keeps listening for changes. */
  theme: ThemePreference;
  /** The running game's `meta.theme`, injected as `--pf-game-*` variables. */
  gameTheme?: GameThemeVars;
  children: ReactNode;
}

/**
 * Applies the Polyforge theme to `document.documentElement`: sets
 * `data-theme`, injects the game theme variables and provides the resolved
 * theme through context. Controlled — persistence belongs to the portal.
 */
export function ThemeProvider({ theme, gameTheme, children }: ThemeProviderProps): ReactNode {
  const [systemDark, setSystemDark] = useState(preferredDark);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent): void => setSystemDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: ResolvedTheme = theme === 'auto' ? (systemDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [resolvedTheme]);

  useEffect(() => {
    const root = document.documentElement;
    if (gameTheme?.accent) root.style.setProperty('--pf-game-accent', gameTheme.accent);
    if (gameTheme?.accent2) root.style.setProperty('--pf-game-accent-2', gameTheme.accent2);
    if (gameTheme?.surface) root.style.setProperty('--pf-game-surface', gameTheme.surface);
    return () => {
      root.style.removeProperty('--pf-game-accent');
      root.style.removeProperty('--pf-game-accent-2');
      root.style.removeProperty('--pf-game-surface');
    };
  }, [gameTheme]);

  const value = useMemo<ThemeContextValue>(() => ({ theme, resolvedTheme }), [theme, resolvedTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Applies the in-app "reduce motion" setting to the document. `null` follows
 * the OS `prefers-reduced-motion`; `true`/`false` override it. Called by
 * GameHost when settings change; the portal may call it too.
 */
export function applyMotionPreference(reduced: boolean | null): void {
  const root = document.documentElement;
  if (reduced === null) delete root.dataset.motion;
  else root.dataset.motion = reduced ? 'reduced' : 'full';
}
