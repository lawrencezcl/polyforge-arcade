import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { QualityPreset } from '../types';

export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createConfiguredRenderer(
  container: HTMLElement,
  isSoftwareGl: boolean,
  quality: QualityPreset,
): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && quality !== 'low',
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const maxDpr = quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.shadowMap.enabled = !isSoftwareGl && quality !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const w = Math.max(container.clientWidth || window.innerWidth, 1);
  const h = Math.max(container.clientHeight || window.innerHeight, 1);
  renderer.setSize(w, h);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);
  return renderer;
}

export function applyStudioEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();
  return envTex;
}

export function createThreePointRig(
  scene: THREE.Scene,
  options: {
    skyColor?: number;
    groundColor?: number;
    keyColor?: number;
    keyIntensity?: number;
    hemiIntensity?: number;
    shadowBounds?: number;
    keyPos?: [number, number, number];
  } = {},
): { key: THREE.DirectionalLight; hemi: THREE.HemisphereLight; rim: THREE.DirectionalLight } {
  const hemi = new THREE.HemisphereLight(
    options.skyColor ?? 0x93c5fd,
    options.groundColor ?? 0x1e293b,
    options.hemiIntensity ?? 0.7,
  );
  scene.add(hemi);

  const key = new THREE.DirectionalLight(options.keyColor ?? 0xfff3d6, options.keyIntensity ?? 2.1);
  const [kx, ky, kz] = options.keyPos ?? [14, 22, 12];
  key.position.set(kx, ky, kz);
  key.castShadow = true;
  const d = options.shadowBounds ?? 22;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -d;
  key.shadow.camera.right = d;
  key.shadow.camera.top = d;
  key.shadow.camera.bottom = -d;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 70;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.02;
  scene.add(key);

  const rim = new THREE.DirectionalLight(0x60a5fa, 0.65);
  rim.position.set(-14, 10, -14);
  scene.add(rim);

  return { key, hemi, rim };
}

export function createCanvasTexture(
  drawFn: (ctx: CanvasRenderingContext2D, size: number) => void,
  size = 256,
  isColor = true,
  renderer?: THREE.WebGLRenderer,
  repeat = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    drawFn(ctx, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (repeat !== 1) {
    tex.repeat.set(repeat, repeat);
  }
  if (renderer) {
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  tex.needsUpdate = true;
  return tex;
}

export function createGridFloorTexture(
  bgHex: string,
  lineHex: string,
  accentHex: string,
  renderer?: THREE.WebGLRenderer,
  repeat = 8,
): THREE.CanvasTexture {
  return createCanvasTexture(
    (ctx, s) => {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = lineHex;
      ctx.lineWidth = 2;
      const step = s / 4;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(i * step, 0);
        ctx.lineTo(i * step, s);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * step);
        ctx.lineTo(s, i * step);
        ctx.stroke();
      }
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, s - 3, s - 3);
    },
    256,
    true,
    renderer,
    repeat,
  );
}

export function createContactShadowMesh(radius = 0.85, opacity = 0.4): THREE.Mesh {
  const tex = createCanvasTexture(
    (ctx, s) => {
      const grad = ctx.createRadialGradient(s / 2, s / 2, s * 0.08, s / 2, s / 2, s * 0.48);
      grad.addColorStop(0, 'rgba(0,0,0,0.85)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0.35)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
    },
    128,
    true,
  );
  const geo = new THREE.CircleGeometry(radius, 20);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.015;
  mesh.renderOrder = 1;
  return mesh;
}

interface ParticleState {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  gravity: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export class ParticlePool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly particles: ParticleState[];
  private cursor = 0;

  constructor(maxCount = 180, baseSize = 0.16) {
    const geo = new THREE.IcosahedronGeometry(baseSize, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.1,
      emissive: 0x222222,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, maxCount);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    this.particles = [];
    for (let i = 0; i < maxCount; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -500,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        gravity: 9.8,
      });
      _dummy.position.set(0, -500, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.mesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public burst(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed = 6,
    scale = 1,
    gravity = 12,
  ): void {
    _color.setHex(colorHex);
    for (let c = 0; c < count; c++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.particles.length;
      const p = this.particles[idx];
      const theta = Math.random() * Math.PI * 2;
      const up = 0.25 + Math.random() * 0.85;
      const spd = speed * (0.45 + Math.random() * 0.75);
      p.active = true;
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.45;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(theta) * spd * (1 - up * 0.3);
      p.vy = up * spd;
      p.vz = Math.sin(theta) * spd * (1 - up * 0.3);
      p.scale = scale * (0.65 + Math.random() * 0.7);
      p.gravity = gravity;
      this.mesh.setColorAt(idx, _color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -500, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy *= -0.4;
      }
      const s = p.scale * (1 - p.life / p.maxLife);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.life * 6, p.life * 4, 0);
      _dummy.scale.setScalar(Math.max(0.01, s));
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.bumpMap?.dispose();
        std.roughnessMap?.dispose();
        std.emissiveMap?.dispose();
        m.dispose();
      }
    }
  });
}

