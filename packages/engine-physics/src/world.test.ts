import { Object3D, Quaternion } from 'three';
import { describe, expect, it } from 'vitest';
import { loadPhysics } from './world';
import { DT, addFloor, createPhysics, expectNear, runSteps } from './testSupport';

describe('loadPhysics', () => {
  it('returns a working service with the raw Rapier escape hatch', async () => {
    const phys = await loadPhysics();
    expect(phys.count).toBe(0);
    expect(typeof (phys.raw.RAPIER as { init: unknown }).init).toBe('function');
    expect(typeof (phys.raw.world as { step: unknown }).step).toBe('function');
    phys.dispose();
  });

  it('honours a custom gravity', async () => {
    const phys = await createPhysics({ x: 0, y: 0, z: 0 });
    const ball = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 1, z: 0 },
      shapes: [{ type: 'ball', radius: 0.1 }],
    });
    runSteps(phys, 60);
    expectNear(ball.position().y, 1, 1e-6, 'floating ball with zero gravity');
    phys.dispose();
  });
});

describe('createBody', () => {
  it('drops a ball onto a floor and it rests at the correct height', async () => {
    const phys = await createPhysics();
    addFloor(phys);
    const ball = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 1, z: 0 },
      shapes: [{ type: 'ball', radius: 0.1 }],
      tag: 'ball',
      data: { id: 42 },
    });
    expect(ball.kind).toBe('dynamic');
    expect(ball.tag).toBe('ball');
    expect(ball.data).toEqual({ id: 42 });
    runSteps(phys, 180);
    expectNear(ball.position().y, 0.1, 0.01, 'resting ball height (floor top 0 + radius 0.1)');
    phys.dispose();
  });

  it('honours a body-level mass (kg) regardless of shape volume', async () => {
    const phys = await createPhysics();
    // Sphere volume 4/3·π·0.5³ ≈ 0.5236 m³; density would be ~7.64 for 4 kg.
    const ball = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 1, z: 0 },
      shapes: [{ type: 'ball', radius: 0.5 }],
      mass: 4,
    });
    expectNear(ball.mass(), 4, 1e-3, 'body mass');
    phys.dispose();
  });

  it('honours a body-level density (kg/m³)', async () => {
    const phys = await createPhysics();
    const ball = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 1, z: 0 },
      shapes: [{ type: 'ball', radius: 0.5 }],
      density: 2,
    });
    expectNear(ball.mass(), 2 * ((4 / 3) * Math.PI * 0.125), 1e-3, 'density-derived mass');
    phys.dispose();
  });

  it('rejects mass and density together, empty shapes and invalid numbers', async () => {
    const phys = await createPhysics();
    expect(() =>
      phys.createBody({
        kind: 'dynamic',
        shapes: [{ type: 'ball', radius: 0.5 }],
        mass: 2,
        density: 1,
      })
    ).toThrow(/mass or BodyDesc\.density/);
    expect(() => phys.createBody({ kind: 'dynamic', shapes: [] })).toThrow(/non-empty/);
    expect(() => phys.createBody({ kind: 'dynamic', shapes: [{ type: 'ball', radius: 0 }] })).toThrow(
      /radius/
    );
    phys.dispose();
  });

  it('places compound shapes at their offsets', async () => {
    const phys = await createPhysics();
    // Dumbbell: two balls at x = ±1.2, y = 2. Ray straight down between them
    // must miss; rays over the lobes must hit at the lobe tops.
    phys.createBody({
      kind: 'fixed',
      position: { x: 0, y: 2, z: 0 },
      shapes: [
        { type: 'ball', radius: 0.5, offset: { x: -1.2, y: 0, z: 0 } },
        { type: 'ball', radius: 0.5, offset: { x: 1.2, y: 0, z: 0 } },
      ],
    });
    const miss = phys.raycast({ x: 0, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, 10);
    expect(miss).toBeNull();
    const left = phys.raycast({ x: -1.2, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, 10);
    expect(left).not.toBeNull();
    expectNear(left!.distance, 2.5, 1e-3, 'left lobe hit distance');
    phys.dispose();
  });

  it('supports every shape type as colliders', async () => {
    const phys = await createPhysics();
    addFloor(phys);
    // Trimesh is covered separately (helpers.test.ts) as a fixed collider,
    // which is the realistic use for level geometry.
    const kinds = [
      { type: 'ball' as const, radius: 0.5 },
      { type: 'box' as const, halfExtents: { x: 0.5, y: 0.5, z: 0.5 } },
      { type: 'cylinder' as const, halfHeight: 0.5, radius: 0.5 },
      { type: 'capsule' as const, halfHeight: 0.5, radius: 0.5 },
      { type: 'cone' as const, halfHeight: 0.5, radius: 0.5 },
    ];
    const bodies = kinds.map((shape, index) =>
      phys.createBody({
        kind: 'dynamic',
        position: { x: index * 3, y: 1, z: 0 },
        shapes: [shape],
      })
    );
    runSteps(phys, 120);
    for (const body of bodies) {
      // Everything landed on the huge floor and stayed finite.
      const y = body.position().y;
      expect(Number.isFinite(y)).toBe(true);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(5);
    }
    phys.dispose();
  });
});

