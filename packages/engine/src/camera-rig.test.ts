// @vitest-environment jsdom
import * as THREE from 'three';
import type { Stage } from '@polyforge/game-sdk';
import { createMockStage } from '@polyforge/game-sdk/testing';
import { describe, expect, it } from 'vitest';
import { createCameraRig } from './camera-rig';

const STEP = 1 / 60;

function makeRig(stage: Stage = createMockStage(), getTrauma?: () => number) {
  return { stage, rig: createCameraRig(stage, getTrauma ? { getTrauma } : {}) };
}

describe('createCameraRig.setPose', () => {
  it('snaps immediately when immediate is true (the default)', () => {
    const { stage, rig } = makeRig();
    rig.setPose({ x: 5, y: 6, z: 7 }, { x: 0, y: 1, z: 0 }, true);
    rig.update(STEP);
    expect(stage.camera.position.x).toBeCloseTo(5, 6);
    expect(stage.camera.position.y).toBeCloseTo(6, 6);
    expect(stage.camera.position.z).toBeCloseTo(7, 6);
    // Looking straight at (0,1,0) from (5,6,7): view direction is towards it.
    const dir = stage.camera.getWorldDirection(new THREE.Vector3());
    const expected = new THREE.Vector3(0, 1, 0).sub(stage.camera.position).normalize();
    expect(dir.angleTo(expected)).toBeLessThan(1e-4);
  });

  it('eases towards the pose when immediate is false', () => {
    const { stage, rig } = makeRig();
    rig.setPose({ x: 10, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, false);
    rig.update(STEP);
    // 1 - exp(-8/60) ≈ 0.125 of the way after one 60 Hz frame.
    const expectedFraction = 1 - Math.exp(-8 * STEP);
    expect(stage.camera.position.x).toBeCloseTo(10 * expectedFraction, 2);
  });

  it('is frame-rate independent: big steps cover the same distance as many small ones', () => {
    const slow = makeRig();
    slow.rig.setPose({ x: 20, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, false);
    const fast = makeRig();
    fast.rig.setPose({ x: 20, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, false);
    for (let i = 0; i < 30; i++) slow.rig.update(2 * STEP);
    for (let i = 0; i < 60; i++) fast.rig.update(STEP);
    expect(slow.stage.camera.position.x).toBeCloseTo(fast.stage.camera.position.x, 2);
  });
});

describe('createCameraRig.follow', () => {
  it('eases the camera to target + offset and looks at target + lookOffset', () => {
    const { stage, rig } = makeRig();
    const target = new THREE.Object3D();
    target.position.set(100, 2, 4);
    rig.follow(target, { offset: { x: 0, y: 4, z: 8 }, lookOffset: { x: 0, y: 1, z: 0 } });
    for (let i = 0; i < 200; i++) rig.update(STEP);
    expect(stage.camera.position.x).toBeCloseTo(100, 3);
    expect(stage.camera.position.y).toBeCloseTo(6, 3);
    expect(stage.camera.position.z).toBeCloseTo(12, 3);
    const dir = stage.camera.getWorldDirection(new THREE.Vector3());
    const expected = new THREE.Vector3(100, 3, 4).sub(stage.camera.position).normalize();
    expect(dir.angleTo(expected)).toBeLessThan(1e-3);
  });

  it('tracks a moving Object3D and reads world positions (not local)', () => {
    const { stage, rig } = makeRig();
    const parent = new THREE.Object3D();
    const child = new THREE.Object3D();
    child.position.set(10, 0, 0); // local offset inside the parent
    parent.add(child);
    parent.position.set(0, 0, 50);
    parent.updateMatrixWorld(true);
    rig.follow(child, { offset: { x: 0, y: 2, z: 6 } });
    for (let i = 0; i < 300; i++) rig.update(STEP);
    expect(stage.camera.position.x).toBeCloseTo(10, 2);
    expect(stage.camera.position.z).toBeCloseTo(56, 2);
  });

  it('supports function targets', () => {
    const { stage, rig } = makeRig();
    let pos = { x: 0, y: 0, z: 0 };
    rig.follow(() => pos, { offset: { x: 0, y: 0, z: 5 }, damping: 1000 });
    rig.update(STEP);
    pos = { x: 3, y: 0, z: 0 };
    rig.update(STEP); // high damping ≈ snap
    expect(stage.camera.position.x).toBeCloseTo(3, 3);
    expect(stage.camera.position.z).toBeCloseTo(5, 3);
  });

  it('stopFollowing freezes the pose at the last desired position', () => {
    const { stage, rig } = makeRig();
    const target = new THREE.Object3D();
    rig.follow(target, { offset: { x: 0, y: 0, z: 5 }, damping: 1000 });
    rig.update(STEP);
    rig.stopFollowing();
    target.position.set(500, 0, 0);
    rig.update(STEP);
    expect(stage.camera.position.x).toBeCloseTo(0, 5);
  });

  it('damping option controls the approach rate', () => {
    const { stage, rig } = makeRig();
    const target = new THREE.Object3D();
    target.position.set(10, 0, 0);
    rig.follow(target, { offset: { x: 0, y: 0, z: 0 }, damping: 2 });
    rig.update(STEP);
    const expectedFraction = 1 - Math.exp(-2 * STEP);
    expect(stage.camera.position.x).toBeCloseTo(10 * expectedFraction, 3);
  });
});

describe('createCameraRig FOV', () => {
  it('setFov eases smoothly and settles exactly', () => {
    const { stage, rig } = makeRig();
    const startFov = stage.camera.fov;
    rig.setFov(90);
    rig.update(STEP);
    const moved = stage.camera.fov;
    expect(moved).toBeGreaterThan(startFov);
    expect(moved).toBeLessThan(90);
    for (let i = 0; i < 240; i++) rig.update(STEP);
    expect(stage.camera.fov).toBeCloseTo(90, 4);
  });

  it('follow fov option drives the target fov', () => {
    const { stage, rig } = makeRig();
    const target = new THREE.Object3D();
    rig.follow(target, { offset: { x: 0, y: 0, z: 5 }, fov: 40 });
    for (let i = 0; i < 300; i++) rig.update(STEP);
    expect(stage.camera.fov).toBeCloseTo(40, 4);
  });
});

describe('createCameraRig trauma shake', () => {
  it('does not move the camera at all without trauma', () => {
    const { stage, rig } = makeRig();
    rig.setPose({ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: 0 }, true);
    for (let i = 0; i < 10; i++) rig.update(STEP);
    expect(stage.camera.position.x).toBeCloseTo(1, 8);
    expect(stage.camera.position.y).toBeCloseTo(2, 8);
    expect(stage.camera.position.z).toBeCloseTo(3, 8);
  });

  it('shakes only while trauma is present and does not feed back into the smoothed state', () => {
    let trauma = 0;
    const { stage, rig } = makeRig(undefined, () => trauma);
    rig.setPose({ x: 0, y: 0, z: 10 }, { x: 0, y: 0, z: 0 }, true);
    rig.update(STEP);
    const base = stage.camera.position.clone();

    trauma = 1;
    rig.update(STEP);
    const shaken = stage.camera.position.clone();
    expect(shaken.distanceTo(base)).toBeGreaterThan(1e-4);

    trauma = 0;
    rig.update(STEP);
    // Shake never contaminates the smoothed state: one clean frame restores it.
    expect(stage.camera.position.distanceTo(base)).toBeLessThan(1e-9);
  });

  it('scales the offset with trauma² — halving trauma quarters the offset', () => {
    const run = (maxTrauma: number): THREE.Vector3 => {
      const stage = createMockStage();
      const rig = createCameraRig(stage, { getTrauma: () => maxTrauma });
      rig.setPose({ x: 0, y: 0, z: 10 }, { x: 0, y: 0, z: 0 }, true);
      rig.update(STEP);
      const base = stage.camera.position.clone();
      rig.update(STEP); // shakeTime advances identically in both runs
      return stage.camera.position.clone().sub(base);
    };
    const full = run(1);
    const half = run(0.5);
    // Same phase, so the ratio must be the squared amplitude ratio.
    expect(half.x).toBeCloseTo(full.x * 0.25, 6);
    expect(half.y).toBeCloseTo(full.y * 0.25, 6);
    // At least one axis actually moved for trauma 1 (sines are not all zero).
    expect(Math.max(Math.abs(full.x), Math.abs(full.y))).toBeGreaterThan(0);
  });
});
