import type { PhysicsWorld, RigidBody } from '@polyforge/game-sdk';
import { describe, expect, it } from 'vitest';
import { createRaycastVehicle, type RaycastVehicle } from './vehicle';
import { createPhysics, expectNear, runSteps, yawOf } from './testSupport';

interface CarRig {
  ground: RigidBody;
  chassis: RigidBody;
  car: RaycastVehicle;
  /** Applies an engine force to the driving (front) wheels, 0 elsewhere. */
  drive(force: number): void;
}

/** The car used across these tests: ~400 kg box chassis, four 0.3 m wheels, front-wheel drive and steering. */
function buildCar(phys: PhysicsWorld): CarRig {
  const ground = phys.createBody({
    kind: 'fixed',
    position: { x: 0, y: -0.5, z: 0 },
    shapes: [{ type: 'box', halfExtents: { x: 80, y: 0.5, z: 80 }, friction: 1.0 }],
    tag: 'ground',
  });
  const chassis = phys.createBody({
    kind: 'dynamic',
    position: { x: 0, y: 1.0, z: 0 },
    shapes: [{ type: 'box', halfExtents: { x: 0.8, y: 0.25, z: 1.6 }, friction: 0.3 }],
    mass: 400,
    angularDamping: 1.0,
    tag: 'chassis',
  });
  const car = createRaycastVehicle(phys, {
    chassis,
    wheels: [
      {
        connectionPoint: { x: 0.75, y: 0, z: 1.2 },
        suspensionRestLength: 0.3,
        radius: 0.3,
        steering: true,
        driven: true,
        braked: true,
      },
      {
        connectionPoint: { x: -0.75, y: 0, z: 1.2 },
        suspensionRestLength: 0.3,
        radius: 0.3,
        steering: true,
        driven: true,
        braked: true,
      },
      { connectionPoint: { x: 0.75, y: 0, z: -1.2 }, suspensionRestLength: 0.3, radius: 0.3, braked: true },
      { connectionPoint: { x: -0.75, y: 0, z: -1.2 }, suspensionRestLength: 0.3, radius: 0.3, braked: true },
    ],
    upAxis: 1,
    forwardAxis: 2,
    // Suspension tuned for a ~400 kg car; Rapier's defaults (stiffness 5.88,
    // maxSuspensionForce 6000) sag badly at this weight — see the README.
    suspension: {
      suspensionStiffness: 30,
      suspensionCompression: 4.4,
      suspensionRelaxation: 4.4,
      maxSuspensionTravel: 0.35,
      maxSuspensionForce: 20000,
      frictionSlip: 10.5,
    },
  });
  return {
    ground,
    chassis,
    car,
    drive(force: number) {
      car.setEngineForce(force);
    },
  };
}

async function settle(phys: PhysicsWorld, car: RaycastVehicle): Promise<void> {
  car.setBrake(500);
  runSteps(phys, 30); // suspension settles onto the ground
  car.setBrake(0);
}

describe('createRaycastVehicle', () => {
  it('drives forward on the ground plane with all wheels grounded', async () => {
    const phys = await createPhysics();
    const { ground, chassis, car, drive } = buildCar(phys);
    settle(phys, car);
    for (let i = 0; i < car.wheelCount; i++) {
      const state = car.wheelState(i);
      expect(state.grounded, `wheel ${i} grounded after settling`).toBe(true);
      expect(state.groundBody?.handle).toBe(ground.handle);
      expect(state.contactNormal!.y).toBeGreaterThan(0.9);
    }

    drive(1200);
    runSteps(phys, 180); // 3 s of driving
    const position = chassis.position();
    expect(position.z).toBeGreaterThan(3); // forward = +z
    expect(car.speed).toBeGreaterThan(3);
    // Under sustained acceleration the front pair unloads; the rear wheels
    // must stay planted. Use a rear wheel for the contact assertions.
    const rear = car.wheelState(2);
    expect(rear.grounded).toBe(true);
    expect(rear.suspensionCompression).toBeGreaterThan(0);
    expect(rear.rotation).not.toBe(0); // wheels are rolling
    expect(chassis.position().y).toBeLessThan(2); // not flying off the track
    phys.dispose();
  });

  it('steering changes the heading', async () => {
    const phys = await createPhysics();
    const { car, drive } = buildCar(phys);
    settle(phys, car);
    drive(1200);
    car.setSteering(0.35); // front wheels only
    runSteps(phys, 120);
    const yaw = yawOf(car.chassis.rotation());
    expect(Math.abs(yaw)).toBeGreaterThan(0.1); // clearly no longer heading +z
    phys.dispose();
  });

  it('braking stops the car faster than coasting', async () => {
    const speedAfter = async (brake: number): Promise<number> => {
      const phys = await createPhysics();
      const { car, drive } = buildCar(phys);
      settle(phys, car);
      drive(1200);
      runSteps(phys, 120); // reach speed
      car.setEngineForce(0);
      car.setBrake(brake);
      runSteps(phys, 90); // 1.5 s of braking or coasting
      const speed = car.speed;
      phys.dispose();
      return speed;
    };
    const coasting = await speedAfter(0);
    const braking = await speedAfter(4000);
    expect(coasting).toBeGreaterThan(3);
    expect(braking).toBeLessThan(2); // ~4000 N·s across four wheels stops it
    expect(braking).toBeLessThan(coasting);
  });

  it('exposes per-wheel state for rendering and audio', async () => {
    const phys = await createPhysics();
    const { car } = buildCar(phys);
    settle(phys, car);
    car.setEngineForce(600);
    runSteps(phys, 30);
    const rear = car.wheelState(2);
    expect(rear.index).toBe(2);
    expect(rear.grounded).toBe(true);
    expect(rear.suspensionLength).not.toBeNull();
    expect(rear.suspensionCompression).toBeGreaterThanOrEqual(0);
    expect(rear.suspensionForce).toBeGreaterThan(0); // carrying part of the car
    expect(rear.steering).toBe(0);

    car.setSteering(0.2);
    runSteps(phys, 1);
    expectNear(car.wheelState(0).steering, 0.2, 1e-6, 'steered front wheel');
    expectNear(car.wheelState(2).steering, 0, 1e-6, 'rear wheels ignore steering');
    expect(car.wheelState(2).contactPoint).not.toBeNull();
    phys.dispose();
  });

  it('rejects invalid chassis and wheel indices, and dispose is final', async () => {
    const phys = await createPhysics();
    const kinematic = phys.createBody({
      kind: 'kinematicPosition',
      position: { x: 0, y: 1, z: 0 },
      shapes: [{ type: 'box', halfExtents: { x: 0.5, y: 0.5, z: 0.5 } }],
    });
    expect(() =>
      createRaycastVehicle(phys, {
        chassis: kinematic,
        wheels: [{ connectionPoint: { x: 0, y: 0, z: 0 }, suspensionRestLength: 0.3, radius: 0.3 }],
      })
    ).toThrow(/dynamic/);
    expect(() =>
      createRaycastVehicle(phys, {
        chassis: phys.createBody({ kind: 'dynamic', shapes: [{ type: 'ball', radius: 0.5 }] }),
        wheels: [],
      })
    ).toThrow(/at least one wheel/);

    const { car } = buildCar(phys);
    expect(() => car.setSteering(0.1, [99])).toThrow(/out of range/);
    expect(() => car.wheelState(9)).toThrow(/out of range/);
    car.dispose();
    car.dispose(); // idempotent
    expect(() => car.setSteering(0)).toThrow(/disposed/);
    expect(() => car.wheelState(0)).toThrow(/disposed/);
    phys.dispose();
  });
});
