/**
 * Engine preview page — visual self-check bench for @polyforge/engine.
 *
 * A representative PBR scene (shadowed ground, polished metal, rough plastic,
 * HDR emissive bars, a texture+normal-mapped sphere) rendered through the real
 * stage, plus a tiny demo game mounted through `mountGame` with test-double
 * services, plus an in-memory GLB pushed through the asset loader's model
 * pipeline. Keyboard 1–4 / Q W E R / Z X C switch environment, post profile
 * and quality tier; the HUD line reports fps and GLB-loader status.
 */
import * as THREE from 'three';
import type {
  EnvironmentPreset,
  GameDefinition,
  GameServices,
  PostProfile,
  QualityTier,
} from '@polyforge/game-sdk';
import {
  createMockAudio,
  createMockFx,
  createMockInput,
  createOfflineNet,
} from '@polyforge/game-sdk/testing';
import { Document as GltfDocument, NodeIO } from '@gltf-transform/core';
import { createAssetLoader, createCameraRig, createStage, mountGame } from '@polyforge/engine';

// ---------------------------------------------------------------------------
// Minimal single-triangle GLB built in memory (no binary fixture needed).
// ---------------------------------------------------------------------------

async function buildSampleGlb(): Promise<Uint8Array> {
  const io = new NodeIO();
  const document = new GltfDocument();
  const buffer = document.createBuffer(); // accessors must reference it for writeBinary
  const positions = document
    .createAccessor('positions', buffer)
    .setArray(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0, 0.6, 0]))
    .setType('VEC3');
  const indices = document
    .createAccessor('indices', buffer)
    .setArray(new Uint16Array([0, 1, 2]))
    .setType('SCALAR');
  const primitive = document
    .createPrimitive()
    .setMaterial(document.createMaterial('red'))
    .setAttribute('POSITION', positions)
    .setIndices(indices);
  const mesh = document.createMesh('tri').addPrimitive(primitive);
  const node = document.createNode('tri-node').setMesh(mesh);
  document.createScene('scene').addChild(node);
  return await io.writeBinary(document);
}

// ---------------------------------------------------------------------------
// Procedural texture helpers (colour + matching normal map, no files).
// ---------------------------------------------------------------------------

function makeBumpTextures(size = 256): { map: THREE.Texture; normalMap: THREE.Texture } {
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      height[y * size + x] =
        Math.sin(u * Math.PI * 8) * 0.35 +
        Math.sin((u + v) * Math.PI * 5 + 1.7) * 0.3 +
        Math.sin(v * Math.PI * 12) * 0.2;
    }
  }
  const at = (x: number, y: number): number =>
    height[((y + size) % size) * size + ((x + size) % size)] as number;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const colorCtx = colorCanvas.getContext('2d')!;
  const colorImage = colorCtx.createImageData(size, size);
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const normalCtx = normalCanvas.getContext('2d')!;
  const normalImage = normalCtx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const h = at(x, y);
      const shade = Math.round(((h + 0.85) / 1.7) * 120 + 90);
      colorImage.data[i * 4] = shade * 0.45;
      colorImage.data[i * 4 + 1] = shade * 0.62;
      colorImage.data[i * 4 + 2] = shade;
      colorImage.data[i * 4 + 3] = 255;
      const strength = 2.2;
      const nx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const ny = (at(x, y - 1) - at(x, y + 1)) * strength;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      normalImage.data[i * 4] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      normalImage.data[i * 4 + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      normalImage.data[i * 4 + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      normalImage.data[i * 4 + 3] = 255;
    }
  }
  colorCtx.putImageData(colorImage, 0, 0);
  normalCtx.putImageData(normalImage, 0, 0);
  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  return { map, normalMap };
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

const stageElement = document.getElementById('stage') as HTMLElement;
const overlay = document.getElementById('overlay') as HTMLElement;
const hud = document.getElementById('hud') as HTMLElement;

const stage = createStage(stageElement, {
  quality: 'high',
  post: 'soft',
  environment: 'day',
});
const rig = createCameraRig(stage, { getTrauma: () => services?.fx.trauma ?? 0 });
stage.setShadowBounds(new THREE.Vector3(0, 0, 0), 12);

