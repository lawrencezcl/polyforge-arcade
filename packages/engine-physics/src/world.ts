/**
 * `loadPhysics` and the implementation of the SDK's `PhysicsService` on top of
 * `@dimforge/rapier3d-compat`.
 *
 * Frame contract (docs/CONTRACT.md §3.2): the game calls `step(dt)` with a
 * fixed dt from inside its own `step`; the runtime then calls `render(alpha)`
 * once per rendered frame, and `bind()` copies interpolated poses onto
 * `THREE.Object3D`s. Physics events fire synchronously at the end of
 * `step(dt)`, after the world advanced.
 */
import type {
  BodyDesc,
  PhysicsEvent,
  PhysicsService,
  RaycastHit,
  RigidBody,
  Vec3,
} from '@polyforge/game-sdk';
import type * as Rapier from '@dimforge/rapier3d-compat';
import type { Object3D, Quaternion as ThreeQuaternion } from 'three';
import { Quaternion } from 'three';
import { BodyImpl } from './body';
import {
  PhysicsError,
  assertFinite,
  assertVec3,
  internalsByService,
  type ColliderEntry,
  type PhysicsInternals,
} from './internals';
import { colliderDescForShape, validateBodyDesc } from './shapes';

export interface LoadPhysicsOptions {
  /** Gravity vector in m/s^2. Default `{ x: 0, y: -9.81, z: 0 }`. */
  gravity?: Vec3;
}

const DEFAULT_GRAVITY: Vec3 = { x: 0, y: -9.81, z: 0 };

// Scratch objects for `render(alpha)` — copied in/out immediately, single-threaded.
const scratchA: ThreeQuaternion = new Quaternion();
const scratchB: ThreeQuaternion = new Quaternion();

interface Binding {
  body: BodyImpl;
  target: Object3D;
}

export class PhysicsWorldImpl implements PhysicsService {
  readonly raw: { world: unknown; RAPIER: unknown };

  private readonly rapier: typeof Rapier;
  private readonly world: Rapier.World;
  private readonly eventQueue: Rapier.EventQueue;
  private readonly bodies: Map<number, BodyImpl> = new Map();
  private readonly colliders: Map<number, ColliderEntry> = new Map();
  private readonly velocities: Map<number, Vec3> = new Map();
  private readonly listeners: Set<(event: PhysicsEvent) => void> = new Set();
  private readonly bindings: Binding[] = [];
  private readonly beforeStep: Array<(dt: number) => void> = [];
  private readonly afterStep: Array<(dt: number) => void> = [];
  private disposed = false;
  /**
   * Rapier's scene queries (rays, vehicle wheel raycasts, character movement)
   * only see the broad-phase state as of the last `world.step()`. Colliders
   * created or removed after that are invisible until the next step. We track
   * mutations and run a zero-advance sync step before user-facing queries.
   */
  private queriesDirty = false;

  constructor(RAPIER: typeof Rapier, gravity: Vec3) {
    this.rapier = RAPIER;
    this.world = new RAPIER.World(gravity);
    this.eventQueue = new RAPIER.EventQueue(true);
    this.raw = { world: this.world, RAPIER };

    const internals: PhysicsInternals = {
      RAPIER,
      world: this.world,
      bodies: this.bodies,
      colliders: this.colliders,
      velocities: this.velocities,
      beforeStep: this.beforeStep,
      afterStep: this.afterStep,
      disposed: false,
    };
    internalsByService.set(this, internals);
  }

  private internals(): PhysicsInternals {
    // Recomputed each call so dispose() invalidates the WeakMap entry.
    const internals = internalsByService.get(this);
    if (!internals || this.disposed) {
      throw new PhysicsError('This physics world has been disposed and can no longer be used.');
    }
    return internals;
  }

  // -------------------------------------------------------------------------
  // Bodies
  // -------------------------------------------------------------------------

