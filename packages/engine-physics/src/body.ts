/**
 * The `RigidBody` wrapper handed to games.
 *
 * The wrapper owns two things beyond the native Rapier body:
 *
 * 1. The contract's `tag` / `data` payload, so game logic can identify bodies
 *    from physics events without extra bookkeeping.
 * 2. The previous/current pose pair used by `PhysicsService.render(alpha)` to
 *    interpolate rendering between fixed simulation steps.
 *
 * Every method throws a `PhysicsError` once the body has been removed from its
 * world (or the world was disposed), so a stale reference degrades into a
 * readable error instead of NaN poisoning the scene.
 */
import type { BodyKind, Quat, RigidBody, Vec3 } from '@polyforge/game-sdk';
import type * as Rapier from '@dimforge/rapier3d-compat';
import { PhysicsError, assertQuat, assertVec3, type PhysicsInternals } from './internals';

/** Position + orientation snapshot; plain numbers so stepping does not allocate. */
export interface PoseSnapshot {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

// Module-level scratch objects: the wrapper copies out of them immediately and
// the service is single-threaded, so reuse is safe and keeps `step()` allocation-free.
const scratchVec: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 };
const scratchRot: { x: number; y: number; z: number; w: number } = { x: 0, y: 0, z: 0, w: 1 };

export class BodyImpl implements RigidBody {
  readonly handle: number;
  readonly kind: BodyKind;
  readonly tag: string | undefined;
  data: unknown;

  /** Rapier collider handles attached to this body (for registry cleanup). */
  readonly colliderHandles: number[] = [];

  /** Pose before the last `step()` (alpha = 0) and after it (alpha = 1). */
  readonly prev: PoseSnapshot = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
  readonly curr: PoseSnapshot = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };

  private nativeRef: Rapier.RigidBody | null;
  private readonly internals: PhysicsInternals;

  constructor(
    native: Rapier.RigidBody,
    kind: BodyKind,
    tag: string | undefined,
    data: unknown,
    internals: PhysicsInternals
  ) {
    this.nativeRef = native;
    this.handle = native.handle;
    this.kind = kind;
    this.tag = tag;
    this.data = data;
    this.internals = internals;
    this.syncCurrFromNative();
    this.copySnapshot(this.curr, this.prev);
  }

  /** True while the body can still be used. */
  get live(): boolean {
    return this.nativeRef !== null && !this.internals.disposed;
  }

  /** Detaches the wrapper from the world; the body's methods start throwing. */
  markRemoved(): void {
    this.nativeRef = null;
  }

  /** The native body, or a clear error when the body is stale. */
  assertLive(): Rapier.RigidBody {
    if (this.internals.disposed) {
      throw new PhysicsError(
        `This rigid body (handle ${this.handle}${this.tag ? `, tag '${this.tag}'` : ''}) belongs to a disposed physics world.`
      );
    }
    if (this.nativeRef === null) {
      throw new PhysicsError(
        `This rigid body (handle ${this.handle}${this.tag ? `, tag '${this.tag}'` : ''}) was removed from the physics world; create a new body instead of reusing this reference.`
      );
    }
    return this.nativeRef;
  }

  position(): Vec3 {
    const t = this.assertLive().translation(scratchVec);
    return { x: t.x, y: t.y, z: t.z };
  }

  rotation(): Quat {
    const r = this.assertLive().rotation(scratchRot);
    return { x: r.x, y: r.y, z: r.z, w: r.w };
  }

  setTranslation(value: Vec3, wake = true): void {
    const native = this.assertLive();
    assertVec3(value, 'value');
    if (this.kind === 'kinematicPosition') {
      // Contract semantics: this is the *next* kinematic pose. Rapier derives
      // the platform velocity from (next - current) and pushes dynamic bodies.
      native.setNextKinematicTranslation(value);
    } else {
      native.setTranslation(value, wake);
    }
  }

  setRotation(value: Quat, wake = true): void {
    const native = this.assertLive();
    assertQuat(value, 'value');
    if (this.kind === 'kinematicPosition') {
      native.setNextKinematicRotation(value);
    } else {
      native.setRotation(value, wake);
    }
  }

  linvel(): Vec3 {
    const v = this.assertLive().linvel(scratchVec);
    return { x: v.x, y: v.y, z: v.z };
  }

  setLinvel(value: Vec3, wake = true): void {
    const native = this.assertLive();
    assertVec3(value, 'value');
    native.setLinvel(value, wake);
  }

  angvel(): Vec3 {
    const v = this.assertLive().angvel(scratchVec);
    return { x: v.x, y: v.y, z: v.z };
  }

  setAngvel(value: Vec3, wake = true): void {
    const native = this.assertLive();
    assertVec3(value, 'value');
    native.setAngvel(value, wake);
  }

  applyImpulse(value: Vec3, wake = true): void {
    const native = this.assertLive();
    assertVec3(value, 'value');
    native.applyImpulse(value, wake);
  }

  applyImpulseAtPoint(value: Vec3, point: Vec3, wake = true): void {
    const native = this.assertLive();
    assertVec3(value, 'value');
    assertVec3(point, 'point');
    native.applyImpulseAtPoint(value, point, wake);
  }

  applyTorqueImpulse(value: Vec3, wake = true): void {
    const native = this.assertLive();
    assertVec3(value, 'value');
    native.applyTorqueImpulse(value, wake);
  }

  addForce(value: Vec3, wake = true): void {
    const native = this.assertLive();
    assertVec3(value, 'value');
    native.addForce(value, wake);
  }

  mass(): number {
    return this.assertLive().mass();
  }

  isEnabled(): boolean {
    return this.assertLive().isEnabled();
  }

  setEnabled(enabled: boolean): void {
    this.assertLive().setEnabled(enabled);
  }

  isSleeping(): boolean {
    return this.assertLive().isSleeping();
  }

  wakeUp(): void {
    this.assertLive().wakeUp();
  }

  // -------------------------------------------------------------------------
  // Interpolation support, driven by PhysicsWorldImpl.step / render
  // -------------------------------------------------------------------------

  /** Rolls `curr` into `prev`; called by `step()` before the world advances. */
  rollSnapshot(): void {
    this.copySnapshot(this.curr, this.prev);
  }

  /** Reads the post-step pose from the native body into `curr`. */
  syncCurrFromNative(): void {
    if (this.nativeRef === null) return;
    const t = this.nativeRef.translation(scratchVec);
    const r = this.nativeRef.rotation(scratchRot);
    this.curr.x = t.x;
    this.curr.y = t.y;
    this.curr.z = t.z;
    this.curr.qx = r.x;
    this.curr.qy = r.y;
    this.curr.qz = r.z;
    this.curr.qw = r.w;
  }

  private copySnapshot(from: PoseSnapshot, to: PoseSnapshot): void {
    to.x = from.x;
    to.y = from.y;
    to.z = from.z;
    to.qx = from.qx;
    to.qy = from.qy;
    to.qz = from.qz;
    to.qw = from.qw;
  }
}
