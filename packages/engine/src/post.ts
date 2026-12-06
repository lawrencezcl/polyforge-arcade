/**
 * The post-processing profiles (`none | soft | neon | flat`) built on the
 * `postprocessing` library.
 *
 * Colour pipeline note (the reason this module exists the way it does): with
 * any composer in the chain, three.js renders the scene into a HalfFloat
 * render target and therefore applies NO tone mapping and NO sRGB encoding —
 * both are skipped for everything except the final canvas write. The final
 * EffectPass below therefore carries a `ToneMappingEffect` (ACES, matching the
 * renderer's setting for the direct path) as the very last effect, and the
 * library encodes the final pass to sRGB automatically. Skipping either half
 * makes the picture washed-out grey or blown out.
 */
import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  ChromaticAberrationEffect,
  Effect,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import type { PostProfile, QualityTier } from '@polyforge/game-sdk';

export interface PostPipeline {
  readonly composer: EffectComposer;
  setSize(width: number, height: number): void;
  dispose(): void;
}

export function buildPostPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  profile: PostProfile,
  tier: QualityTier
): PostPipeline | null {
  if (profile === 'none') return null;

  // MSAA on the buffers takes geometry edges SMAA cannot fully reconstruct;
  // lower tiers trade it away for fill-rate.
  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
    multisampling: tier === 'high' ? 4 : tier === 'medium' ? 2 : 0,
  });
  composer.addPass(new RenderPass(scene, camera));

  // Effects are grouped into passes: postprocessing forbids merging two
  // convolution-class effects (SMAA, chromatic aberration) into one pass, so
  // neon splits them; everything else merges for free.
  const effects: Effect[] = [];
  const secondPass: Effect[] = [];
  if (profile === 'soft' || profile === 'neon' || profile === 'flat') {
    effects.push(new SMAAEffect({ preset: SMAAPreset.MEDIUM }));
  }
  if (profile === 'soft') {
    // Restrained bloom: only HDR emitters and specular highlights (luminance
    // above 1 in linear space) may spread; the scene itself stays crisp.
    const bloom = new BloomEffect({
      blendFunction: BlendFunction.SCREEN,
      luminanceThreshold: 1.0,
      luminanceSmoothing: 0.3,
      intensity: 0.45,
      mipmapBlur: true,
      radius: 0.65,
    });
    const vignette = new VignetteEffect({ offset: 0.2, darkness: 0.32 });
    effects.push(bloom, vignette);
  }
  if (profile === 'neon') {
    const bloom = new BloomEffect({
      blendFunction: BlendFunction.SCREEN,
      luminanceThreshold: 0.72,
      luminanceSmoothing: 0.16,
      intensity: 1.35,
      mipmapBlur: true,
      radius: 0.85,
    });
    const chromatic = new ChromaticAberrationEffect({
      offset: new THREE.Vector2(0.0011, 0.0011),
      radialModulation: true,
      modulationOffset: 0.3,
    });
    const noise = new NoiseEffect({ blendFunction: BlendFunction.SCREEN, premultiply: true });
    noise.blendMode.opacity.value = 0.045; // barely-there grain; also dithers gradients
    const vignette = new VignetteEffect({ offset: 0.16, darkness: 0.42 });
    effects.push(bloom, noise, vignette);
    secondPass.push(chromatic);
  }

  // Tone mapping must run after every HDR-blending effect and last overall,
  // or the sRGB encode happens on un-mapped values.
  (secondPass.length ? secondPass : effects).push(
    new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })
  );

  composer.addPass(new EffectPass(camera, ...effects));
  if (secondPass.length) composer.addPass(new EffectPass(camera, ...secondPass));

  return {
    composer,
    setSize: (width, height) => composer.setSize(width, height),
    dispose: () => composer.dispose(),
  };
}