describe('collision groups', () => {
  it('blocks pairs whose membership/filter do not match and passes the others', async () => {
    const phys = await createPhysics();
    const launchBallToward = async (wallFilter: number): Promise<number> => {
      // Each case gets its own isolated world to keep runs independent.
      const p = await createPhysics();
      // Floor top at y = 1, wall standing on it, ball rolling along the top.
      // Filters must list the *other* body's membership bit for a pair to interact.
      p.createBody({
        kind: 'fixed',
        position: { x: 0, y: 0.5, z: 0 },
        shapes: [{ type: 'box', halfExtents: { x: 20, y: 0.5, z: 20 } }],
        groups: { membership: 1, filter: 3 }, // world, accepts world + ball
        tag: 'floor',
      });
      p.createBody({
        kind: 'fixed',
        position: { x: 3, y: 1.5, z: 0 },
        shapes: [{ type: 'box', halfExtents: { x: 0.25, y: 0.5, z: 2 } }],
        groups: { membership: 1, filter: wallFilter },
        tag: 'wall',
      });
      const ball = p.createBody({
        kind: 'dynamic',
        position: { x: 0, y: 1.2, z: 0 },
        shapes: [{ type: 'ball', radius: 0.2, restitution: 0 }],
        groups: { membership: 2, filter: 1 }, // ball: member of ball, accepts world
      });
      ball.setLinvel({ x: 4, y: 0, z: 0 });
      runSteps(p, 120);
      const x = ball.position().x;
      p.dispose();
      return x;
    };

    const stoppedX = await launchBallToward(2); // wall accepts the ball group
    expect(stoppedX).toBeLessThan(3);

    const passedX = await launchBallToward(4); // wall only accepts 'player'
    expect(passedX).toBeGreaterThan(3.5);
    phys.dispose();
  });
});

describe('raycast', () => {
  it('reports distance, point, normal and body; filter and miss behaviour work', async () => {
    const phys = await createPhysics();
    const floor = addFloor(phys);
    const ball = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 0.3, z: 0 },
      shapes: [{ type: 'ball', radius: 0.1 }],
    });
    runSteps(phys, 60);

    const down = { x: 0, y: -1, z: 0 };
    const hitBall = phys.raycast({ x: 0, y: 1, z: 0 }, down, 10);
    expect(hitBall).not.toBeNull();
    expect(hitBall!.body).toBe(ball);
    expectNear(hitBall!.distance, 1 - 0.3 + 0.1, 0.02, 'ball hit distance');

    const hitFloor = phys.raycast({ x: 0, y: 1, z: 0 }, down, 10, (body) => body === floor);
    expect(hitFloor!.body).toBe(floor);
    expectNear(hitFloor!.distance, 1, 1e-4, 'floor hit distance');
    expectNear(hitFloor!.point.y, 0, 1e-4, 'floor hit point');
    expectNear(hitFloor!.normal.y, 1, 1e-4, 'floor normal y');

    expect(phys.raycast({ x: 0, y: 1, z: 0 }, down, 10, () => false)).toBeNull();
    expect(phys.raycast({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, 10)).toBeNull(); // into the sky

    expect(() => phys.raycast({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }, 10)).toThrow(/non-zero/);
    expect(() => phys.raycast({ x: 0, y: 1, z: 0 }, down, 0)).toThrow(/maxDistance/);
    phys.dispose();
  });
});

