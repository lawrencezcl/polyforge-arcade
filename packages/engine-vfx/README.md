# @polyforge/engine-vfx

The SDK `FxKit`: pooled billboard particles, trauma-based screen shake,
hit-stop and a full-screen flash. Trauma and hit-stop decay is bit-compatible
with `createMockFx` in `@polyforge/game-sdk/testing` — the runtime and headless
tests read the same numbers and can swap the two.

```ts
import { createFxKit } from '@polyforge/engine-vfx';

const fx = createFxKit(stage, { overlay, reducedMotion: settings.reducedMotion });
// per rendered frame (the runtime does this):
fx.update(dt);
// on impact:
fx.burst({ position: contact, colors: [0xffd27d, 0xff8a3d], count: 80, speed: 5, spread: 0.9 });
fx.shake(0.4);
fx.hitStop(0.08);
fx.flash('#fff3c4', 0.2, 0.15);
```

## Particles

Two `InstancedMesh` pools, one draw call each:

| Pool     | Blending | Look                                                           | Fade                                  |
| -------- | -------- | -------------------------------------------------------------- | ------------------------------------- |
| `sparks` | additive | soft round glow (procedural sprite)                            | colour darkens to black = invisible   |
| `chips`  | normal   | shaded rounded slab, anisotropic + spin (confetti/debris/dust) | shrinks out over the last 40% of life |

Pool size follows the quality tier: **1024 / 512 / 256** instances (60% sparks,
40% chips). Spawning scales down with the tier (1 / 0.6 / 0.35). Particles live
in a ring buffer — the oldest is recycled when a pool is full. Every frame each
alive instance is billboarded to `stage.camera` (chips additionally roll around
the view axis), so no per-particle geometry is needed.

### `burst(options)`

`count` (default 24), `speed` (m/s), `size` (m), `lifetime` (s), `gravity`
(m/s², positive is down) and `spread` (0..1, 1 = full sphere) are means with
individual scatter around them. `direction` aims the cone (default up);
`color` / `colors` set the palette, otherwise the pool default is used
(ember-gold sparks, stone/dust chips).

Additive beyond the contract:

- `material: 'spark' | 'chip' | 'mix'` — default `'mix'` splits each burst 60%
  sparks / 40% chips, which reads as a rich impact out of the box.
- `fx.setQuality(tier)` applies a tier at runtime (rebuilds the pools).
- `fx.pools` exposes the two `ParticlePool`s (each has `.active`, `.spawn()`,
  `.spawnRaw()`, `.debugState(i)`) for advanced effects and debugging.

## Shake, hit-stop, flash

- `shake(amount)` adds trauma, clamped to 1; `update(dt)` decays it
  (`trauma -= dt * 2`, ≈ half a second from full). The **camera rig** turns
  trauma into motion — the kit never touches the camera itself.
- `hitStop(seconds)` adds to `hitStopRemaining` (capped at 0.25 s total);
  `update(dt)` ticks it down. The runtime skips simulation steps while it is
  above zero (docs/CONTRACT.md §3.2).
- `flash(color = '#fff', opacity = 0.5, seconds = 0.15)` places an absolute,
  `pointer-events: none` layer into the overlay element and fades it out in
  `update(dt)`. One layer is reused for repeated flashes.
- With `reducedMotion`, shake amounts and flash opacity are halved and burst
  counts halved; hit-stop is untouched (it is timing, not visuals).

## Reduced motion and quality

Pass the resolved setting from the portal:

```ts
const fx = createFxKit(stage, {
  overlay: mountOptions.overlay,
  reducedMotion: settings.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches,
});
ctx.onQualityChange((tier) => fx.setQuality(tier));
```

## Disposal

`fx.dispose()` releases both geometries, materials and textures, removes the
meshes from `stage.root` and removes the flash layer from the overlay. Games
must not dispose the kit themselves — the runtime owns it.
