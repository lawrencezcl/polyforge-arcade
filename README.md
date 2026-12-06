# Polyforge Arcade

The source of [madeplay.fun](https://madeplay.fun): a single-page web game portal with 60 small
Three.js browser games (physics toys, racers, puzzles, dispatch sims, builders, daily-seed
challenges). The site that is live today is the legacy app in `apps/legacy`.

## Status

A rebuild of the portal is in progress. `apps/legacy` is the production site and receives bug
fixes only; all new work happens in `packages/*`, `games/*` and `apps/portal` beside it, as
described in `docs/CONTRACT.md`.

`pnpm build` already produces the *combined* artifact: the legacy site stays at the root of
`dist/` (byte-for-byte the current site) and the new portal is built to `dist/next/`, with
prerendered game pages under `dist/next/game/<slug>/`. Until the domain switches, the portal
lives under the `/next/` base path; changing the `PORTAL_BASE` build variable to `/` is the
whole cutover (see `infra/README.md`).

## Repository layout

- `apps/legacy/` — the current production site (React 19 + Vite + Tailwind 4 + three.js, 60 games).
- `apps/portal/` — the new portal: lobby, game pages, host (pages only for now; the game host
  arrives with `@polyforge/ui`).
- `apps/worker/` — the Cloudflare Worker behind `/api/*` (leaderboard, daily seeds, health).
- `packages/` — SDK, engine, UI packages under the `@polyforge/*` scope.
- `games/<slug>/` — one folder per new game; discovered automatically by the portal (no registry).
- `tools/` — build and asset scripts (`tools/build.mjs` orchestrates the whole production build).
- `infra/` — Workers deployment config, D1 migrations and the deployment runbook.
- `docs/` — `docs/CONTRACT.md` (the game/engine contract) and `docs/research/` notes.

## Commands

```sh
pnpm install --frozen-lockfile   # use --registry https://registry.npmmirror.com on the maintainer's network

pnpm dev                         # dev server for the new portal on :5173 (base /next/)
pnpm dev:legacy                  # dev server for the legacy site on :3000

pnpm typecheck                   # legacy (non-strict) + new code (strict) + worker (Workers types)
pnpm lint                        # eslint, zero warnings
pnpm test                        # vitest, all packages, apps and games
pnpm test:e2e                    # Playwright smoke tests (system Chrome; run pnpm build first)
pnpm format:check                # prettier
pnpm check                       # typecheck + lint + test + format:check

pnpm build                       # full production build into dist/ (tools/build.mjs):
                                 #   1. legacy → dist/          2. portal → dist/next/
                                 #   3. Worker catalog JSON     4. prerender game pages
                                 #   5. _headers / robots / sitemap / manifest / icons
                                 #   6. Brotli size-budget report (fails on hard-budget misses)
pnpm preview                     # serve the built portal (dist/next) on :4273
```

Build output lands in `dist/` (repo root) — that is the artifact that gets deployed.
`PORTAL_BASE` (default `/next/`) and `SITE_URL` (default `https://madeplay.fun`) are the two
build-time knobs of the pipeline.

Notes:

- `apps/worker/src/catalog.gen.json` is generated (gitignored). `pnpm typecheck` and
  `pnpm build` regenerate it; run either before `pnpm test` on a fresh checkout.
- Local Worker verification: see `infra/README.md` (wrangler dev against local D1; no deploys
  from this repo by default).
