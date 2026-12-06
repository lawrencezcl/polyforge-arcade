/**
 * `@polyforge/engine-physics` — Rapier-based physics for Polyforge games.
 *
 * Public entry (the only import path games may use). See `README.md` for the
 * coordinate/unit conventions, tuning guidance and the vehicle/character
 * controller APIs.
 */

// Contract types, re-exported so a game can import everything physics-related
// from one module. The definitions (and `COLLISION_GROUPS`, a value) live in
// `@polyforge/game-sdk`.
export type {
  BodyDesc,
  BodyKind,
  PhysicsEvent,
  PhysicsService,
  PhysicsWorld,
  Quat,
  RaycastHit,
  RigidBody,
  ShapeDesc,
  PositionedShape,
  Vec3,
} from '@polyforge/game-sdk';

export { loadPhysics, PhysicsWorldImpl, type LoadPhysicsOptions } from './world';
export {
  createBall,
  createBox,
  createTrimesh,
  type CreateBallOptions,
  type CreateBoxOptions,
  type CreateTrimeshOptions,
} from './helpers';
export {
  createRaycastVehicle,
  type RaycastVehicle,
  type VehicleOptions,
  type VehicleWheelOptions,
  type VehicleWheelState,
} from './vehicle';
export {
  createCharacterController,
  type CharacterAutostepOptions,
  type CharacterController,
  type CharacterMoveResult,
  type CharacterOptions,
} from './character';
