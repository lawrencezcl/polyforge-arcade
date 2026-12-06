// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from './App';
import { navigate } from './router';

// Under vitest `import.meta.env.BASE_URL` is '/', so routes are exercised at
// the root base here; the '/next/' base shapes are covered by router.test.ts
// and the Playwright smoke tests run against the real build.
beforeEach(() => {
  window.history.pushState(null, '', '/');
});

afterEach(() => {
  cleanup();
});

describe('App', () => {
  it('renders the lobby on the base path', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'Polyforge Arcade' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Games' })).toBeTruthy();
    // Empty catalog placeholder is visible.
    expect(screen.getByText(/catalog is being rebuilt/i)).toBeTruthy();
  });

  it('follows History navigation between routes', () => {
    render(<App />);
    // popstate updates happen outside React's act() in tests; wrap them so the
    // re-render is flushed before querying.
    act(() => navigate('/games'));
    expect(screen.getByRole('heading', { level: 1, name: 'All games' })).toBeTruthy();
    act(() => navigate('/definitely/not/here'));
    expect(screen.getByRole('heading', { name: /page not found/i })).toBeTruthy();
    act(() => navigate('/'));
    expect(screen.getByRole('heading', { level: 1, name: 'Polyforge Arcade' })).toBeTruthy();
  });

  it('shows the not-found page for an unknown game slug', () => {
    window.history.pushState(null, '', '/game/does-not-exist');
    render(<App />);
    expect(screen.getByRole('heading', { name: /page not found/i })).toBeTruthy();
  });

  it('shows the not-found page for an empty category', () => {
    window.history.pushState(null, '', '/category/nope');
    render(<App />);
    expect(screen.getByRole('heading', { name: /page not found/i })).toBeTruthy();
  });
});
