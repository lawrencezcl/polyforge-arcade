# AGENTS.md

Operating rules for AI agents working in this repository. Read `docs/CONTRACT.md` first.

## Environment

- Node LTS and pnpm are on PATH. Install with
  `pnpm install --frozen-lockfile --registry https://registry.npmmirror.com`.
  The mirror is only for speed on the maintainer's network; CI uses the default registry.
- GitHub web pages time out from this machine; do not depend on browsing github.com.
- Never commit credentials, `node_modules`, `dist`, `generated-3d/` or editor state.

## Layout

- `apps/legacy` — the current production site. Bug fixes only.
- `apps/portal` — the new portal: lobby, game pages, host.
- `packages/*` — SDK, engine, UI. See `docs/CONTRACT.md`.
- `games/<slug>/` — one folder per game.
- `tools/` build and asset scripts, `infra/` deployment config, `docs/` contracts and research.

## Working on a task

1. Work only inside your worktree and only inside the folders your workstream owns
   (`docs/CONTRACT.md`, section "Ownership").
2. One branch per task: `feat/<area>-<topic>`, `fix/<area>-<topic>` or `chore/<topic>`.
3. Before handing over, `pnpm typecheck && pnpm lint && pnpm test && pnpm build` must pass.
4. Do not push. Do not merge. Do not change dependencies, the SDK or `docs/CONTRACT.md`;
   if you need a change there, stop and report it.
5. Commit in small steps with imperative messages that say what changed and why.

## Code style

- Strict TypeScript everywhere outside `apps/legacy`. No `any` unless wrapping an untyped
  library, and then with a comment.
- Games stay headless-testable: game logic never touches the DOM, rendering lives in
  `render()`, tests use `@polyforge/game-sdk/testing`.
- Comments explain why, not what. Match the surrounding code.