describe('step determinism', () => {
  it('two identical worlds stay bit-identical over 300 steps', async () => {
    const buildAndRun = async (): Promise<string> => {
      const phys = await createPhysics();
      addFloor(phys);
      const a = phys.createBody({
        kind: 'dynamic',
        position: { x: -0.3, y: 1.2, z: 0 },
        shapes: [{ type: 'ball', radius: 0.15, restitution: 0.6 }],
      });
      const b = phys.createBody({
        kind: 'dynamic',
        position: { x: 0.3, y: 2, z: 0.2 },
        rotation: { x: 0.1, y: 0.2, z: 0.3, w: 0.9 },
        shapes: [{ type: 'box', halfExtents: { x: 0.2, y: 0.2, z: 0.2 } }],
      });
      a.setLinvel({ x: 0.4, y: 0, z: 0.1 });
      runSteps(phys, 300);
      const fingerprint = JSON.stringify([a.position(), a.rotation(), b.position(), b.rotation()]);
      phys.dispose();
      return fingerprint;
    };
    const first = await buildAndRun();
    const second = await buildAndRun();
    expect(second).toBe(first);
  });
});

describe('kinematic bodies', () => {
  it('kinematicPosition applies the next-kinematic pose on step and ignores collisions', async () => {
    const phys = await createPhysics();
    const platform = phys.createBody({
      kind: 'kinematicPosition',
      position: { x: 0, y: 1, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 1, y: 0.1, z: 1 } }],
    });
    // A heavy ball resting on the platform must not move it (Rapier: kinematic
    // bodies are unaffected by contacts).
    const ball = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 1.5, z: 0 },
      shapes: [{ type: 'ball', radius: 0.2 }],
      mass: 50,
    });
    runSteps(phys, 120);
    expectNear(ball.position().y, 1.3, 0.02, 'ball resting on platform (top y=1.1 + radius 0.2)');
    expectNear(platform.position().x, 0, 1e-6, 'platform unmoved by the ball');

    platform.setTranslation({ x: 2, y: 1, z: 0 });
    // The pose is "next": it only takes effect after the following step.
    expectNear(platform.position().x, 0, 1e-6, 'kinematic pose before step');
    phys.step(DT);
    expectNear(platform.position().x, 2, 1e-6, 'kinematic pose after step');
    phys.dispose();
  });

  it('kinematicVelocity is driven by linear and angular velocity', async () => {
    const phys = await createPhysics();
    const spinner = phys.createBody({
      kind: 'kinematicVelocity',
      position: { x: 0, y: 1, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 0.5, y: 0.1, z: 0.5 } }],
    });
    spinner.setLinvel({ x: 1, y: 0, z: 0 });
    spinner.setAngvel({ x: 0, y: Math.PI, z: 0 });
    runSteps(phys, 60);
    expectNear(spinner.position().x, 1, 0.05, 'kinematic velocity travel after 1s');
    const yaw = Math.atan2(
      2 * (spinner.rotation().w * spinner.rotation().y + spinner.rotation().x * spinner.rotation().z),
      1 - 2 * (spinner.rotation().y ** 2 + spinner.rotation().z ** 2)
    );
    expectNear(yaw, Math.PI, 0.05, 'kinematic yaw after 1s at π rad/s');
    phys.dispose();
  });
});

