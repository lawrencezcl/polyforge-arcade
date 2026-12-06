/**
 * Converts the contract's `PositionedShape` / `BodyDesc` into Rapier collider
 * and rigid-body descriptors.
 *
 * Mass model (documented in the package README): the contract offers either a
 * body-level `mass` (kg) or a body-level `density` (kg/m^3), never both.
 * Default is Rapier's density 1 per shape. When `mass` is given, the shapes get
 * a uniform density of `mass / totalShapeVolume`, so the body ends up with
 * exactly the requested mass while inertia still follows the real geometry.
 */
import type { BodyDesc, PositionedShape, ShapeDesc } from '@polyforge/game-sdk';
import type * as Rapier from '@dimforge/rapier3d-compat';
import {
  PhysicsError,
  assertFinite,
  assertPositive,
  assertQuat,
  assertVec3,
  toInteractionGroups,
} from './internals';

/** Rapier's own defaults, spelled out so behaviour does not drift silently. */
export const DEFAULT_FRICTION = 0.5;
export const DEFAULT_RESTITUTION = 0.0;

const IDENTITY_ROTATION: { x: number; y: number; z: number; w: number } = { x: 0, y: 0, z: 0, w: 1 };

const BODY_KINDS = new Set(['dynamic', 'fixed', 'kinematicPosition', 'kinematicVelocity']);
const SHAPE_TYPES = new Set(['ball', 'box', 'cylinder', 'capsule', 'cone', 'trimesh']);

/** Validates a `BodyDesc` eagerly, before anything is created in the world. */
export function validateBodyDesc(desc: BodyDesc): void {
  if (!desc || typeof desc !== 'object') throw new PhysicsError('createBody expects a BodyDesc object.');
  if (!BODY_KINDS.has(desc.kind)) {
    throw new PhysicsError(
      `BodyDesc.kind must be one of ${[...BODY_KINDS].join(', ')}, got '${String(desc.kind)}'.`
    );
  }
  if (!Array.isArray(desc.shapes) || desc.shapes.length === 0) {
    throw new PhysicsError(
      'BodyDesc.shapes must be a non-empty array; a body without colliders can never collide, raycast or fire events.'
    );
  }
  for (const [index, shape] of desc.shapes.entries()) {
    if (!shape || !SHAPE_TYPES.has(shape.type)) {
      throw new PhysicsError(
        `shapes[${index}].type must be one of ${[...SHAPE_TYPES].join(', ')}, got '${String(shape?.type)}'.`
      );
    }
    if (shape.offset !== undefined) assertVec3(shape.offset, `shapes[${index}].offset`);
    if (shape.rotation !== undefined) assertQuat(shape.rotation, `shapes[${index}].rotation`);
    if (shape.friction !== undefined) assertFinite(shape.friction, `shapes[${index}].friction`);
    if (shape.restitution !== undefined) assertFinite(shape.restitution, `shapes[${index}].restitution`);
  }
  if (desc.position !== undefined) assertVec3(desc.position, 'position');
  if (desc.rotation !== undefined) assertQuat(desc.rotation, 'rotation');
  if (desc.mass !== undefined) {
    assertFinite(desc.mass, 'mass');
    if (desc.mass < 0) throw new PhysicsError(`mass must be >= 0, got ${String(desc.mass)}.`);
    if (desc.density !== undefined) {
      throw new PhysicsError(
        'Set BodyDesc.mass or BodyDesc.density, not both; they are two different mass models (see the README).'
      );
    }
  }
  if (desc.density !== undefined) assertFinite(desc.density, 'density');
  if (desc.friction !== undefined) assertFinite(desc.friction, 'friction');
  if (desc.restitution !== undefined) assertFinite(desc.restitution, 'restitution');
  if (desc.linearDamping !== undefined) assertFinite(desc.linearDamping, 'linearDamping');
  if (desc.angularDamping !== undefined) assertFinite(desc.angularDamping, 'angularDamping');
  if (desc.gravityScale !== undefined) assertFinite(desc.gravityScale, 'gravityScale');
}

