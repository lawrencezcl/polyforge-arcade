# Polyforge Contract v1.3.0

The stable interface between games, the engine packages and the portal. The types live in
`packages/game-sdk/src/index.ts`; this document fixes the public API of every package and the
runtime semantics those types do not express.

**Only the lead integrator changes this document or the SDK.** Additive changes bump the minor
version, breaking changes bump the major. Everything else in the repository is owned by exactly
one workstream (see "Ownership").

### Changes in 1.3.0 (all additive)

- `AssetStore.binary(key)` returns the raw bytes of a `binary` asset, and `has(key)` is also
  `true` for loaded audio keys.
- `AudioService.loadAudio(key, data)` resolves with the decoded `AudioBuffer`; the asset loader
  keeps it, so `AssetStore.audio(key)` now serves the sample instead of always answering `null`.
- The runtime does not submit scores for pass-and-play runs (`players` above 1), and resuming a
  run that was paused during the countdown returns to the countdown instead of skipping it.

### Changes in 1.2.0 (all additive)

- `NetApi.submitScore` takes an optional `scope` and `name`, and returns `SubmitScoreResult`:
  `rank`, `of` (entries on that board), `scope` and `improved`. The runtime fills
  `outcome.rank` as `{ position: rank, of }`.
- Named types `LeaderboardScope`, `SubmitScoreInput`, `SubmitScoreResult`.

### Changes in 1.1.0 (all additive)

- `Stage` owns the lighting: `sun` (shadow-casting `DirectionalLight`) and `fill`
  (`HemisphereLight`), plus `setShadowBounds(center, radius)`.
- `AudioBus.loop(key, opts)` returns an `AudioLoop` for continuous sounds (rolling, engines, wind).
- `GameModeMeta` gains `scoring`, `players` and `scoreRange`. Leaderboard modes must declare
  `scoreRange`; the validators enforce it.
- `dateKey` and `dailySeed` are implemented once, in `packages/game-sdk/src/daily.ts`, and used by
  clients and the leaderboard API alike.
- Media in `meta.ts` are plain file names; the portal resolves them to URLs.

## 1. Packages

Every package is a folder with a single public entry, `src/index.ts`, reachable through a path
alias in `tsconfig.base.json` and `tools/aliases.mjs`. Deep imports are forbidden
(`@polyforge/engine/camera` is not allowed) and enforced by ESLint.

| Alias                         | Folder                    | Must export                                                                                                                                    |
| ----------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `@polyforge/game-sdk`         | `packages/game-sdk`       | All contract types, `COLLISION_GROUPS`, `CONTRACT_VERSION`, `defineGame`, `validateGameDefinition`, `validateGameMeta`, `dateKey`, `dailySeed` |
| `@polyforge/game-sdk/testing` | —                         | Headless test doubles (`createMockContext`, `createMockRng`, …). Test files only                                                               |
| `@polyforge/engine`           | `packages/engine`         | `createStage`, `createCameraRig`, `mountGame`, `createAssetLoader`, `createStore`                                                              |
| `@polyforge/engine-input`     | `packages/engine-input`   | `createInput`                                                                                                                                  |
| `@polyforge/engine-audio`     | `packages/engine-audio`   | `createAudio`                                                                                                                                  |
| `@polyforge/engine-vfx`       | `packages/engine-vfx`     | `createFxKit`                                                                                                                                  |
| `@polyforge/engine-physics`   | `packages/engine-physics` | `loadPhysics` and the body helpers listed in §3.5                                                                                              |
| `@polyforge/storage`          | `packages/storage`        | `createSaveStore`, `createSettingsStore`, `Settings`                                                                                           |
| `@polyforge/rng`              | `packages/rng`            | `createRng`, `dailySeed`, `dateKey` (the last two re-exported from the SDK)                                                                    |
| `@polyforge/net`              | `packages/net`            | `createNet`; `src/protocol.ts` holds the schemas the Worker and the client share                                                               |
| `@polyforge/ui`               | `packages/ui`             | `GameHost`, HUD components, `createDefaultServices`                                                                                            |

Dependency direction, strictly one way:

```
games/*  →  @polyforge/game-sdk, @polyforge/engine* (public API), @polyforge/rng
@polyforge/ui  →  everything above
apps/portal    →  @polyforge/ui, games/*/meta.ts (eager), games/*/game.ts (lazy)
packages/engine  →  @polyforge/game-sdk, @polyforge/rng
other engine packages  →  @polyforge/game-sdk (types only) + their own libraries
apps/worker  →  packages/game-sdk/src/daily.ts, packages/net/src/protocol.ts (relative imports)
```

No `engine-*` package imports another one. Games never import each other.

## 2. Factory signatures

```ts
// @polyforge/engine
createStage(container: HTMLElement, options?: StageOptions): Stage
createCameraRig(stage: Stage, options?: { getTrauma?: () => number }): CameraRig
mountGame(def: GameDefinition, services: GameServices, options: MountOptions): Promise<GameHandle>
createAssetLoader(): AssetLoader            // load(manifest, audio, onProgress) → Promise<AssetStore>
createStore<T>(initial: T): Store<T>        // ReadOnlyStore<T> & { set(value: T): void }

interface StageOptions {
  quality?: QualityTier;            // default 'high'
  post?: PostProfile;               // default 'soft'
  environment?: EnvironmentPreset;  // default 'studio'
  antialias?: boolean;              // default true except on 'low'
  maxDpr?: number;                  // default 2
  shadows?: boolean;                // default true except on 'low'
}

// @polyforge/engine-input
createInput(options: { element: HTMLElement; bindings?: InputBindings }): InputService

// @polyforge/engine-audio
createAudio(options?: { storage?: { get(key: string): string | null; set(key: string, value: string): void } }): AudioService

// @polyforge/engine-vfx
createFxKit(stage: Stage, options: { overlay: HTMLElement; reducedMotion?: boolean }): FxKit

// @polyforge/engine-physics
loadPhysics(options?: { gravity?: Vec3 }): Promise<PhysicsService>

// @polyforge/storage
createSaveStore<T>(schema: SaveSchema): SaveStore<T>
createSettingsStore(options?: { storage?: StorageLike }): SettingsStore
interface Settings {
  quality: 'auto' | QualityTier;
  masterVolume: number; sfxVolume: number; musicVolume: number;   // 0..1
  muted: boolean;
  reducedMotion: boolean | null;                                 // null = follow the OS
  showFps: boolean;
}
interface SettingsStore extends SaveStore<Settings> { resolveQuality(device: DeviceKind): QualityTier }

// @polyforge/rng
createRng(seed: number): Rng                     // bit-identical to createMockRng in the SDK
dateKey(date?: Date, timeZone?: string): string   // 'YYYY-MM-DD', local time by default
dailySeed(gameId: string, date?: Date | string): number   // stable uint32 per game and UTC day

// @polyforge/net
createNet(options?: { baseUrl?: string; timeoutMs?: number }): NetApi   // default baseUrl ''
```

## 3. Runtime semantics (`mountGame`)

### 3.1 Mount sequence

1. `phase = 'loading'`. Report progress through `handle.progress`.
2. `services.input.setBindings(def.input ?? {})`.
3. If `def.assets` exists, load every entry: models with glTF plus Meshopt and KTX2 support,
   textures, JSON, and audio (`services.audio.loadAudio(key, arrayBuffer)` for each audio entry).
   A failed asset fails the mount with `phase = 'error'`.
4. If `def.physics === true`, require `services.physics` and await it. A missing or failing
   factory fails the mount.
5. Build the `GameContext`. `ctx.physics` is a proxy that throws when no physics was loaded.
6. `game = await def.create(ctx)`. Any throw becomes `phase = 'error'` with a readable message.
7. `phase = 'ready'`; the render loop starts. `game.render` runs from here on, every frame.

### 3.2 Frame loop

Per animation frame, in this order:

```
dt       = min(now - last, 0.1)
fx.update(dt)
if fx.hitStopRemaining > 0: skip simulation this frame
else: accumulate dt; while acc >= 1/stepHz and substeps < 5:
        input.beginStep(); game.step(1/stepHz); input.endStep(); acc -= 1/stepHz
alpha    = acc * stepHz
rig.update(dt); physics?.render(alpha)
game.render({ dt, alpha })
stage.render()                      // post-processing pipeline included
```

`game.step` never runs before `start`, while paused, during the countdown, or after `finish`.
Input edge flags (`pressed`, `pointer().justDown`) are valid for exactly one step and are
cleared by `input.endStep()`.

### 3.3 Start, countdown, restart

`handle.start(options)`: re-seed `ctx.rng`, call `game.start(options)`, emit `run_start`, then
either count down (`phase = 'countdown'`, render only, `handle.countdown` ticks every frame)
or go straight to `running`. Default countdown is 3 seconds; `MountOptions.countdownSeconds`
overrides it. `handle.restart()` calls `start` with the previous options; games must reset all
run state in `start` and must not allocate new GPU resources per run.

The run seed is `options.seed` when given, otherwise `dailySeed(gameId)` when the mode is marked
`seeded`, otherwise `1`. `ctx.rng` keeps the same object across re-seeds, so a game may capture it
once. The chosen seed is passed to `game.start` in `options.seed`.

### 3.4 Finish, pause, exit

- `ctx.finish(outcome)`: `phase = 'finished'`, `game.pause()`, `handle.outcome` is set, emit
  `run_end`. When the mode is marked `leaderboard` and the network is online, the runtime
  submits the score and fills `outcome.rank` when the answer arrives.
- `handle.pause()`: `phase = 'paused'`, `game.pause()`. `resume()` returns to `running` and
  calls `game.resume()`. With `autoPauseOnHidden` a hidden tab pauses a running game.
- `handle.action(id)`: while finished, `replay` restarts, `exit` calls `options.onExit`, and
  anything else goes to `game.action(id)`. While running, everything goes to `game.action(id)`.

### 3.5 Physics helpers

Besides the `PhysicsService`, `@polyforge/engine-physics` exports:

```ts
createBall(phys: PhysicsWorld, options: { radius: number; position: Vec3; restitution?: number; friction?: number; mass?: number; tag?: string }): RigidBody
createBox(phys: PhysicsWorld, options: { halfExtents: Vec3; position: Vec3; rotation?: Quat; kind?: BodyKind; friction?: number; restitution?: number; tag?: string }): RigidBody
createTrimesh(phys: PhysicsWorld, mesh: THREE.Mesh, options?: { tag?: string }): RigidBody     // static collider from geometry
createRaycastVehicle(phys: PhysicsWorld, options: { ... }): RaycastVehicle                     // see the package README
createCharacterController(phys: PhysicsWorld, options: { ... }): CharacterController
```

The vehicle and character controllers are used by later games; a documented, unit-tested
minimum is enough for v1.

### 3.6 Lighting, resources

- The stage owns two lights outside `stage.root`: `stage.sun`, a shadow-casting
  `DirectionalLight`, and `stage.fill`, a `HemisphereLight`. `setEnvironment(preset)` points and
  tints them to match the image-based lighting. A game may re-aim the sun or set its intensity to
  0, but must not add a second shadow-casting light.
- `stage.setShadowBounds(center, radius)` sizes the shadow camera to the play area. Call it once
  per level with the tightest radius that still covers everything that casts a shadow.
- The game owns everything under `stage.root`. The runtime disposes it after `game.dispose()`
  by traversing geometries, materials (every texture slot) and render targets.
- In development builds the runtime compares `renderer.info.memory` before and after a mount
  cycle and logs a warning with the counts of anything that leaked.
- On `webglcontextlost` the runtime pauses and calls `preventDefault`; on
  `webglcontextrestored` it restores the environment and calls the `stage.onContextRestored`
  callbacks.
- The camera transform belongs to `ctx.rig`. Writing `stage.camera.position` directly is not
  allowed: shake, FOV easing and smoothing are applied by the rig.

### 3.7 Audio

- Nothing is audible before `audio.unlock()`, which the host calls on the first user gesture.
- `sfx(key)` plays a loaded sample by its asset key. Without one, the engine synthesises a short
  sound from the key's family, so a game is never silent while its samples are still missing.
