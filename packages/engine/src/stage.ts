/**
 * The rendering stage (contract §3.6): renderer + lights + environments +
 * post-processing + quality tiers + WebGL context-loss handling, behind the
 * one `Stage` interface games see.
 */
import * as THREE from 'three';
import type {
  EnvironmentPreset,
  PostProfile,
  QualityTier,
  Stage,
  StageSize,
  Vec3,
} from '@polyforge/game-sdk';
import { buildBackground, capturePreset, environmentTuning } from './environment';
import { buildPostPipeline, type PostPipeline } from './post';

/**
 * Stage creation options (contract §2). Declared here because the SDK ships
 * the type in documentation form only; it lives with its implementation.
 */
export interface StageOptions {
  /** Initial tier; `setQuality` can change it later. Default `'high'`. */
  quality?: QualityTier;
  /** Post-processing profile. Default `'soft'`. */
  post?: PostProfile;
  /** IBL preset applied at creation. Default `'studio'`. */
  environment?: EnvironmentPreset;
  /** MSAA on the canvas. Default true except on the `'low'` tier. */
  antialias?: boolean;
  /** Upper bound for `devicePixelRatio`. Default 2. */
  maxDpr?: number;
  /** Shadow casting. Default true; forced off on the `'low'` tier. */
  shadows?: boolean;
}

/** Pixel-ratio caps per tier — the cheapest quality lever there is. */
const DPR_CAPS: Record<QualityTier, number> = { low: 1, medium: 1.5, high: Infinity };
/** Shadow map resolution per tier (low disables shadows entirely). */
const SHADOW_MAP_SIZES: Record<Exclude<QualityTier, 'low'>, number> = { medium: 1024, high: 2048 };
/** Default play area for shadows (contract §3.6). */
const DEFAULT_SHADOW_RADIUS = 20;

