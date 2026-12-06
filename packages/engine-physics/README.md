# @polyforge/engine-physics

Rapier-based physics for Polyforge games. Implements the SDK's `PhysicsWorld` /
`PhysicsService` contract (`docs/CONTRACT.md` §2, §3.5) on top of
`@dimforge/rapier3d-compat` 0.21, plus the body helpers and the vehicle /
character controllers.

```ts
import { loadPhysics, createBall, createBox } from '@polyforge/engine-physics';

const phys = await loadPhysics(); // lazy-loads Rapier (~1.2 MB gz)
const floor = createBox(phys, { halfExtents: { x: 10, y: 0.5, z: 10 }, position: { x: 0, y: -0.5, z: 0 } });
const ball = createBall(phys, {
  radius: 0.15,
  position: { x: 0, y: 1, z: 0 },
  restitution: 0.5,
  friction: 0.3,
});

phys.onEvent((event) => {
  /* collisionStart / collisionEnd / sensorEnter / sensorExit */
});
phys.bind(ball, ballMesh); // unsubscribes when called

// Inside the game's step (fixed dt, e.g. 1/60):
phys.step(1 / 60);

// The runtime calls this once per rendered frame:
phys.render(alpha); // 0 = previous step, 1 = current step
```

`loadPhysics` dynamic-imports Rapier, so the engine lands in its own lazy
chunk: only games that declare `physics: true` pay for the download.

## Units and conventions