// ============================================================================
// Composite 3-12 part procedural 3D models (Bottom-Center Pivots)
// ============================================================================

export function buildCrashDummy(primaryColor = 0xf59e0b): THREE.Group {
  const group = new THREE.Group();
  const suitMat = new THREE.MeshStandardMaterial({ color: primaryColor, roughness: 0.65, metalness: 0.1 });
  const jointMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.6 });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.12,
    metalness: 0.85,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.25,
  });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4, metalness: 0.2 });

  // Pelvis + Torso
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.3), jointMat);
  pelvis.position.y = 0.72;
  group.add(pelvis);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.36), suitMat);
  torso.position.y = 1.12;
  torso.castShadow = true;
  group.add(torso);

  const chestBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 16), stripeMat);
  chestBadge.rotation.x = Math.PI / 2;
  chestBadge.position.set(0, 1.16, 0.19);
  group.add(chestBadge);

  // Head + Helmet Visor
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), suitMat);
  head.position.y = 1.62;
  head.castShadow = true;
  group.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.18), visorMat);
  visor.position.set(0, 1.64, 0.15);
  group.add(visor);

  // Legs
  for (const sx of [-0.15, 0.15]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.42, 6, 10), suitMat);
    leg.position.set(sx, 0.34, 0);
    leg.castShadow = true;
    group.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.26), jointMat);
    boot.position.set(sx, 0.06, 0.04);
    group.add(boot);
  }

  // Arms
  for (const sx of [-0.38, 0.38]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.38, 6, 10), jointMat);
    arm.position.set(sx, 1.12, 0);
    arm.rotation.z = sx < 0 ? 0.18 : -0.18;
    arm.castShadow = true;
    group.add(arm);
  }

  return group;
}

export function buildDriftCar(bodyColor = 0x06b6d4): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    roughness: 0.25,
    metalness: 0.65,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.9,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.9 });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff2244,
    emissive: 0xef4444,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  // Lower chassis (oriented facing -Z)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.42, 3.2), bodyMat);
  chassis.position.y = 0.46;
  chassis.castShadow = true;
  group.add(chassis);

  // Wedge nose
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.22, 1.1), bodyMat);
  hood.position.set(0, 0.62, -0.95);
  hood.rotation.x = 0.12;
  group.add(hood);

  // Cabin canopy
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.42, 1.35), glassMat);
  cabin.position.set(0, 0.84, 0.15);
  cabin.castShadow = true;
  group.add(cabin);

  // Rear wing spoiler
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 0.34), bodyMat);
  wing.position.set(0, 1.02, 1.38);
  group.add(wing);
  for (const sx of [-0.55, 0.55]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.2), glassMat);
    strut.position.set(sx, 0.82, 1.38);
    group.add(strut);
  }

  // 4 Wheels + Rims
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.26, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.28, 10);
  rimGeo.rotateZ(Math.PI / 2);

  for (const [wx, wz] of [
    [-0.78, -0.96],
    [0.78, -0.96],
    [-0.78, 0.98],
    [0.78, 0.98],
  ]) {
    const wheel = new THREE.Mesh(wheelGeo, tireMat);
    wheel.position.set(wx, 0.32, wz);
    wheel.castShadow = true;
    group.add(wheel);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(wx, 0.32, wz);
    group.add(rim);
  }

  // Headlights & Taillights
  for (const sx of [-0.52, 0.52]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.08), headMat);
    hl.position.set(sx, 0.52, -1.61);
    group.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.08), tailMat);
    tl.position.set(sx, 0.55, 1.61);
    group.add(tl);
  }

  return group;
}

