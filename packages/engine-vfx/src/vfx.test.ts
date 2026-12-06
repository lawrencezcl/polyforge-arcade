import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createFxKit } from '@polyforge/engine-vfx';
import { createMockFx, createMockStage } from '@polyforge/game-sdk/testing';
import type { FxKit } from '@polyforge/game-sdk';
import { ParticlePool, createChipMaterial, createSparkMaterial } from './particles';
import type { ParticleInit } from './particles';
import type { FxKitBurstOptions } from './index';

/** A kit typed with the additive extras createFxKit really returns. */
type RealFxKit = Omit<FxKit, 'burst'> & {
  burst(opts: FxKitBurstOptions): void;
  setQuality(tier: 'low' | 'medium' | 'high'): void;
  readonly quality: 'low' | 'medium' | 'high';
  readonly pools: { sparks: ParticlePool; chips: ParticlePool };
};

const makeKit = (reducedMotion = false): { fx: RealFxKit; stage: ReturnType<typeof createMockStage> } => {
  const stage = createMockStage();
  const fx = createFxKit(stage, { overlay: {} as HTMLElement, reducedMotion }) as RealFxKit;
  return { fx, stage };
};

const init = (patch: Partial<ParticleInit> = {}): ParticleInit => ({
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  lifetime: 1,
  size: 0.1,
  widthScale: 1,
  heightScale: 1,
  gravity: 0,
  drag: 0,
  spin: 0,
  color: new THREE.Color(0xffffff),
  ...patch,
});

describe('ParticlePool', () => {
  const identity = new THREE.Quaternion();

  it('integrates gravity and drag exactly', () => {
    const pool = new ParticlePool(8, createSparkMaterial(new THREE.Texture()), {});
    pool.spawnRaw(init({ vy: 2, gravity: 10 }));
    pool.spawnRaw(init({ vx: 2, drag: 2 }));
    pool.update(0.1, identity);
    const falling = pool.debugState(0);
    // vy = 2 - 10*0.1 = 1, then y += 1*0.1 (drag 0 leaves velocity untouched)
    expect(falling.vy).toBeCloseTo(1, 6);
    expect(falling.y).toBeCloseTo(0.1, 6);
    const damped = pool.debugState(1);
    // vx = 2 * (1 - 2*0.1) = 1.6, x += 1.6*0.1
    expect(damped.vx).toBeCloseTo(1.6, 6);
    expect(damped.x).toBeCloseTo(0.16, 6);
    pool.dispose();
  });

  it('recycles particles when their lifetime ends', () => {
    const pool = new ParticlePool(8, createSparkMaterial(new THREE.Texture()), {});
    pool.spawnRaw(init({ lifetime: 0.25 }));
    expect(pool.active).toBe(1);
    pool.update(0.2, identity);
    expect(pool.active).toBe(1);
    pool.update(0.1, identity);
    expect(pool.active).toBe(0);
    expect(pool.debugState(0).alive).toBe(false);
    pool.dispose();
  });

  it('recycles the oldest particle when full instead of throwing', () => {
    const pool = new ParticlePool(4, createSparkMaterial(new THREE.Texture()), {});
    pool.spawn({ position: { x: 0, y: 0, z: 0 } }, 10);
    expect(pool.active).toBe(4);
    pool.dispose();
  });

  it('writes matrices and colours only for alive instances', () => {
    const material = createChipMaterial(new THREE.Texture());
    const pool = new ParticlePool(4, material, { spin: true, anisotropic: true });
    pool.spawnRaw(init({ color: new THREE.Color(0xff0000) }));
    pool.update(0, identity);
    const color = pool.mesh.instanceColor;
    expect(color?.getX(0)).toBeGreaterThan(0);
    // Dead instance stays at zero scale.
    const m = new THREE.Matrix4();
    pool.mesh.getMatrixAt(1, m);
    expect(m.equals(new THREE.Matrix4().makeScale(0, 0, 0))).toBe(true);
    pool.dispose();
  });

  it('spawns deterministic samples with an injected rng', () => {
    let flip = false;
    const pool = new ParticlePool(16, createSparkMaterial(new THREE.Texture()), { fadeColor: true }, () => {
      flip = !flip;
      return flip ? 0.5 : 0.25;
    });
    pool.spawn({ position: { x: 1, y: 2, z: 3 }, speed: 4, size: 0.1, lifetime: 1, spread: 1 }, 6);
    expect(pool.active).toBe(6);
    for (let i = 0; i < 6; i++) {
      const state = pool.debugState(i);
      // Positions start within the spawn jitter of the requested origin.
      expect(Math.hypot(state.x - 1, state.y - 2, state.z - 3)).toBeLessThan(0.05);
      // Speed is the mean times 0.5..1.5.
      const speed = Math.hypot(state.vx, state.vy, state.vz);
      expect(speed).toBeGreaterThan(1.9);
      expect(speed).toBeLessThan(6.1);
    }
    pool.dispose();
  });
});

