# Polyforge Arcade

The source of [madeplay.fun](https://madeplay.fun): a single-page web game portal with 60 small
Three.js browser games (physics toys, racers, puzzles, dispatch sims, builders, daily-seed
challenges). The site that is live today is the legacy app in `apps/legacy`.

## Status

A rebuild of the portal is in progress. `apps/legacy` is the production site and receives bug
fixes only; all new work happens in `packages/*`, `games/*` and `apps/portal` beside it, as
described in `docs/CONTRACT.md`.

## Repository layout

- `apps/legacy/` — the current production site (React 19 + Vite + Tailwind 4 + three.js, 60 games).
- `apps/portal/` — the new portal: lobby, game pages, host (planned, another workstream).
- `packages/` — SDK, engine, UI packages under the `@polyforge/*` scope (planned).
- `games/<slug>/` — one folder per new game (planned).
- `tools/` — build and asset scripts (`tools/aliases.mjs` today; `tools/build.mjs` will replace
  the current `pnpm build` delegate).
- `infra/` — deployment config (planned).
- `docs/` — `docs/CONTRACT.md` (the game/engine contract, being added by another workstream)
  and `docs/research/` (game design research notes).

## Commands

```sh
pnpm install --frozen-lockfile   # use --registry https://registry.npmmirror.com on the maintainer's network
pnpm dev:legacy                  # dev server for the legacy site on :3000
pnpm check                       # typecheck + lint + test + format:check
pnpm build                       # production build; today this delegates to build:legacy,
                                 # and will be replaced by tools/build.mjs
```

Build output lands in `dist/` (repo root) — that is the artifact that gets deployed.
`pnpm typecheck:legacy`, `pnpm build:legacy`, `pnpm preview:legacy` and `pnpm test` are also
available; see `package.json` for the full list.
