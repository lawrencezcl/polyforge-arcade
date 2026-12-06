/**
 * `createCharacterController` — a documented wrapper around Rapier's
 * `KinematicCharacterController`.
 *
 * The character is a `kinematicPosition` body (usually one capsule) created
 * with `phys.createBody`. Each `move(desiredTranslation)` call computes the
 * collision-clipped movement against the rest of the world (sliding along
 * walls, stepping over small obstacles if autostep is on) and writes the result
 * as the body's next kinematic pose, so it pushes dynamic bodies with the
 * platform velocity Rapier derives from the pose delta.
 *
 * Call `move` once per simulation step from inside the game's `step`, before
 * `phys.step(dt)` — the kinematic target is integrated by that step. Rapier
 * semantics worth knowing: the character is never pushed back by anything; to
 * be moved by an object, decide it in game code (or turn the character into a
 * dynamic body).
 */
import type { Collider, RigidBody as NativeRigidBody } from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, RigidBody, Vec3 } from '@polyforge/game-sdk';
import { PhysicsError, assertFinite, assertVec3, internalsOf, type PhysicsInternals } from './internals';

export interface CharacterAutostepOptions {
  /** Highest obstacle the character steps over automatically, in metres. */
  maxHeight: number;
  /** Minimum free space on top of the obstacle, in metres. */
  minWidth: number;
  /** May the character also step over dynamic bodies? Default false. */
  includeDynamicBodies?: boolean;
}

export interface CharacterOptions {
  /** A `kinematicPosition` body created by `phys.createBody`, with at least one collider. */
  body: RigidBody;
  /** "Up" used for floor/slope detection. Default `{ x: 0, y: 1, z: 0 }`. */
  up?: Vec3;
  /** Gap kept between the character shape and the world, in metres. Default 0.02. */
  offset?: number;
  /** Auto-stepping. Default `{ maxHeight: 0.5, minWidth: 0.2, includeDynamicBodies: false }`; `false` disables. */
  autostep?: CharacterAutostepOptions | false;
  /** Steepest slope the character can climb, in radians. Default: Rapier's 45°. */
  maxSlopeClimbAngle?: number;
  /** Slope angle (radians) beyond which the character slides instead of standing. Default: Rapier's 30°. */
  minSlopeSlideAngle?: number;
  /** Snap-to-ground distance in metres when walking off small ledges; omit to disable. */
  snapToGround?: number;
  /** Whether movement pushes dynamic bodies. Default true. */
  applyImpulsesToDynamicBodies?: boolean;
  /** Mass used for those pushes, in kg. Default: the body's mass. */
  characterMass?: number;
  /** Sliding along walls. Default true. */
  slide?: boolean;
  /** Extra obstacle filter; the character's own colliders are always excluded. */
  obstacleFilter?: (body: RigidBody) => boolean;
}

export interface CharacterMoveResult {
  /** The collision-clipped translation actually applied, in metres. */
  readonly translation: Vec3;
  /** What was requested, for comparison. */
  readonly desired: Vec3;
  /** True when the ground detector says the character stands on a climbable surface. */
  readonly grounded: boolean;
  /** Number of obstacles hit along the path. */
  readonly collisions: number;
}

export interface CharacterController {
  readonly body: RigidBody;
  /**
   * Computes this step's movement, applies it as the body's next kinematic
   * pose, and reports where the character actually ended up. Call once per
   * simulation step; the result is integrated by the next `phys.step(dt)`.
   */
  move(desiredTranslation: Vec3): CharacterMoveResult;
  /** The `grounded` value of the last `move` call. */
  grounded(): boolean;
  /** Detaches the controller from the physics world. The body stays. */
  dispose(): void;
}