describe('createFxKit', () => {
  it('splits a mixed burst between sparks and chips', () => {
    const { fx } = makeKit();
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 24 });
    expect(fx.pools.sparks.active).toBe(15); // ceil(24 * 0.6)
    expect(fx.pools.chips.active).toBe(9); // floor(24 * 0.4)
    fx.dispose();
  });

  it('honours the material override', () => {
    const { fx } = makeKit();
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 10, material: 'chip' });
    expect(fx.pools.sparks.active).toBe(0);
    expect(fx.pools.chips.active).toBe(10);
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 6, material: 'spark' });
    expect(fx.pools.sparks.active).toBe(6);
    fx.dispose();
  });

  it('halves burst counts under reduced motion', () => {
    const { fx } = makeKit(true);
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 24 });
    expect(fx.pools.sparks.active).toBe(8); // ceil(12 * 0.6)
    expect(fx.pools.chips.active).toBe(4); // floor(12 * 0.4)
    fx.dispose();
  });

  it('scales spawn counts and pool size by the quality tier', () => {
    const { fx, stage } = makeKit();
    fx.setQuality('low');
    const meshes = stage.root.children.filter(
      (child): child is THREE.InstancedMesh => (child as THREE.InstancedMesh).isInstancedMesh === true
    );
    const capacity = meshes.reduce((sum, mesh) => sum + mesh.count, 0);
    expect(capacity).toBe(256);
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 24 });
    expect(fx.pools.sparks.active + fx.pools.chips.active).toBe(8); // round(24 * 0.35)
    fx.dispose();
  });

  it('never exceeds the pool capacity', () => {
    const { fx } = makeKit();
    fx.setQuality('low');
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 5000 });
    expect(fx.pools.sparks.active).toBeLessThanOrEqual(fx.pools.sparks.capacityUsed);
    expect(fx.pools.chips.active).toBeLessThanOrEqual(fx.pools.chips.capacityUsed);
    fx.dispose();
  });

  it('accumulates trauma to 1 and halves it under reduced motion', () => {
    const { fx } = makeKit();
    fx.shake(0.6);
    fx.shake(0.9);
    expect(fx.trauma).toBe(1);
    fx.dispose();
    const reduced = makeKit(true).fx;
    reduced.shake(0.5);
    expect(reduced.trauma).toBe(0.25);
    reduced.dispose();
  });

  it('decays trauma and hit-stop exactly like createMockFx', () => {
    const { fx } = makeKit();
    const mock = createMockFx();
    // Reach the same state through each kit's own API (the real kit additionally
    // caps hit-stop accumulation at 0.25 s; decay is what must be identical),
    // then compare the decay tick for tick.
    fx.shake(0.8);
    fx.hitStop(0.25);
    mock.trauma = 0.8;
    mock.hitStopRemaining = 0.25;
    for (const dt of [0.1, 0.05, 0.25, 0.4]) {
      fx.update(dt);
      mock.update(dt);
      expect(fx.trauma).toBeCloseTo(mock.trauma, 12);
      expect(fx.hitStopRemaining).toBeCloseTo(mock.hitStopRemaining, 12);
    }
    expect(fx.trauma).toBe(0);
    expect(fx.hitStopRemaining).toBe(0);
    fx.dispose();
  });

  it('adds trauma and caps hit-stop accumulation like the contract says', () => {
    const { fx } = makeKit();
    fx.shake(0.3);
    expect(fx.trauma).toBeCloseTo(0.3, 12);
    fx.hitStop(0.1);
    fx.hitStop(0.1);
    expect(fx.hitStopRemaining).toBeCloseTo(0.2, 12);
    fx.hitStop(0.2);
    expect(fx.hitStopRemaining).toBe(0.25); // capped at 0.25 s total
    fx.dispose();
  });

  it('animates particles every update and clears the stage on dispose', () => {
    const { fx, stage } = makeKit();
    fx.burst({ position: { x: 0, y: 1, z: 0 }, count: 10 });
    expect(stage.root.children.length).toBe(2);
    fx.update(1 / 60);
    expect(fx.pools.sparks.active + fx.pools.chips.active).toBeGreaterThan(0);
    fx.dispose();
    expect(stage.root.children.length).toBe(0);
    // A disposed kit keeps tolerating calls.
    expect(() => {
      fx.burst({ position: { x: 0, y: 0, z: 0 } });
      fx.update(1 / 60);
    }).not.toThrow();
  });
});
