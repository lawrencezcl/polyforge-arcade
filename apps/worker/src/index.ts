/**
 * Worker entry. `run_worker_first: ["/api/*", "/"]` in infra/wrangler.jsonc means
 * the platform serves every other request straight from Workers Static Assets;
 * the Worker only sees `/api/*` and the bare `/` — and `/` is only interesting
 * when it carries a legacy `?game=` deep link that needs a 301.
 *
 * The ASSETS passthrough below is the fallback for any other configuration.
 */
import { handleApi } from './api';
import { cleanupOldScores } from './cleanup';
import legacyGames from './legacy-games.gen.json';
import type { Env } from './env';

const LEGACY_GAME_IDS: ReadonlySet<string> = new Set((legacyGames as { ids: string[] }).ids);

const CATALOG_PATH = '/games';

/**
 * `/?game=<slug>` was the old share format: the whole site lived behind one URL
 * and a query string. Every one of those links is now a 301 to its real page, so
 * inbound links keep pointing at something that exists and users copy a
 * canonical address out of the bar.
 */
function legacyDeepLinkRedirect(url: URL): Response | null {
  if (url.pathname !== '/') return null;
  const slug = url.searchParams.get('game');
  if (!slug) return null;

  if (!LEGACY_GAME_IDS.has(slug)) {
    // A slug we never shipped: send people to the catalog rather than pretend
    // the request succeeded. Temporary, so a future game at that slug can claim it.
    return Response.redirect(new URL(CATALOG_PATH, url.origin).toString(), 302);
  }

  const target = new URL(`/play/${slug}`, url.origin);
  if (url.searchParams.get('autostart') === '1') target.searchParams.set('autostart', '1');
  return Response.redirect(target.toString(), 301);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, env, Date.now());
    }

    const legacyRedirect = legacyDeepLinkRedirect(url);
    if (legacyRedirect) return legacyRedirect;

    return env.ASSETS.fetch(request);
  },

  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    await cleanupOldScores(env.DB, Date.now());
  },
};