/** Builds the Rapier collider descriptor for one positioned shape. */
export function colliderDescForShape(
  shape: PositionedShape,
  body: BodyDesc,
  RAPIER: typeof Rapier,
  massMode: 'density' | 'defer-to-mass'
): Rapier.ColliderDesc {
  let collider: Rapier.ColliderDesc;
  switch (shape.type) {
    case 'ball':
      assertPositive(shape.radius, 'ball radius');
      collider = RAPIER.ColliderDesc.ball(shape.radius);
      break;
    case 'box': {
      const hx = assertPositive(shape.halfExtents.x, 'box halfExtents.x');
      const hy = assertPositive(shape.halfExtents.y, 'box halfExtents.y');
      const hz = assertPositive(shape.halfExtents.z, 'box halfExtents.z');
      collider = RAPIER.ColliderDesc.cuboid(hx, hy, hz);
      break;
    }
    case 'cylinder':
      assertPositive(shape.halfHeight, 'cylinder halfHeight');
      assertPositive(shape.radius, 'cylinder radius');
      collider = RAPIER.ColliderDesc.cylinder(shape.halfHeight, shape.radius);
      break;
    case 'capsule':
      assertPositive(shape.halfHeight, 'capsule halfHeight');
      assertPositive(shape.radius, 'capsule radius');
      collider = RAPIER.ColliderDesc.capsule(shape.halfHeight, shape.radius);
      break;
    case 'cone':
      assertPositive(shape.halfHeight, 'cone halfHeight');
      assertPositive(shape.radius, 'cone radius');
      collider = RAPIER.ColliderDesc.cone(shape.halfHeight, shape.radius);
      break;
    case 'trimesh':
      collider = trimeshColliderDesc(shape, RAPIER);
      break;
  }

  const offset = shape.offset ?? { x: 0, y: 0, z: 0 };
  collider.setTranslation(offset.x, offset.y, offset.z);
  collider.setRotation(shape.rotation ?? IDENTITY_ROTATION);

  collider.setFriction(shape.friction ?? body.friction ?? DEFAULT_FRICTION);
  collider.setRestitution(shape.restitution ?? body.restitution ?? DEFAULT_RESTITUTION);
  if (shape.sensor === true) collider.setSensor(true);

  // COLLISION_EVENTS on every collider: contact/sensor start/end events are
  // emitted when at least one collider of the pair opted in, and opting in
  // unconditionally is the least surprising behaviour for games.
  collider.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);

  if (body.groups) {
    collider.setCollisionGroups(toInteractionGroups(body.groups.membership, body.groups.filter));
  }

  if (massMode === 'defer-to-mass') {
    // A body-level mass will be distributed over the shapes by volume after
    // creation; the colliders must not contribute their own density-derived mass.
    collider.setDensity(0);
  } else if (body.density !== undefined) {
    collider.setDensity(body.density);
  }

  return collider;
}

function trimeshColliderDesc(
  shape: Extract<ShapeDesc, { type: 'trimesh' }>,
  RAPIER: typeof Rapier
): Rapier.ColliderDesc {
  const vertices = Float32Array.from(shape.vertices ?? []);
  if (vertices.length === 0 || vertices.length % 3 !== 0) {
    throw new PhysicsError(
      `trimesh vertices must be a non-empty flat xyz array, got length ${String(vertices.length)}.`
    );
  }
  for (const [i, v] of vertices.entries()) {
    if (!Number.isFinite(v))
      throw new PhysicsError(`trimesh vertices[${i}] must be finite, got ${String(v)}.`);
  }

  const rawIndices = shape.indices;
  let indices: Uint32Array;
  const vertexCount = vertices.length / 3;
  if (rawIndices === undefined || rawIndices === null) {
    // Unindexed geometry: treat every three consecutive vertices as a triangle.
    indices = new Uint32Array(vertexCount);
    for (let i = 0; i < vertexCount; i++) indices[i] = i;
  } else {
    indices = Uint32Array.from(rawIndices);
    if (indices.length === 0 || indices.length % 3 !== 0) {
      throw new PhysicsError(
        `trimesh indices must be a non-empty flat triangle list, got length ${String(indices.length)}.`
      );
    }
  }
  for (const [i, index] of indices.entries()) {
    if (!Number.isInteger(index) || index < 0 || index >= vertexCount) {
      throw new PhysicsError(
        `trimesh indices[${i}] = ${String(index)} is out of range (${String(vertexCount)} vertices).`
      );
    }
  }

  if (shape.scale !== undefined) {
    assertVec3(shape.scale, 'trimesh scale');
    const { x: sx, y: sy, z: sz } = shape.scale;
    for (let i = 0; i < vertices.length; i += 3) {
      vertices[i] = vertices[i]! * sx;
      vertices[i + 1] = vertices[i + 1]! * sy;
      vertices[i + 2] = vertices[i + 2]! * sz;
    }
  }

  return RAPIER.ColliderDesc.trimesh(vertices, indices);
}