export function buildSubmarine(hullColor = 0xf59e0b): THREE.Group {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.45, metalness: 0.35 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.75 });
  const domeMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.65,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfde047,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });

  // Main hull facing -Z
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.58, 1.35, 8, 16), hullMat);
  hull.rotation.x = Math.PI / 2;
  hull.position.y = 0.7;
  hull.castShadow = true;
  group.add(hull);

  // Acrylic front dome
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.52, 16, 12), domeMat);
  dome.position.set(0, 0.72, -0.82);
  group.add(dome);

  // Conning tower
  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 0.7), trimMat);
  tower.position.set(0, 1.35, 0.1);
  group.add(tower);

  // Propeller shroud + blades
  const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 8, 18), trimMat);
  shroud.position.set(0, 0.7, 1.32);
  group.add(shroud);

  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.06), glowMat);
  prop.position.set(0, 0.7, 1.32);
  prop.name = 'propeller';
  group.add(prop);

  // Twin floodlights
  for (const sx of [-0.42, 0.42]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.25, 10), trimMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(sx, 0.58, -0.78);
    group.add(pod);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.09, 10), glowMat);
    lens.position.set(sx, 0.58, -0.92);
    lens.rotation.y = Math.PI;
    group.add(lens);
  }

  // Skids
  for (const sx of [-0.4, 0.4]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 1.6), trimMat);
    skid.position.set(sx, 0.08, 0);
    group.add(skid);
  }

  return group;
}

export function buildPetCreature(bodyColor = 0xfbbf24, accentColor = 0xf97316): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.65, metalness: 0.05 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.55, metalness: 0.05 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.4 });
  const collarMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.6 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 14), bodyMat);
  body.scale.set(1, 0.9, 1.18);
  body.position.set(0, 0.52, 0);
  body.castShadow = true;
  group.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 14), bodyMat);
  head.position.set(0, 0.96, -0.28);
  head.castShadow = true;
  group.add(head);

  // Ears
  for (const sx of [-0.22, 0.22]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 8), accentMat);
    ear.position.set(sx, 1.28, -0.28);
    ear.rotation.z = sx < 0 ? 0.32 : -0.32;
    group.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), eyeMat);
    eye.position.set(sx * 0.62, 1.0, -0.58);
    group.add(eye);
  }

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), accentMat);
  nose.position.set(0, 0.92, -0.64);
  group.add(nose);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 8, 16), collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.72, -0.18);
  group.add(collar);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 8), accentMat);
  tail.position.set(0, 0.62, 0.58);
  tail.rotation.x = Math.PI / 3;
  tail.name = 'tail';
  group.add(tail);

  // 4 Paws
  for (const [px, pz] of [
    [-0.22, -0.25],
    [0.22, -0.25],
    [-0.22, 0.25],
    [0.22, 0.25],
  ]) {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), accentMat);
    paw.position.set(px, 0.12, pz);
    group.add(paw);
  }

  return group;
}

export function buildLowPolyTree(scale = 1, leafHex = 0x22c55e): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9, metalness: 0.02 });
  const leafMat = new THREE.MeshStandardMaterial({ color: leafHex, roughness: 0.75, metalness: 0.02, flatShading: true });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 1.2, 7), trunkMat);
  trunk.position.y = 0.6;
  trunk.castShadow = true;
  group.add(trunk);

  const crown1 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.35, 7), leafMat);
  crown1.position.y = 1.55;
  crown1.castShadow = true;
  group.add(crown1);

  const crown2 = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.1, 7), leafMat);
  crown2.position.y = 2.25;
  crown2.castShadow = true;
  group.add(crown2);

  const crown3 = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.85, 7), leafMat);
  crown3.position.y = 2.85;
  group.add(crown3);

  group.scale.setScalar(scale);
  return group;
}
