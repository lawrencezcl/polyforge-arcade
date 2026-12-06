# @polyforge/engine

The shared 3D runtime for Polyforge games: rendering stage, camera rig, asset
loading, the game lifecycle (`mountGame`) and a tiny observable store. Public
API is fixed by `docs/CONTRACT.md` §2–§3; this README documents usage, tuning
values and limitations.

## Exports

| Export                | Purpose                                                       |
| --------------------- | ------------------------------------------------------------- |
| `createStage`         | Renderer + lights + environments + post-processing + quality  |
| `createCameraRig`     | The one owner of the camera transform                         |
| `createAssetLoader`   | Manifest → `AssetStore` (glTF/DRACO/KTX2/Meshopt, textures…)  |
| `createStore`         | Minimal observable value (`get`/`set`/`subscribe`)            |
| `mountGame`           | Loads, mounts and runs a `GameDefinition` → `GameHandle`      |
| `StageOptions`        | Options type for `createStage`                                |

## createStage

```ts
import { createStage } from '@polyforge/engine';

const stage = createStage(document.getElementById('stage')!, {
  quality: 'high',       // 'low' | 'medium' | 'high'
  post: 'soft',          // 'none' | 'soft' | 'neon' | 'flat'
  environment: 'day',    // 'studio' | 'day' | 'sunset' | 'night'
});
stage.setShadowBounds(new THREE.Vector3(0, 0, 0), 20); // once per level
// … per frame:
rig.update(dt);
stage.render();
```

### Quality tiers

| Tier     | Pixel ratio cap | Shadows                        | Post-processing      | Notes                       |
| -------- | --------------- | ------------------------------ | -------------------- | --------------------------- |
| `low`    | 1.0             | off (also via `setShadows`)    | bypassed             | canvas MSAA off by default  |
| `medium` | 1.5             | on, 1024² shadow map           | composer, MSAA 2     |                             |
| `high`   | `maxDpr` (2)    | on, 2048² shadow map           | composer, MSAA 4     | default                     |

`setQuality(tier)` swaps these live; the game is notified through
`ctx.onQualityChange` (handled by `mountGame`). `options.shadows: false` keeps
shadows off in every tier.

### Environment presets

All four are procedural — **no HDRI downloads**. Each sets: IBL
(`scene.environment` + `environmentIntensity`), a visible gradient sky dome
(outdoor presets), sun direction/colour/intensity, hemisphere fill
sky/ground/level, clear colour and default fog.

| Preset    | Sun                              | Fill                | Fog                    | Clear colour |
| --------- | -------------------------------- | ------------------- | ---------------------- | ------------ |
| `studio`  | neutral white, 2.2, from (6,10,4)| grey/steel, 0.9     | none                   | `#1d2025`    |
| `day`     | warm white, 3.2, high angle      | sky blue/grass, 0.75| `#c6def5` 60→260       | `#9fc4e9`    |
| `sunset`  | orange, 2.6, low at +x           | peach/brown, 0.85   | `#dda07d` 50→220       | `#d88f62`    |
| `night`   | cool moonlight, 0.75             | deep blue/black, 0.4| `#0d1326` 40→190       | `#0a0f1d`    |

IBL comes from a PMREM capture: `studio` uses three's `RoomEnvironment`, the
others use a generated gradient sky with HDR sun/moon discs (and stars at
night). Outdoor presets also show that sky as a backdrop (a stage-owned
`sky-background-*` group); remove it from `stage.scene` if your game draws its
own sky. `setEnvironment({ url, intensity })` accepts an equirectangular HDRI
and leaves the lights untouched.

### Post profiles

