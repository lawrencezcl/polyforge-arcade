/**
 * Polyforge Kit — VFX engine.
 *
 * Implements the SDK `FxKit`: pooled billboard particles in four pools
 * (additive glow sparks that stretch into velocity streaks, normal-blend
 * confetti/debris chips, dust/smoke puffs and liquid drops — the last two in
 * separate pools so each keeps its own standalone texture), trauma-based
 * screen shake, hit-stop and a full-screen flash layer. Trauma and hit-stop
 * decay is bit-compatible with `createMockFx` in `@polyforge/game-sdk/testing`,
 * so tests and the runtime can swap the two.
 *
 * Extended beyond the contract (additive, see README):
 * - `setQuality(tier)` resizes the pools (high 1024 / medium 512 / low 256 total).
 * - `burst()` accepts `material: 'spark' | 'chip' | 'puff' | 'drop' | 'mix'`.
 * - `reducedMotion` halves shake, flash and particle counts (hit-stop is timing, kept).
 */
import type { BurstOptions, FxKit, QualityTier, Stage } from '@polyforge/game-sdk';
import { createFlashLayer } from './flash';
import {
  DROP_DEFAULT_COLORS,
  ParticlePool,
  createChipMaterial,
  createSoftMaterial,
  createSparkMaterial,
} from './particles';
import type { BurstSampleOptions } from './particles';
import {
  createChipTexture,
  createDropTexture,
  createPuffTexture,
  createSparkStreakTexture,
} from './textures';

export interface FxKitBurstOptions extends BurstOptions {
  /**
   * Which pool(s) render the burst. `'mix'` (default) is a hit blend of sparks
   * and chips; `'puff'` spawns dust/smoke; `'drop'` composes a liquid splash.
   */
  material?: 'spark' | 'chip' | 'puff' | 'drop' | 'mix';
}

/** Additive extras on top of the contract's FxKit (see README). */
export interface FxKitExtras {
  /** Applies a quality tier: resizes the pools (high 1024 / medium 512 / low 256 total). */
  setQuality(tier: QualityTier): void;
  /** The tier currently applied. */
  readonly quality: QualityTier;
  /** The four particle pools, for advanced effects and debugging. */
  readonly pools: { sparks: ParticlePool; chips: ParticlePool; puffs: ParticlePool; drops: ParticlePool };
}

export interface FxKitOptions {
  overlay: HTMLElement;
  reducedMotion?: boolean;
}

/** Total instances across all pools per quality tier. */
const TIER_CAPACITY: Record<QualityTier, number> = { high: 1024, medium: 512, low: 256 };
/** Spawn-count multiplier per tier on top of the smaller pools. */
const TIER_SPAWN_SCALE: Record<QualityTier, number> = { high: 1, medium: 0.6, low: 0.35 };
/** Share of instances given to each pool (puffs + drops split the soft share). */
const SPARK_SHARE = 0.5;
const CHIP_SHARE = 0.25;
const PUFF_SHARE = 0.125;
/** Share of a `'mix'` burst given to sparks (the rest goes to chips). */
const MIX_SPARK_SHARE = 0.6;
/** Composition of a `'drop'` splash: big drops + scattered drops + mist. */
const DROP_BIG_SHARE = 0.25;
const DROP_SMALL_SHARE = 0.45;
/** Hit-stop is capped so a hail of impacts cannot freeze the game for seconds. */
const MAX_HIT_STOP_S = 0.25;

export function createFxKit(stage: Stage, options: FxKitOptions): FxKit & FxKitExtras {
  const reducedMotion = options.reducedMotion === true;
  let tier: QualityTier = stage.quality ?? 'high';
  let sparkPool: ParticlePool | null = null;
  let chipPool: ParticlePool | null = null;
  let puffPool: ParticlePool | null = null;
  let dropPool: ParticlePool | null = null;
  const flash = createFlashLayer(options.overlay, reducedMotion);
  let trauma = 0;
  let hitStopRemaining = 0;

  const disposePools = (): void => {
    for (const pool of [sparkPool, chipPool, puffPool, dropPool]) {
      if (!pool) continue;
      stage.root.remove(pool.mesh);
      pool.dispose();
    }
    sparkPool = null;
    chipPool = null;
    puffPool = null;
    dropPool = null;
  };

  const buildPools = (): void => {
    disposePools();
    const capacity = TIER_CAPACITY[tier];
    const sparkCapacity = Math.round(capacity * SPARK_SHARE);
    const chipCapacity = Math.round(capacity * CHIP_SHARE);
    const puffCapacity = Math.round(capacity * PUFF_SHARE);
    // Separate pools (not one atlas-sharing soft pool): a shared atlas made
    // bilinear filtering bleed across the seam into a hard vertical edge.
    sparkPool = new ParticlePool(sparkCapacity, createSparkMaterial(createSparkStreakTexture()), 'spark');
    chipPool = new ParticlePool(chipCapacity, createChipMaterial(createChipTexture()), 'chip');
    puffPool = new ParticlePool(puffCapacity, createSoftMaterial(createPuffTexture()), 'puff');
    dropPool = new ParticlePool(
      capacity - sparkCapacity - chipCapacity - puffCapacity,
      createSoftMaterial(createDropTexture()),
      'drop'
    );
    chipPool.mesh.renderOrder = 9;
    puffPool.mesh.renderOrder = 9;
    dropPool.mesh.renderOrder = 9;
    sparkPool.mesh.renderOrder = 10;
    stage.root.add(dropPool.mesh, puffPool.mesh, chipPool.mesh, sparkPool.mesh);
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
      if (material === 'puff') {
        puffPool?.spawn(sample, total, 'puff');
        return;
      }
      if (material === 'drop') {
        // One splash = a few big drops rising in the main column, more small
        // drops scattering sideways, plus a mist of puffs tinted like water.
        const base = opts.size ?? 0.12;
        const big = Math.round(total * DROP_BIG_SHARE);
        const small = Math.round(total * DROP_SMALL_SHARE);
        const mist = Math.max(0, total - big - small);
        dropPool?.spawn(
          { ...sample, size: base * 1.6, spread: clamp01(opts.spread ?? 0.5) * 0.5 },
          big,
          'drop'
        );
        dropPool?.spawn(
          { ...sample, size: base * 0.75, spread: clamp01((opts.spread ?? 0.5) * 1.6 + 0.2) },
          small,
          'drop'
        );
        puffPool?.spawn(
          {
            ...sample,
            size: base * 2.4,
            speed: (opts.speed ?? 4) * 0.4,
            gravity: Math.min(opts.gravity ?? 0.8, 1.2),
            spread: 1,
            colors: opts.colors ?? DROP_DEFAULT_COLORS,
          },
          mist,
          'puff'
        );
        return;
      }
      // 'mix': the standard impact — sparks with a tail of debris chips.
      sparkPool?.spawn(sample, Math.ceil(total * MIX_SPARK_SHARE));
      chipPool?.spawn(sample, Math.floor(total * (1 - MIX_SPARK_SHARE)));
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
      if (dropPool) dropPool.update(dt, stage.camera.quaternion);
      if (puffPool) puffPool.update(dt, stage.camera.quaternion);
      if (chipPool) chipPool.update(dt, stage.camera.quaternion);
      if (sparkPool) sparkPool.update(dt, stage.camera.quaternion);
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
    get: () => ({ sparks: sparkPool, chips: chipPool, puffs: puffPool, drops: dropPool }),
  });
  return withExtras;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
