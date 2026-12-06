/**
 * Shared plumbing for `@polyforge/engine-physics`: the error type, the
 * validation helpers and the internal per-service registry.
 *
 * Nothing here is exported from the package entry; `helpers.ts`, `vehicle.ts`
 * and `character.ts` use it to cooperate with the physics service without
 * exposing internals to games.
 */
import type { Quat, Vec3, PhysicsWorld } from '@polyforge/game-sdk';
import type * as Rapier from '@dimforge/rapier3d-compat';
import type { BodyImpl } from './body';

/** Thrown for removed bodies, disposed worlds and invalid descriptions. */
export class PhysicsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PhysicsError';
  }
}

/** A collider and the wrapper of the body it belongs to. */
export interface ColliderEntry {
  readonly body: BodyImpl;
  readonly sensor: boolean;
}

/**
 * What the advanced controllers (vehicle, character) may touch inside a
 * service created by `loadPhysics`. Reachable only through the module-private
 * WeakMap below, never through the public API.
 */
export interface PhysicsInternals {
  readonly RAPIER: typeof Rapier;
  readonly world: Rapier.World;
  /** Live body wrappers by Rapier body handle. */
  readonly bodies: Map<number, BodyImpl>;
  /** Live colliders by Rapier collider handle. */
  readonly colliders: Map<number, ColliderEntry>;
  /** Linear velocities snapshotted just before each step, by body handle. */
  readonly velocities: Map<number, Vec3>;
  /** Run inside `step(dt)` right before the world advances. */
  readonly beforeStep: Array<(dt: number) => void>;
  /** Run inside `step(dt)` right after the world advanced (vehicle update). */
  readonly afterStep: Array<(dt: number) => void>;
  disposed: boolean;
}

export const internalsByService = new WeakMap<PhysicsWorld, PhysicsInternals>();

/**
 * Returns the internals behind a `PhysicsWorld`. The helpers accept the
 * `PhysicsWorld` interface so games could (in principle) pass a substitute;
 * only a service created by `loadPhysics` has internals.
 */
export function internalsOf(service: PhysicsWorld): PhysicsInternals {
  const internals = internalsByService.get(service);
  if (!internals) {
    throw new PhysicsError(
      'This PhysicsWorld was not created by loadPhysics(); the physics helpers require the real physics service.'
    );
  }
  return internals;
}

// ---------------------------------------------------------------------------
// Validation helpers — every rejected input raises a PhysicsError with a
// message that names the offending argument, instead of surfacing a NaN
// somewhere inside the simulation.
// ---------------------------------------------------------------------------

export function assertFinite(value: number, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new PhysicsError(`${name} must be a finite number, got ${String(value)}.`);
  }
  return value;
}

export function assertPositive(value: number, name: string): number {
  assertFinite(value, name);
  if (value <= 0) throw new PhysicsError(`${name} must be > 0, got ${String(value)}.`);
  return value;
}

export function assertVec3(value: Vec3 | undefined, name: string): Vec3 {
  if (!value || typeof value !== 'object') {
    throw new PhysicsError(`${name} must be a { x, y, z } vector.`);
  }
  assertFinite(value.x, `${name}.x`);
  assertFinite(value.y, `${name}.y`);
  assertFinite(value.z, `${name}.z`);
  return value;
}

export function assertQuat(value: Quat | undefined, name: string): Quat {
  if (!value || typeof value !== 'object') {
    throw new PhysicsError(`${name} must be a { x, y, z, w } quaternion.`);
  }
  assertFinite(value.x, `${name}.x`);
  assertFinite(value.y, `${name}.y`);
  assertFinite(value.z, `${name}.z`);
  assertFinite(value.w, `${name}.w`);
  const lengthSquared = value.x ** 2 + value.y ** 2 + value.z ** 2 + value.w ** 2;
  if (lengthSquared < 1e-12) {
    throw new PhysicsError(`${name} must not be the zero quaternion.`);
  }
  return value;
}

const GROUP_MASK = 0xffff;

/**
 * Packs the contract's `membership` / `filter` bits into a Rapier
 * `InteractionGroups` value: the upper 16 bits are the membership mask, the
 * lower 16 the filter mask. Two colliders interact iff each one's membership
 * appears in the other's filter.
 */
export function toInteractionGroups(membership: number, filter: number): number {
  assertFinite(membership, 'groups.membership');
  assertFinite(filter, 'groups.filter');
  if (membership < 0 || membership > GROUP_MASK || !Number.isInteger(membership)) {
    throw new PhysicsError(`groups.membership must be an integer in [0, 65535], got ${String(membership)}.`);
  }
  if (filter < 0 || filter > GROUP_MASK || !Number.isInteger(filter)) {
    throw new PhysicsError(`groups.filter must be an integer in [0, 65535], got ${String(filter)}.`);
  }
  return ((membership & GROUP_MASK) << 16) | (filter & GROUP_MASK);
}