{
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(300, 300),
    new THREE.MeshStandardMaterial({ color: 0x98a0aa, roughness: 0.85, metalness: 0.05 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  stage.root.add(ground);

  const metal = new THREE.Mesh(
    new THREE.SphereGeometry(1.1, 64, 32),
    new THREE.MeshStandardMaterial({ color: 0xd8dde3, metalness: 1, roughness: 0.12 })
  );
  metal.position.set(-2.6, 1.1, 0);
  metal.castShadow = true;
  stage.root.add(metal);

  const plastic = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.8, 1.1, 24, 48),
    new THREE.MeshStandardMaterial({ color: 0xd94f2b, roughness: 0.55, metalness: 0 })
  );
  plastic.position.set(2.7, 1.3, -0.4);
  plastic.castShadow = true;
  stage.root.add(plastic);

  const { map, normalMap } = makeBumpTextures();
  const bump = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 32),
    new THREE.MeshStandardMaterial({
      map,
      normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.45,
      metalness: 0.1,
    })
  );
  bump.position.set(0, 1, 2.6);
  bump.castShadow = true;
  stage.root.add(bump);

  const emissiveMaterial = new THREE.MeshStandardMaterial({
    color: 0x220a02,
    emissive: new THREE.Color(3.2, 1.15, 0.25),
    roughness: 0.4,
  });
  for (const [x, z, ry] of [
    [-4.6, 3.2, 0.4],
    [4.6, 3.2, -0.4],
  ] as Array<[number, number, number]>) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.2, 0.28), emissiveMaterial);
    bar.position.set(x, 1.1, z);
    bar.rotation.y = ry;
    stage.root.add(bar);
  }
}

rig.follow(new THREE.Object3D(), {
  offset: { x: -1.5, y: 5.5, z: 12.5 },
  lookOffset: { x: 0, y: 2.6, z: -1 },
  damping: 5,
  fov: 45,
});

// ---------------------------------------------------------------------------
// Demo game mounted through the real runtime with test-double services
// ---------------------------------------------------------------------------

interface DemoServices extends GameServices {
  fx: ReturnType<typeof createMockFx>;
}

let services: DemoServices | null = null;
let handle: Awaited<ReturnType<typeof mountGame>> | null = null;

const demoDef: GameDefinition = {
  meta: {
    id: 'engine-demo',
    title: 'Engine Demo',
    tagline: 'Runtime smoke test',
    description: 'A minimal game verifying the mountGame lifecycle on the preview page.',
    howToPlay: ['Watch it spin.'],
    controls: [{ device: 'keyboard', label: 'Space — start' }],
    category: 'creative',
    tags: ['demo'],
    difficulty: 'easy',
    media: { poster: 'poster.jpg' },
    theme: { accent: '#ffd166', accent2: '#ef476f', surface: '#101216' },
    modes: [
      { id: 'daily', name: 'Daily', seeded: true },
      { id: 'free', name: 'Free' },
    ],
    version: '1.0.0',
    status: 'beta',
    devices: ['desktop'],
    orientation: 'landscape',
  },
  assets: { assets: [{ key: 'sample-glb', url: '', kind: 'model' }] },
  input: { spin: { keys: ['KeyS'] } },
  create: (ctx) => {
    const knot = new THREE.Mesh(
      new THREE.TorusKnotGeometry(0.55, 0.2, 180, 32),
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        metalness: 0.6,
        roughness: 0.25,
        emissive: 0x083344,
        emissiveIntensity: 0.6,
      })
    );
    knot.position.set(0, 2.6, -2.2);
    knot.castShadow = true;
    ctx.stage.root.add(knot);
    const sample = ctx.assets.model('sample-glb').clone();
    sample.scale.setScalar(2.5);
    sample.position.set(-0.2, 0.05, 0.6);
    ctx.stage.root.add(sample);
    let spin = 0;
    let running = false;
    let elapsed = 0;
    return {
      start: (options) => {
        running = true;
        elapsed = 0;
        spin = 0;
        knot.rotation.set(0, 0, 0);
        ctx.setHud({ banner: `seed ${options.seed}`, hide: false });
        ctx.audio.sfx('start');
      },
      step: (dt) => {
        if (!running) return;
        spin += dt * (1.5 + ctx.input.axis('spin'));
        knot.rotation.y = spin;
        elapsed += dt;
        if (elapsed >= 6) {
          running = false;
          ctx.finish({ kind: 'complete', title: 'Demo complete', score: Math.round(spin * 100) });
        }
      },
      render: () => undefined,
      pause: () => {
        running = false;
      },
      resume: () => {
        running = true;
      },
      dispose: () => {
        knot.removeFromParent();
      },
    };
  },
};

async function mountDemo(glbUrl: string): Promise<void> {
  services = {
    input: createMockInput(demoDef.input),
    audio: createMockAudio(),
    fx: createMockFx(),
    net: createOfflineNet(),
    save: { get: () => ({}), set: () => ({}), reset: () => undefined, subscribe: () => () => undefined },
    onEvent: (event) => {
      if (event.name === 'run_end') console.info('[demo] run_end', event.data);
    },
  };
  const def: GameDefinition = {
    ...demoDef,
    assets: { assets: [{ key: 'sample-glb', url: glbUrl, kind: 'model', bytes: glbByteLength }] },
  };
  handle = await mountGame(def, services, {
    stage,
    overlay,
    countdownSeconds: 1.2,
    stepHz: 60,
    onExit: () => undefined,
  });
  handle.start({});
}

function restartDemo(): void {
  if (!handle) return;
  handle.restart();
}

// ---------------------------------------------------------------------------
// GLB asset-loader check + status line
// ---------------------------------------------------------------------------

let glbByteLength = 0;
let glbStatus = 'GLB …';

