/**
 * `createRaycastVehicle` — a documented wrapper around Rapier's
 * `DynamicRayCastVehicleController` (Bullet-style raycast car).
 *
 * The controller drives a dynamic chassis through wheels that are pure
 * raycasts: suspension springs push the chassis up, engine force and brakes
 * act along/against the wheel forward axis, and steering rotates the wheel
 * direction around the suspension axis. Wheels have no bodies of their own;
 * render them by reading `wheelState(i)` and placing your wheel meshes at
 * `connectionPoint + direction * (suspensionLength - radius)`, rotated by
 * `rotation` around the axle (and `steering` around the up axis for steered
 * wheels).
 *
 * Update order (fixed by Rapier): the chassis moves during `phys.step(dt)`,
 * and the controller's raycasts + velocity changes run right after, inside the
 * service's internal after-step hook. Engine/brake/steering values set between
 * steps are picked up by the next update.
 */
import type { PhysicsWorld, RigidBody, Vec3 } from '@polyforge/game-sdk';
import type * as Rapier from '@dimforge/rapier3d-compat';
import type { BodyImpl } from './body';
import {
  PhysicsError,
  assertFinite,
  assertPositive,
  assertVec3,
  internalsOf,
  type PhysicsInternals,
} from './internals';

export interface VehicleWheelOptions {
  /** Wheel attachment point, chassis-local, in metres. */
  connectionPoint: Vec3;
  /** Rest length of the suspension spring, in metres. */
  suspensionRestLength: number;
  /** Wheel radius, in metres. */
  radius: number;
  /** Suspension (raycast) direction, chassis-local. Default `{ x: 0, y: -1, z: 0 }`. */
  direction?: Vec3;
  /** Wheel axle axis, chassis-local. Default `{ x: -1, y: 0, z: 0 }` (forward = +z). */
  axle?: Vec3;
  /** Receives `setSteering`. Default false. */
  steering?: boolean;
  /** Receives `setEngineForce`. Default false. */
  driven?: boolean;
  /** Receives `setBrake`. Default false. */
  braked?: boolean;
  /** Spring stiffness; raise it if the car sags onto its bump stops. */
  suspensionStiffness?: number;
  /** Damping while the spring compresses. */
  suspensionCompression?: number;
  /** Damping while the spring extends; raise it if the car bounces. */
  suspensionRelaxation?: number;
  /** Max travel of the suspension, in metres. */
  maxSuspensionTravel?: number;
  /** Cap on the suspension force per wheel (N); must exceed a quarter of the car's weight. */
  maxSuspensionForce?: number;
  /** Tyre grip; larger values hold the road more (and can flip the car if extreme). */
  frictionSlip?: number;
  /** Multiplier of lateral friction against the ground collider. */
  sideFrictionStiffness?: number;
}

/** Suspension tuning shared by every wheel; per-wheel options override it. */
export interface VehicleSuspensionOptions {
  suspensionStiffness?: number;
  suspensionCompression?: number;
  suspensionRelaxation?: number;
  maxSuspensionTravel?: number;
  maxSuspensionForce?: number;
  frictionSlip?: number;
  sideFrictionStiffness?: number;
}

export interface VehicleOptions {
  /** A dynamic body created by `phys.createBody` — the car's shell. */
  chassis: RigidBody;
  /** At least one wheel; four (front pair steered) is the usual setup. */
  wheels: VehicleWheelOptions[];
  /** Suspension preset for all wheels; a wheel's own values win. */
  suspension?: VehicleSuspensionOptions;
  /** Chassis-local up axis index: 0 = x, 1 = y, 2 = z. Default 1. */
  upAxis?: 0 | 1 | 2;
  /** Chassis-local forward axis index: 0 = x, 1 = y, 2 = z. Default 2 (+z). */
  forwardAxis?: 0 | 1 | 2;
  /**
   * Extra filter for what the wheels may drive on. The chassis itself is
   * always excluded. Return false to ignore a body (e.g. your own sensors).
   */
  groundFilter?: (body: RigidBody) => boolean;
}

/** Per-wheel state, intended for sound, skid marks and suspension visuals. */
export interface VehicleWheelState {
  readonly index: number;
  /** Is the wheel's raycast currently hitting something drivable? */
  readonly grounded: boolean;
  /** Current steering angle in radians. */
  readonly steering: number;
  /** Rolling angle in radians (spin it into your wheel mesh). */
  readonly rotation: number;
  /** Current suspension length in metres, null while airborne. */
  readonly suspensionLength: number | null;
  /** Compression below rest length in metres, 0 while airborne. */
  readonly suspensionCompression: number;
  /** World-space contact point, null while airborne. */
  readonly contactPoint: Vec3 | null;
  /** World-space ground normal, null while airborne. */
  readonly contactNormal: Vec3 | null;
  /** Drive impulse applied by this wheel on the last update, in N·s. */
  readonly forwardImpulse: number;
  /** Lateral impulse applied by this wheel on the last update, in N·s. */
  readonly sideImpulse: number;
  /** Suspension force on the last update, in N. */
  readonly suspensionForce: number;
  /** The body the wheel is standing on, null while airborne. */
  readonly groundBody: RigidBody | null;
}

