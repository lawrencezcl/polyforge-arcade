# @polyforge/ui

The Polyforge Arcade design system and game shell: design tokens, lobby
building blocks, in-game HUD/overlays and the `GameHost` React adapter around
the engine runtime.

```tsx
import { ThemeProvider, SiteHeader, GameGrid, GameHost } from '@polyforge/ui';
```

- React 19, strict TypeScript. Plain CSS with custom properties — no Tailwind.
- The only public entry is `@polyforge/ui` (resolved to `src/index.ts`); deep
  imports are forbidden (enforced by ESLint for games, expected of the portal).
- Engine packages are **never imported**. `mountGame` / `createStage` /
  services arrive as props, so this package stays engine-agnostic.
- Dev preview: `pnpm exec vite --config packages/ui/dev/vite.config.ts` →
  <http://localhost:5321> (kitchen sink with all states, dark/light).

## Theming

`ThemeProvider` is controlled — the portal owns persistence:

```tsx
<ThemeProvider theme={theme} gameTheme={game.meta.theme}>
  <SiteHeader ... />
</ThemeProvider>
```

- `theme: 'dark' | 'light' | 'auto'` — sets `data-theme` on
  `<html>`; `auto` follows the OS and keeps listening.
- `gameTheme` (a game's `meta.theme`: `accent` / `accent2` / `surface`) is
  injected as `--pf-game-accent`, `--pf-game-accent-2`, `--pf-game-surface` on
  `<html>`. Game-facing surfaces read those variables, so a game carries its
  identity without touching component code. `HeroFeature` and
  `GameDetailPanel` set the same variables **scoped** to their subtree from
  `meta.theme`, so a game page is themed even without the provider override.
- To give one game its colors: pass `meta.theme` (automatic) or scope manually:

  ```tsx
  <section style={{ '--pf-game-accent': meta.theme.accent }}>
    <Button variant="primary">…</Button> {/* primary actions read game accent in .pf-detail/.pf-hud */}
  </section>
  ```

- Reduced motion: the OS `prefers-reduced-motion` kills animations by default;
  `applyMotionPreference(reduced | false | null)` (called by GameHost from the
  settings) overrides it document-wide.

### Tokens (`src/theme/tokens.css`)

| Group          | Tokens                                                                                                                                               |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Grounds        | `--pf-bg`, `--pf-bg-elev`, `--pf-surface`, `--pf-surface-2/3`, `--pf-scrim`, `--pf-line`, `--pf-line-strong`                                         |
| Text           | `--pf-text`, `--pf-text-2`, `--pf-text-3`                                                                                                            |
| Brand          | `--pf-accent(+strong/soft)`, `--pf-on-accent`, `--pf-accent-2(soft)`, `--pf-on-accent-2`                                                             |
| Status         | `--pf-success/warn/danger/info(+soft)`                                                                                                               |
| Game slots     | `--pf-game-accent`, `--pf-game-accent-2`, `--pf-game-surface`                                                                                        |
| Type           | `--pf-font-display` (Bricolage Grotesque Variable), `--pf-font-body` (Nunito Sans Variable), `--pf-fs-2xs…5xl`, `--pf-lh-*`, `--pf-tracking-eyebrow` |
| Space          | `--pf-s-1…11` (4 → 88 px)                                                                                                                            |
| Radius         | `--pf-r-sm 10`, `--pf-r-md 14`, `--pf-r-lg 20`, `--pf-r-xl 26`, `--pf-r-full`                                                                        |
| Elevation      | `--pf-shadow-sm/md/lg`, `--pf-highlight(+strong)` (inner top light)                                                                                  |
| Motion         | `--pf-ease`, `--pf-ease-spring`, `--pf-t-fast 150ms`, `--pf-t-med 200ms`, `--pf-t-slow 300ms`                                                        |
| Layers / focus | `--pf-z-header`, `--pf-z-modal`, `--pf-ring`                                                                                                         |

Fonts are self-hosted via `@fontsource-variable/*` (imported once by
`ThemeProvider`); no external requests.

## Components

| Component                    | Notes                                                                                                                                                                                                                  |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ThemeProvider` / `useTheme` | controlled theme, game-variable injection, `auto` resolution                                                                                                                                                           |
| `useStore(store)`            | subscribe a component to any runtime `ReadOnlyStore`                                                                                                                                                                   |
| `Button`                     | `primary / secondary / ghost / danger`, sizes `sm 44 / md 48 / lg 56`, `loading`, `disabled`                                                                                                                           |
| `IconButton`                 | icon-only, `label` is the accessible name                                                                                                                                                                              |
| `Badge`                      | tones `neutral/accent/accent2/success/warn/danger/info`, sizes `sm/md`                                                                                                                                                 |
| `ProgressBar`                | 0..1 or `null` (indeterminate), label + percent                                                                                                                                                                        |
| `Toggle`                     | switch with `role="switch"`, full-row hit area                                                                                                                                                                         |
| `Slider`                     | labelled range with readout, 44 px hit height                                                                                                                                                                          |
| `SegmentedControl`           | radiogroup with arrow-key navigation                                                                                                                                                                                   |
| `Modal`                      | portal dialog: focus trap, Esc close (capture phase), scroll lock, focus restore, `role="dialog"` + `aria-modal`                                                                                                       |
| `Spinner`                    | scales with button text                                                                                                                                                                                                |
| `SiteHeader`                 | brand mark, search entry, settings button                                                                                                                                                                              |
| `HeroFeature`                | flagship billboard; themed eyebrow + poster fallback                                                                                                                                                                   |
| `GameCard`                   | lazy poster, status badge, difficulty dots; whole card clickable or `href`                                                                                                                                             |
| `GameGrid`                   | auto-fill responsive grid (4→1 columns), empty message                                                                                                                                                                 |
| `CategoryFilter`             | chip row with counts, horizontal scroll on mobile                                                                                                                                                                      |
| `SearchInput`                | search glyph, clear button, Enter submit                                                                                                                                                                               |
| `GameDetailPanel`            | badges, pitch, play CTA, mode cards, player count, steps, control hints, tips; scoped game theme                                                                                                                       |
| `ScreenshotGallery`          | stage + thumbnail strip                                                                                                                                                                                                |
| `SiteFooter`                 | brand, link columns, legal line                                                                                                                                                                                        |
| `Hud`                        | renders a full `HudState` (metrics ≤ 3, bars, score/best, combo, banner, toasts `aria-live=polite` + `role=status`, actions with key hints inferred from `bindings`, `hide`); container query adapts < 700 px canvases |
| `Countdown`                  | 3-2-1-GO from `{remaining,total}`; `total ≤ 0` renders nothing                                                                                                                                                         |
| `LoadingScreen`              | brand/poster, progress, rotating tips (GameHost enforces ≥ 400 ms)                                                                                                                                                     |
| `PauseMenu`                  | resume / restart / settings / exit                                                                                                                                                                                     |
| `ResultsScreen`              | win/lose/complete tones, 0–3 stars pop in sequence, `newBest`, rank, metric grid, actions → `onAction(id)`                                                                                                             |
| `TouchControls`              | renders `def.input` touch descriptions: buttons (left/right), analog stick (up = +1); pointer capture per control, multi-touch safe, vibration on press; renders nothing without touch descriptions                    |
| `SettingsPanel`              | quality (auto/high/medium/low), three volumes + mute, reduced motion (system/on/off), FPS toggle; `onChange(patch)`                                                                                                    |
| `FpsMeter`                   | rAF-sampled, writes the DOM node directly (no React re-renders)                                                                                                                                                        |
| `ErrorScreen`                | friendly failure copy, retry / back buttons, message box                                                                                                                                                               |
| `GameHost`                   | see below                                                                                                                                                                                                              |

All interactive targets keep a ≥ 44 px hit area; focus-visible rings come from
`--pf-ring`; the canvas layers are `pointer-events: none` except real controls.

## GameHost wiring

`GameHost` owns the stage container + overlay, calls the injected `mount`
(the engine's `mountGame`), and maps the `GameHandle` stores onto the UI:
loading (min 400 ms) → countdown (+ a 650 ms "GO" grace) → HUD → pause →
results → error. Global keys: **Esc** toggles pause/resume, **P** pauses
(ignored while a form field has focus or the settings modal is open).
Unmount (or `attempt` retry) awaits `handle.dispose()`; a handle that
resolves after unmount — StrictMode double-mount — is disposed immediately,
so wrapping in `<StrictMode>` is safe.

```tsx
import { createStage, mountGame } from '@polyforge/engine';
import { createInput } from '@polyforge/engine-input';
import { createAudio } from '@polyforge/engine-audio';
import { createFxKit } from '@polyforge/engine-vfx';
import { GameHost } from '@polyforge/ui';
import type { GameServices } from '@polyforge/game-sdk';

// Build the services once per player session (the storage package resolves
// quality/motion; the host only applies what it is given):
const services: GameServices = {
  input: createInput({ element: stageHost }),
  audio: createAudio({ storage }),
  fx: ...,           // createFxKit(stage, { overlay }) — stage exists before fx; wire after mount if needed
  net: createNet(),
  save,
};

function Player({ def }: { def: GameDefinition }) {
  const [settings, setSettings] = useState(initialSettings);
  return (
    <GameHost
      key={def.meta.id}                 // remount per game
      def={def}
      services={services}
      mount={mountGame}                 // injected — @polyforge/ui never imports the engine
      createStage={createStage}
      stageOptions={{ quality: resolvedQuality, environment: 'studio' }}
      countdownSeconds={3}
      startOptions={{ mode: selectedMode, players: 1 }}
      onExit={() => navigate('/')}
      settings={settings}
      onSettingsChange={(patch) => setSettings((s) => ({ ...s, ...patch }))}
      loadingTips={['Tiny worlds, honest physics.']}
    />
  );
}
```

Notes for the integrator:

- `GameHost` applies `settings` itself: volumes/mute go to
  `services.audio`, a non-`auto` quality tier goes to `handle.setQuality`,
  reduced-motion sets `data-motion` on `<html>`, `showFps` mounts `FpsMeter`.
  Persisting settings stays in the portal (storage package).
- The runtime owns the `Stage` it is handed (`MountOptions.stage`); on mount
  failure the host disposes the stage it created. Engine `dispose()` should be
  idempotent — the StrictMode race path can dispose a stage twice.
- Touch controls render when the HUD allows (`touch !== 'none'`) **and**
  `services.input.isTouch()`; pass `forceTouchControls` for previews.
- `StageOptions` is mirrored locally as `StageOptionsLike` because the SDK
  does not export the type yet — see “contract gaps”.

## Accessibility

- Modal: `role="dialog"`, `aria-modal`, labelled by `title`; focus trapped,
  restored to the opener; Escape handled in capture phase so the host's pause
  key does not double-fire.
- HUD: pointer-transparent; toasts live in `role="status" aria-live="polite"`;
  action buttons are real `<button>`s with key hints (`<kbd>`).
- Results/Pause are `role="dialog"`; countdown/banner are `aria-hidden` noise.
- Touch controls: real buttons with labels; the stick is `role="application"`
  with a label; `touch-action: none` and `user-select: none` prevent scrolling.
- `prefers-reduced-motion` (and the in-app setting) collapse all animations;
  countdown/banner explicitly stay visible instead of freezing at opacity 0.

## Tests

`pnpm test` (repo-wide Vitest). The kit's tests live next to the sources and
use `@testing-library/react` + `@testing-library/user-event`; test doubles
(`createManualStore`, `createFakeHandle`, `miniDef`, `mockMatchMedia`) come
from `packages/ui/src/testing.ts` — test files only.