  createBody(desc: BodyDesc): RigidBody {
    const internals = this.internals();
    validateBodyDesc(desc);

    const bodyDesc =
      desc.kind === 'dynamic'
        ? internals.RAPIER.RigidBodyDesc.dynamic()
        : desc.kind === 'fixed'
          ? internals.RAPIER.RigidBodyDesc.fixed()
          : desc.kind === 'kinematicPosition'
            ? internals.RAPIER.RigidBodyDesc.kinematicPositionBased()
            : internals.RAPIER.RigidBodyDesc.kinematicVelocityBased();
    const position = desc.position ?? { x: 0, y: 0, z: 0 };
    bodyDesc.setTranslation(position.x, position.y, position.z);
    if (desc.rotation) bodyDesc.setRotation(desc.rotation);
    if (desc.linearDamping !== undefined) bodyDesc.setLinearDamping(desc.linearDamping);
    if (desc.angularDamping !== undefined) bodyDesc.setAngularDamping(desc.angularDamping);
    if (desc.ccd === true) bodyDesc.setCcdEnabled(true);
    if (desc.gravityScale !== undefined) bodyDesc.setGravityScale(desc.gravityScale);
    if (desc.canSleep !== undefined) bodyDesc.setCanSleep(desc.canSleep);

    const nativeBody = internals.world.createRigidBody(bodyDesc);
    const wrapper = new BodyImpl(nativeBody, desc.kind, desc.tag, desc.data, internals);

    // A body-level `mass` is distributed over the shapes uniformly by volume
    // (see shapes.ts); for that mode the colliders are created density-free.
    const massMode = desc.mass !== undefined && desc.kind === 'dynamic' ? 'defer-to-mass' : 'density';
    const created: Rapier.Collider[] = [];
    for (const shape of desc.shapes) {
      const colliderDesc = colliderDescForShape(shape, desc, internals.RAPIER, massMode);
      const collider = internals.world.createCollider(colliderDesc, nativeBody);
      created.push(collider);
      wrapper.colliderHandles.push(collider.handle);
      internals.colliders.set(collider.handle, { body: wrapper, sensor: shape.sensor === true });
    }

    if (massMode === 'defer-to-mass' && desc.mass !== undefined) {
      let totalVolume = 0;
      for (const collider of created) {
        const volume = collider.volume();
        totalVolume += Number.isFinite(volume) && volume > 0 ? volume : 0;
      }
      if (totalVolume > 0) {
        // Uniform density over all shapes reproduces the requested total mass
        // while keeping shape proportions: density = mass / totalVolume.
        for (const collider of created) collider.setDensity(desc.mass / totalVolume);
      } else {
        // Degenerate volume (e.g. a fully open trimesh): fall back to an equal
        // split so the mass contract still holds.
        const perShape = desc.mass / created.length;
        for (const collider of created) collider.setMass(perShape);
      }
      nativeBody.recomputeMassPropertiesFromColliders();
    }

    this.bodies.set(nativeBody.handle, wrapper);
    this.queriesDirty = true;
    return wrapper;
  }

  removeBody(body: RigidBody): void {
    this.internals();
    if (!(body instanceof BodyImpl)) {
      throw new PhysicsError('removeBody expects a body that was created by this physics world.');
    }
    const native = body.assertLive(); // throws the clear "removed" error on double removal
    this.world.removeRigidBody(native);
    body.markRemoved();
    this.bodies.delete(body.handle);
    this.velocities.delete(body.handle);
    this.queriesDirty = true;
    for (const handle of body.colliderHandles) this.colliders.delete(handle);
    for (let i = this.bindings.length - 1; i >= 0; i--) {
      if (this.bindings[i]?.body === body) this.bindings.splice(i, 1);
    }
  }

  get count(): number {
    this.internals();
    return this.bodies.size;
  }

  setGravity(gravity: Vec3): void {
    const internals = this.internals();
    assertVec3(gravity, 'gravity');
    internals.world.gravity = new internals.RAPIER.Vector3(gravity.x, gravity.y, gravity.z);
  }

  // -------------------------------------------------------------------------
  // Stepping, events, queries
  // -------------------------------------------------------------------------

  step(dt: number): void {
    const internals = this.internals();
    assertFinite(dt, 'dt');
    if (dt <= 0) throw new PhysicsError(`step(dt) needs a positive fixed dt, got ${String(dt)}.`);

    for (const hook of this.beforeStep) hook(dt);
    this.queriesDirty = false; // the world.step below refreshes the broad-phase

    // Snapshot poses and velocities first: events are drained after the world
    // advanced, but the impulse estimate needs the pre-step velocities, and
    // render(alpha) interpolates from the pre-step pose.
    for (const body of this.bodies.values()) {
      body.rollSnapshot();
      if (body.kind === 'fixed') continue; // fixed bodies never move; skip their velocity read
      const v = body.linvel();
      this.velocities.set(body.handle, v);
    }

    this.world.timestep = dt;
    this.world.step(this.eventQueue);

    for (const body of this.bodies.values()) body.syncCurrFromNative();
    for (const hook of this.afterStep) hook(dt);
    this.drainEvents(internals);
  }

