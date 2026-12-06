// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { ThemeProvider } from './ThemeProvider';
import { useTheme } from './useTheme';
import { applyMotionPreference } from './motion';
import { mockMatchMedia } from '../testing';

afterEach(cleanup);

function ThemeProbe() {
  const { theme, resolvedTheme } = useTheme();
  return (
    <button type="button" onClick={() => undefined}>
      {theme}:{resolvedTheme}
    </button>
  );
}

describe('ThemeProvider', () => {
  it('sets data-theme and exposes the resolved theme', () => {
    mockMatchMedia(true);
    render(
      <ThemeProvider theme="light">
        <ThemeProbe />
      </ThemeProvider>
    );
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(screen.getByRole('button')).toHaveTextContent('light:light');
  });

  it('resolves auto against prefers-color-scheme', () => {
    const restore = mockMatchMedia(false);
    render(
      <ThemeProvider theme="auto">
        <ThemeProbe />
      </ThemeProvider>
    );
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(screen.getByRole('button')).toHaveTextContent('auto:light');
    restore();
  });

  it('injects game theme variables and cleans them up', () => {
    const restore = mockMatchMedia(true);
    const root = document.documentElement;
    render(
      <ThemeProvider theme="dark" gameTheme={{ accent: '#8fd77a', accent2: '#f5e4b4', surface: '#18211a' }}>
        <span>ok</span>
      </ThemeProvider>
    );
    expect(root.style.getPropertyValue('--pf-game-accent')).toBe('#8fd77a');
    expect(root.style.getPropertyValue('--pf-game-accent-2')).toBe('#f5e4b4');
    expect(root.style.getPropertyValue('--pf-game-surface')).toBe('#18211a');
    cleanup();
    expect(root.style.getPropertyValue('--pf-game-accent')).toBe('');
    restore();
  });

  it('cleans up data-theme on unmount', () => {
    const restore = mockMatchMedia(true);
    const { unmount } = render(
      <ThemeProvider theme="dark">
        <span>ok</span>
      </ThemeProvider>
    );
    unmount();
    expect(document.documentElement).not.toHaveAttribute('data-theme');
    restore();
  });

  it('applies motion preference to the document', () => {
    const root = document.documentElement;
    applyMotionPreference(true);
    expect(root.dataset.motion).toBe('reduced');
    applyMotionPreference(false);
    expect(root.dataset.motion).toBe('full');
    applyMotionPreference(null);
    expect(root.dataset.motion).toBeUndefined();
  });

  it('user events keep working inside the provider', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider theme="dark">
        <button type="button" onClick={() => undefined}>
          click me
        </button>
      </ThemeProvider>
    );
    await user.click(screen.getByRole('button', { name: 'click me' }));
  });
});
