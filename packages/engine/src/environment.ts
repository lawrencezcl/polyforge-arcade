/**
 * Environment presets for the stage: image-based lighting built from tiny
 * procedural sky scenes pushed through PMREM — no HDRI downloads anywhere.
 *
 * Every preset returns a THREE.Scene that is rendered once by
 * `PMREMGenerator.fromScene` and then discarded. Emitters (sun disc, moon,
 * stars) use HDR basic materials so they survive the float pipeline: they
 * both drive the IBL and give bloom something to catch.
 */
import * as THREE from 'three';
import type { EnvironmentPreset } from '@polyforge/game-sdk';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface EnvironmentTuning {
  /** IBL strength on `scene.environmentIntensity`. */
  envIntensity: number;
  /** Sun direction (unit-ish; normalised before use), colour and intensity. */
  sunDirection: THREE.Vector3;
  sunColor: number;
  sunIntensity: number;
  fillSky: number;
  fillGround: number;
  fillIntensity: number;
  /** Default clear colour. */
  clearColor: number;
  /**
   * Whether the captured sky itself becomes `scene.background` (outdoor
   * presets). Studio keeps a flat clear colour — the room probe as a backdrop
   * would be distracting.
   */
  skyBackground: boolean;
  /** Default fog; `null` clears it. */
  fog: { color: number; near: number; far: number } | null;
  /** Builds the (disposable) sky scene the IBL is captured from. */
  build: () => THREE.Scene;
}

// ---------------------------------------------------------------------------
// Sky scene helpers
// ---------------------------------------------------------------------------

const SKY_RADIUS = 100;
const EMITTER_DISTANCE = 82;

/**
 * A gradient sky dome: horizon colour at the horizon, top colour towards the
 * zenith, ground colour below. Captured by PMREM it acts as the ambient IBL.
 */
function createSkyDome(top: number, horizon: number, ground: number): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(top) },
      horizonColor: { value: new THREE.Color(horizon) },
      groundColor: { value: new THREE.Color(ground) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 groundColor;
      varying vec3 vDirection;
      void main() {
        float h = vDirection.y;
        vec3 sky = mix(horizonColor, topColor, pow(max(h, 0.0), 0.35));
        vec3 below = mix(horizonColor, groundColor, pow(max(-h, 0.0), 0.7));
        gl_FragColor = vec4(h >= 0.0 ? sky : below, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 32, 16), material);
  dome.name = 'sky-dome';
  return dome;
}

/** An HDR emitter sphere standing in for the sun or moon in the IBL capture. */
function createEmitter(position: THREE.Vector3, rgb: [number, number, number], radius: number): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial();
  // Raw linear values > 1 make the disc a genuine HDR light source for PMREM.
  material.color.setRGB(rgb[0], rgb[1], rgb[2]);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 8), material);
  mesh.name = 'sky-emitter';
  mesh.position.copy(position).normalize().multiplyScalar(EMITTER_DISTANCE);
  return mesh;
}

/** Sparse bright points high in the sky so the night IBL has sparkle. */
function createStars(count: number, rgb: [number, number, number]): THREE.Points {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // Rejection-sample the upper hemisphere of a sphere.
    let x: number;
    let y: number;
    let z: number;
    do {
      x = Math.random() * 2 - 1;
      y = Math.random();
      z = Math.random() * 2 - 1;
    } while (x * x + y * y + z * z > 1 || y < 0.08);
    const r = SKY_RADIUS * 0.98;
    positions[i * 3] = x * r;
    positions[i * 3 + 1] = y * r;
    positions[i * 3 + 2] = z * r;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({ size: 1.4, sizeAttenuation: false });
  material.color.setRGB(rgb[0], rgb[1], rgb[2]);
  const points = new THREE.Points(geometry, material);
  points.name = 'sky-stars';
  return points;
}

function disposeScene(scene: THREE.Scene): void {
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else material?.dispose();
  });
}

/**
 * Builds the visible backdrop for an outdoor preset: the same dome and
 * emitters the IBL was captured from, scaled up to sit inside the default
 * camera frustum. `scene.background` cannot show a PMREM texture (three only
 * renders cube textures or flat quads there), so the stage owns this group.
 * Returns null for presets without a sky (studio). The caller owns the group
 * and releases it with a deep dispose on preset change and stage disposal.
 */