  private drainEvents(internals: PhysicsInternals): void {
    if (this.listeners.size === 0) return;
    const listeners = [...this.listeners]; // snapshot: a callback may unsubscribe
    this.eventQueue.drainCollisionEvents((handle1, handle2, started) => {
      const entry1 = internals.colliders.get(handle1);
      const entry2 = internals.colliders.get(handle2);
      const a = entry1?.body.live === true ? entry1.body : null;
      const b = entry2?.body.live === true ? entry2.body : null;
      if (entry1?.sensor === true || entry2?.sensor === true) {
        const event: PhysicsEvent = started ? { type: 'sensorEnter', a, b } : { type: 'sensorExit', a, b };
        for (const listener of listeners) listener(event);
      } else {
        const event: PhysicsEvent = started
          ? { type: 'collisionStart', a, b, impulse: this.estimateImpulse(a, b, handle1, handle2) }
          : { type: 'collisionEnd', a, b };
        for (const listener of listeners) listener(event);
      }
    });
  }

  /**
   * Normal impulse estimate for a `collisionStart`, in kg·m/s (N·s):
   * reduced mass × relative normal velocity.
   *
   * Chosen over Rapier's contact-force events because it fires exactly once per
   * contact start, needs no extra threshold tuning, and is exact for the case
   * games care about most (a moving dynamic body hitting a fixed body head-on).
   * It assumes a perfectly inelastic contact (restitution ignored), so it
   * underestimates springy impacts, and it ignores angular velocity, so
   * spin-induced contacts are not represented. Good enough for audio volume,
   * camera shake and scoring triggers — not a physical exact value.
   */
  private estimateImpulse(
    a: RigidBody | null,
    b: RigidBody | null,
    collider1: number,
    collider2: number
  ): number {
    const dynamicMass = (body: RigidBody | null): number =>
      body && body.kind === 'dynamic' && body instanceof BodyImpl && body.live ? Math.max(body.mass(), 0) : 0;
    const massA = dynamicMass(a);
    const massB = dynamicMass(b);
    const reducedMass = massA > 0 && massB > 0 ? (massA * massB) / (massA + massB) : Math.max(massA, massB);
    if (!(reducedMass > 0)) return 0;

    const va = (a !== null && this.velocities.get(a.handle)) ||
      (a !== null ? a.linvel() : null) || { x: 0, y: 0, z: 0 };
    const vb = (b !== null && this.velocities.get(b.handle)) ||
      (b !== null ? b.linvel() : null) || { x: 0, y: 0, z: 0 };
    const dvx = va.x - vb.x;
    const dvy = va.y - vb.y;
    const dvz = va.z - vb.z;

    // Prefer the contact normal from the manifold; fall back to the full
    // relative speed (an upper bound for glancing contacts).
    let normal: Vec3 | null = null;
    try {
      const c1 = this.world.getCollider(collider1);
      const c2 = this.world.getCollider(collider2);
      this.world.contactPair(c1, c2, (manifold) => {
        if (manifold.numContacts() > 0) {
          const n = manifold.normal();
          normal = { x: n.x, y: n.y, z: n.z };
        }
      });
    } catch {
      // Colliders from a removed body are gone; the speed fallback still applies.
    }
    // The closure assignment above is invisible to control-flow analysis; read
    // it through an explicitly annotated alias.
    const contactNormal = normal as Vec3 | null;
    const speed = contactNormal
      ? Math.abs(dvx * contactNormal.x + dvy * contactNormal.y + dvz * contactNormal.z)
      : Math.hypot(dvx, dvy, dvz);
    return reducedMass * speed;
  }

  /**
   * Runs one zero-dt step when bodies were created/removed since the last
   * step, so scene queries see the current collider set. A dt of 0 integrates
   * nothing (no gravity, no motion, no contact changes), and no event queue is
   * attached, so the hidden step is invisible to games.
   */
  private syncQueriesForQuery(): void {
    if (!this.queriesDirty) return;
    const previousTimestep = this.world.timestep;
    this.world.timestep = 0;
    this.world.step();
    this.world.timestep = previousTimestep;
    this.queriesDirty = false;
  }

