import * as THREE from 'three';
import type { BurstOptions, Vec3 } from '@polyforge/game-sdk';

/**
 * Fixed-capacity particle pools rendered through one InstancedMesh each.
 *
 * Simulation is CPU-side (gravity, drag, age, growth); rendering is a single
 * draw call per pool. Each frame every alive particle's instance matrix is
 * composed from the camera orientation (billboarding; sparks additionally
 * stretch along their screen-space velocity, chips roll). Per-particle alpha
 * and texture-atlas half are instanced attributes consumed by the patched
 * soft-pool material. Behaviour per particle comes from its style profile
 * (`spark` / `chip` / `puff` / `drop`).
 */

export type ParticleStyle = 'spark' | 'chip' | 'puff' | 'drop';

export interface BurstSampleOptions extends Omit<BurstOptions, 'position'> {
  position: Vec3;
  /** Per-second velocity damping, 0 = none (the style profile provides the default). */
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
  /** Roll speed in radians per second (chips). */
  spin: number;
  color: THREE.Color;
}

interface StyleProfile {
  gravity: number;
  drag: number;
  defaults: number[];
  colorJitter: number;
  /** Static anisotropy range applied to width/height independently. */
  anisotropic?: [number, number];
  /** Roll speed range in radians per second. */
  spin?: [number, number];
  /** Grows over the lifetime: start factor, uniform target range (both axes). */
  grow?: { start: number; target: [number, number] };
  /** Per-particle alpha curve (soft pool; patched material). */
  alpha?: { cap: number; flatUntil: number };
  /** Texture-atlas x offset (0 = puff half, 0.5 = drop half). */
  uvHalf?: number;
  /** Stretches along the screen-space velocity direction. */
  stretch?: { factor: number; max: number };
}

export const STYLE_PROFILES: Readonly<Record<ParticleStyle, StyleProfile>> = {
  // Glowing embers: additive, stretched into velocity-aligned bright lines.
  spark: {
    gravity: 9.2,
    drag: 1.6,
    colorJitter: 1.5,
    defaults: [0xffd27d, 0xffb347, 0xfff3c4, 0xff8a3d, 0xfff6e0],
    stretch: { factor: 0.24, max: 3.4 },
  },
  // Confetti / debris: shaded slabs with roll.
  chip: {
    gravity: 9.8,
    drag: 1.2,
    colorJitter: 1,
    anisotropic: [0.6, 1.6],
    spin: [-9, 9],
    defaults: [0xe8e2d4, 0xc9b8a0, 0x8f8577, 0x5c554b],
  },
  // Dust / smoke / mist: soft translucent blobs that grow and fade out.
  puff: {
    gravity: -0.35, // slight buoyancy: the cloud drifts up as it expands
    drag: 2.8,
    colorJitter: 1.1,
    grow: { start: 0.55, target: [1.8, 2.4] },
    alpha: { cap: 0.45, flatUntil: 0.4 },
    uvHalf: 0,
    defaults: [0xd9c7a3, 0xcfc8bc, 0xa8977d],
  },
  // Liquid droplets: round with an off-centre highlight, gravity-driven.
  drop: {
    gravity: 11.5,
    drag: 0.6,
    colorJitter: 1.05,
    alpha: { cap: 0.9, flatUntil: 0.6 },
    uvHalf: 0.5,
    defaults: [0xe8f7ff, 0x9fdbf7, 0x5fb9e6],
  },
};

export const DROP_DEFAULT_COLORS = [...STYLE_PROFILES.drop.defaults];

