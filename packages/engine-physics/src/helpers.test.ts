import type * as Rapier from '@dimforge/rapier3d-compat';
import type { PhysicsService, RigidBody } from '@polyforge/game-sdk';
import { BoxGeometry, BufferAttribute, BufferGeometry, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { createBall, createBox, createTrimesh } from './helpers';
import { DEFAULT_RESTITUTION } from './shapes';
import { createPhysics, expectNear, runSteps } from './testSupport';

/** Reads the first native collider of a wrapper through the raw escape hatch. */
function firstCollider(phys: PhysicsService, body: RigidBody): Rapier.Collider {
  const world = phys.raw.world as Rapier.World;
  return world.getRigidBody(body.handle).collider(0);
}

describe('createBall', () => {
  it('creates a dynamic ball with the requested mass and material', async () => {
    const phys = await createPhysics();
    const ball = createBall(phys, {
      radius: 0.2,
      position: { x: 0, y: 1, z: 0 },
      friction: 0.3,
      restitution: 0.7,
      mass: 0.5,
      tag: 'golf-ball',
    });
    expect(ball.kind).toBe('dynamic');
    expect(ball.tag).toBe('golf-ball');
    expectNear(ball.mass(), 0.5, 1e-6, 'createBall mass');
    const collider = firstCollider(phys, ball);
    expectNear(collider.friction(), 0.3, 1e-6, 'createBall friction');
    expectNear(collider.restitution(), 0.7, 1e-6, 'createBall restitution');
    expect(collider.isSensor()).toBe(false);
    phys.dispose();
  });

  it('rolls and slows down with damping rather than friction alone', async () => {
    const phys = await createPhysics();
    createBox(phys, {
      halfExtents: { x: 30, y: 0.5, z: 30 },
      position: { x: 0, y: -0.5, z: 0 },
      friction: 0.3,
    });
    const ball = createBall(phys, {
      radius: 0.1,
      position: { x: 0, y: 0.1, z: 0 },
      friction: 0.3,
      restitution: 0,
      linearDamping: 0.6,
      angularDamping: 0.6,
      tag: 'ball',
    });
    // Rolling resistance of a rigid-body contact is weak: without damping a
    // ball keeps rolling almost forever on a flat floor (see the README).
    ball.setLinvel({ x: 2, y: 0, z: 0 });
    runSteps(phys, 240); // 4 s
    expect(ball.position().x).toBeGreaterThan(0.5);
    expect(ball.linvel().x).toBeLessThan(0.5); // damping bled the speed off
    phys.dispose();
  });
});

describe('createBox', () => {
  it('creates static geometry by default and honours rotation', async () => {
    const phys = await createPhysics();
    const box = createBox(phys, {
      halfExtents: { x: 0.5, y: 0.5, z: 0.5 },
      position: { x: 0, y: 2, z: 0 },
      rotation: { x: 0, y: 0, z: 0.3826834, w: 0.9238795 }, // 45° around z
      friction: 0.8,
      restitution: 0.4,
      tag: 'wall',
    });
    expect(box.kind).toBe('fixed');
    expect(box.tag).toBe('wall');

    const hit = phys.raycast({ x: 0, y: 3.2, z: 0 }, { x: 0, y: -1, z: 0 }, 10);
    // Top face rotated 45°: the surface under the ray sits lower than 2.5.
    expect(hit).not.toBeNull();
    expect(hit!.body).toBe(box);
    expect(hit!.distance).toBeLessThan(1.2);
    expect(hit!.normal.y).toBeLessThan(0.99); // tilted normal

    const dynamicBox = createBox(phys, {
      halfExtents: { x: 0.2, y: 0.2, z: 0.2 },
      position: { x: 3, y: 2, z: 0 },
      kind: 'dynamic',
    });
    expect(dynamicBox.kind).toBe('dynamic');
    runSteps(phys, 60);
    expect(dynamicBox.position().y).toBeLessThan(2); // it fell
    phys.dispose();
  });

  it('uses the documented default material', async () => {
    expect(DEFAULT_RESTITUTION).toBe(0);
    const phys = await createPhysics();
    const box = createBox(phys, { halfExtents: { x: 1, y: 1, z: 1 }, position: { x: 0, y: -1, z: 0 } });
    const collider = firstCollider(phys, box);
    expectNear(collider.friction(), 0.5, 1e-6, 'default friction');
    expectNear(collider.restitution(), 0, 1e-6, 'default restitution');
    phys.dispose();
  });
});

describe('createTrimesh', () => {
  it('builds a static collider from a positioned mesh (indexed geometry)', async () => {
    const phys = await createPhysics();
    const mesh = new Mesh(new BoxGeometry(2, 2, 2));
    mesh.position.set(0, 4, 0);
    mesh.updateMatrixWorld(true);
    const body = createTrimesh(phys, mesh, { tag: 'platform' });
    expect(body.kind).toBe('fixed');
    expect(body.tag).toBe('platform');

    // Ray above the mesh must stop at the mesh's world-space top face (y = 5),
    // not the local top (y = 1) — the world transform must be baked in.
    const hit = phys.raycast({ x: 0, y: 9, z: 0 }, { x: 0, y: -1, z: 0 }, 20);
    expect(hit).not.toBeNull();
    expectNear(hit!.point.y, 5, 1e-3, 'trimesh world-space top');
    expectNear(hit!.normal.y, 1, 1e-3, 'trimesh normal');

    // A ball rests on the trimesh at the correct world height.
    const ball = createBall(phys, { radius: 0.25, position: { x: 0, y: 6, z: 0 }, restitution: 0 });
    runSteps(phys, 120);
    expectNear(ball.position().y, 5.25, 0.02, 'ball resting on trimesh');
    phys.dispose();
  });

  it('supports non-indexed geometry and scaled meshes', async () => {
    const phys = await createPhysics();
    const geometry = new BufferGeometry();
    // Two triangles forming a quad, stored non-indexed (6 consecutive
    // vertices), then scaled to half size.
    geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-2, 0, -2, 2, 0, -2, 2, 0, 2, -2, 0, -2, 2, 0, 2, -2, 0, 2]), 3)
    );
    const mesh = new Mesh(geometry);
    mesh.scale.set(0.5, 1, 0.5);
    mesh.position.set(0, 3, 0);
    mesh.updateMatrixWorld(true);
    const body = createTrimesh(phys, mesh);
    const hit = phys.raycast({ x: 0, y: 8, z: 0 }, { x: 0, y: -1, z: 0 }, 20);
    expect(body.kind).toBe('fixed');
    expect(hit).not.toBeNull();
    expectNear(hit!.point.y, 3, 1e-3, 'scaled quad surface');

    // Outside the scaled quad (half-size = ±1 in x): no hit.
    const miss = phys.raycast({ x: 5, y: 8, z: 0 }, { x: 0, y: -1, z: 0 }, 20);
    expect(miss).toBeNull();
    phys.dispose();
  });

  it('rejects meshes without a position attribute', async () => {
    const phys = await createPhysics();
    const empty = new Mesh(new BufferGeometry());
    expect(() => createTrimesh(phys, empty)).toThrow(/position attribute/);
    expect(() => createTrimesh(phys, null as unknown as Mesh)).toThrow();
    phys.dispose();
  });
});