export function buildBackground(preset: EnvironmentPreset): THREE.Group | null {
  if (preset === 'studio') return null;
  const tuning = environmentTuning(preset);
  const sky = tuning.build();
  const group = new THREE.Group();
  group.name = `sky-background-${preset}`;
  for (const child of [...sky.children]) {
    child.scale.multiplyScalar(BACKGROUND_SCALE);
    child.renderOrder = -1000;
    const material = (child as THREE.Mesh).material as (THREE.Material & { fog?: boolean }) | undefined;
    if (material) material.fog = false;
    group.add(child);
  }
  return group;
}

/** Visible backdrop radius = SKY_RADIUS * BACKGROUND_SCALE, inside camera far 500. */
const BACKGROUND_SCALE = 3;

// ---------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------

function skyScene(...children: THREE.Object3D[]): THREE.Scene {
  const scene = new THREE.Scene();
  children.forEach((child) => scene.add(child));
  return scene;
}

/** The tunings behind `studio | day | sunset | night` (see README for values). */
export function environmentTuning(preset: EnvironmentPreset): EnvironmentTuning {
  switch (preset) {
    case 'studio':
      return {
        envIntensity: 0.85,
        sunDirection: new THREE.Vector3(6, 10, 4),
        sunColor: 0xffffff,
        sunIntensity: 2.2,
        fillSky: 0xdfe8f0,
        fillGround: 0x43474d,
        fillIntensity: 0.9,
        clearColor: 0x1d2025,
        skyBackground: false,
        fog: null,
        // The classic three.js room probe: a balanced neutral studio.
        build: () => new RoomEnvironment(),
      };
    case 'day':
      return {
        envIntensity: 0.9,
        sunDirection: new THREE.Vector3(30, 52, 18),
        sunColor: 0xfff3de,
        sunIntensity: 3.2,
        fillSky: 0xbcd8f7,
        fillGround: 0x6d8a58,
        fillIntensity: 0.75,
        clearColor: 0x9fc4e9,
        skyBackground: true,
        fog: { color: 0xc6def5, near: 60, far: 260 },
        build: () =>
          skyScene(
            createSkyDome(0x2f6fd0, 0xbcd8f2, 0x51663e),
            createEmitter(new THREE.Vector3(30, 52, 18), [9.5, 8.6, 7.2], 7)
          ),
      };
    case 'sunset':
      return {
        envIntensity: 1.0,
        sunDirection: new THREE.Vector3(58, 13, -26),
        sunColor: 0xffb073,
        sunIntensity: 2.6,
        fillSky: 0xd89a7d,
        fillGround: 0x453429,
        fillIntensity: 0.85,
        clearColor: 0xd88f62,
        skyBackground: true,
        fog: { color: 0xdda07d, near: 50, far: 220 },
        build: () =>
          skyScene(
            createSkyDome(0x313879, 0xf2995e, 0x38271d),
            createEmitter(new THREE.Vector3(58, 13, -26), [13, 5.2, 1.9], 9)
          ),
      };
    case 'night':
      return {
        envIntensity: 0.62,
        sunDirection: new THREE.Vector3(-22, 46, -34),
        sunColor: 0xb9cfef,
        sunIntensity: 0.75,
        fillSky: 0x23355a,
        fillGround: 0x0a0d16,
        fillIntensity: 0.4,
        clearColor: 0x0a0f1d,
        skyBackground: true,
        fog: { color: 0x0d1326, near: 40, far: 190 },
        build: () =>
          skyScene(
            createSkyDome(0x040710, 0x1b2a4d, 0x050608),
            createEmitter(new THREE.Vector3(-22, 46, -34), [1.9, 2.3, 3.1], 5),
            createStars(320, [1.6, 1.7, 2.0])
          ),
      };
  }
}

/** Builds and disposes around a preset capture, returning the PMREM texture. */
export function capturePreset(
  pmrem: THREE.PMREMGenerator,
  preset: EnvironmentPreset
): { texture: THREE.Texture; dispose: () => void } {
  const tuning = environmentTuning(preset);
  if (preset === 'studio') {
    const room = tuning.build();
    const target = pmrem.fromScene(room);
    disposeScene(room);
    return { texture: target.texture, dispose: () => target.dispose() };
  }
  const sky = tuning.build();
  const target = pmrem.fromScene(sky, 0, 0.1, SKY_RADIUS * 2.4);
  disposeScene(sky);
  return { texture: target.texture, dispose: () => target.dispose() };
}
