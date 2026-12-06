import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createFxKit } from '@polyforge/engine-vfx';
import { createMockFx, createMockStage } from '@polyforge/game-sdk/testing';
import type { FxKit } from '@polyforge/game-sdk';
import {
  DROP_DEFAULT_COLORS,
  STYLE_PROFILES,
  ParticlePool,
  createSoftMaterial,
  createSparkMaterial,
} from './particles';
import type { ParticleInit } from './particles';
import type { FxKitBurstOptions } from './index';
import { createDropTexture, createPuffTexture } from './textures';

/** A kit typed with the additive extras createFxKit really returns. */
type RealFxKit = Omit<FxKit, 'burst'> & {
  burst(opts: FxKitBurstOptions): void;
  setQuality(tier: 'low' | 'medium' | 'high'): void;
  readonly quality: 'low' | 'medium' | 'high';
  readonly pools: { sparks: ParticlePool; chips: ParticlePool; puffs: ParticlePool; drops: ParticlePool };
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
    const pool = new ParticlePool(8, createSparkMaterial(new THREE.Texture()), 'spark');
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
    const pool = new ParticlePool(8, createSparkMaterial(new THREE.Texture()), 'spark');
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
    const pool = new ParticlePool(4, createSparkMaterial(new THREE.Texture()), 'spark');
    pool.spawn({ position: { x: 0, y: 0, z: 0 } }, 10);
    expect(pool.active).toBe(4);
    pool.dispose();
  });

  it('spawns deterministic samples with an injected rng', () => {
    let flip = false;
    const pool = new ParticlePool(16, createSparkMaterial(new THREE.Texture()), 'spark', () => {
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

  it('stretches fast sparks along their velocity and leaves slow ones round', () => {
    const pool = new ParticlePool(8, createSparkMaterial(new THREE.Texture()), 'spark');
    const size = 0.1;
    pool.spawnRaw(init({ vx: 10, size })); // fast → long streak
    pool.spawnRaw(init({ vx: 0.2, size })); // below the speed threshold → round dot
    pool.spawnRaw(init({ vx: 5, size })); // medium → between the two
    pool.update(0.05, identity); // settle the pop-in phase
    const fastScale = pool.debugScaleX(0);
    const slowScale = pool.debugScaleX(1);
    const mediumScale = pool.debugScaleX(2);
    // Fast sparks stretch well beyond the base size, along the velocity.
    expect(fastScale).toBeGreaterThan(size * 2.5);
    // Slow sparks degenerate to their round base size.
    expect(slowScale).toBeCloseTo(size, 6);
    // Stretch grows monotonically with speed.
    expect(mediumScale).toBeGreaterThan(size);
    expect(mediumScale).toBeLessThan(fastScale);
    pool.dispose();
  });

  it('puffs grow across their lifetime and fade through the alpha curve', () => {
    const puffProfile = STYLE_PROFILES.puff;
    const alphaCap = puffProfile.alpha?.cap ?? 0;
    const growTarget = puffProfile.grow?.target ?? [2, 2];
    const pool = new ParticlePool(8, createSoftMaterial(new THREE.Texture()), ['puff'], () => 0.5);
    pool.spawn({ position: { x: 0, y: 0, z: 0 }, size: 0.5, lifetime: 1, speed: 1 }, 1, 'puff');
    expect(pool.debugState(0).style).toBe('puff');
    expect(pool.debugState(0).alpha).toBe(1); // untouched until the first update
    // Early life: alpha flat at the 0.45 cap, small size (start factor 0.55).
    pool.update(0.05, identity);
    const earlyAlpha = pool.debugState(0).alpha;
    const earlyScale = pool.debugScaleX(0);
    expect(earlyAlpha).toBeCloseTo(alphaCap, 6);
    // Size starts near the growth start factor (0.55 × base) and grows from there.
    expect(earlyScale).toBeGreaterThan(0.5 * 0.55);
    expect(earlyScale).toBeLessThan(0.5 * 1.0);
    // Mid life (lifeT 0.5, past the flat phase): alpha easing down, size grown.
    pool.update(0.45, identity);
    const midAlpha = pool.debugState(0).alpha;
    const midScale = pool.debugScaleX(0);
    expect(midAlpha).toBeGreaterThan(0.1);
    expect(midAlpha).toBeLessThan(alphaCap);
    expect(midScale).toBeGreaterThan(earlyScale);
    // Late life: alpha nearly gone while the puff is at its largest.
    pool.update(0.35, identity);
    const lateAlpha = pool.debugState(0).alpha;
    const lateScale = pool.debugScaleX(0);
    expect(lateAlpha).toBeGreaterThan(0);
    expect(lateAlpha).toBeLessThan(0.15);
    expect(lateScale).toBeGreaterThan(midScale);
    // Past the lifetime the particle is recycled and fully invisible.
    pool.update(0.2, identity);
    expect(pool.active).toBe(0);
    expect(pool.debugState(0).alpha).toBe(0);
    // The growth target honours the 1.8..2.4 range from the brief.
    expect(growTarget[0]).toBeGreaterThanOrEqual(1.8);
    expect(growTarget[1]).toBeLessThanOrEqual(2.4);
    pool.dispose();
  });

  it('drops use the water palette', () => {
    const pool = new ParticlePool(4, createSoftMaterial(new THREE.Texture()), 'drop', () => 0.5);
    pool.spawn({ position: { x: 0, y: 0, z: 0 } }, 3, 'drop');
    const expected = DROP_DEFAULT_COLORS.map((hex) => new THREE.Color(hex));
    for (let i = 0; i < 3; i++) {
      const color = pool.debugColor(i);
      const matches = expected.some(
        (c) =>
          Math.abs(c.r - color.r) < 0.02 && Math.abs(c.g - color.g) < 0.02 && Math.abs(c.b - color.b) < 0.02
      );
      expect(matches, `slot ${i}`).toBe(true);
      expect(pool.debugState(i).style).toBe('drop');
    }
    pool.dispose();
  });

  it('puffs and drops each own a standalone texture (no shared atlas seam)', () => {
    // The 2×1 soft atlas once bled a hard vertical edge across the seam via
    // bilinear filtering; these assertions lock in the fix.
    // Two fresh instances never share a texture object or canvas…
    const puffA = createPuffTexture();
    const dropA = createDropTexture();
    const puffB = createPuffTexture();
    const dropB = createDropTexture();
    expect(puffA).not.toBe(dropA); // different texture objects…
    expect(puffA.image).not.toBe(dropA.image); // …backed by different canvases
    expect(puffA).not.toBe(puffB);
    expect(dropA).not.toBe(dropB);
    // And the two soft pools never share one map.
    const puffMaterial = createSoftMaterial(puffA);
    const dropMaterial = createSoftMaterial(dropA);
    expect(puffMaterial.map).not.toBe(dropMaterial.map);
    puffMaterial.dispose();
    dropMaterial.dispose();
  });
});

describe('createFxKit', () => {
  it('splits a mixed burst between sparks and chips', () => {
    const { fx } = makeKit();
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 24 });
    expect(fx.pools.sparks.active).toBe(15); // ceil(24 * 0.6)
    expect(fx.pools.chips.active).toBe(9); // floor(24 * 0.4)
    expect(fx.pools.puffs.active).toBe(0);
    expect(fx.pools.drops.active).toBe(0);
    fx.dispose();
  });

  it('honours the material override', () => {
    const { fx } = makeKit();
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 10, material: 'chip' });
    expect(fx.pools.sparks.active).toBe(0);
    expect(fx.pools.chips.active).toBe(10);
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 6, material: 'spark' });
    expect(fx.pools.sparks.active).toBe(6);
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 20, material: 'puff' });
    expect(fx.pools.puffs.active).toBe(20);
    expect(fx.pools.drops.active).toBe(0);
    expect(fx.pools.sparks.active).toBe(6); // untouched by the puff burst
    fx.dispose();
  });

  it('composes a drop splash from big drops, small drops and mist', () => {
    const { fx } = makeKit();
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 40, material: 'drop' });
    expect(fx.pools.sparks.active).toBe(0);
    expect(fx.pools.chips.active).toBe(0);
    // 28 droplets in the drop pool (round(40*0.25) + round(40*0.45))…
    expect(fx.pools.drops.active).toBe(28);
    // …and the rest as water-tinted puffs in the puff pool.
    expect(fx.pools.puffs.active).toBe(12);
    fx.dispose();
  });

  it('halves burst counts under reduced motion', () => {
    const { fx } = makeKit(true);
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 24 });
    expect(fx.pools.sparks.active).toBe(8); // ceil(12 * 0.6)
    expect(fx.pools.chips.active).toBe(4); // floor(12 * 0.4)
    fx.dispose();
  });

  it('scales spawn counts and pool sizes by the quality tier (50/25/12.5/12.5)', () => {
    const { fx, stage } = makeKit();
    fx.setQuality('low');
    const meshes = stage.root.children.filter(
      (child): child is THREE.InstancedMesh => (child as THREE.InstancedMesh).isInstancedMesh === true
    );
    expect(meshes.length).toBe(4);
    const capacities = meshes.map((mesh) => mesh.count).sort((a, b) => b - a);
    expect(capacities).toEqual([128, 64, 32, 32]); // 50% / 25% / 12.5% / 12.5% of 256
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 24 });
    expect(
      fx.pools.sparks.active + fx.pools.chips.active + fx.pools.puffs.active + fx.pools.drops.active
    ).toBe(8); // round(24 * 0.35)
    fx.dispose();
  });

  it('allocates the high tier across the four pools', () => {
    const { fx, stage } = makeKit();
    const meshes = stage.root.children.filter(
      (child): child is THREE.InstancedMesh => (child as THREE.InstancedMesh).isInstancedMesh === true
    );
    const capacities = meshes.map((mesh) => mesh.count).sort((a, b) => b - a);
    expect(capacities).toEqual([512, 256, 128, 128]); // 50% / 25% / 12.5% / 12.5% of 1024
    fx.dispose();
  });

  it('never exceeds the pool capacity', () => {
    const { fx } = makeKit();
    fx.setQuality('low');
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 5000 });
    expect(fx.pools.sparks.active).toBeLessThanOrEqual(fx.pools.sparks.capacityUsed);
    expect(fx.pools.chips.active).toBeLessThanOrEqual(fx.pools.chips.capacityUsed);
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 5000, material: 'puff' });
    expect(fx.pools.puffs.active).toBeLessThanOrEqual(fx.pools.puffs.capacityUsed);
    fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 5000, material: 'drop' });
    expect(fx.pools.drops.active).toBeLessThanOrEqual(fx.pools.drops.capacityUsed);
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
    expect(stage.root.children.length).toBe(4);
    fx.update(1 / 60);
    const totalActive =
      fx.pools.sparks.active + fx.pools.chips.active + fx.pools.puffs.active + fx.pools.drops.active;
    expect(totalActive).toBeGreaterThan(0);
    fx.dispose();
    expect(stage.root.children.length).toBe(0);
    // A disposed kit keeps tolerating calls.
    expect(() => {
      fx.burst({ position: { x: 0, y: 0, z: 0 } });
      fx.update(1 / 60);
    }).not.toThrow();
  });
});
