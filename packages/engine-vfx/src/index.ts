/**
 * Polyforge Kit — VFX engine.
 *
 * Implements the SDK `FxKit`: pooled billboard particles (additive glow sparks
 * plus normal-blend confetti/debris chips), trauma-based screen shake, hit-stop
 * and a full-screen flash layer. Trauma and hit-stop decay is bit-compatible
 * with `createMockFx` in `@polyforge/game-sdk/testing`, so tests and the
 * runtime can swap the two.
 *
 * Extended beyond the contract (additive, see README):
 * - `setQuality(tier)` resizes the pools (high 1024 / medium 512 / low 256 instances).
 * - `burst()` accepts `material: 'spark' | 'chip' | 'mix'`.
 * - `reducedMotion` halves shake, flash and particle counts (hit-stop is timing, kept).
 */
import type { BurstOptions, FxKit, QualityTier, Stage } from '@polyforge/game-sdk';
import { createFlashLayer } from './flash';
import { ParticlePool, createChipMaterial, createSparkMaterial } from './particles';
import type { BurstSampleOptions } from './particles';
import { createChipTexture, createSoftCircleTexture } from './textures';

export interface FxKitBurstOptions extends BurstOptions {
  /** Which pool renders the burst. Default `'mix'` blends sparks and chips. */
  material?: 'spark' | 'chip' | 'mix';
}

/** Additive extras on top of the contract's FxKit (see README). */
export interface FxKitExtras {
  /** Applies a quality tier: resizes the pools (high 1024 / medium 512 / low 256). */
  setQuality(tier: QualityTier): void;
  /** The tier currently applied. */
  readonly quality: QualityTier;
  /** The two particle pools, for advanced effects and debugging. */
  readonly pools: { sparks: ParticlePool; chips: ParticlePool };
}

export interface FxKitOptions {
  overlay: HTMLElement;
  reducedMotion?: boolean;
}

/** Total instances across both pools per quality tier. */
const TIER_CAPACITY: Record<QualityTier, number> = { high: 1024, medium: 512, low: 256 };
/** Spawn-count multiplier per tier on top of the smaller pools. */
const TIER_SPAWN_SCALE: Record<QualityTier, number> = { high: 1, medium: 0.6, low: 0.35 };
/** Share of instances (and of each burst) given to the spark pool. */
const SPARK_SHARE = 0.6;
/** Hit-stop is capped so a hail of impacts cannot freeze the game for seconds. */
const MAX_HIT_STOP_S = 0.25;

export function createFxKit(stage: Stage, options: FxKitOptions): FxKit & FxKitExtras {
  const reducedMotion = options.reducedMotion === true;
  let tier: QualityTier = stage.quality ?? 'high';
  let sparkPool: ParticlePool | null = null;
  let chipPool: ParticlePool | null = null;
  const flash = createFlashLayer(options.overlay, reducedMotion);
  let trauma = 0;
  let hitStopRemaining = 0;

  const disposePools = (): void => {
    if (sparkPool) {
      stage.root.remove(sparkPool.mesh);
      sparkPool.dispose();
      sparkPool = null;
    }
    if (chipPool) {
      stage.root.remove(chipPool.mesh);
      chipPool.dispose();
      chipPool = null;
    }
  };

  const buildPools = (): void => {
    disposePools();
    const capacity = TIER_CAPACITY[tier];
    const sparkCapacity = Math.round(capacity * SPARK_SHARE);
    const sparkTexture = createSoftCircleTexture();
    const chipTexture = createChipTexture();
    sparkPool = new ParticlePool(sparkCapacity, createSparkMaterial(sparkTexture), {
      fadeColor: true,
      colorJitter: 1.5,
      defaultColors: [0xffd27d, 0xffb347, 0xfff3c4, 0xff8a3d],
      spin: false,
      anisotropic: false,
    });
    chipPool = new ParticlePool(capacity - sparkCapacity, createChipMaterial(chipTexture), {
      fadeColor: false,
      colorJitter: 1,
      defaultColors: [0xe8e2d4, 0xc9b8a0, 0x8f8577, 0x5c554b],
      spin: true,
      anisotropic: true,
    });
    sparkPool.mesh.renderOrder = 10;
    chipPool.mesh.renderOrder = 9;
    stage.root.add(chipPool.mesh, sparkPool.mesh);
  };
  buildPools();

  const fx: FxKit = {
    burst: (opts) => {
      const material = (opts as FxKitBurstOptions).material ?? 'mix';
      const total = Math.max(
        1,
        Math.round((opts.count ?? 24) * TIER_SPAWN_SCALE[tier] * (reducedMotion ? 0.5 : 1))
      );
      const sample: BurstSampleOptions = { ...opts, position: opts.position };
      if (material === 'chip') {
        chipPool?.spawn(sample, total);
        return;
      }
      if (material === 'spark') {
        sparkPool?.spawn(sample, total);
        return;
      }
      sparkPool?.spawn(sample, Math.ceil(total * SPARK_SHARE));
      chipPool?.spawn(sample, Math.floor(total * (1 - SPARK_SHARE)));
    },

    shake: (amount) => {
      // Reduced motion halves the shake, per the contract note on FxKit.shake.
      trauma = Math.min(1, trauma + (reducedMotion ? amount * 0.5 : amount));
    },

    get trauma() {
      return trauma;
    },

    hitStop: (seconds) => {
      hitStopRemaining = Math.min(MAX_HIT_STOP_S, hitStopRemaining + seconds);
    },

    get hitStopRemaining() {
      return hitStopRemaining;
    },

    flash: (color = '#ffffff', opacity = 0.5, seconds = 0.15) => {
      flash.flash(color, opacity, seconds);
    },

    update: (dt) => {
      // Decay must stay identical to createMockFx (SDK testing) — the runtime
      // and headless tests read the same numbers.
      trauma = Math.max(0, trauma - dt * 2);
      hitStopRemaining = Math.max(0, hitStopRemaining - dt);
      flash.update(dt);
      if (sparkPool) sparkPool.update(dt, stage.camera.quaternion);
      if (chipPool) chipPool.update(dt, stage.camera.quaternion);
    },

    dispose: () => {
      disposePools();
      flash.dispose();
      trauma = 0;
      hitStopRemaining = 0;
    },
  };

  const withExtras = fx as FxKit & FxKitExtras;
  withExtras.setQuality = (next) => {
    tier = next;
    buildPools();
  };
  Object.defineProperty(withExtras, 'quality', { get: () => tier });
  Object.defineProperty(withExtras, 'pools', {
    get: () => ({ sparks: sparkPool, chips: chipPool }),
  });
  return withExtras;
}