export function createCharacterController(
  phys: PhysicsWorld,
  options: CharacterOptions
): CharacterController {
  const internals = internalsOf(phys);
  if (internals.disposed) throw new PhysicsError('This physics world has been disposed.');
  const character = options?.body;
  if (!character) throw new PhysicsError('createCharacterController needs options.body.');
  if (character.kind !== 'kinematicPosition') {
    throw new PhysicsError(
      'The character body must be kinematicPosition; the controller drives it at the pose level.'
    );
  }
  const nativeBody = requireCharacterBody(internals, character);
  if (nativeBody.numColliders() === 0) {
    throw new PhysicsError(
      'The character body has no colliders; add a capsule or box shape for it to collide with.'
    );
  }
  const nativeCollider: Collider = nativeBody.collider(0);
  const ownColliderHandles = new Set<number>();
  for (let i = 0; i < nativeBody.numColliders(); i++) ownColliderHandles.add(nativeBody.collider(i).handle);

  const offset = options.offset ?? 0.02;
  assertFinite(offset, 'options.offset');
  const controller = internals.world.createCharacterController(offset);
  const up = options.up ?? { x: 0, y: 1, z: 0 };
  assertVec3(up, 'options.up');
  controller.setUp(up);

  if (options.autostep === false) {
    controller.disableAutostep();
  } else {
    const autostep = options.autostep ?? { maxHeight: 0.5, minWidth: 0.2 };
    assertFinite(autostep.maxHeight, 'options.autostep.maxHeight');
    assertFinite(autostep.minWidth, 'options.autostep.minWidth');
    if (autostep.maxHeight < 0 || autostep.minWidth < 0) {
      throw new PhysicsError('options.autostep.maxHeight and minWidth must be >= 0.');
    }
    controller.enableAutostep(autostep.maxHeight, autostep.minWidth, autostep.includeDynamicBodies ?? false);
  }

  if (options.maxSlopeClimbAngle !== undefined) {
    assertFinite(options.maxSlopeClimbAngle, 'options.maxSlopeClimbAngle');
    controller.setMaxSlopeClimbAngle(options.maxSlopeClimbAngle);
  }
  if (options.minSlopeSlideAngle !== undefined) {
    assertFinite(options.minSlopeSlideAngle, 'options.minSlopeSlideAngle');
    controller.setMinSlopeSlideAngle(options.minSlopeSlideAngle);
  }
  if (options.snapToGround !== undefined) {
    assertFinite(options.snapToGround, 'options.snapToGround');
    controller.enableSnapToGround(options.snapToGround);
  }
  controller.setApplyImpulsesToDynamicBodies(options.applyImpulsesToDynamicBodies ?? true);
  if (options.characterMass !== undefined) {
    assertFinite(options.characterMass, 'options.characterMass');
    controller.setCharacterMass(options.characterMass);
  }
  controller.setSlideEnabled(options.slide ?? true);

  const obstacleFilter = options.obstacleFilter;
  let lastGrounded = false;
  let disposed = false;

  return {
    body: character,
    move(desiredTranslation) {
      assertCharacterLive();
      assertVec3(desiredTranslation, 'desiredTranslation');
      const predicate = (collider: Collider): boolean => {
        if (ownColliderHandles.has(collider.handle)) return false;
        if (!obstacleFilter) return true;
        const entry = internals.colliders.get(collider.handle);
        return entry ? obstacleFilter(entry.body) : false;
      };
      controller.computeColliderMovement(nativeCollider, desiredTranslation, undefined, undefined, predicate);

      const movement = controller.computedMovement();
      lastGrounded = controller.computedGrounded();

      const current = nativeBody.translation();
      nativeBody.setNextKinematicTranslation({
        x: current.x + movement.x,
        y: current.y + movement.y,
        z: current.z + movement.z,
      });

      return {
        translation: { x: movement.x, y: movement.y, z: movement.z },
        desired: { x: desiredTranslation.x, y: desiredTranslation.y, z: desiredTranslation.z },
        grounded: lastGrounded,
        collisions: controller.numComputedCollisions(),
      };
    },
    grounded() {
      assertCharacterLive();
      return lastGrounded;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (!internals.disposed) internals.world.removeCharacterController(controller);
    },
  };

  function assertCharacterLive(): void {
    if (disposed) throw new PhysicsError('This CharacterController has been disposed.');
    if (internals.disposed) throw new PhysicsError('This physics world has been disposed.');
  }
}

function requireCharacterBody(internals: PhysicsInternals, body: RigidBody): NativeRigidBody {
  const wrapper = internals.bodies.get(body.handle);
  if (!wrapper || wrapper !== body || !wrapper.live) {
    throw new PhysicsError('options.body must be a live body created by the same physics world.');
  }
  return wrapper.assertLive();
}