export interface ParticleDebugState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  lifetime: number;
  alpha: number;
  uvHalf: number;
  style: ParticleStyle;
  alive: boolean;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private readonly capacity: number;
  private readonly rng: () => number;
  private readonly styles: readonly ParticleStyle[];
  private readonly primary: ParticleStyle;
  /** Behaviour profile index per slot, resolved through `styles`. */
  private readonly slotStyle: Uint8Array;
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
  private readonly alphaAttr: THREE.InstancedBufferAttribute;
  private readonly uvAttr: THREE.InstancedBufferAttribute;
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
  private readonly camRight = new THREE.Vector3();
  private readonly camUp = new THREE.Vector3();

  constructor(
    capacity: number,
    material: THREE.Material,
    styles: ParticleStyle | readonly ParticleStyle[],
    rng: () => number = Math.random
  ) {
    this.capacity = capacity;
    this.rng = rng;
    this.styles = Array.isArray(styles) ? [...styles] : [styles];
    this.primary = this.styles[0] as ParticleStyle;
    this.slotStyle = new Uint8Array(capacity);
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
    this.alphaAttr = new THREE.InstancedBufferAttribute(new Float32Array(capacity).fill(1), 1);
    this.alphaAttr.name = 'aAlpha';
    geometry.setAttribute('aAlpha', this.alphaAttr);
    this.uvAttr = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.uvAttr.name = 'aUvHalf';
    geometry.setAttribute('aUvHalf', this.uvAttr);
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
   * Spawns `count` particles of `style`, sampled from the burst options.
   * `speed`, `size` and `lifetime` are means; individual particles scatter
   * around them.
   */
  spawn(opts: BurstSampleOptions, count: number, style: ParticleStyle = this.primary): void {
    const profile = STYLE_PROFILES[style];
    const origin = opts.position;
    const dir = this.prepareDirection(opts);
    const halfAngle = clamp(opts.spread ?? 1, 0, 1) * Math.PI;
    const cosMax = Math.cos(halfAngle);
    const colors = this.resolvePalette(opts, profile);
    for (let n = 0; n < count; n++) {
      const speed = (opts.speed ?? 4) * (0.5 + this.rng());
      const lifetime = (opts.lifetime ?? 0.7) * (0.6 + this.rng() * 0.8);
      const size = (opts.size ?? 0.14) * (0.7 + this.rng() * 0.6);
      const picked = colors[Math.min(colors.length - 1, Math.floor(this.rng() * colors.length))];
      const color = this.jitterColor(picked ?? new THREE.Color(0xffffff), profile);
      const v = this.sampleDirection(dir, cosMax);
      let widthScale = 1;
      let heightScale = 1;
      if (profile.grow) {
        // Growth target stored in the scale slots; the update interpolates
        // from `grow.start` up to this value across the lifetime.
        const target =
          profile.grow.target[0] + this.rng() * (profile.grow.target[1] - profile.grow.target[0]);
        widthScale = target;
        heightScale = target;
      } else if (profile.anisotropic) {
        widthScale = profile.anisotropic[0] + this.rng() * (profile.anisotropic[1] - profile.anisotropic[0]);
        heightScale = profile.anisotropic[0] + this.rng() * (profile.anisotropic[1] - profile.anisotropic[0]);
      }
      this.writeSlot(style, {
        x: origin.x + (this.rng() * 2 - 1) * 0.02,
        y: origin.y + (this.rng() * 2 - 1) * 0.02,
        z: origin.z + (this.rng() * 2 - 1) * 0.02,
        vx: v.x * speed,
        vy: v.y * speed,
        vz: v.z * speed,
        lifetime,
        size,
        widthScale,
        heightScale,
        gravity: opts.gravity ?? profile.gravity,
        drag: opts.drag ?? profile.drag,
        spin: profile.spin ? (this.rng() * 2 - 1) * profile.spin[1] : 0,
        color,
      });
    }
  }

  /** Spawns one fully specified particle with the pool's primary style (tests, precise effects). */
  spawnRaw(init: ParticleInit): void {
    this.writeSlot(this.primary, init);
  }

  /** Advances the simulation and rewrites instance matrices, colours and alpha. */
  update(dt: number, cameraQuaternion: THREE.Quaternion): void {
    this.camRight.set(1, 0, 0).applyQuaternion(cameraQuaternion);
    this.camUp.set(0, 1, 0).applyQuaternion(cameraQuaternion);
    const alphaArray = this.alphaAttr.array as Float32Array;
    let active = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (!this.alive[i]) continue;
      const age = (this.age[i] ?? 0) + dt;
      const lifetime = this.lifetime[i] ?? 0.001;
      if (age >= lifetime) {
        this.alive[i] = 0;
        this.mesh.setMatrixAt(i, this.matrix.makeScale(0, 0, 0));
        alphaArray[i] = 0;
        continue;
      }
      const profile = STYLE_PROFILES[this.styles[this.slotStyle[i] ?? 0] ?? this.primary];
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
      // Puffs die through their alpha curve instead of shrinking to nothing.
      const fadeOut = profile.alpha || lifeT <= 0.6 ? 1 : clamp(1 - (lifeT - 0.6) / 0.4, 0, 1);
      const fade = popIn * fadeOut;
      const base = this.size[i] ?? 0.1;
      this.position.set(x, y, z);

      // Orientation: billboard by default; chips roll; sparks stretch along
      // their screen-space velocity so fast embers become bright little lines
      // and slow ones degenerate back to round dots.
      const stretchProfile = profile.stretch;
      const speed = Math.hypot(vx, vy, vz);
      if (stretchProfile && speed > 0.5) {
        const stretch = 1 + Math.min(stretchProfile.max - 1, speed * stretchProfile.factor);
        const screenX = vx * this.camRight.x + vy * this.camRight.y + vz * this.camRight.z;
        const screenY = vx * this.camUp.x + vy * this.camUp.y + vz * this.camUp.z;
        this.quaternion.copy(cameraQuaternion);
        this.rollQuaternion.setFromAxisAngle(this.rollAxis, Math.atan2(screenY, screenX));
        this.quaternion.multiply(this.rollQuaternion);
        this.scale.set(base * stretch * fade, (base * fade) / Math.sqrt(stretch), base);
      } else {
        this.quaternion.copy(cameraQuaternion);
        if (spin !== 0) {
          this.rollQuaternion.setFromAxisAngle(this.rollAxis, angle);
          this.quaternion.multiply(this.rollQuaternion);
        }
        const grow = profile.grow;
        const w = grow
          ? grow.start + ((this.widthScale[i] ?? 1) - grow.start) * lifeT
          : (this.widthScale[i] ?? 1);
        const h = grow
          ? grow.start + ((this.heightScale[i] ?? 1) - grow.start) * lifeT
          : (this.heightScale[i] ?? 1);
        this.scale.set(base * w * fade, base * h * fade, base);
      }
      this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.quaternion, this.scale));

      const alphaProfile = profile.alpha;
      alphaArray[i] = alphaProfile
        ? alphaProfile.cap *
          popIn *
          (lifeT < alphaProfile.flatUntil
            ? 1
            : clamp(1 - (lifeT - alphaProfile.flatUntil) / (1 - alphaProfile.flatUntil), 0, 1))
        : 1;
      // Additive sparks fade by darkening toward black (invisible when added);
      // normal-blend styles keep their colour and fade through alpha/scale.
      const tint = profile.stretch ? fade : 1;
      const r = this.red[i] ?? 0;
      const g = this.green[i] ?? 0;
      const b = this.blue[i] ?? 0;
      this.mesh.instanceColor?.setXYZ(i, r * tint, g * tint, b * tint);
      active++;
    }
    this.activeCount = active;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    this.uvAttr.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }

  // --- debugging / testing ---------------------------------------------------

  /** Inspector for tests and debug tooling: live state of one slot. */
  debugState(index: number): ParticleDebugState {
    const styleIndex = this.slotStyle[index] ?? 0;
    const alphaArray = this.alphaAttr.array as Float32Array;
    const uvArray = this.uvAttr.array as Float32Array;
    return {
      x: this.px[index] ?? 0,
      y: this.py[index] ?? 0,
      z: this.pz[index] ?? 0,
      vx: this.vx[index] ?? 0,
      vy: this.vy[index] ?? 0,
      vz: this.vz[index] ?? 0,
      age: this.age[index] ?? 0,
      lifetime: this.lifetime[index] ?? 0,
      alpha: alphaArray[index] ?? 0,
      uvHalf: uvArray[index] ?? 0,
      style: this.styles[styleIndex] ?? this.primary,
      alive: this.alive[index] === 1,
    };
  }

  /** Current tint of one slot (after jitter, before fade). */
  debugColor(index: number): { r: number; g: number; b: number } {
    return {
      r: this.red[index] ?? 0,
      g: this.green[index] ?? 0,
      b: this.blue[index] ?? 0,
    };
  }

  /** World x-scale of one slot as last written to its instance matrix. */
  debugScaleX(index: number): number {
    this.mesh.getMatrixAt(index, this.matrix);
    return this.matrix.elements[0] ?? 0;
  }

  // --- internals -------------------------------------------------------------

  private writeSlot(style: ParticleStyle, init: ParticleInit): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity; // ring buffer: oldest particles are recycled first
    const styleIndex = Math.max(0, this.styles.indexOf(style));
    this.slotStyle[i] = styleIndex;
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
    (this.uvAttr.array as Float32Array)[i] = STYLE_PROFILES[style].uvHalf ?? 0;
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

  private resolvePalette(opts: BurstSampleOptions, profile: StyleProfile): THREE.Color[] {
    if (opts.colors && opts.colors.length > 0) {
      return opts.colors.map((entry) => new THREE.Color(entry));
    }
    if (opts.color !== undefined) return [new THREE.Color(opts.color)];
    return profile.defaults.map((hex) => new THREE.Color(hex));
  }

  private jitterColor(color: THREE.Color, profile: StyleProfile): THREE.Color {
    if (profile.colorJitter === 1) return color;
    const factor = 1 + (this.rng() * 2 - 1) * (profile.colorJitter - 1);
    return color.clone().multiplyScalar(factor);
  }
}

// --- materials -----------------------------------------------------------------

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

/**
 * Soft-pool material: reads the per-instance `aAlpha` (puff fade curve) and
 * remaps the map UV into the requested half of the 2×1 atlas (`aUvHalf`:
 * 0 = puff half, 0.5 = drop half). Patching a MeshBasicMaterial keeps fog and
 * colour management; `customProgramCacheKey` keeps the patched program stable.
 */
export const createSoftMaterial = (map: THREE.Texture): THREE.MeshBasicMaterial => {
  const material = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aAlpha;\nattribute float aUvHalf;\nvarying float vAlpha;'
      )
      .replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\n#ifdef USE_MAP\n\tvMapUv = vec2(uv.x * 0.5 + aUvHalf, uv.y);\n#endif\n\tvAlpha = aAlpha;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAlpha;')
      .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n\tdiffuseColor.a *= vAlpha;');
  };
  material.customProgramCacheKey = () => 'polyforge-soft-particles';
  return material;
};
