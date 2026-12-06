import { describe, expect, it } from 'vitest';
import { createCharacterController } from './character';
import { createPhysics, expectNear, runSteps } from './testSupport';

const DT = 1 / 60;

/** A capsule character standing on a floor whose top is at y = 0. */
function buildCharacter(phys: Parameters<typeof createCharacterController>[0], autostepMaxHeight = 0.5) {
  phys.createBody({
    kind: 'fixed',
    position: { x: 0, y: -0.5, z: 0 },
    shapes: [{ type: 'box', halfExtents: { x: 40, y: 0.5, z: 20 } }],
    tag: 'floor',
  });
  const body = phys.createBody({
    kind: 'kinematicPosition',
    position: { x: 0, y: 0.92, z: 0 },
    shapes: [{ type: 'capsule', halfHeight: 0.5, radius: 0.4 }],
    tag: 'player',
  });
  const controller = createCharacterController(phys, {
    body,
    autostep: { maxHeight: autostepMaxHeight, minWidth: 0.2 },
    maxSlopeClimbAngle: Math.PI / 6, // 30°
    // No snap-to-ground here: while climbing a ledge it would pull the
    // character back down to the floor it just left.
  });
  return { body, controller };
}

/** Walks by calling move once per simulation step, then stepping the world. */
function walk(
  phys: Parameters<typeof runSteps>[0],
  controller: { move(t: { x: number; y: number; z: number }): unknown },
  steps: number,
  dx = 0.05
): void {
  for (let i = 0; i < steps; i++) {
    controller.move({ x: dx, y: 0, z: 0 });
    phys.step(DT);
  }
}

/** Adds an inclined box whose top surface crosses y = 0 at x = 0.5, rising along +x. */
function addRamp(phys: Parameters<typeof runSteps>[0], angle: number): void {
  const hx = 3;
  const hy = 0.15;
  phys.createBody({
    kind: 'fixed',
    position: {
      x: 0.5 + hx * Math.cos(angle) + hy * Math.sin(angle),
      y: hx * Math.sin(angle) - hy * Math.cos(angle),
      z: 0,
    },
    rotation: { x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) },
    shapes: [{ type: 'box', halfExtents: { x: hx, y: hy, z: 2 } }],
    tag: 'ramp',
  });
}

async function walkToRamp(angle: number): Promise<{ x: number; y: number }> {
  const phys = await createPhysics();
  const { body, controller } = buildCharacter(phys);
  addRamp(phys, angle);
  walk(phys, controller, 240);
  const result = { x: body.position().x, y: body.position().y };
  phys.dispose();
  return result;
}

describe('createCharacterController', () => {
  it('walks on flat ground and reports grounded', async () => {
    const phys = await createPhysics();
    const { body, controller } = buildCharacter(phys);
    let everGrounded = false;
    for (let i = 0; i < 120; i++) {
      const result = controller.move({ x: 0.05, y: 0, z: 0 });
      everGrounded ||= result.grounded;
      phys.step(DT);
    }
    expect(everGrounded).toBe(true);
    expect(controller.grounded()).toBe(true);
    expectNear(body.position().x, 6, 0.25, 'walk distance');
    expectNear(body.position().y, 0.92, 0.06, 'stays on the floor');
    phys.dispose();
  });

  it('is blocked by a wall without penetrating it', async () => {
    const phys = await createPhysics();
    const { body, controller } = buildCharacter(phys);
    // Wall face at x = 2.
    phys.createBody({
      kind: 'fixed',
      position: { x: 2.25, y: 1.5, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 0.25, y: 1.5, z: 2 } }],
      tag: 'wall',
    });
    let collisions = 0;
    for (let i = 0; i < 90; i++) {
      const result = controller.move({ x: 0.05, y: 0, z: 0 });
      collisions = Math.max(collisions, result.collisions);
      phys.step(DT);
    }
    expect(collisions).toBeGreaterThanOrEqual(1);
    const x = body.position().x;
    expect(x).toBeLessThan(1.68); // face 2.0 - radius 0.4 - offset
    expect(x).toBeGreaterThan(1.2); // but it got close
    expect(controller.grounded()).toBe(true);
    phys.dispose();
  });

  it('steps up onto a small ledge (autostep)', async () => {
    const phys = await createPhysics();
    const { body, controller } = buildCharacter(phys, 0.4);
    // Ledge 0.25 high, top at y = 0.25, starting at x = 1.
    phys.createBody({
      kind: 'fixed',
      position: { x: 2.5, y: 0.125, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 1.5, y: 0.125, z: 2 } }],
      tag: 'ledge',
    });
    walk(phys, controller, 70); // stays on the 3 m long ledge
    const x = body.position().x;
    expect(x).toBeGreaterThan(2.5); // on top of the ledge
    expect(x).toBeLessThan(4); // has not walked off its far end
    expectNear(body.position().y, 0.25 + 0.92, 0.05, 'standing on the ledge');
    expect(controller.grounded()).toBe(true);
    phys.dispose();
  });

  it('climbs a gentle slope but is blocked by one steeper than maxSlopeClimbAngle', async () => {
    const gentle = await walkToRamp((15 * Math.PI) / 180);
    expect(gentle.y).toBeGreaterThan(1.2); // climbed the 15° slope
    expect(gentle.x).toBeGreaterThan(2.5);

    const steep = await walkToRamp((40 * Math.PI) / 180);
    expect(steep.y).toBeLessThan(1.1); // never got up on the 40° slope
    expect(steep.x).toBeLessThan(2.2); // blocked near its base
  });

  it('pushes a dynamic box out of the way', async () => {
    const phys = await createPhysics();
    const { controller } = buildCharacter(phys);
    const crate = phys.createBody({
      kind: 'dynamic',
      position: { x: 0.9, y: 0.35, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 0.3, y: 0.35, z: 0.3 }, friction: 0.6 }],
      tag: 'crate',
    });
    runSteps(phys, 30); // crate settles on the floor
    const x0 = crate.position().x;
    walk(phys, controller, 90);
    expect(crate.position().x).toBeGreaterThan(x0 + 0.2); // shoved along +x
    phys.dispose();
  });

  it('rejects non-kinematic bodies and dispose is final', async () => {
    const phys = await createPhysics();
    const dynamic = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 1, z: 0 },
      shapes: [{ type: 'capsule', halfHeight: 0.5, radius: 0.4 }],
    });
    expect(() => createCharacterController(phys, { body: dynamic })).toThrow(/kinematicPosition/);

    const { body, controller } = buildCharacter(phys);
    controller.dispose();
    controller.dispose(); // idempotent
    expect(() => controller.move({ x: 0.01, y: 0, z: 0 })).toThrow(/disposed/);
    expect(() => controller.grounded()).toThrow(/disposed/);
    expect(body.kind).toBe('kinematicPosition'); // the body itself is untouched
    phys.dispose();
  });
});
