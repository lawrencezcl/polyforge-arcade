import * as THREE from 'three';
import type { BurstOptions, Vec3 } from '@polyforge/game-sdk';

/**
 * A fixed-capacity particle pool rendered through one InstancedMesh.
 *
 * Simulation is CPU-side (gravity, drag, age), rendering is a single draw call:
 * every frame each alive particle's instance matrix is composed from the
 * camera's orientation (billboarding) plus an optional roll for confetti-style
 * chips. Dead particles keep a zero scale so they cost nothing visible.
 */

export interface BurstSampleOptions extends Omit<BurstOptions, 'position'> {
  position: Vec3;
  /** Per-second velocity damping, 0 = none. */
  drag?: number;
}

export interface ParticleInit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  lifetime: number;
  /** Base world size in metres (the quad is 1×1 and scaled to this). */
  size: number;
  widthScale: number;
  heightScale: number;
  gravity: number;
  drag: number;
  /** Roll speed in radians per second (used by chips). */
  spin: number;
  color: THREE.Color;
}

export interface SpawnOverrides {
  /** Stretches the quad: confetti chips get 0.6..1.6 anisotropy. */
  anisotropic?: boolean;
  /** Rolls the quad around its view axis. */
  spin?: boolean;
  /** Sparks fade by darkening their colour (additive = invisible), chips by shrinking. */
  fadeColor?: boolean;
  /** Extra multiplier applied to colours for glow variance. */
  colorJitter?: number;
  defaultColors?: number[];
}

