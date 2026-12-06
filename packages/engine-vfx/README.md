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
// a splash / a dust cloud / a celebration:
fx.burst({ position: pos, material: 'drop', count: 120 });
fx.burst({ position: footfall, material: 'puff', count: 40, size: 0.8 });
fx.burst({ position: goal, material: 'chip', colors: [0xff5d73, 0xffd166], count: 70 });
fx.shake(0.4);
fx.hitStop(0.08);
fx.flash('#fff3c4', 0.2, 0.15);
```

## Pools and materials

Four `InstancedMesh` pools, one draw call each (per tier: high 1024 / medium
512 / low 256 total instances, split 50% sparks / 25% chips / 12.5% puffs /
12.5% drops; the spawn counts additionally scale by 1 / 0.6 / 0.35 per tier):

| Pool     | Blending | Texture                                                   | Fade                                     |
| -------- | -------- | --------------------------------------------------------- | ---------------------------------------- |
| `sparks` | additive | round envelope with a hot head → dim tail                 | colour darkens to black = invisible      |
| `chips`  | normal   | shaded rounded slab                                       | shrinks out over the last 40% of life    |
| `puffs`  | normal   | noise-modulated feathered fog blob (standalone texture)   | per-particle alpha (instanced attribute) |
| `drops`  | normal   | round drop with off-centre highlight (standalone texture) | per-particle alpha (instanced attribute) |

Puffs and drops deliberately use two standalone textures and two pools — an
earlier shared 2×1 atlas made bilinear filtering (and mips) bleed across the
seam and drew a hard vertical edge on the puff. A lock test keeps it that way.

Particles live in ring buffers — the oldest is recycled when a pool is full.
Every frame each alive instance is billboarded; chips additionally roll around
the view axis and sparks **stretch along their screen-space velocity** (stretch
grows with speed up to ~3.4×, and slow sparks degenerate to round dots).

### `burst(options)` materials

`count` (default 24), `speed` (m/s), `size` (m), `lifetime` (s), `gravity`
(m/s², positive is down) and `spread` (0..1, 1 = full sphere) are means with
individual scatter around them; `direction` aims the cone (default up).

| `material` | Pool           | Look & when to use it                                                                                                                                                       | Default palette                           |
| ---------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `'mix'`    | sparks + chips | The standard impact: 60% velocity-stretched sparks, 40% debris chips.                                                                                                       | ember golds + stone neutrals              |
| `'spark'`  | sparks         | Metal hits, laser bursts, embers.                                                                                                                                           | `#FFD27D #FFB347 #FFF3C4 #FF8A3D #FFF6E0` |
| `'chip'`   | chips          | Confetti, splintering wood, shell casings.                                                                                                                                  | `#E8E2D4 #C9B8A0 #8F8577 #5C554B`         |
| `'puff'`   | puffs          | Dust, smoke, sand: slow, high drag, slight upward drift, size grows ~1.8–2.4× over life, alpha flat then fades over the last 60%, capped at 0.45 so clouds build up softly. | `#D9C7A3 #CFC8BC #A8977D`                 |
| `'drop'`   | drops + puffs  | Water and liquids: one call composes ~25% big drops up the main column + ~45% small drops scattering + the rest as water-tinted mist puffs.                                 | `#E8F7FF #9FDBF7 #5FB9E6`                 |

Additive beyond the contract:

- `fx.setQuality(tier)` applies a tier at runtime (rebuilds the pools).
- `fx.pools` exposes the four `ParticlePool`s (each has `.active`,
  `.capacityUsed`, `.spawn(opts, count, style)`, `.spawnRaw()`,
  `.debugState(i)`, `.debugColor(i)`, `.debugScaleX(i)`) for advanced effects
  and debugging.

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

`fx.dispose()` releases all geometries, materials and textures, removes the
meshes from `stage.root` and removes the flash layer from the overlay. Games
must not dispose the kit themselves — the runtime owns it.