| Profile | Contents                                                                    |
| ------- | --------------------------------------------------------------------------- |
| `none`  | direct render (renderer's own ACES + sRGB)                                  |
| `soft`  | SMAA + restrained bloom (threshold 1.0, only HDR emitters glow) + vignette  |
| `neon`  | stronger bloom + chromatic aberration (own pass) + light grain + vignette   |
| `flat`  | SMAA only                                                                   |

**Colour pipeline:** the scene always renders into HalfFloat linear buffers.
Every composer path finishes with a `ToneMappingEffect` (ACES, matching the
renderer's setting) as the last effect of the final pass, and the library
encodes the final pass to sRGB — do not remove either, the image goes grey or
blown out without them. `ChromaticAberrationEffect` is a convolution effect and
must not share an `EffectPass` with SMAA; `buildPostPipeline` already splits
them.

The composer sets `renderer.autoClear = false` and keeps it — the stage restores
it when the pipeline is removed, but if you render the scene manually outside
`stage.render()`, keep this in mind.

### Shadows

`stage.sun` (shadow-casting, PCF with `shadow.radius = 5` Vogel-disk softening;
`PCFSoftShadowMap` is deprecated since r186) and `stage.fill` live outside
`stage.root`. `setShadowBounds(center, radius)` fits the shadow frustum to the
play area — call it once per level with the tightest radius. Defaults: radius
20 around the origin. Bias: `-0.0002`, `normalBias: 0.035` (tuned against
screenshot QA: no acne, no peter-panning at 2042² over 40 m).

### WebGL context loss

The stage `preventDefault`s `webglcontextlost`, stops rendering while lost, and
on `webglcontextrestored` rebuilds the PMREM environment and the post pipeline,
then fires `onContextRestored` callbacks. `mountGame` additionally auto-pauses
a running game on loss.

## createCameraRig

```ts
const rig = createCameraRig(stage, { getTrauma: () => fx.trauma });
rig.setPose({ x: 0, y: 5, z: 12 }, { x: 0, y: 1, z: 0 });            // snap
rig.follow(targetObject3DOrFn, { offset: { x: 0, y: 4, z: 8 }, lookOffset: { x: 0, y: 1, z: 0 }, damping: 6, fov: 50 });
rig.setFov(55);
rig.update(dt);   // called by the runtime every rendered frame
```

- Damping is frame-rate independent: `1 - exp(-k·dt)` (default `k = 8`, FOV
  `k = 6`).
- `follow` reads `Object3D.getWorldPosition`, so targets inside hierarchies
  work; function targets are read every frame.
- Trauma shake: amplitude ∝ `trauma²`, multi-frequency sine position offsets
  (≤ 0.35 m) plus roll (≤ 0.035 rad), applied on top of the smoothed state and
  never fed back into it. Time base only advances while `trauma > 0`.
- Trauma decay belongs to the fx package (`fx.shake`, `fx.trauma`); the rig
  only reads.

## createAssetLoader

```ts
const loader = createAssetLoader({ renderer: stage.renderer });
const store = await loader.load(manifest, services.audio, (p) => progress(p));
const instance = store.model('ball'); // fresh clone, shared geometry/materials
```

- glTF via `GLTFLoader` with DRACO (`setDecoderPath({ js, wasm })`), KTX2
  (`setTranscoderPath` derived from the fingerprinted `?url` import) and
  Meshopt decoders — all files come from three's own `examples/jsm/libs`
  through Vite `?url` imports, never a CDN.
- Pass `renderer` so KTX2 picks supported compressed formats and textures get
  max anisotropy; `anisotropy` overrides the cap.
- Texture colour space by name: keys/urls containing `normal`, `rough`,
  `metal`, `ao`, `height`, `orm`, `linear` (word-ish match) load as linear
  (`NoColorSpace`); everything else as sRGB.
- Audio entries are fetched and handed to `audio.loadAudio(key, buffer)`.
- 6 entries in flight; progress is byte-weighted (`bytes` field, 64 KiB
  fallback weight); the first failure rejects with
  `Failed to load <kind> asset "<key>" (<url>): …`.
- `model(key)` returns a new `SkeletonUtils.clone` each call.

## mountGame

```ts
const handle = await mountGame(def, services, {
  stage,
  overlay: document.getElementById('fx-overlay')!,
  countdownSeconds: 3,     // 0 disables
  stepHz: 60,
  autoPauseOnHidden: true,
  onExit: () => router.back(),
});
handle.start({ mode: 'daily' });   // or handle.restart()
```

- **Mount order** (§3.1): `input.setBindings` → assets → physics (only when
  `def.physics`) → `def.create(ctx)` → `phase = 'ready'` + `game_ready`. The
  returned promise settles when the mount finishes; failures land in
  `phase = 'error'` + `handle.error` (also `console.error` with full stack).
  `ctx.physics` throws until physics is actually loaded.
- **Frame loop** (§3.2): `dt` capped at 0.1 s; `fx.update(dt)`; simulation
  skipped while `fx.hitStopRemaining > 0`; fixed-step accumulator with at most
  5 substeps per frame (backlog is shed, not spiralled); `alpha` interpolates;
  then `rig.update → physics.render → game.render → stage.render`.
  `game.step` never runs before `start`, while paused/countdown/finished.
- **Seed rule** (§3.3): `options.seed` → else `dailySeed(gameId)` for seeded
  modes → else `1`. The chosen seed is passed to `game.start` in
  `options.seed`. `ctx.rng` keeps the same object identity across re-seeds.
- **Finish** (§3.4): `ctx.finish(outcome)` → `game.pause()`, outcome store,
  `run_end`; leaderboard modes submit when `net.online` and backfill
  `outcome.rank` (`{ position, of: position }` — the NetApi payload has no
  total-entry count yet); submission failures are silent.
- **Actions**: while finished, `replay` restarts and `exit` calls `onExit`;
  everything else (and everything while running/paused) reaches
  `game.action(id)`.
- **Events** (§3.8): `game_ready`, `run_start` (with seed), `run_end`,
  `pause`, `resume`, `restart`, `exit`, `quality_change` through
  `services.onEvent`; `ctx.emit` joins the same stream.
- **Disposal**: `handle.dispose()` runs `game.dispose()`, deep-disposes
  `stage.root` (geometries, every material texture slot, lights), cancels the
  frame loop, removes listeners and disposes a runtime-created physics world.
  Idempotent. In dev builds, `renderer.info.memory` is compared against the
  pre-mount baseline and leaks are warned with counts.

### Dev preview page

`packages/engine/dev` — `pnpm exec vite --config packages/engine/dev/vite.config.ts`
(port 5301). PBR showcase + mounted demo game; keys `1–4` environment,
`Q W E R` post profile, `Z X C` quality, `Space` start, `Shift+Space` restart.
URL params pick the state for screenshots (`?env=sunset&post=neon&quality=high`)
and `?ctxloss=1` forces a context loss after 2 s.

## Known limitations

- `AssetStore.audio(key)` always returns `null`: samples register with the
  `AudioService` (play them via `audio.sfx`), and the contract exposes no way
  to hand back the decoded buffer.
- Render targets created by a game are not reachable through `stage.root`
  traversal — games must dispose their own render targets in `game.dispose`
  (the dev-mode leak warning flags it if they forget).
- Stage ownership of lights assumes default `camera.far = 500`; the sky
  backdrop dome sits at radius 300. Games changing `far` below that should
  also remove/shrink the backdrop group.
- The context-lost → restored path is verified live for loss handling
  (preventDefault + auto-pause); the automatic restore event could not be
  captured in headless screenshots (it never fires under virtual time), so the
  rebuild code is reviewed but not screenshot-verified.
- `sunset`/`day` sun discs are part of the IBL capture; the visible sky dome
  shows them only if they are inside the camera frustum.
