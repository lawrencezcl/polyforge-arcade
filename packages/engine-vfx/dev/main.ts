/**
 * VFX preview page. The engine package that owns `createStage` lives on another
 * workstream, so this page stubs the parts of `Stage` the FxKit touches with a
 * real WebGLRenderer + camera + scene and a type-level cast. It cycles the four
 * signature bursts (sparks, confetti, dust, splash) plus flash/shake so the
 * look can be verified from headless screenshots.
 */
import * as THREE from 'three';
import { createFxKit } from '@polyforge/engine-vfx';
import type { FxKit, Stage, StageSize, Vec3 } from '@polyforge/game-sdk';
import type { FxKitExtras } from '@polyforge/engine-vfx';

const container = document.getElementById('app') as HTMLElement;
const overlay = document.getElementById('overlay') as HTMLElement;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x161d24);
scene.fog = new THREE.Fog(0x161d24, 16, 44);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 120);
const cameraHome = new THREE.Vector3(0, 3.6, 8.5);
camera.position.copy(cameraHome);
camera.lookAt(0, 0.7, 0);

const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
sun.position.set(6, 10, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -12;
sun.shadow.camera.right = 12;
sun.shadow.camera.top = 12;
sun.shadow.camera.bottom = -12;
sun.shadow.bias = -0.0005;
const fill = new THREE.HemisphereLight(0x9db8d9, 0x3a4436, 0.85);
scene.add(sun, sun.target, fill);

// Ground: procedural checker-plus-grain texture for a bit of material response.
const groundCanvas = document.createElement('canvas');
groundCanvas.width = 256;
groundCanvas.height = 256;
{
  const ctx = groundCanvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = '#2c3640';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      if ((x + y) % 2 === 0) {
        ctx.fillStyle = '#323e4a';
        ctx.fillRect(x * 32, y * 32, 32, 32);
      }
    }
  }
  for (let i = 0; i < 2600; i++) {
    const shade = Math.floor(Math.random() * 30);
    ctx.fillStyle = `rgba(${70 + shade},${84 + shade},${96 + shade},0.16)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
}
const groundTexture = new THREE.CanvasTexture(groundCanvas);
groundTexture.wrapS = THREE.RepeatWrapping;
groundTexture.wrapT = THREE.RepeatWrapping;
groundTexture.repeat.set(6, 6);
groundTexture.colorSpace = THREE.SRGBColorSpace;
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60),
  new THREE.MeshStandardMaterial({ map: groundTexture, roughness: 0.92, metalness: 0.05 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// A pedestal gives the bursts a subject and the shadows something to land on.
const pedestal = new THREE.Mesh(
  new THREE.CylinderGeometry(0.7, 0.9, 0.5, 48),
  new THREE.MeshStandardMaterial({ color: 0x45525f, roughness: 0.6, metalness: 0.25 })
);
pedestal.position.y = 0.25;
pedestal.castShadow = true;
pedestal.receiveShadow = true;
scene.add(pedestal);

const root = new THREE.Group();
scene.add(root);

const size: StageSize = {
  width: window.innerWidth,
  height: window.innerHeight,
  dpr: renderer.getPixelRatio(),
};
// The real Stage is owned by the engine workstream; the FxKit only needs
// `root`, `camera` and `quality`, which this stub provides for real.
const stage = { scene, camera, renderer, root, sun, fill, quality: 'high', size } as unknown as Stage;

const fx: FxKit & FxKitExtras = createFxKit(stage, {
  overlay,
});
document.addEventListener('keydown', (event) => {
  if (event.code === 'Digit1') fx.setQuality('high');
  if (event.code === 'Digit2') fx.setQuality('medium');
  if (event.code === 'Digit3') fx.setQuality('low');
});

// --- burst choreography -------------------------------------------------------

interface BurstCue {
  position: Vec3;
  count: number;
  speed: number;
  size: number;
  lifetime: number;
  gravity: number;
  spread: number;
  drag?: number;
  direction?: Vec3;
  colors?: number[];
  material?: 'spark' | 'chip' | 'puff' | 'drop' | 'mix' | undefined;
  shake: number;
  flash?: { color: string; opacity: number; seconds: number };
}

const cues: BurstCue[] = [
  {
    // Golden sparks off the pedestal — the "hit something hard" signature.
    position: { x: 0, y: 0.7, z: 0 },
    count: 110,
    speed: 5,
    size: 0.17,
    lifetime: 0.65,
    gravity: 6.5,
    drag: 2.2,
    spread: 0.8,
    colors: [0xffd27d, 0xffb347, 0xfff3c4, 0xff8a3d, 0xffefef],
    material: 'spark',
    shake: 0.35,
  },
  {
    // Confetti ribbon burst — celebration. High speed separates the chips so
    // each ribbon reads on its own instead of stacking into pastel mush.
    position: { x: -2.6, y: 1.4, z: -1 },
    count: 70,
    speed: 5.4,
    size: 0.27,
    lifetime: 1.9,
    gravity: 2.6,
    spread: 0.85,
    colors: [0xff5d73, 0xffd166, 0x4ecdc4, 0x9b5de5, 0xf8f9fa, 0x5aa9e6],
    material: 'chip',
    shake: 0,
    flash: { color: '#fff6d8', opacity: 0.3, seconds: 0.3 },
  },
  {
    // Dust kick — a landing: slow, buoyant puffs that grow and thin out while
    // hanging in the air.
    position: { x: 2.6, y: 0.14, z: 1.2 },
    count: 52,
    speed: 1.5,
    size: 0.85,
    lifetime: 2.3,
    spread: 1,
    gravity: -0.35,
    drag: 2.8,
    colors: [0xd9c7a3, 0xcfc8bc, 0xa8977d],
    material: 'puff',
    shake: 0.12,
  },
  {
    // Water splash — big drops up the main column, small drops scattering,
    // a mist of water-tinted puffs, all composed by material 'drop'.
    position: { x: 0.6, y: 0.06, z: 2.2 },
    count: 120,
    speed: 5.8,
    size: 0.14,
    lifetime: 1,
    gravity: 12,
    spread: 0.5,
    direction: { x: 0, y: 1, z: 0.15 },
    material: 'drop',
    shake: 0.2,
  },
];

let cueIndex = -1;
let nextCueAt = 0.55;
const elapsed = { t: 0 };

const fireCue = (cue: BurstCue): void => {
  fx.burst({ ...cue });
  if (cue.shake > 0) fx.shake(cue.shake);
  if (cue.flash) fx.flash(cue.flash.color, cue.flash.opacity, cue.flash.seconds);
};

/** Origin of the most recent burst, for the HUD diagnostic. */
const lastOrigin = { x: 0, y: 0, z: 0 };
const fireCueTracked = (cue: BurstCue): void => {
  lastOrigin.x = cue.position.x;
  lastOrigin.y = cue.position.y;
  lastOrigin.z = cue.position.z;
  fireCue(cue);
};

// Click (or tap) the ground to burst there — a quick manual check of pointer-driven use.
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
window.addEventListener('pointerdown', (event) => {
  pointerNdc.set((event.clientX / window.innerWidth) * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointerNdc, camera);
  const hit = raycaster.intersectObject(ground)[0];
  if (!hit) return;
  const base = cues[cueIndex < 0 ? 0 : cueIndex % cues.length] ?? cues[0];
  if (!base) return;
  fireCueTracked({ ...base, position: hit.point, shake: 0.2 });
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let last = performance.now();
const hud = document.getElementById('hint') as HTMLElement;
const frame = (now: number): void => {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  elapsed.t += dt;

  if (elapsed.t >= nextCueAt) {
    cueIndex = (cueIndex + 1) % cues.length;
    fireCueTracked(cues[cueIndex] as BurstCue);
    nextCueAt = elapsed.t + 1.05;
  }

  fx.update(dt);

  // The real camera rig reads trauma; here we wing it so shake is visible.
  const trauma = fx.trauma;
  const shakeAngle = trauma * trauma * 0.05;
  camera.position.x = cameraHome.x + trauma * 0.14 * Math.sin(elapsed.t * 91);
  camera.position.y = cameraHome.y + trauma * 0.1 * Math.sin(elapsed.t * 117 + 1.3);
  camera.rotateZ(shakeAngle * Math.sin(elapsed.t * 137));
  camera.lookAt(0, 0.7, 0);

  renderer.render(scene, camera);
  const chips = fx.pools.chips;
  let displacement = 0;
  let counted = 0;
  for (let i = 0; i < chips.capacityUsed && counted < 200; i++) {
    const state = chips.debugState(i);
    if (!state.alive) continue;
    displacement += Math.hypot(state.x - lastOrigin.x, state.y - lastOrigin.y, state.z - lastOrigin.z);
    counted++;
  }
  const meanDisplacement = counted > 0 ? (displacement / counted).toFixed(2) : '-';
  hud.textContent = `t=${elapsed.t.toFixed(2)} sparks=${fx.pools.sparks.active} chips=${fx.pools.chips.active} puffs=${fx.pools.puffs.active} drops=${fx.pools.drops.active} disp=${meanDisplacement} trauma=${trauma.toFixed(2)} hitStop=${fx.hitStopRemaining.toFixed(2)}`;
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);

// Debug mode for screenshots: ?cue=N fires cue N immediately and stops the
// scheduler; ?t=seconds pre-advances the simulation deterministically so a
// headless screenshot captures an exact moment of the burst.
const params = new URLSearchParams(window.location.search);
if (params.has('cue')) {
  const index = Math.max(0, Math.min(cues.length - 1, Number.parseInt(params.get('cue') ?? '0', 10)));
  cueIndex = index - 1;
  nextCueAt = Number.POSITIVE_INFINITY;
  fireCueTracked(cues[index] as BurstCue);
  const advance = Number.parseFloat(params.get('t') ?? '0');
  if (Number.isFinite(advance) && advance > 0) {
    const steps = Math.round(advance / (1 / 60));
    for (let i = 0; i < steps; i++) fx.update(1 / 60);
    elapsed.t = advance;
    nextCueAt = Number.POSITIVE_INFINITY;
  }
}