const DEFAULT_CHIP_COLORS = [0xe8e2d4, 0xc9b8a0, 0x8f8577, 0x5c554b];
const SPAWN_JITTER = 0.02;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private readonly capacity: number;
  private readonly rng: () => number;
  private readonly fadeColor: boolean;
  private readonly colorJitter: number;
  private readonly anisotropic: boolean;
  private readonly spins: boolean;
  private readonly defaults: THREE.Color[];
  // Structure-of-arrays: cheap to iterate, no allocation per particle.
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly age: Float32Array;
  private readonly lifetime: Float32Array;
  private readonly size: Float32Array;
  private readonly widthScale: Float32Array;
  private readonly heightScale: Float32Array;
  private readonly gravity: Float32Array;
  private readonly drag: Float32Array;
  private readonly angle: Float32Array;
  private readonly spin: Float32Array;
  private readonly red: Float32Array;
  private readonly green: Float32Array;
  private readonly blue: Float32Array;
  private readonly alive: Uint8Array;
  private cursor = 0;
  private activeCount = 0;

  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly rollQuaternion = new THREE.Quaternion();
  private readonly rollAxis = new THREE.Vector3(0, 0, 1);
  private readonly direction = new THREE.Vector3();
  private readonly tangent1 = new THREE.Vector3();
  private readonly tangent2 = new THREE.Vector3();

  constructor(
    capacity: number,
    material: THREE.Material,
    options: SpawnOverrides = {},
    rng: () => number = Math.random
  ) {
    this.capacity = capacity;
    this.rng = rng;
    this.fadeColor = options.fadeColor ?? false;
    this.colorJitter = options.colorJitter ?? 1;
    this.anisotropic = options.anisotropic ?? false;
    this.spins = options.spin ?? false;
    const palette = options.defaultColors ?? DEFAULT_CHIP_COLORS;
    this.defaults = palette.map((hex) => new THREE.Color(hex));
    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.pz = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.lifetime = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.widthScale = new Float32Array(capacity);
    this.heightScale = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.angle = new Float32Array(capacity);
    this.spin = new Float32Array(capacity);
    this.red = new Float32Array(capacity);
    this.green = new Float32Array(capacity);
    this.blue = new Float32Array(capacity);
    this.alive = new Uint8Array(capacity);

    const geometry = new THREE.PlaneGeometry(1, 1);
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.mesh.frustumCulled = false;
    const zero = this.matrix.makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i++) this.mesh.setMatrixAt(i, zero);
  }

  /** Number of live particles right now. */
  get active(): number {
    return this.activeCount;
  }

  get capacityUsed(): number {
    return this.capacity;
  }

  /**
   * Spawns `count` particles sampled from the burst options. `speed`, `size`
   * and `lifetime` are means; individual particles scatter around them.
   */
  spawn(opts: BurstSampleOptions, count: number): void {
    const origin = opts.position;
    const dir = this.prepareDirection(opts);
    const halfAngle = clamp(opts.spread ?? 1, 0, 1) * Math.PI;
    const cosMax = Math.cos(halfAngle);
    const colors = this.resolvePalette(opts);
    for (let n = 0; n < count; n++) {
      const speed = (opts.speed ?? 4) * (0.5 + this.rng());
      const lifetime = (opts.lifetime ?? 0.7) * (0.6 + this.rng() * 0.8);
      const size = (opts.size ?? 0.14) * (0.7 + this.rng() * 0.6);
      const picked = colors[Math.min(colors.length - 1, Math.floor(this.rng() * colors.length))];
      const color = picked ?? new THREE.Color(0xffffff);
      const v = this.sampleDirection(dir, cosMax);
      const jitter = SPAWN_JITTER;
      this.writeSlot({
        x: origin.x + (this.rng() * 2 - 1) * jitter,
        y: origin.y + (this.rng() * 2 - 1) * jitter,
        z: origin.z + (this.rng() * 2 - 1) * jitter,
        vx: v.x * speed,
        vy: v.y * speed,
        vz: v.z * speed,
        lifetime,
        size,
        widthScale: this.anisotropic ? 0.6 + this.rng() : 1,
        heightScale: this.anisotropic ? 0.6 + this.rng() : 1,
        gravity: opts.gravity ?? 9.8,
        drag: opts.drag ?? 1.2,
        spin: this.spins ? (this.rng() * 2 - 1) * 9 : 0,
        color: this.jitterColor(color),
      });
    }
  }

  /** Spawns one fully specified particle, bypassing sampling (used by tests and precise effects). */
  spawnRaw(init: ParticleInit): void {
    this.writeSlot(init);
  }

  /** Inspector for tests and debug tooling: live state of one slot. */
  debugState(index: number): {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    age: number;
    lifetime: number;
    alive: boolean;
  } {
    return {
      x: this.px[index] ?? 0,
      y: this.py[index] ?? 0,
      z: this.pz[index] ?? 0,
      vx: this.vx[index] ?? 0,
      vy: this.vy[index] ?? 0,
      vz: this.vz[index] ?? 0,
      age: this.age[index] ?? 0,
      lifetime: this.lifetime[index] ?? 0,
      alive: this.alive[index] === 1,
    };
  }

  /** Advances the simulation and rewrites the instance matrices and colours. */
  update(dt: number, cameraQuaternion: THREE.Quaternion): void {
    let active = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (!this.alive[i]) continue;
      const age = (this.age[i] ?? 0) + dt;
      const lifetime = this.lifetime[i] ?? 0.001;
      if (age >= lifetime) {
        this.alive[i] = 0;
        this.mesh.setMatrixAt(i, this.matrix.makeScale(0, 0, 0));
        continue;
      }
      // Integrate: gravity pulls down, drag damps the whole velocity vector.
      const gravity = this.gravity[i] ?? 0;
      const damping = Math.max(0, 1 - (this.drag[i] ?? 0) * dt);
      const vx = (this.vx[i] ?? 0) * damping;
      const vy = ((this.vy[i] ?? 0) - gravity * dt) * damping;
      const vz = (this.vz[i] ?? 0) * damping;
      const x = (this.px[i] ?? 0) + vx * dt;
      const y = (this.py[i] ?? 0) + vy * dt;
      const z = (this.pz[i] ?? 0) + vz * dt;
      const spin = this.spin[i] ?? 0;
      const angle = (this.angle[i] ?? 0) + spin * dt;
      this.age[i] = age;
      this.vx[i] = vx;
      this.vy[i] = vy;
      this.vz[i] = vz;
      this.px[i] = x;
      this.py[i] = y;
      this.pz[i] = z;
      this.angle[i] = angle;

      const lifeT = age / lifetime;
      const popIn = clamp(lifeT / 0.05, 0, 1);
      const fadeOut = lifeT <= 0.6 ? 1 : clamp(1 - (lifeT - 0.6) / 0.4, 0, 1);
      const fade = popIn * fadeOut;
      const base = this.size[i] ?? 0.1;
      this.position.set(x, y, z);
      this.scale.set(base * (this.widthScale[i] ?? 1) * fade, base * (this.heightScale[i] ?? 1) * fade, base);
      this.quaternion.copy(cameraQuaternion);
      if (spin !== 0) {
        this.rollQuaternion.setFromAxisAngle(this.rollAxis, angle);
        this.quaternion.multiply(this.rollQuaternion);
      }
      this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.quaternion, this.scale));
      const tint = this.fadeColor ? fade : 1;
      const r = this.red[i] ?? 0;
      const g = this.green[i] ?? 0;
      const b = this.blue[i] ?? 0;
      this.mesh.instanceColor?.setXYZ(i, r * tint, g * tint, b * tint);
      active++;
    }
    this.activeCount = active;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }

  // --- internals -------------------------------------------------------------

  private writeSlot(init: ParticleInit): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity; // ring buffer: oldest particles are recycled first
    this.px[i] = init.x;
    this.py[i] = init.y;
    this.pz[i] = init.z;
    this.vx[i] = init.vx;
    this.vy[i] = init.vy;
    this.vz[i] = init.vz;
    this.age[i] = 0;
    this.lifetime[i] = init.lifetime;
    this.size[i] = init.size;
    this.widthScale[i] = init.widthScale;
    this.heightScale[i] = init.heightScale;
    this.gravity[i] = init.gravity;
    this.drag[i] = init.drag;
    this.angle[i] = 0;
    this.spin[i] = init.spin;
    this.red[i] = init.color.r;
    this.green[i] = init.color.g;
    this.blue[i] = init.color.b;
    if (!this.alive[i]) {
      this.alive[i] = 1;
      this.activeCount++;
    }
  }

  /** Orthonormal basis around the burst direction, for cone sampling. */
  private prepareDirection(opts: BurstSampleOptions): THREE.Vector3 {
    const given = opts.direction;
    if (given && (given.x !== 0 || given.y !== 0 || given.z !== 0)) {
      this.direction.set(given.x, given.y, given.z).normalize();
    } else {
      this.direction.set(0, 1, 0);
    }
    // Any vector not parallel to `direction` gives the first tangent.
    const helper = Math.abs(this.direction.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    this.tangent1.crossVectors(this.direction, helper).normalize();
    this.tangent2.crossVectors(this.direction, this.tangent1).normalize();
    return this.direction;
  }

  /** Uniform point in the spherical cone; `spread` 1 → full sphere, 0 → the exact direction. */
  private sampleDirection(dir: THREE.Vector3, cosMax: number): THREE.Vector3 {
    const cosTheta = cosMax + this.rng() * (1 - cosMax);
    const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
    const phi = this.rng() * Math.PI * 2;
    return new THREE.Vector3()
      .addScaledVector(dir, cosTheta)
      .addScaledVector(this.tangent1, sinTheta * Math.cos(phi))
      .addScaledVector(this.tangent2, sinTheta * Math.sin(phi));
  }

  private resolvePalette(opts: BurstSampleOptions): THREE.Color[] {
    if (opts.colors && opts.colors.length > 0) {
      return opts.colors.map((entry) => new THREE.Color(entry));
    }
    if (opts.color !== undefined) return [new THREE.Color(opts.color)];
    return this.defaults;
  }

  private jitterColor(color: THREE.Color): THREE.Color {
    if (this.colorJitter === 1) return color;
    const factor = 1 + (this.rng() * 2 - 1) * (this.colorJitter - 1);
    return color.clone().multiplyScalar(factor);
  }
}

/** Shared material factory: additive sparks and normal-blend chips behave differently. */
export const createSparkMaterial = (map: THREE.Texture): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

export const createChipMaterial = (map: THREE.Texture): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
