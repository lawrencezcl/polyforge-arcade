/**
 * A tiny History-API router. No dependencies, no `window` access at module
 * top level — every browser API is touched inside functions, so this module
 * is safe to import in prerender/SSR contexts.
 *
 * All route paths are base-relative ('/games', '/game/<slug>'); the configured
 * Vite `base` (e.g. '/next/') is prepended for hrefs and stripped on parse.
 */
import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'games' }
  | { name: 'game'; slug: string }
  | { name: 'category'; slug: string }
  | { name: 'notFound' };

/** The Vite-configured base, e.g. '/next/'. Always ends with '/'. */
export const BASE_URL: string = import.meta.env.BASE_URL;

/** '/next/game/x' → 'game/x'; also tolerates client-side hashes. */
export function stripBase(pathname: string, base = BASE_URL): string {
  const withSlash = base.endsWith('/') ? base : `${base}/`;
  let path = pathname.replace(/[?#].*$/, '');
  if (path.startsWith(withSlash)) path = path.slice(withSlash.length);
  else if (withSlash !== '/' && path === withSlash.slice(0, -1)) path = '';
  else if (withSlash === '/' && path.startsWith('/')) path = path.slice(1);
  return path.replace(/\/+$/, '');
}

/** Pure route matcher — unit tested without a DOM. */
export function matchRoute(pathname: string, base = BASE_URL): Route {
  const path = stripBase(pathname, base);
  if (path === '') return { name: 'home' };
  if (path === 'games') return { name: 'games' };
  const segments = path.split('/').filter(Boolean);
  if (segments.length === 2 && segments[0] === 'game' && segments[1]) {
    return { name: 'game', slug: segments[1] };
  }
  if (segments.length === 2 && segments[0] === 'category' && segments[1]) {
    return { name: 'category', slug: segments[1] };
  }
  return { name: 'notFound' };
}

function subscribe(callback: () => void): () => void {
  window.addEventListener('popstate', callback);
  return () => window.removeEventListener('popstate', callback);
}

function getSnapshot(): string {
  return window.location.pathname;
}

/** Reactive current pathname; re-renders on History navigation. */
export function usePathname(): string {
  return useSyncExternalStore(subscribe, getSnapshot, () => '');
}

export function useRoute(): Route {
  return matchRoute(usePathname());
}

/**
 * Client-side navigation. Also fires `popstate` so subscribers (and browser
 * extensions) update; back/forward keeps working through the same event.
 */
export function navigate(to: string): void {
  const url = to.startsWith('/') ? BASE_URL.replace(/\/$/, '') + to : to;
  window.history.pushState(null, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function href(to: string): string {
  return (BASE_URL === '/' ? '' : BASE_URL.replace(/\/$/, '')) + to;
}