async function verifyGlbPipeline(): Promise<void> {
  try {
    const bytes = await buildSampleGlb();
    glbByteLength = bytes.byteLength;
    const blobUrl = URL.createObjectURL(
      new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'model/gltf-binary' })
    );
    const loader = createAssetLoader({ renderer: stage.renderer });
    const store = await loader.load(
      { assets: [{ key: 'sample-glb', url: blobUrl, kind: 'model', bytes: glbByteLength }] },
      services?.audio ?? createMockAudio(),
      undefined
    );
    const model = store.model('sample-glb');
    glbStatus = `GLB ok (${glbByteLength} B, type ${model.type})`;
    await mountDemo(blobUrl);
  } catch (cause) {
    glbStatus = `GLB FAILED: ${cause instanceof Error ? cause.message : String(cause)}`;
    console.error(cause);
  }
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

const ENVIRONMENTS: readonly EnvironmentPreset[] = ['studio', 'day', 'sunset', 'night'];
const POSTS: readonly PostProfile[] = ['none', 'soft', 'neon', 'flat'];
const QUALITIES: readonly QualityTier[] = ['low', 'medium', 'high'];

// Screenshot-friendly: the URL picks the initial state (?env=sunset&post=neon&quality=medium).
const params = new URLSearchParams(window.location.search);
let envIndex = Math.max(0, ENVIRONMENTS.indexOf((params.get('env') as EnvironmentPreset) ?? 'day'));
let postIndex = Math.max(0, POSTS.indexOf((params.get('post') as PostProfile) ?? 'soft'));
let qualityIndex = Math.max(0, QUALITIES.indexOf((params.get('quality') as QualityTier) ?? 'high'));

window.addEventListener('keydown', (event) => {
  const key = event.code;
  if (key === 'Digit1') setEnv(0);
  else if (key === 'Digit2') setEnv(1);
  else if (key === 'Digit3') setEnv(2);
  else if (key === 'Digit4') setEnv(3);
  else if (key === 'KeyQ') setPost(0);
  else if (key === 'KeyW') setPost(1);
  else if (key === 'KeyE') setPost(2);
  else if (key === 'KeyR') setPost(3);
  else if (key === 'KeyZ') setQuality(0);
  else if (key === 'KeyX') setQuality(1);
  else if (key === 'KeyC') setQuality(2);
  else if (key === 'Space') {
    event.preventDefault();
    if (event.shiftKey) restartDemo();
    else handle?.start({});
  }
});

function setEnv(index: number): void {
  const preset = ENVIRONMENTS[index];
  if (!preset) return;
  envIndex = index;
  void stage.setEnvironment(preset);
}
function setPost(index: number): void {
  const profile = POSTS[index];
  if (!profile) return;
  postIndex = index;
  stage.setPost(profile);
}
function setQuality(index: number): void {
  const tier = QUALITIES[index];
  if (!tier) return;
  qualityIndex = index;
  stage.setQuality(tier);
  handle?.setQuality(tier);
}

// Apply the URL-picked initial state.
setEnv(envIndex);
setPost(postIndex);
setQuality(qualityIndex);

// `?ctxloss` forces a WebGL context loss after two seconds to exercise the
// restore path end to end (environment rebuild, post rebuild, continue).
if (params.get('ctxloss') !== null) {
  setTimeout(() => {
    console.warn('[preview] forcing WebGL context loss');
    stage.renderer.forceContextLoss();
    stage.onContextRestored(() => console.warn('[preview] context restored, env rebuilt'));
    // three's forceContextLoss only loses; restore through the same extension.
    setTimeout(() => {
      (stage.renderer.getContext() as WebGL2RenderingContext)
        .getExtension('WEBGL_lose_context')
        ?.restoreContext();
    }, 1200);
  }, 2000);
}

// ---------------------------------------------------------------------------
// Frame driver + status line
// ---------------------------------------------------------------------------

let frames = 0;
let lastStatus = performance.now();

function tick(): void {
  requestAnimationFrame(tick);
  // Before the game mounts this loop shows the showcase scene; afterwards the
  // runtime's own loop owns the camera and the canvas (contract §3.2), so we
  // only keep the status line alive.
  if (!handle) {
    rig.update(1 / 60);
    stage.render();
  }
  frames += 1;
  const now = performance.now();
  if (now - lastStatus >= 500) {
    const fps = Math.round((frames * 1000) / (now - lastStatus));
    frames = 0;
    lastStatus = now;
    const phase = handle?.phase.get() ?? 'mounting';
    hud.innerHTML =
      `<b>1–4</b> env: ${ENVIRONMENTS[envIndex]} · <b>Q W E R</b> post: ${POSTS[postIndex]} · ` +
      `<b>Z X C</b> quality: ${QUALITIES[qualityIndex]} · <b>Space</b> start<br>` +
      `${glbStatus} · ${fps} fps · phase: ${phase} · tri: ${stage.renderer.info.render.triangles}`;
    if (phase === 'finished') restartDemo();
  }
}

void verifyGlbPipeline().then(() => tick());
