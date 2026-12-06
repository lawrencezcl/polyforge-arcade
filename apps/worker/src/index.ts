/**
 * Worker entry. `run_worker_first: ["/api/*"]` in infra/wrangler.jsonc means
 * the platform serves every non-API request straight from Workers Static
 * Assets (with SPA fallback configured there); the Worker only ever sees
 * /api/* in production. The ASSETS passthrough below is the fallback for any
 * other configuration.
 */
import { handleApi } from './api';
import { cleanupOldScores } from './cleanup';
import type { Env } from './env';

export default {
  // `run_worker_first: ["/api/*"]` keeps production traffic to /api/* only.
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, env, Date.now());
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    await cleanupOldScores(env.DB, Date.now());
  },
};
