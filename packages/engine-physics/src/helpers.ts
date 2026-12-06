/**
 * §3.5 body helpers: the short forms games actually use. All of them delegate
 * to `PhysicsWorld.createBody`, so groups, damping, CCD etc. stay available
 * through `BodyDesc` when a helper's options are not enough.
 */
import type { PhysicsWorld, Quat, RigidBody, Vec3 } from '@polyforge/game-sdk';
import { Vector3 } from 'three';
import type { Mesh } from 'three';
import { PhysicsError, assertPositive, assertVec3 } from './internals';

export interface CreateBallOptions {
  /** Ball radius in metres. */
  radius: number;
  /** World position of the ball centre. */
  position: Vec3;
  /** 0 = dead stop, 1 = perfect bounce. Default 0 (Rapier's default). */
  restitution?: number;
  /** Contact friction coefficient. Default 0.5. */
  friction?: number;
  /** Mass in kg. Default: density 1 across the shape (see the README). */
  mass?: number;
  /** Linear damping (1/s); the tool that actually stops a rolling ball. */
  linearDamping?: number;
  /** Angular damping (1/s). */
  angularDamping?: number;
  /** Continuous collision detection for fast small balls. Default false. */
  ccd?: boolean;
  /** Allow the ball to sleep when at rest. Default true. */
  canSleep?: boolean;
  /** Collision groups. */
  groups?: { membership: number; filter: number };
  /** Free-form tag copied onto the body. */
  tag?: string;
  /** Free-form payload copied onto the body. */
  data?: unknown;
}

/** Creates a dynamic ball body. */
export function createBall(phys: PhysicsWorld, options: CreateBallOptions): RigidBody {
  assertPositive(options.radius, 'options.radius');
  assertVec3(options.position, 'options.position');
  return phys.createBody({
    kind: 'dynamic',
    position: options.position,
    shapes: [
      { type: 'ball', radius: options.radius, friction: options.friction, restitution: options.restitution },
    ],
    mass: options.mass,
    linearDamping: options.linearDamping,
    angularDamping: options.angularDamping,
    ccd: options.ccd,
    canSleep: options.canSleep,
    groups: options.groups,
    tag: options.tag,
    data: options.data,
  });
}

export interface CreateBoxOptions {
  /** Half extents in metres. */
  halfExtents: Vec3;
  /** World position of the box centre. */
  position: Vec3;
  /** World orientation. Default: identity. */
  rotation?: Quat;
  /** Default `fixed` — most level geometry is static. */
  kind?: 'dynamic' | 'fixed' | 'kinematicPosition' | 'kinematicVelocity';
  /** Contact friction coefficient. Default 0.5. */
  friction?: number;
  /** 0 = dead stop, 1 = perfect bounce. Default 0. */
  restitution?: number;
  /** Free-form tag copied onto the body. */
  tag?: string;
}

/** Creates a box body (level geometry, crates, platforms). */
export function createBox(phys: PhysicsWorld, options: CreateBoxOptions): RigidBody {
  assertVec3(options.halfExtents, 'options.halfExtents');
  assertVec3(options.position, 'options.position');
  return phys.createBody({
    kind: options.kind ?? 'fixed',
    position: options.position,
    rotation: options.rotation,
    shapes: [
      {
        type: 'box',
        halfExtents: options.halfExtents,
        friction: options.friction,
        restitution: options.restitution,
      },
    ],
    tag: options.tag,
  });
}

export interface CreateTrimeshOptions {
  /** Free-form tag copied onto the body. */
  tag?: string;
}

/**
 * Creates a fixed trimesh collider from a `THREE.Mesh`.
 *
 * The mesh's local geometry is transformed by `mesh.matrixWorld` (rotation and
 * scale included), so the collider lines up with what is rendered no matter
 * where the mesh sits in the scene graph. Uses the geometry as it is on the
 * CPU: skinned/morph targets are not baked, and huge meshes cost memory in the
 * physics engine — prefer simplified collision geometry for large worlds.
 */
export function createTrimesh(phys: PhysicsWorld, mesh: Mesh, options?: CreateTrimeshOptions): RigidBody {
  const geometry = mesh?.geometry;
  const positionAttribute = geometry?.getAttribute('position');
  if (!positionAttribute || positionAttribute.count === 0) {
    throw new PhysicsError('createTrimesh needs a THREE.Mesh with a non-empty position attribute.');
  }

  mesh.updateWorldMatrix(true, false);
  const matrix = mesh.matrixWorld;
  const vertexCount = positionAttribute.count;
  const vertices = new Float32Array(vertexCount * 3);
  const scratch = new Vector3();
  for (let i = 0; i < vertexCount; i++) {
    scratch
      .set(positionAttribute.getX(i), positionAttribute.getY(i), positionAttribute.getZ(i))
      .applyMatrix4(matrix);
    vertices[i * 3] = scratch.x;
    vertices[i * 3 + 1] = scratch.y;
    vertices[i * 3 + 2] = scratch.z;
  }

  // Trimesh indices are required by the contract's ShapeDesc; an unindexed
  // geometry (three.js renders it as consecutive triangles) becomes a
  // sequential triangle list.
  const geometryIndex = geometry.getIndex();
  let indices: Uint32Array;
  if (geometryIndex) {
    indices = Uint32Array.from(geometryIndex.array as ArrayLike<number>);
  } else {
    if (vertexCount % 3 !== 0) {
      throw new PhysicsError(
        `createTrimesh: non-indexed geometry must have a multiple-of-3 vertex count, got ${String(vertexCount)}.`
      );
    }
    indices = new Uint32Array(vertexCount);
    for (let i = 0; i < vertexCount; i++) indices[i] = i;
  }

  return phys.createBody({
    kind: 'fixed',
    shapes: [{ type: 'trimesh', vertices, indices }],
    tag: options?.tag,
  });
}
