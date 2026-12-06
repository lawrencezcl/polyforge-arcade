/**
 * Asset loading per contract §3.1: one manifest in, an `AssetStore` out.
 *
 * - glTF models load with DRACO, KTX2 (Basis) and Meshopt decoders wired from
 *   three's own `examples/jsm/libs` files through Vite `?url` imports — never
 *   a CDN.
 * - Textures get their color space from the file name: normal/roughness/
 *   metallic/AO/height maps are linear data, everything else is sRGB.
 * - Audio is handed to `audio.loadAudio(key, buffer)`.
 * - Up to 6 entries run concurrently; progress is byte-weighted; the first
 *   failure rejects the whole load with a message naming key and url.
 */
import * as THREE from 'three';
import type { AssetEntry, AssetManifest, AssetStore, AudioService, LoadProgress } from '@polyforge/game-sdk';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
// The decoder binaries ship inside the three package; `?url` makes Vite serve
// (dev) and fingerprint (build) them without any external host.
import dracoWrapperUrl from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url';
import dracoWasmUrl from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url';
import basisTranscoderUrl from 'three/examples/jsm/libs/basis/basis_transcoder.js?url';

/** Bytes assumed for entries without a declared size (progress weighting). */
const DEFAULT_ENTRY_WEIGHT = 1 << 16;
const MAX_CONCURRENCY = 6;
/** Linear-data map names; anything else is treated as sRGB colour. */
const LINEAR_NAME = /(^|[^a-z])(normal|rough(ness)?|metal(lic)?|ao|height|orm|linear)([^a-z]|$)/i;

/** Capabilities probing must never take the loader down (partial mocks, headless). */
function probeMaxAnisotropy(renderer?: THREE.WebGLRenderer): number {
  try {
    return renderer?.capabilities.getMaxAnisotropy() ?? 4;
  } catch {
    return 4;
  }
}

export interface AssetLoaderOptions {
  /**
   * The stage's renderer, if available: lets KTX2 transcoder pick compressed
   * formats the GPU actually supports and lifts texture anisotropy to the
   * hardware maximum.
   */
  renderer?: THREE.WebGLRenderer;
  /** Anisotropy for loaded textures; defaults to the renderer max or 4. */
  anisotropy?: number;
}

export interface AssetLoader {
  load(
    manifest: AssetManifest,
    audio: AudioService,
    onProgress?: (progress: LoadProgress) => void
  ): Promise<AssetStore>;
}

export function createAssetLoader(options: AssetLoaderOptions = {}): AssetLoader {
  const maxAnisotropy = options.anisotropy ?? probeMaxAnisotropy(options.renderer);

  let gltfLoader: GLTFLoader | null = null;
  const getGltfLoader = (): GLTFLoader => {
    if (gltfLoader) return gltfLoader;
    const draco = new DRACOLoader();
    draco.setDecoderPath({ js: dracoWrapperUrl, wasm: dracoWasmUrl });
    const ktx2 = new KTX2Loader();
    // KTX2Loader takes a directory; derive it from the (fingerprinted) file URL
    // so dev and production builds both resolve.
    const dir = basisTranscoderUrl.slice(0, basisTranscoderUrl.lastIndexOf('/') + 1);
    ktx2.setTranscoderPath(dir);
    if (options.renderer) ktx2.detectSupport(options.renderer);
    gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(draco);
    gltfLoader.setKTX2Loader(ktx2);
    gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    return gltfLoader;
  };

  const load = async (
    manifest: AssetManifest,
    audio: AudioService,
    onProgress?: (progress: LoadProgress) => void
  ): Promise<AssetStore> => {
    const entries = manifest.assets;
    const weights = entries.map((entry) => entry.bytes ?? DEFAULT_ENTRY_WEIGHT);
    const totalBytes = weights.reduce((sum, w) => sum + w, 0);
    let loadedBytes = 0;
    let currentLabel = entries[0]?.key ?? '';
    const report = (): void => {
      onProgress?.({
        loaded: loadedBytes,
        total: totalBytes,
        fraction: totalBytes > 0 ? Math.min(1, loadedBytes / totalBytes) : 1,
        label: currentLabel,
      });
    };
    report();

    const models = new Map<string, THREE.Object3D>();
    const textures = new Map<string, THREE.Texture>();
    const audios = new Map<string, AudioBuffer>();
    const jsons = new Map<string, unknown>();
    const binaries = new Map<string, ArrayBuffer>();

    const loadEntry = async (entry: AssetEntry): Promise<void> => {
      currentLabel = entry.key;
      const fail = (cause: unknown): Error =>
        cause instanceof Error
          ? new Error(`Failed to load ${entry.kind} asset "${entry.key}" (${entry.url}): ${cause.message}`, {
              cause,
            })
          : new Error(`Failed to load ${entry.kind} asset "${entry.key}" (${entry.url})`);

      try {
        switch (entry.kind) {
          case 'model': {
            const gltf = await getGltfLoader().loadAsync(entry.url);
            models.set(entry.key, gltf.scene);
            break;
          }
          case 'texture': {
            const texture = await new THREE.TextureLoader().loadAsync(entry.url);
            const linear = LINEAR_NAME.test(entry.key) || LINEAR_NAME.test(entry.url);
            texture.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
            texture.anisotropy = Math.min(maxAnisotropy, 16);
            texture.name = entry.key;
            textures.set(entry.key, texture);
            break;
          }
          case 'audio': {
            const response = await fetch(entry.url);
            if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
            const buffer = await response.arrayBuffer();
            // The decoded sample comes back so `store.audio(key)` can serve it.
            audios.set(entry.key, await audio.loadAudio(entry.key, buffer));
            break;
          }
          case 'json': {
            const response = await fetch(entry.url);
            if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
            jsons.set(entry.key, (await response.json()) as unknown);
            break;
          }
          case 'binary': {
            const response = await fetch(entry.url);
            if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
            binaries.set(entry.key, await response.arrayBuffer());
            break;
          }
        }
      } catch (cause) {
        throw fail(cause);
      }
    };

    // Simple 6-wide worker pool; keeps progress reporting in arrival order.
    let next = 0;
    let firstError: Error | null = null;
    const workers = Array.from({ length: Math.min(MAX_CONCURRENCY, entries.length) }, async () => {
      while (next < entries.length && !firstError) {
        const index = next++;
        try {
          await loadEntry(entries[index] as AssetEntry);
        } catch (error) {
          firstError = error as Error;
          return;
        }
        loadedBytes += weights[index] ?? 0;
        report();
      }
    });
    await Promise.all(workers);
    if (firstError) throw firstError;
    report();

    const missing = (key: string): Error => new Error(`No asset loaded under key "${key}"`);
    return {
      model: (key) => {
        const scene = models.get(key);
        if (!scene) throw missing(key);
        // Fresh clone sharing geometry and materials; skinned meshes need the
        // skeleton-aware clone so bones do not alias between instances.
        return cloneSkinned(scene);
      },
      texture: (key) => {
        const texture = textures.get(key);
        if (!texture) throw missing(key);
        return texture;
      },
      audio: (key) => audios.get(key) ?? null,
      json: <T>(key: string) => {
        const value = jsons.get(key);
        if (value === undefined) throw missing(key);
        return value as T;
      },
      binary: (key) => binaries.get(key) ?? null,
      has: (key) =>
        models.has(key) || textures.has(key) || audios.has(key) || jsons.has(key) || binaries.has(key),
    };
  };

  return { load };
}