export function createStage(container: HTMLElement, options: StageOptions = {}): Stage {
  const initialQuality: QualityTier = options.quality ?? 'high';
  const antialias = options.antialias ?? initialQuality !== 'low';
  const maxDpr = options.maxDpr ?? 2;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias, powerPreference: 'high-performance' });
  } catch (cause) {
    throw new Error('createStage: WebGL 2 is not available in this browser or environment.', {
      cause,
    });
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Applied on the direct path; with the composer active the final
  // ToneMappingEffect performs the identical ACES curve instead (see post.ts).
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  // PCFSoftShadowMap is deprecated since r186; the PCF path here samples a
  // Vogel disk scaled by `shadow.radius`, which is our soft-shadow look.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
  camera.position.set(0, 8, 14);
  camera.lookAt(0, 0, 0);

  const root = new THREE.Group();
  root.name = 'game-root';
  scene.add(root);

  // Stage-owned lights live outside `root` so a game can never dispose them.
  const sun = new THREE.DirectionalLight(0xffffff, 2.5);
  sun.castShadow = true;
  const shadowSize = SHADOW_MAP_SIZES[initialQuality === 'low' ? 'medium' : initialQuality];
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 5;
  sun.shadow.camera.near = 0.5;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.HemisphereLight(0xdfe8f0, 0x43474d, 0.9);
  scene.add(fill);

  let currentQuality: QualityTier = initialQuality;
  let shadowsEnabled = options.shadows ?? true;

  // --- post-processing (declared early: resizing wires into it) --------------

  let profile: PostProfile = options.post ?? 'soft';
  let pipeline: PostPipeline | null = null;
  const rebuildPipeline = (): void => {
    pipeline?.dispose();
    pipeline = null;
    if (profile !== 'none' && currentQuality !== 'low') {
      const built = buildPostPipeline(renderer, scene, camera, profile, currentQuality);
      if (built) {
        pipeline = built;
        pipeline.setSize(width, height);
        // EffectComposer turns the renderer's autoClear off for its passes;
        // the direct path below relies on it, so it must be ours to manage.
        renderer.autoClear = false;
      }
    } else {
      renderer.autoClear = true;
    }
  };

  // --- sizing ---------------------------------------------------------------

  let width = 1;
  let height = 1;
  let dpr = 1;
  const resizeListeners = new Set<(size: StageSize) => void>();

  const applySize = (nextWidth: number, nextHeight: number): void => {
    width = Math.max(1, Math.round(nextWidth));
    height = Math.max(1, Math.round(nextHeight));
    dpr = Math.min(window.devicePixelRatio || 1, maxDpr, DPR_CAPS[currentQuality]);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    pipeline?.setSize(width, height);
    const size: StageSize = { width, height, dpr };
    resizeListeners.forEach((listener) => listener(size));
  };

  const observer = new ResizeObserver((entries) => {
    const entry = entries[entries.length - 1];
    if (!entry) return;
    applySize(entry.contentRect.width, entry.contentRect.height);
  });
  observer.observe(container);
  const rect = container.getBoundingClientRect();
  applySize(rect.width || 1280, rect.height || 720);

  // --- shadows ---------------------------------------------------------------

  const shadowCenter = new THREE.Vector3(0, 0, 0);
  let shadowRadius = DEFAULT_SHADOW_RADIUS;
  const sunDirection = new THREE.Vector3(6, 10, 4).normalize();
  const sunDistance = 40;

  const placeSun = (): void => {
    sun.target.position.copy(shadowCenter);
    sun.position.copy(shadowCenter).addScaledVector(sunDirection, sunDistance);
    const cam = sun.shadow.camera;
    cam.left = -shadowRadius;
    cam.right = shadowRadius;
    cam.top = shadowRadius;
    cam.bottom = -shadowRadius;
    cam.near = 0.5;
    cam.far = sunDistance + shadowRadius * 2;
    cam.updateProjectionMatrix();
    sun.target.updateMatrixWorld();
  };
  placeSun();

  /** Toggling `shadowMap.enabled` at runtime requires material recompiles. */
  const refreshMaterialPrograms = (): void => {
    scene.traverse((object) => {
      const material = (object as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((m) => (m.needsUpdate = true));
      else if (material) material.needsUpdate = true;
    });
  };

  const applyShadows = (): void => {
    const next = shadowsEnabled && currentQuality !== 'low';
    if (renderer.shadowMap.enabled === next && sun.castShadow === next) return;
    renderer.shadowMap.enabled = next;
    sun.castShadow = next;
    refreshMaterialPrograms();
  };
  applyShadows();

  // --- environments -----------------------------------------------------------

  let pmrem = new THREE.PMREMGenerator(renderer);
  let envDisposer: (() => void) | null = null;
  let backgroundGroup: THREE.Group | null = null;
  let currentEnv: EnvironmentPreset | { url: string; intensity?: number } = options.environment ?? 'studio';
  const contextRestoredListeners = new Set<() => void>();

  const applyEnvironment = (env: EnvironmentPreset | { url: string; intensity?: number }): void => {
    envDisposer?.();
    envDisposer = null;
    if (backgroundGroup) {
      scene.remove(backgroundGroup);
      disposeDeep(backgroundGroup);
      backgroundGroup = null;
    }

    if (typeof env === 'string') {
      const captured = capturePreset(pmrem, env);
      scene.environment = captured.texture;
      envDisposer = captured.dispose;
      const tuning = environmentTuning(env);
      scene.environmentIntensity = tuning.envIntensity;
      // Outdoor presets show the gradient sky itself; games that want a flat
      // backdrop remove the `sky-background-*` group from the scene.
      backgroundGroup = buildBackground(env);
      if (backgroundGroup) scene.add(backgroundGroup);
      scene.background = null;
      scene.backgroundIntensity = tuning.envIntensity;
      sun.color.set(tuning.sunColor);
      sun.intensity = tuning.sunIntensity;
      sunDirection.copy(tuning.sunDirection).normalize();
      fill.color.set(tuning.fillSky);
      fill.groundColor.set(tuning.fillGround);
      fill.intensity = tuning.fillIntensity;
      renderer.setClearColor(tuning.clearColor, 1);
      scene.fog = tuning.fog ? new THREE.Fog(tuning.fog.color, tuning.fog.near, tuning.fog.far) : null;
    } else {
      // Equirectangular HDRI from a URL (rare: games with custom skies).
      // Light settings stay untouched — the caller owns them here.
      const texture = new THREE.TextureLoader().load(env.url);
      texture.mapping = THREE.EquirectangularReflectionMapping;
      const target = pmrem.fromEquirectangular(texture);
      scene.environment = target.texture;
      scene.environmentIntensity = env.intensity ?? 1;
      scene.background = target.texture;
      scene.backgroundIntensity = env.intensity ?? 1;
      texture.dispose();
      envDisposer = () => target.dispose();
    }
    placeSun();
  };

  // --- context loss -------------------------------------------------------------

  let contextLost = false;
  const canvas = renderer.domElement;
  const onContextLost = (event: Event): void => {
    event.preventDefault();
    contextLost = true;
  };
  const onContextRestored = (): void => {
    contextLost = false;
    // GPU resources captured before the reset are gone: rebuild the PMREM
    // chain and the post buffers before the next frame uses them.
    pmrem.dispose();
    pmrem = new THREE.PMREMGenerator(renderer);
    const env = currentEnv;
    envDisposer = null;
    scene.environment = null;
    applyEnvironment(env);
    rebuildPipeline();
    contextRestoredListeners.forEach((listener) => listener());
  };
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);

  applyEnvironment(currentEnv);
  rebuildPipeline();

  // --- public surface -----------------------------------------------------------

  let disposed = false;

  const stage: Stage = {
    scene,
    camera,
    renderer,
    root,
    sun,
    fill,
    get quality() {
      return currentQuality;
    },
    get size() {
      return { width, height, dpr };
    },

    setPost: (next) => {
      profile = next;
      rebuildPipeline();
    },

    setEnvironment: async (env) => {
      currentEnv = env;
      applyEnvironment(env);
    },

    setClearColor: (color, alpha = 1) => {
      renderer.setClearColor(color, alpha);
    },

    setFog: (fog) => {
      if (!fog) {
        scene.fog = null;
      } else if ('density' in fog) {
        scene.fog = new THREE.FogExp2(fog.color, fog.density);
      } else {
        scene.fog = new THREE.Fog(fog.color, fog.near, fog.far);
      }
    },

    setShadows: (enabled) => {
      shadowsEnabled = enabled;
      applyShadows();
    },

    setShadowBounds: (center: Vec3, radius: number) => {
      shadowCenter.set(center.x, center.y, center.z);
      shadowRadius = Math.max(1, radius);
      placeSun();
    },

    setQuality: (tier) => {
      if (tier === currentQuality) return;
      currentQuality = tier;
      dpr = Math.min(window.devicePixelRatio || 1, maxDpr, DPR_CAPS[tier]);
      renderer.setPixelRatio(dpr);
      pipeline?.setSize(width, height);
      if (tier !== 'low') {
        const size = SHADOW_MAP_SIZES[tier];
        if (sun.shadow.mapSize.x !== size) {
          // Changing the map size only takes effect after dropping the old map.
          sun.shadow.mapSize.set(size, size);
          sun.shadow.map?.dispose();
          sun.shadow.map = null;
        }
      }
      applyShadows();
      rebuildPipeline();
    },

    render: () => {
      if (contextLost) return;
      if (pipeline) pipeline.composer.render();
      else renderer.render(scene, camera);
    },

    isContextLost: () => contextLost,

    onContextRestored: (callback) => {
      contextRestoredListeners.add(callback);
      return () => {
        contextRestoredListeners.delete(callback);
      };
    },

    onResize: (callback) => {
      resizeListeners.add(callback);
      return () => {
        resizeListeners.delete(callback);
      };
    },

    dispose: () => {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      pipeline?.dispose();
      envDisposer?.();
      scene.environment = null;
      scene.background = null;
      scene.fog = null;
      disposeDeep(scene);
      sun.dispose();
      fill.dispose();
      pmrem.dispose();
      renderer.dispose();
      canvas.parentElement?.removeChild(canvas);
    },
  };

  return stage;
}

/** Disposes every geometry, material (all texture slots) and light under `object`. */
export function disposeDeep(object: THREE.Object3D): void {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
    const disposeMaterial = (m: THREE.Material): void => {
      for (const value of Object.values(m)) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      m.dispose();
    };
    if (Array.isArray(material)) material.forEach(disposeMaterial);
    else if (material) disposeMaterial(material);
    // Lights release their shadow maps; cameras, groups and meshes have no
    // dispose and are skipped by the missing method.
    const ownDispose = (child as unknown as { dispose?: () => void }).dispose;
    if (typeof ownDispose === 'function' && child !== object) ownDispose.call(child);
  });
}
