# infra/ — Cloudflare deployment

This folder holds the Workers configuration that will replace the current
Cloudflare Pages project. Everything here is verified **locally only**; nothing
has been deployed, and no Cloudflare resource has been created or changed.

```
wrangler.jsonc        Worker + static assets + D1 binding + cron
migrations/0001_scores.sql   scores + rate_events tables and indexes
.dev.vars.example     local-only secrets template (copy to .dev.vars)
```

## What runs where

| Request                | Handled by                                            |
| ---------------------- | ----------------------------------------------------- |
| `/api/*`               | The Worker (`apps/worker`) — `run_worker_first`       |
| everything else        | Workers Static Assets from `dist/` (free, unmetered)  |
| unknown path           | SPA fallback: `dist/index.html` (legacy site today)   |

`dist/` is produced by `pnpm build`: legacy app at the root, new portal under
`dist/next/`, prerendered game pages under `dist/next/game/<slug>/`. After the
domain switch (step 6), set `PORTAL_BASE=/` and the same pipeline rebuilds the
portal at the root.

## Local verification (no Cloudflare account changes)

```sh
pnpm build                     # produces dist/ (assets directory) + catalog
cp infra/.dev.vars.example infra/.dev.vars   # local-only SALT
pnpm dlx wrangler@4.171.0 d1 migrations apply DB -c infra/wrangler.jsonc --local
pnpm dlx wrangler@4.171.0 dev -c infra/wrangler.jsonc --local
# then:
curl -s http://localhost:8787/api/health
curl -sI http://localhost:8787/next/
```

Wrangler `dev --local` simulates D1 in `.wrangler/state`; the placeholder
`database_id` in wrangler.jsonc is fine locally.

## Steps you need to do by hand (first deploy)

1. **Create the D1 database**
   ```sh
   pnpm dlx wrangler@4.171.0 d1 create polyforge-scores
   ```
   Paste the printed `database_id` into `infra/wrangler.jsonc`
   (replace the `00000000-…` placeholder), then apply the schema remotely:
   ```sh
   pnpm dlx wrangler@4.171.0 d1 migrations apply DB -c infra/wrangler.jsonc --remote
   ```

2. **Create the Worker with your first deploy** (the secret command needs an
   existing Worker). From the repo root:
   ```sh
   pnpm dlx wrangler@4.171.0 deploy -c infra/wrangler.jsonc
   ```
   Then set the secret — it is the HMAC key for IP hashing in rate limiting;
   any long random string (e.g. `openssl rand -hex 32`):
   ```sh
   pnpm dlx wrangler@4.171.0 secret put SALT -c infra/wrangler.jsonc
   ```
   Never commit SALT. Locally it lives in `infra/.dev.vars` (gitignored).

3. **Connect the GitHub repo to Workers Builds** (push-to-deploy + preview
   URLs per branch). Dashboard → *Compute (Workers) → polyforge-arcade →
   Settings → Build → Connect Git*. Build settings:
   - install command: `pnpm install --frozen-lockfile`
   - deploy command: `pnpm build && pnpm dlx wrangler@4.171.0 deploy -c infra/wrangler.jsonc`
   (Alternatively keep manual `deploy` from your machine; Workers Builds only
   adds automation and preview URLs. Free tier: 3,000 build minutes/month.)

4. **Verify the preview URL** that Workers Builds gives you
   (`<hash>.polyforge-arcade.workers.dev`):
   - `/` still serves the legacy site,
   - `/next/` serves the new portal,
   - `/next/game/<slug>/` returns the prerendered page,
   - `/api/health` returns `{"ok":true,...}`,
   - submitting a score without a real game id returns HTTP 400.

5. **Switch the domain** `madeplay.fun` from Pages to Workers (do this only
   after step 4 passes):
   - Workers dashboard → polyforge-arcade → *Settings → Domains & Routes →
     Add → Custom domain* → `madeplay.fun`. Cloudflare moves the hostname
     from the Pages project to the Worker (DNS is already on Cloudflare, so
     this is an internal re-point).
   - Then pause the Pages project (Pages project → Settings → disable
     deploys / delete project) so it no longer claims the domain.

6. **Point the site root at the new portal** (the actual cutover): set
   `PORTAL_BASE=/` in the build environment (Workers Builds variable, or edit
   the default in `apps/portal/vite.config.ts` + `tools/build.mjs`) and push;
   the same single build now serves the portal at `/`. Committing the one-line
   default change is enough if you deploy manually.

## Rollback

- **Domain**: remove the custom domain from the Worker and re-add it to the
  Pages project (or re-enable the paused Pages project). Because the Pages
  project was paused, not deleted, the old deploy is intact.
- **Code**: redeploy an earlier Git revision
  (`wrangler deploy` from that checkout, or Workers Builds rollback in
  *Deployments → Rollback*).
- **Data**: D1 snapshots can be restored with
  `wrangler d1 time-travel restore <database>` (30-day window).

## Notes

- `compatibility_date: 2026-11-01` (supported by wrangler 4.171.0).
- The cron `0 3 * * *` (03:00 UTC) runs the retention job: scores older than
  90 days and rate events older than 2 hours are deleted.
- No outbound requests are made by the Worker code; the Mimosa constraint
  (http/https only, no private/loopback hosts) is satisfied vacuously.
