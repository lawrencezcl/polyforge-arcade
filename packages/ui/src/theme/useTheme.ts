import { useContext } from 'react';
import { ThemeContext } from './context';
import type { ThemeContextValue } from './types';

/** Reads the theme state provided by {@link ThemeProvider}. */
export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