  onEvent(callback: (event: PhysicsEvent) => void): () => void {
    this.internals();
    this.listeners.add(callback);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.listeners.delete(callback);
    };
  }

  raycast(
    origin: Vec3,
    direction: Vec3,
    maxDistance: number,
    filter?: (body: RigidBody) => boolean
  ): RaycastHit | null {
    const internals = this.internals();
    this.syncQueriesForQuery();
    assertVec3(origin, 'origin');
    assertVec3(direction, 'direction');
    assertFinite(maxDistance, 'maxDistance');
    if (maxDistance <= 0)
      throw new PhysicsError(`raycast maxDistance must be > 0, got ${String(maxDistance)}.`);
    const length = Math.hypot(direction.x, direction.y, direction.z);
    if (!(length > 1e-12)) throw new PhysicsError('raycast direction must be a non-zero vector.');

    const ray = new internals.RAPIER.Ray(origin, {
      x: direction.x / length,
      y: direction.y / length,
      z: direction.z / length,
    });
    const predicate = (collider: Rapier.Collider): boolean => {
      const entry = internals.colliders.get(collider.handle);
      if (!entry) return false;
      return filter ? filter(entry.body) : true;
    };
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDistance,
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      predicate
    );
    if (hit === null) return null;

    const entry = internals.colliders.get(hit.collider.handle);
    const toi = hit.timeOfImpact;
    return {
      body: entry?.body.live === true ? entry.body : null,
      point: {
        x: origin.x + (direction.x / length) * toi,
        y: origin.y + (direction.y / length) * toi,
        z: origin.z + (direction.z / length) * toi,
      },
      normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z },
      distance: toi,
    };
  }

  // -------------------------------------------------------------------------
  // Rendering interpolation
  // -------------------------------------------------------------------------

  bind(body: RigidBody, target: Object3D): () => void {
    this.internals();
    if (!(body instanceof BodyImpl) || !body.live) {
      throw new PhysicsError('bind expects a live body created by this physics world.');
    }
    const binding: Binding = { body, target };
    this.bindings.push(binding);
    this.applyBinding(binding, 1); // show the body at its current pose immediately
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const index = this.bindings.indexOf(binding);
      if (index >= 0) this.bindings.splice(index, 1);
    };
  }

  /** Called by the runtime once per rendered frame; alpha in [0, 1]. */
  render(alpha: number): void {
    this.internals();
    const t = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
    for (const binding of this.bindings) this.applyBinding(binding, t);
  }

  private applyBinding(binding: Binding, alpha: number): void {
    const { prev, curr } = binding.body;
    binding.target.position.set(
      prev.x + (curr.x - prev.x) * alpha,
      prev.y + (curr.y - prev.y) * alpha,
      prev.z + (curr.z - prev.z) * alpha
    );
    scratchA.set(prev.qx, prev.qy, prev.qz, prev.qw);
    scratchB.set(curr.qx, curr.qy, curr.qz, curr.qw);
    binding.target.quaternion.slerpQuaternions(scratchA, scratchB, alpha);
  }

  // -------------------------------------------------------------------------
  // Teardown
  // -------------------------------------------------------------------------

  /** Frees the Rapier world. Idempotent; every later call on the service throws. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const internals = internalsByService.get(this);
    if (internals) internals.disposed = true;

    for (const body of this.bodies.values()) body.markRemoved();
    this.bodies.clear();
    this.colliders.clear();
    this.velocities.clear();
    this.bindings.length = 0;
    this.listeners.clear();
    this.beforeStep.length = 0;
    this.afterStep.length = 0;
    this.eventQueue.free();
    this.world.free();
  }
}

/**
 * Loads the physics engine (a lazy dynamic import keeps Rapier, ~1.2 MB
 * compressed, out of the main bundle) and returns the service implementing the
 * SDK's `PhysicsWorld` / `PhysicsService` contract.
 */
export async function loadPhysics(options?: LoadPhysicsOptions): Promise<PhysicsService> {
  const RAPIER = await import('@dimforge/rapier3d-compat');
  await RAPIER.init();
  const gravity = options?.gravity ?? DEFAULT_GRAVITY;
  assertVec3(gravity, 'gravity');
  return new PhysicsWorldImpl(RAPIER, gravity);
}