- **Metres, seconds, kilograms** (Rapier's SI defaults). Gravity defaults to
  `(0, -9.81, 0)` m/s²; pass `loadPhysics({ gravity })` to override.
- World axes match three.js: +x right, **+y up**, +z towards the viewer.
  Kinematic velocities are in m/s and rad/s; impulses in N·s (kg·m/s).
- `step(dt)` takes a **fixed** dt and the caller is responsible for calling it
  with the same value every time (the runtime's frame loop does: `game.step`
  runs at a fixed hz, and Rapier determinism depends on a fixed timestep).
- `BodyDesc.mass` and `BodyDesc.density` are two different mass models —
  never set both:
  - **density** (default: Rapier's 1 kg/m³ per shape) — use it for
    "material-like" bodies (wood, stone) where relative size should decide
    the mass.
  - **mass** (kg) — the body ends up with exactly this mass; the shapes get a
    uniform density of `mass / totalShapeVolume`, so inertia still follows the
    real geometry. Use it for gameplay objects (a golf ball must weigh what
    the design says, not what its radius implies).
- `groups` map straight onto Rapier interaction groups: two bodies interact
  iff `A.membership & B.filter ≠ 0` **and** `B.membership & A.filter ≠ 0`.
  Note the symmetry — a floor with `filter: world` will not collide with a
  ball whose membership is `ball`; the floor's filter must include the ball
  bit. `COLLISION_GROUPS` (in the SDK) gives the bits: `world, ball, player,
prop, sensor`.
- `kinematicPosition` bodies: `setTranslation` / `setRotation` set the **next
  kinematic pose** (Rapier's `setNextKinematicTranslation/Rotation`). The pose
  applies on the following `step`, and Rapier derives a velocity from the
  pose delta, so a moving platform pushes dynamic bodies realistically.
  `kinematicVelocity` bodies are driven by `setLinvel` / `setAngvel`.
  **Kinematic bodies are never moved by contacts** — a windmill blade pushes
  the ball away and shrugs the ball off. That is Rapier semantics, by design.

## Event timing

Everything runs inside the `step(dt)` call, in this order:

```
game.step(h):                       phys.step(h):
  move character / vehicle input      1. before-step hooks (internal)
  setBody... etc.                     2. snapshot every body's pose + linvel
                                      3. world.step()        ← simulation advances
                                      4. after-step hooks (vehicle update)
                                      5. drain events:
                                           collisionStart (a, b, impulse)
                                           collisionEnd   (a, b)
                                           sensorEnter    (a, b)
                                           sensorExit     (a, b)
                                        → callbacks run synchronously, before
                                          step() returns
runtime frame:
  physics.render(alpha)               ← copies interpolated poses to bound Object3Ds
```

- `a` / `b` are the package's `RigidBody` wrappers (fixed bodies included, so
  a given body is always the same wrapper). A body that was removed mid-step
  surfaces as `null`.
- **`impulse`** on `collisionStart` is an _estimate_ of the normal impulse in
  **N·s**: `reducedMass × |relative normal velocity|`, with velocities read
  from the pre-step snapshot and the contact normal from Rapier's manifold
  (falling back to the full relative speed for glancing contacts). It is
  exact for a dynamic body head-on into a fixed body, ignores restitution
  (underestimates springy hits) and angular velocity. Use it for sound
  volume, camera shake and scoring triggers — not as a physics truth.
  Unsubscribe with the function returned by `onEvent` (idempotent).

## Tuning friction, restitution and damping

Rapier combines contacts with the **average** of both colliders'
coefficients (configurable via `raw`, but the helpers don't expose it).

- `friction` — contact friction. `0.3–0.6` feels like ordinary surfaces,
  `1.0+` like rubber. Real "grippy" behaviour often needs friction on both
  bodies (the average with a 0.0 floor halves your value).
- `restitution` — 0 is dead material; 0.5 bounces to ~25% of drop height
  (energy ∝ e²); 1.0 keeps bouncing forever against a fixed floor.
- **A rolling ball never stops on friction alone.** Contact friction in a
  rigid-body engine handles sliding, but rolling resistance is nearly zero,
  so a ball on a flat green rolls practically forever. To get the
  "rolls a while, then stops" feel of mini golf, damp it:
  - `linearDamping: 0.6–1.0` and `angularDamping: 0.6–1.0` — exponential
    speed decay (v *= e^(−damping·t)); at 0.8 a 2 m/s putt dies in ~3–4 s.
  - `canSleep: true` (the default) lets Rapier park the ball once it stops;
    it wakes automatically on the next impulse.
  - Raise `restitution` on the hole cup / walls, keep it low on the green
    itself, and let the putter impulse (mass 0.05 kg ball, ~0.5–2 N·s) set
    the speed scale.

Recommended starting point for a mini-golf ball:

```ts
createBall(phys, {
  radius: 0.107, // a real golf ball
  position: { x: 0, y: 1, z: 0 },
  mass: 0.0459, // kg — exactly the mass in the design doc
  friction: 0.3, // green surface pairs with friction 0.3
  restitution: 0.35, // soft bounce off walls
  linearDamping: 0.8, // the ball slows to a stop in a few seconds
  angularDamping: 0.8,
  ccd: true, // a fast putt must not skip a thin wall
});
```

## Vehicle controller

`createRaycastVehicle(phys, options)` wraps Rapier's
`DynamicRayCastVehicleController` (Bullet-style raycast car). The chassis is a
dynamic body you create; wheels are raycasts hanging off it. See
`VehicleOptions` / `VehicleWheelOptions` / `VehicleWheelState` in the source
for the full option list.

```ts
const chassis = phys.createBody({
  kind: 'dynamic',
  position: { x: 0, y: 1, z: 0 },
  shapes: [{ type: 'box', halfExtents: { x: 0.8, y: 0.25, z: 1.6 } }],
  mass: 400,
  angularDamping: 1.0,
});
const car = createRaycastVehicle(phys, {
  chassis,
  forwardAxis: 2, // local +z is forward (three.js cameras face -z; flip if needed)
  suspension: {
    // Rapier's defaults suit much lighter cars
    stiffness: 30,
    compression: 4.4,
    relaxation: 4.4,
    maxTravel: 0.35,
    maxForce: 20000,
    frictionSlip: 10.5,
  },
  wheels: [
    {
      connectionPoint: { x: 0.75, y: 0, z: 1.2 },
      suspensionRestLength: 0.3,
      radius: 0.3,
      steering: true,
      driven: true,
      braked: true,
    },
    {
      connectionPoint: { x: -0.75, y: 0, z: 1.2 },
      suspensionRestLength: 0.3,
      radius: 0.3,
      steering: true,
      driven: true,
      braked: true,
    },
    { connectionPoint: { x: 0.75, y: 0, z: -1.2 }, suspensionRestLength: 0.3, radius: 0.3, braked: true },
    { connectionPoint: { x: -0.75, y: 0, z: -1.2 }, suspensionRestLength: 0.3, radius: 0.3, braked: true },
  ],
});

// In game.step:
car.setEngineForce(1200); // N, positive = forward along +z
car.setSteering(0.35); // radians, steered wheels only
car.setBrake(400); // per wheel
phys.step(1 / 60); // the controller updates right after the step

// In render: place wheel meshes from the state (grounded, suspensionLength,
// rotation, steering, contactPoint) — see VehicleWheelState.
```

Rules of thumb: the suspension must be tuned to the chassis mass — with the
library defaults a 400 kg chassis sags to its bump stops (the values above
hold it at ~55% of the rest length). Engine force is a _force_: accel ≈
`Σforce / mass`. `updateVehicle` runs automatically after every `step` via an
internal hook — never call it yourself, and note that control changes take
effect on the step **after** the next one (one-frame latency, standard for
raycast cars).

## Character controller

`createCharacterController(phys, options)` wraps
`KinematicCharacterController`. The character is a `kinematicPosition` body
(usually one capsule); call `move` **once per simulation step, before
`phys.step`**:

```ts
const player = phys.createBody({
  kind: 'kinematicPosition',
  position: { x: 0, y: 0.92, z: 0 },
  shapes: [{ type: 'capsule', halfHeight: 0.5, radius: 0.4 }],
});
const character = createCharacterController(phys, {
  body: player,
  autostep: { maxHeight: 0.5, minWidth: 0.2 }, // stairs up to 0.5 m
  maxSlopeClimbAngle: Math.PI / 6, // radians
  snapToGround: 0.25, // walk down stairs, not hop
});

// In game.step:
const result = character.move({ x: 2 * input.x * dt, y: 0, z: 2 * input.z * dt });
// result: { translation (clipped), desired, grounded, collisions }
phys.step(dt);
```

`move` computes the collision-clipped movement (sliding along walls,
auto-stepping onto ledges whose height fits and whose top is walkable, going
around slopes steeper than `maxSlopeClimbAngle`), writes the result as the
body's next kinematic pose, and reports `grounded`. With
`applyImpulsesToDynamicBodies` (default) walking into a crate shoves it.
Things to know:

- Do not combine `snapToGround` with ledge climbing in the same frame — the
  snap can pull the character back down while autostep lifts it. Enable one
  behaviour at a time.
- The character is kinematic: nothing pushes it back. Knockback is game code
  (add an offset to the next `move`, or briefly make the body dynamic).
- `characterMass` (kg) is what standing on dynamic bodies feels like.

## Known limitations

- **Scene queries see the last step.** Rapier's broad-phase updates during
  `world.step()`. This package hides it: `raycast` internally runs a
  zero-advance sync step when bodies were created/removed since the last
  step, so queries always reflect the current collider set. The vehicle's
  wheel raycasts and the character controller use Rapier's own query paths
  though: obstacles created _after_ the last `phys.step` are invisible to
  them until the next step (one frame at most in the normal loop). Build the
  level, then step, then interact.
- A contact that begins during the hidden zero-advance sync emits no
  `collisionStart` (nothing moved). Irrelevant in practice — real steps fire
  events normally.
- The `impulse` estimate ignores restitution and spin (see above).
- Sensors are included in raycasts unless a `filter` excludes them; sensor
  pairs produce sensor events, not collision events, even when the other
  collider is solid.
- `createTrimesh` bakes the mesh's `matrixWorld` into the vertices at call
  time; later mesh moves do not affect the collider. Skinned/morph geometry
  is not supported. Prefer simplified collision meshes for big levels.
- Determinism holds per world instance for the same creation + step sequence
  (verified by test), but is not preserved across engine versions or across
  `world.timestep` changes mid-run.
- The whole package is single-threaded (rapier3d-**compat**, WASM inline,
  base64 — no cross-origin isolation headers needed).

## Swapping in jolt-physics

Everything the games touch is behind `PhysicsWorld` / `PhysicsService` (SDK
types) and the two controller interfaces exported here, so the backend can be
replaced without touching games:

1. Games import only `loadPhysics`, the helpers and the controller types.
2. The Rapier-specific surface is deliberately small: `loadPhysics` (init +
   world creation), `createBody` (desc → native colliders), `step` /
   `render` / `raycast` / events / `bind`, and the internals WeakMap in
   `internals.ts` that `vehicle.ts` / `character.ts` use to hook into `step`.
3. A `jolt-physics` backend means re-implementing `world.ts` (the service),
   `shapes.ts` (desc mapping) and the two controllers; `helpers.ts` is
   backend-agnostic. The contract's `PhysicsEvent`, `RaycastHit`, `RigidBody`
   shapes stay as they are.

## Development

```sh
pnpm test -- packages/engine-physics    # real Rapier runs in Node, no mocks
```

Tests exercise the actual WASM engine (drop/restitution, groups, sensors,
impulse estimates, raycasts, trimesh, compound offsets, kinematic bodies,
interpolation, determinism over 300 steps, CCD, vehicle drive/steer/brake,
character walk/wall/ledge/slope/push).