- `loop(key)` returns an `AudioLoop` for continuous sounds. Change `volume`, `pitch` and `pan`
  from `render`, never allocate a loop per frame, and always `stop()` it in `dispose`.
- `music(key)` cross-fades between loaded tracks; games ship music as assets with the key they
  pass here.

### 3.8 Events

The runtime emits `game_ready`, `run_start`, `run_end`, `pause`, `resume`, `restart`, `exit`
and `quality_change` through `services.onEvent`; games add their own with `ctx.emit`.

## 4. Game modules

```
games/<slug>/
  game.ts       export default defineGame({ meta, physics?, input?, assets?, save?, create })
  meta.ts       export const meta: GameMetaInput   — pure data, no engine imports
  levels/       JSON level data, validated with a zod schema at load
  assets/       GLB / textures / audio (referenced with new URL('./assets/x.glb', import.meta.url))
  media/        poster.jpg (1200x630), thumb.jpg (16:9), screenshots
  tests/        *.test.ts, headless through @polyforge/game-sdk/testing
  README.md     controls, tuning notes, known gaps
```

- `meta.ts` is imported eagerly by the portal catalog, and the prerender step imports it in
  plain Node. It must stay erasable-syntax TypeScript: `import type` only, object literals, no
  `new URL(...)`, no top-level code with side effects.
- Media are plain file names (`poster: 'poster.jpg'`). The portal resolves them to hashed URLs
  with `import.meta.glob`; never put a URL in `meta.media`.
- `game.ts` is imported lazily and is the only place that pulls in `three` and the engine.
- A seeded mode may only use `ctx.rng` for randomness that affects play.
- Every game passes `validateGameDefinition` and its levels pass schema validation in a unit test.
- There is no central registry: the portal finds games with `import.meta.glob('../../games/*/meta.ts')`.
  Adding a game means adding its folder.

## 5. Ownership

| Workstream    | Writes only                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Lead          | `packages/game-sdk`, `docs/CONTRACT.md`, `AGENTS.md`, `main`, release merges                                             |
| Engine        | `packages/engine`, `packages/storage`, `packages/rng`                                                                    |
| Interaction   | `packages/engine-input`, `packages/engine-audio`, `packages/engine-vfx`                                                  |
| Physics       | `packages/engine-physics`                                                                                                |
| Platform      | `apps/portal`, `apps/worker`, `packages/ui`, `packages/net`, `infra/`, `tools/`, `.github/`, root `package.json` scripts |
| Game (<slug>) | `games/<slug>/` and its own `games/<slug>/tests/`                                                                        |
| Art pipeline  | `art-src/`, and `games/<slug>/assets/` + `games/<slug>/media/` by delivery                                               |
| Legacy        | `apps/legacy/` (bug fixes only until the migration replaces it)                                                          |

Platform work is split between a pipeline workstream (`apps/portal`, `apps/worker`,
`packages/net`, `infra/`, `tools/`, `.github/`) and a UI-kit workstream (`packages/ui`); the
two never write the same file. Dependencies are frozen: nobody adds or upgrades a dependency
without the lead. A workstream that needs a contract change stops and reports it instead of
working around it.

## 6. Commands

```bash
pnpm install
pnpm typecheck        # legacy (non-strict) + new code (strict) + worker
pnpm lint             # eslint, zero warnings
pnpm test             # vitest, all packages and games
pnpm test:e2e         # Playwright smoke tests against a production build (system Chrome)
pnpm build            # production build into dist/ (see tools/build.mjs)
pnpm dev              # new portal on :5173
pnpm dev:legacy       # legacy site on :3000
```

## 7. Definition of done

A change is mergeable when, on its own branch:

1. `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build` all pass.
2. New logic has unit tests; bug fixes come with a test that fails without the fix.
3. Public API matches this contract; the change touches nothing outside the workstream's folders.
4. Nothing is committed that was not written or reviewed in this repository: no credentials, no
   generated caches, no build output.
5. The commit message says what changed and why, in the imperative.
