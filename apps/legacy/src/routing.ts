import { GAME_CATALOG } from './games/shared/catalog';
import type { GameId } from './games/types';

/**
 * URL contract for the legacy arcade (the site served at `/`).
 *
 *   /                 lobby  — static shell + prerendered catalog, then the app
 *   /games            lobby  — the full catalog view
 *   /games/<slug>     landing — prerendered content page, no app, no engine
 *   /play/<slug>      play   — full-viewport game, no lobby
 *
 * Every route exists as a real file in `dist/`, so the platform never has to
 * guess and every URL is crawlable and shareable.
 */

export const GAMES_PATH = '/games';

export const KNOWN_GAME_IDS: ReadonlySet<string> = new Set(GAME_CATALOG.map((game) => game.id));

const FALLBACK_ID: GameId = GAME_CATALOG[0].id;

export function gamePagePath(id: string): string {
  return `${GAMES_PATH}/${id}`;
}

export function playPagePath(id: string): string {
  return `/play/${id}`;
}

export function isKnownGameId(value: string | null | undefined): value is GameId {
  return typeof value === 'string' && KNOWN_GAME_IDS.has(value);
}

export type LegacyRoute =
  | { kind: 'lobby' }
  | { kind: 'play'; gameId: GameId }
  | { kind: 'landing'; slug: string };

/**
 * Pure, testable route resolution. `href` may be absolute or path-only.
 */
export function parseLegacyRoute(href: string): LegacyRoute {
  let url: URL;
  try {
    url = new URL(href, 'https://madeplay.fun');
  } catch {
    return { kind: 'lobby' };
  }

  const pathname = decodeURIComponent(url.pathname);
  const path = pathname.replace(/\/+$/, '') || '/';

  const play = /^\/play\/([^/]+)$/.exec(path);
  if (play && isKnownGameId(play[1])) {
    return { kind: 'play', gameId: play[1] };
  }

  const landing = /^\/games\/([^/]+)$/.exec(path);
  if (landing) {
    // Unknown slugs never reach the app in production (the platform answers
    // 404). Keeping the app out of the way means we never paint a wrong game
    // over a 404 page.
    return isKnownGameId(landing[1]) ? { kind: 'landing', slug: landing[1] } : { kind: 'lobby' };
  }

  // Legacy deep links (`/?game=<slug>&autostart=1`). In production the edge
  // answers 301 to /play/<slug>; this keeps dev, previews and already-shared
  // links working during the compatibility window.
  const legacy = url.searchParams.get('game');
  if (isKnownGameId(legacy)) {
    return { kind: 'play', gameId: legacy };
  }

  return { kind: 'lobby' };
}

/** Route a legacy `?game=` link should be rewritten to, or null when already canonical. */
export function canonicalDeepLink(href: string): string | null {
  const url = new URL(href, 'https://madeplay.fun');
  const legacy = url.searchParams.get('game');
  if (!isKnownGameId(legacy)) return null;
  if (url.pathname.replace(/\/+$/, '') !== '') return null;
  return playPagePath(legacy);
}

export { FALLBACK_ID as DEFAULT_GAME_ID };