describe('bind / render interpolation', () => {
  it('interpolates position (lerp) and rotation (slerp) by alpha', async () => {
    const phys = await createPhysics();
    const body = phys.createBody({
      kind: 'kinematicPosition',
      position: { x: 0, y: 0, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 0.5, y: 0.5, z: 0.5 } }],
    });
    const object = new Object3D();
    const unbind = phys.bind(body, object);

    // Move two metres and rotate 90° around Y for the next step.
    const quarter = new Quaternion().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2);
    body.setTranslation({ x: 2, y: 0, z: 0 });
    body.setRotation({ x: quarter.x, y: quarter.y, z: quarter.z, w: quarter.w });
    phys.step(DT);

    phys.render(0);
    expectNear(object.position.x, 0, 1e-6, 'alpha 0 = previous pose');
    phys.render(0.5);
    expectNear(object.position.x, 1, 1e-6, 'alpha 0.5 midpoint');
    const halfYaw = Math.atan2(
      2 * (object.quaternion.w * object.quaternion.y + object.quaternion.x * object.quaternion.z),
      1 - 2 * object.quaternion.y ** 2
    );
    expectNear(halfYaw, Math.PI / 4, 1e-3, 'slerp half of 90°');
    phys.render(1);
    expectNear(object.position.x, 2, 1e-6, 'alpha 1 = current pose');
    expectNear(object.quaternion.w, Math.SQRT1_2, 1e-6, 'yaw 90° quaternion w');

    unbind();
    phys.dispose();
  });

  it('applies the current pose immediately on bind', async () => {
    const phys = await createPhysics();
    const body = phys.createBody({
      kind: 'fixed',
      position: { x: 3, y: 4, z: 5 },
      shapes: [{ type: 'box', halfExtents: { x: 1, y: 1, z: 1 } }],
    });
    const object = new Object3D();
    phys.bind(body, object);
    expectNear(object.position.y, 4, 1e-6, 'bound object pose');
    phys.dispose();
  });
});

describe('removeBody and dispose', () => {
  it('removes bodies, invalidates their wrappers and unbinds render targets', async () => {
    const phys = await createPhysics();
    addFloor(phys);
    const a = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 1, z: 0 },
      shapes: [{ type: 'ball', radius: 0.2 }],
    });
    const b = phys.createBody({
      kind: 'dynamic',
      position: { x: 2, y: 1, z: 0 },
      shapes: [{ type: 'ball', radius: 0.2 }],
    });
    expect(phys.count).toBe(3);

    const object = new Object3D();
    phys.bind(a, object);

    phys.removeBody(a);
    expect(phys.count).toBe(2);
    expect(() => a.position()).toThrow(/removed from the physics world/);
    expect(() => phys.removeBody(a)).toThrow(/removed from the physics world/);

    runSteps(phys, 30); // must not throw via stale bindings or events
    phys.render(1);
    expectNear(object.position.x, 0, 1e-6, 'binding stopped at the removal pose');
    expect(b.position().y).toBeLessThan(1);
    phys.dispose();
  });

  it('disposes idempotently and makes later calls fail with a clear error', async () => {
    const phys = await createPhysics();
    const body = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 1, z: 0 },
      shapes: [{ type: 'ball', radius: 0.2 }],
    });
    phys.dispose();
    phys.dispose(); // no-op
    expect(() => phys.step(DT)).toThrow(/disposed/);
    expect(() => phys.count).toThrow(/disposed/);
    expect(() => body.position()).toThrow(/disposed/);
  });
});

describe('CCD', () => {
  it('a fast small ball with CCD lands on a thin plate instead of passing it', async () => {
    const phys = await createPhysics();
    // Plate: 0.04 thick, top at y = 0. The ball moves ~0.5 m per step, far
    // more than the plate thickness, so without contact tracking it would
    // jump past it within one step. (Rapier 0.21's speculative contacts also
    // catch this in practice; CCD guarantees the trajectory is swept.)
    phys.createBody({
      kind: 'fixed',
      position: { x: 0, y: -0.02, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 1, y: 0.02, z: 1 } }],
    });
    const ball = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 3.37, z: 0 }, // deliberately off-grid for 0.5 m steps
      shapes: [{ type: 'ball', radius: 0.05, restitution: 0 }],
      ccd: true,
    });
    ball.setLinvel({ x: 0, y: -30, z: 0 });
    runSteps(phys, 90);
    const y = ball.position().y;
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(0.2);
    phys.dispose();
  });
});