export interface RaycastVehicle {
  readonly chassis: RigidBody;
  readonly wheelCount: number;
  /** Signed forward speed of the chassis in m/s (magnitude reported by the engine). */
  readonly speed: number;
  /** Steers the given wheels (default: those created with `steering: true`). Radians. */
  setSteering(angle: number, wheels?: number[]): void;
  /** Applies a forward force (N) on the given wheels (default: `driven: true`). */
  setEngineForce(force: number, wheels?: number[]): void;
  /** Applies a braking impulse cap on the given wheels (default: `braked: true`). */
  setBrake(brake: number, wheels?: number[]): void;
  /** Snapshot of one wheel for rendering/audio. Throws for an invalid index. */
  wheelState(index: number): VehicleWheelState;
  /** Detaches the controller from the physics world. The chassis body stays. */
  dispose(): void;
}

export function createRaycastVehicle(phys: PhysicsWorld, options: VehicleOptions): RaycastVehicle {
  const internals = internalsOf(phys);
  if (internals.disposed) throw new PhysicsError('This physics world has been disposed.');
  const chassis = options?.chassis;
  const chassisBody = requireChassis(internals, chassis);

  if (!Array.isArray(options.wheels) || options.wheels.length === 0) {
    throw new PhysicsError('createRaycastVehicle needs at least one wheel.');
  }

  const upAxis = options.upAxis ?? 1;
  const forwardAxis = options.forwardAxis ?? 2;
  const controller = internals.world.createVehicleController(chassisBody);
  controller.indexUpAxis = upAxis;
  // Rapier's d.ts declares this setter as `set setIndexForwardAxis`.
  controller.setIndexForwardAxis = forwardAxis;

  const steeringWheels: number[] = [];
  const drivenWheels: number[] = [];
  const brakedWheels: number[] = [];
  const restLengths: number[] = [];
  const chassisColliderHandles = new Set<number>();
  for (let i = 0; i < chassisBody.numColliders(); i++)
    chassisColliderHandles.add(chassisBody.collider(i).handle);

  for (const [index, wheel] of options.wheels.entries()) {
    assertVec3(wheel?.connectionPoint, `wheels[${index}].connectionPoint`);
    assertPositive(wheel.suspensionRestLength, `wheels[${index}].suspensionRestLength`);
    assertPositive(wheel.radius, `wheels[${index}].radius`);
    const direction = wheel.direction ?? { x: 0, y: -1, z: 0 };
    assertVec3(direction, `wheels[${index}].direction`);
    const axle = wheel.axle ?? { x: -1, y: 0, z: 0 };
    assertVec3(axle, `wheels[${index}].axle`);
    const preset = options.suspension ?? {};

    controller.addWheel(wheel.connectionPoint, direction, axle, wheel.suspensionRestLength, wheel.radius);
    const stiffness = wheel.suspensionStiffness ?? preset.suspensionStiffness;
    if (stiffness !== undefined) controller.setWheelSuspensionStiffness(index, stiffness);
    const compression = wheel.suspensionCompression ?? preset.suspensionCompression;
    if (compression !== undefined) controller.setWheelSuspensionCompression(index, compression);
    const relaxation = wheel.suspensionRelaxation ?? preset.suspensionRelaxation;
    if (relaxation !== undefined) controller.setWheelSuspensionRelaxation(index, relaxation);
    const travel = wheel.maxSuspensionTravel ?? preset.maxSuspensionTravel;
    if (travel !== undefined) controller.setWheelMaxSuspensionTravel(index, travel);
    const maxForce = wheel.maxSuspensionForce ?? preset.maxSuspensionForce;
    if (maxForce !== undefined) controller.setWheelMaxSuspensionForce(index, maxForce);
    const frictionSlip = wheel.frictionSlip ?? preset.frictionSlip;
    if (frictionSlip !== undefined) controller.setWheelFrictionSlip(index, frictionSlip);
    const sideFriction = wheel.sideFrictionStiffness ?? preset.sideFrictionStiffness;
    if (sideFriction !== undefined) controller.setWheelSideFrictionStiffness(index, sideFriction);

    if (wheel.steering === true) steeringWheels.push(index);
    if (wheel.driven === true) drivenWheels.push(index);
    if (wheel.braked === true) brakedWheels.push(index);
    restLengths.push(wheel.suspensionRestLength);
  }

  const groundFilter = options.groundFilter;
  const afterStepHook = (dt: number): void => {
    const predicate = (collider: Rapier.Collider): boolean => {
      if (chassisColliderHandles.has(collider.handle)) return false;
      if (!groundFilter) return true;
      const entry = internals.colliders.get(collider.handle);
      return entry ? groundFilter(entry.body) : false;
    };
    // Rapier requires updateVehicle after each world.step: it raycasts the
    // wheels and writes the suspension/engine velocity changes for the next step.
    controller.updateVehicle(dt, undefined, undefined, predicate);
  };
  internals.afterStep.push(afterStepHook);

  let disposed = false;

  const validateIndices = (wheels: number[] | undefined, allowed: number[], label: string): number[] => {
    const indices = wheels ?? allowed;
    if (!Array.isArray(indices)) throw new PhysicsError(`${label} wheel indices must be an array.`);
    for (const index of indices) {
      if (!Number.isInteger(index) || index < 0 || index >= options.wheels.length) {
        throw new PhysicsError(
          `${label}: wheel index ${String(index)} is out of range (0..${String(options.wheels.length - 1)}).`
        );
      }
    }
    return indices;
  };

  return {
    chassis,
    get wheelCount(): number {
      return controller.numWheels();
    },
    get speed(): number {
      assertVehicleLive();
      return controller.currentVehicleSpeed();
    },
    setSteering(angle, wheels) {
      assertVehicleLive();
      assertFinite(angle, 'angle');
      for (const index of validateIndices(wheels, steeringWheels, 'setSteering'))
        controller.setWheelSteering(index, angle);
    },
    setEngineForce(force, wheels) {
      assertVehicleLive();
      assertFinite(force, 'force');
      for (const index of validateIndices(wheels, drivenWheels, 'setEngineForce'))
        controller.setWheelEngineForce(index, force);
    },
    setBrake(brake, wheels) {
      assertVehicleLive();
      assertFinite(brake, 'brake');
      for (const index of validateIndices(wheels, brakedWheels, 'setBrake'))
        controller.setWheelBrake(index, brake);
    },
    wheelState(index) {
      assertVehicleLive();
      if (!Number.isInteger(index) || index < 0 || index >= controller.numWheels()) {
        throw new PhysicsError(
          `wheelState: index ${String(index)} is out of range (0..${String(controller.numWheels() - 1)}).`
        );
      }
      const inContact = controller.wheelIsInContact(index);
      const suspensionLength = controller.wheelSuspensionLength(index);
      const contactPoint = controller.wheelContactPoint(index);
      const contactNormal = controller.wheelContactNormal(index);
      const groundCollider = controller.wheelGroundObject(index);
      const groundEntry = groundCollider ? internals.colliders.get(groundCollider.handle) : undefined;
      return {
        index,
        grounded: inContact,
        steering: controller.wheelSteering(index) ?? 0,
        rotation: controller.wheelRotation(index) ?? 0,
        suspensionLength: inContact && suspensionLength !== null ? suspensionLength : null,
        suspensionCompression:
          inContact && suspensionLength !== null
            ? Math.max(0, (restLengths[index] ?? 0) - suspensionLength)
            : 0,
        contactPoint:
          inContact && contactPoint ? { x: contactPoint.x, y: contactPoint.y, z: contactPoint.z } : null,
        contactNormal:
          inContact && contactNormal ? { x: contactNormal.x, y: contactNormal.y, z: contactNormal.z } : null,
        forwardImpulse: controller.wheelForwardImpulse(index) ?? 0,
        sideImpulse: controller.wheelSideImpulse(index) ?? 0,
        suspensionForce: controller.wheelSuspensionForce(index) ?? 0,
        groundBody: groundEntry?.body.live === true ? groundEntry.body : null,
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const hookIndex = internals.afterStep.indexOf(afterStepHook);
      if (hookIndex >= 0) internals.afterStep.splice(hookIndex, 1);
      if (!internals.disposed) internals.world.removeVehicleController(controller);
    },
  };

  function assertVehicleLive(): void {
    if (disposed) throw new PhysicsError('This RaycastVehicle has been disposed.');
    if (internals.disposed) throw new PhysicsError('This physics world has been disposed.');
  }
}

function requireChassis(internals: PhysicsInternals, chassis: RigidBody | undefined): Rapier.RigidBody {
  if (!chassis) throw new PhysicsError('createRaycastVehicle needs options.chassis.');
  if (chassis.kind !== 'dynamic') {
    throw new PhysicsError(
      'The vehicle chassis must be a dynamic body; wheels act by modifying its velocity.'
    );
  }
  const wrapper: BodyImpl | undefined = internals.bodies.get(chassis.handle);
  if (!wrapper || wrapper !== chassis || !wrapper.live) {
    throw new PhysicsError('options.chassis must be a live body created by the same physics world.');
  }
  return wrapper.assertLive();
}
