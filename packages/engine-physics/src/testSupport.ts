/**
 * Shared fixtures for the engine-physics tests. Not exported from the package
 * entry — test files only.
 */
import type { PhysicsService, PhysicsWorld, RigidBody } from '@polyforge/game-sdk';
import { loadPhysics } from './world';

export const DT = 1 / 60;

/** Creates a fresh physics world with standard gravity. */
export async function createPhysics(gravity?: { x: number; y: number; z: number }): Promise<PhysicsService> {
  return loadPhysics(gravity ? { gravity } : undefined);
}

/** Advances the world by `steps` fixed steps. */
export function runSteps(phys: PhysicsWorld, steps: number, dt: number = DT): void {
  for (let i = 0; i < steps; i++) phys.step(dt);
}

/** A floor whose top surface is exactly at y = 0. */
export function addFloor(phys: PhysicsService, tag = 'floor', friction?: number): RigidBody {
  return phys.createBody({
    kind: 'fixed',
    position: { x: 0, y: -0.5, z: 0 },
    shapes: [{ type: 'box', halfExtents: { x: 60, y: 0.5, z: 60 }, friction }],
    tag,
  });
}

/** Extracts a yaw angle (radians) from a quaternion. */
export function yawOf(q: { x: number; y: number; z: number; w: number }): number {
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
}

export function expectNear(actual: number, expected: number, tolerance: number, label = 'value'): void {
  if (!(Math.abs(actual - expected) <= tolerance)) {
    throw new Error(
      `${label}: expected ${String(actual)} to be within ${String(tolerance)} of ${String(expected)}`
    );
  }
}
