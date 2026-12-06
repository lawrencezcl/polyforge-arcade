import { describe, expect, it } from 'vitest';
import type { PhysicsEvent } from '@polyforge/game-sdk';
import { createPhysics, runSteps } from './testSupport';

describe('collision events', () => {
  it('fires collisionStart once with a positive impulse, then collisionEnd on separation', async () => {
    const phys = await createPhysics();
    phys.createBody({
      kind: 'fixed',
      position: { x: 0, y: -0.5, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 10, y: 0.5, z: 10 } }],
    });
    const ball = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 1.5, z: 0 },
      shapes: [{ type: 'ball', radius: 0.1, restitution: 0.9 }],
      canSleep: false,
    });

    const events: PhysicsEvent[] = [];
    const cancel = phys.onEvent((event) => events.push(event));
    // Callbacks are synchronous inside step(): the event list is complete
    // by the time step() returns.
    runSteps(phys, 240);
    cancel();

    const starts = events.filter((event) => event.type === 'collisionStart');
    const ends = events.filter((event) => event.type === 'collisionEnd');
    expect(starts.length).toBeGreaterThanOrEqual(1);
    expect(ends.length).toBeGreaterThanOrEqual(1);

    const first = starts[0]!;
    expect(first.a === ball || first.b === ball).toBe(true);
    if (first.type === 'collisionStart') {
      expect(first.impulse).toBeGreaterThan(0);
    }

    // Events fire between the bounce apexes: before the first end event the
    // ball has left the floor at least once.
    const firstEndIndex = events.findIndex((event) => event.type === 'collisionEnd');
    const firstStartIndex = events.findIndex((event) => event.type === 'collisionStart');
    expect(firstEndIndex).toBeGreaterThan(firstStartIndex);
    phys.dispose();
  });

  it('a faster impact produces a larger impulse estimate', async () => {
    const impactImpulse = async (dropHeight: number): Promise<number> => {
      const phys = await createPhysics();
      phys.createBody({
        kind: 'fixed',
        position: { x: 0, y: -0.5, z: 0 },
        shapes: [{ type: 'box', halfExtents: { x: 10, y: 0.5, z: 10 } }],
      });
      phys.createBody({
        kind: 'dynamic',
        position: { x: 0, y: dropHeight, z: 0 },
        shapes: [{ type: 'ball', radius: 0.1, restitution: 0 }],
      });
      let impulse = 0;
      const cancel = phys.onEvent((event) => {
        if (event.type === 'collisionStart' && impulse === 0) impulse = event.impulse;
      });
      runSteps(phys, 120);
      cancel();
      phys.dispose();
      return impulse;
    };

    const slow = await impactImpulse(0.5);
    const fast = await impactImpulse(2.0);
    expect(slow).toBeGreaterThan(0);
    expect(fast).toBeGreaterThan(slow * 1.5); // ~2x impact speed -> ~2x impulse
  });
});

describe('sensor events', () => {
  it('fires sensorEnter and sensorExit without resolving contact', async () => {
    const phys = await createPhysics();
    phys.createBody({
      kind: 'fixed',
      position: { x: 0, y: -0.5, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 10, y: 0.5, z: 10 } }],
    });
    const sensor = phys.createBody({
      kind: 'fixed',
      position: { x: 0, y: 1, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 0.5, y: 0.5, z: 0.5 }, sensor: true }],
      tag: 'goal',
    });
    const ball = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 3, z: 0 },
      shapes: [{ type: 'ball', radius: 0.1, restitution: 0 }],
      tag: 'ball',
    });

    const events: PhysicsEvent[] = [];
    const cancel = phys.onEvent((event) => events.push(event));
    runSteps(phys, 180);
    cancel();

    const enters = events.filter((event) => event.type === 'sensorEnter');
    const exits = events.filter((event) => event.type === 'sensorExit');
    expect(enters.length).toBeGreaterThanOrEqual(1);
    expect(exits.length).toBeGreaterThanOrEqual(1);

    const firstEnter = enters[0]!;
    expect(firstEnter.type === 'sensorEnter' && (firstEnter.a === ball || firstEnter.b === ball)).toBe(true);
    expect(firstEnter.type === 'sensorEnter' && (firstEnter.a === sensor || firstEnter.b === sensor)).toBe(
      true
    );
    expect(events.findIndex((event) => event.type === 'sensorEnter')).toBeLessThan(
      events.findIndex((event) => event.type === 'sensorExit')
    );

    // Sensors do not stop the ball: it passed through and rests on the floor.
    expect(ball.position().y).toBeLessThan(0.5);
    // The sensor pair produced sensor events, not collision events.
    const collisionsWithSensor = events.filter(
      (event) => event.type === 'collisionStart' && (event.a === sensor || event.b === sensor)
    );
    expect(collisionsWithSensor).toHaveLength(0);
    phys.dispose();
  });

  it('stopped events after removeBody never reference the removed wrapper', async () => {
    const phys = await createPhysics();
    phys.createBody({
      kind: 'fixed',
      position: { x: 0, y: -0.5, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 10, y: 0.5, z: 10 } }],
    });
    const ball = phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 1.2, z: 0 },
      shapes: [{ type: 'ball', radius: 0.1 }],
    });
    // Overlap the ball with a sensor, then remove the ball.
    const sensor = phys.createBody({
      kind: 'fixed',
      position: { x: 0, y: 1.2, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 0.5, y: 0.5, z: 0.5 }, sensor: true }],
    });
    runSteps(phys, 10);
    phys.removeBody(ball);
    expect(phys.count).toBe(2);

    const events: PhysicsEvent[] = [];
    const cancel = phys.onEvent((event) => events.push(event));
    runSteps(phys, 30);
    cancel();
    for (const event of events) {
      expect(event.a === ball || event.b === ball).toBe(false);
      if (event.type === 'sensorEnter' || event.type === 'sensorExit') {
        expect(event.a === sensor || event.b === sensor).toBe(true);
        expect(event.a === null || event.b === null).toBe(true); // removed side surfaces as null
      }
    }
    phys.dispose();
  });
});

describe('onEvent', () => {
  it('unsubscribe stops delivery', async () => {
    const phys = await createPhysics();
    phys.createBody({
      kind: 'fixed',
      position: { x: 0, y: -0.5, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 10, y: 0.5, z: 10 } }],
    });
    phys.createBody({
      kind: 'dynamic',
      position: { x: 0, y: 1.5, z: 0 },
      shapes: [{ type: 'ball', radius: 0.1 }],
    });
    let calls = 0;
    const cancel = phys.onEvent(() => calls++);
    cancel();
    cancel(); // idempotent
    runSteps(phys, 120);
    expect(calls).toBe(0);
    phys.dispose();
  });
});
