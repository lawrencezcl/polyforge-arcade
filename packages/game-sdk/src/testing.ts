/**
 * Headless test doubles for the parts of `GameContext` that games depend on.
 *
 * Import from `@polyforge/game-sdk/testing` in test files only — this module
 * constructs real THREE objects and must never reach a production bundle.
 *
 *   const ctx = createMockContext({ physics: fakePhysics });
 *   const game = await MyGame.create(ctx);
 *   game.start({ mode: 'course' });
 *   ctx.input.press('jump');
 *   ctx.runStep(game);
 *   expect(ctx.hud.last()?.score).toBe(10);
 */
import * as THREE from 'three';
import type {
  AssetStore,
  AudioLoop,
  AudioService,
  BurstOptions,
  CameraFollowOptions,
  CameraRig,
  DeviceKind,
  FxKit,
  GameContext,
  HudState,
  InputBindings,
  InputService,
  NetApi,
  Outcome,
  PhysicsWorld,
  PointerState,
  QualityTier,
  Rng,
  SaveStore,
  Stage,
  StageSize,
  Vec3,
} from './index';

const STEPS_PER_SECOND = 60;

// --- rng ---------------------------------------------------------------------

/** mulberry32 — the same generator the engine uses, so tests match production streams. */
export function createMockRng(seed = 1): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) throw new Error('Rng.pick called with an empty array');
    const index = Math.min(items.length - 1, Math.floor(next() * items.length));
    return items[index] as T;
  };
  return {
    seed,
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    range: (min, max) => min + next() * (max - min),
    pick,
    chance: (probability) => next() < probability,
    fork: (label) => createMockRng((seed ^ hashLabel(label)) >>> 0),
  };
}

function hashLabel(label: string): number {
  let hash = 2166136261;
  for (let i = 0; i < label.length; i++) {
    hash ^= label.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// --- input -------------------------------------------------------------------

export interface MockInput extends InputService {
  /** Holds or releases an action as if a key were held. */
  setDown(action: string, down: boolean): void;
  /** Presses an action. It stays reportable until released or consumed by `endStep`. */
  press(action: string): void;
  setAxis(action: string, value: number): void;
  setPointer(state: Partial<PointerState>): void;
}

export function createMockInput(bindings: InputBindings = {}, isTouch = false): MockInput {
  const held = new Map<string, number>();
  const pressedAtStep = new Map<string, number>();
  /** Actions pressed since the last `endStep`. */
  const fresh = new Set<string>();
  /** Actions whose buffered press has already been reported. */
  const consumed = new Set<string>();
  const axes = new Map<string, number>();
  let currentBindings: InputBindings = bindings;
  let step = 0;
  let pointer: PointerState = {
    x: 0,
    y: 0,
    px: 0,
    py: 0,
    down: false,
    justDown: false,
    justUp: false,
    dragging: false,
    dx: 0,
    dy: 0,
    locked: false,
  };

  const input: MockInput = {
    get bindings() {
      return currentBindings;
    },
    setBindings: (next) => {
      currentBindings = next;
    },
    isTouch: () => isTouch,
    hasGamepad: () => false,
    isDown: (action) => (held.get(action) ?? 0) > 0,
    pressed: (action, bufferSeconds = 0) => {
      // A press is reported in every call of the step it happened in, then never again.
      if (fresh.has(action)) {
        consumed.add(action);
        return true;
      }
      const at = pressedAtStep.get(action);
      if (at === undefined || consumed.has(action)) return false;
      if (step - at > Math.round(bufferSeconds * STEPS_PER_SECOND)) return false;
      consumed.add(action);
      return true;
    },
    axis: (action) => axes.get(action) ?? 0,
    pointer: () => pointer,
    virtual: {
      set: (action, down) => input.setDown(action, down),
      setAxis: (action, value) => input.setAxis(action, value),
    },
    requestPointerLock: async () => undefined,
    exitPointerLock: () => undefined,
    beginStep: () => {
      step += 1;
    },
    endStep: () => {
      fresh.clear();
      pointer = { ...pointer, justDown: false, justUp: false, dx: 0, dy: 0 };
    },
    setDown: (action, down) => {
      const count = held.get(action) ?? 0;
      if (down) {
        held.set(action, count + 1);
        pressedAtStep.set(action, step);
        fresh.add(action);
        consumed.delete(action);
      } else {
        held.set(action, Math.max(0, count - 1));
      }
    },
    press: (action) => input.setDown(action, true),
    setAxis: (action, value) => axes.set(action, value),
    setPointer: (state) => {
      pointer = { ...pointer, ...state };
    },
    dispose: () => undefined,
  };
  return input;
}

// --- audio -------------------------------------------------------------------

export interface MockAudio extends AudioService {
  readonly calls: Array<{ kind: 'sfx' | 'music'; key: string | null }>;
  /** Every loop started through `loop()`, in order. */
  readonly loops: MockLoop[];
}

export interface MockLoop extends AudioLoop {
  readonly key: string;
  /** Every `set` call, in order. */
  readonly changes: Array<{ volume?: number; pitch?: number; pan?: number }>;
  stopped: boolean;
}

export function createMockAudio(): MockAudio {
  const calls: MockAudio['calls'] = [];
  const loops: MockLoop[] = [];
  const volumes = { master: 1, sfx: 1, music: 1 };
  let muted = false;
  const loop = (key: string): AudioLoop => {
    const mock: MockLoop = {
      key,
      changes: [],
      stopped: false,
      set: (opts) => {
        mock.changes.push({ ...opts });
      },
      stop: () => {
        mock.stopped = true;
      },
    };
    loops.push(mock);
    return mock;
  };
  return {
    calls,
    loops,
    sfx: (key) => {
      calls.push({ kind: 'sfx', key });
    },
    music: (key) => {
      calls.push({ kind: 'music', key });
    },
    loop,
    setVolume: (bus, volume) => {
      volumes[bus] = volume;
    },
    getVolume: (bus) => volumes[bus],
    setMuted: (value) => {
      muted = value;
    },
    isMuted: () => muted,
    // No AudioContext exists in tests: hand back a stand-in with the decoded shape.
    loadAudio: async () =>
      ({ duration: 0, length: 0, numberOfChannels: 1, sampleRate: 44100 }) as unknown as AudioBuffer,
    unlock: () => undefined,
    dispose: () => undefined,
  };
}

// --- fx ----------------------------------------------------------------------

export interface MockFx extends FxKit {
  /** Writable here so tests can seed decay values. */
  trauma: number;
  hitStopRemaining: number;
  readonly bursts: BurstOptions[];
  readonly shakes: number[];
  readonly hitStops: number[];
  readonly flashes: Array<[string | undefined, number | undefined]>;
}

/** Trauma decays over about half a second and hit-stop ticks down in `update`, like the real kit. */
export function createMockFx(): MockFx {
  const fx: MockFx = {
    bursts: [],
    shakes: [],
    hitStops: [],
    flashes: [],
    trauma: 0,
    hitStopRemaining: 0,
    burst: (opts) => {
      fx.bursts.push(opts);
    },
    shake: (amount) => {
      fx.shakes.push(amount);
      fx.trauma = Math.min(1, fx.trauma + amount);
    },
    hitStop: (seconds) => {
      fx.hitStops.push(seconds);
      fx.hitStopRemaining += seconds;
    },
    flash: (color, opacity) => {
      fx.flashes.push([color, opacity]);
    },
    update: (dt) => {
      fx.trauma = Math.max(0, fx.trauma - dt * 2);
      fx.hitStopRemaining = Math.max(0, fx.hitStopRemaining - dt);
    },
    dispose: () => undefined,
  };
  return fx;
}

// --- save / net / stage ------------------------------------------------------

export function createMemorySave<T>(initial: T): SaveStore<T> {
  let state = initial;
  const listeners = new Set<(value: T) => void>();
  const notify = (): void => listeners.forEach((listener) => listener(state));
  return {
    get: () => state,
    set: (patch) => {
      const partial = typeof patch === 'function' ? (patch as (previous: T) => Partial<T>)(state) : patch;
      state = { ...state, ...partial };
      notify();
      return state;
    },
    reset: () => {
      state = initial;
      notify();
    },
    subscribe: (callback) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
  };
}

export function createOfflineNet(): NetApi {
  return {
    online: false,
    submitScore: async () => ({ accepted: false }),
    leaderboard: async () => [],
    dailySeed: async () => null,
  };
}

export function createMockStage(size: Partial<StageSize> = {}): Stage {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 500);
  camera.position.set(0, 10, 16);
  camera.lookAt(0, 0, 0);
  const root = new THREE.Group();
  scene.add(root);
  const sun = new THREE.DirectionalLight(0xfff2d9, 3);
  sun.position.set(8, 14, 6);
  scene.add(sun, sun.target);
  const fill = new THREE.HemisphereLight(0xbfd9ff, 0x5f8a4e, 1);
  scene.add(fill);
  const noop = (): void => undefined;
  const unsubscribe = (): (() => void) => noop;
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  return {
    scene,
    camera,
    // Tests never render; games only read `renderer` for capabilities.
    renderer: { capabilities: { isWebGL2: true }, domElement: canvas } as unknown as THREE.WebGLRenderer,
    root,
    sun,
    fill,
    quality: 'high',
    size: { width: 1280, height: 720, dpr: 1, ...size },
    setPost: noop,
    setEnvironment: async () => undefined,
    setClearColor: noop,
    setFog: noop,
    setShadows: noop,
    setShadowBounds: noop,
    setQuality: noop,
    render: noop,
    isContextLost: () => false,
    onContextRestored: unsubscribe,
    onResize: unsubscribe,
    dispose: noop,
  };
}

/** Eases the mock camera towards a desired position and look-at point, like the real rig. */
export function createMockRig(stage: Stage, options: { getTrauma?: () => number } = {}): CameraRig {
  const targetPosition = new THREE.Vector3();
  const desiredPosition = new THREE.Vector3().copy(stage.camera.position);
  const desiredLookAt = new THREE.Vector3();
  const currentLookAt = new THREE.Vector3();
  stage.camera.getWorldDirection(currentLookAt);
  currentLookAt.multiplyScalar(10).add(stage.camera.position);
  let target: THREE.Object3D | (() => Vec3) | null = null;
  let followOptions: CameraFollowOptions | null = null;
  let snap = true;
  let desiredFov = stage.camera.fov;
  let shakeTime = 0;

  const readTarget = (): THREE.Vector3 => {
    if (!target) return targetPosition.copy(desiredPosition);
    if (typeof target === 'function') {
      const value = target();
      return targetPosition.set(value.x, value.y, value.z);
    }
    return targetPosition.copy(target.position);
  };

  return {
    setPose: (position, lookAt, immediate = true) => {
      target = null;
      followOptions = null;
      desiredPosition.set(position.x, position.y, position.z);
      desiredLookAt.set(lookAt.x, lookAt.y, lookAt.z);
      snap = immediate;
    },
    follow: (nextTarget, options) => {
      target = nextTarget;
      followOptions = options;
      snap = false;
      if (options.fov !== undefined) desiredFov = options.fov;
    },
    stopFollowing: () => {
      target = null;
      followOptions = null;
    },
    setFov: (fov) => {
      desiredFov = fov;
    },
    update: (dt) => {
      if (target && followOptions) {
        readTarget();
        const lookOffset = followOptions.lookOffset ?? { x: 0, y: 0, z: 0 };
        desiredPosition.copy(targetPosition).add(followOptions.offset);
        desiredLookAt.copy(targetPosition).add(lookOffset);
      }
      const ease = snap ? 1 : 1 - Math.exp(-(followOptions?.damping ?? 8) * dt);
      snap = false;
      stage.camera.position.lerp(desiredPosition, ease);
      currentLookAt.lerp(desiredLookAt, ease);
      stage.camera.lookAt(currentLookAt);
      stage.camera.fov += (desiredFov - stage.camera.fov) * (1 - Math.exp(-6 * dt));
      stage.camera.updateProjectionMatrix();
      const trauma = options.getTrauma?.() ?? 0;
      if (trauma > 0) {
        shakeTime += dt;
        stage.camera.rotateZ(trauma * 0.03 * Math.sin(shakeTime * 37));
      }
    },
  };
}

function emptyAssets(): AssetStore {
  const missing = (key: string): never => {
    throw new Error(`Mock asset store has no asset "${key}"`);
  };
  return {
    model: missing,
    texture: missing,
    audio: () => null,
    json: missing,
    binary: () => null,
    has: () => false,
  };
}

// --- context -----------------------------------------------------------------

export interface MockContext extends GameContext {
  /** Every HUD snapshot in order. */
  readonly hud: { last(): HudState | undefined; all(): HudState[] };
  readonly outcomes: Outcome[];
  readonly events: Array<{ name: string; data?: Record<string, unknown> }>;
  readonly input: MockInput;
  readonly audio: MockAudio;
  readonly fx: MockFx;
  /** Runs one fixed step the way the runtime does: `beginStep`, `step`, `endStep`. */
  runStep(game: { step(dt: number): void }, dt?: number): void;
}

export interface MockContextOptions {
  gameId?: string;
  bindings?: InputBindings;
  physics?: PhysicsWorld;
  save?: SaveStore<unknown>;
  assets?: AssetStore;
  seed?: number;
  quality?: QualityTier;
  device?: DeviceKind;
  isTouch?: boolean;
  stage?: Stage;
}

export function createMockContext(options: MockContextOptions = {}): MockContext {
  const input = createMockInput(options.bindings, options.isTouch ?? false);
  const audio = createMockAudio();
  const fx = createMockFx();
  const stage = options.stage ?? createMockStage();
  const hudStates: HudState[] = [];
  const outcomes: Outcome[] = [];
  const events: MockContext['events'] = [];
  const physics: PhysicsWorld = options.physics ?? noPhysics();
  const qualityListeners = new Set<(tier: QualityTier) => void>();

  return {
    gameId: options.gameId ?? 'mock-game',
    stage,
    rig: createMockRig(stage, { getTrauma: () => fx.trauma }),
    input,
    audio,
    fx,
    physics,
    rng: createMockRng(options.seed ?? 1),
    assets: options.assets ?? emptyAssets(),
    save: options.save ?? createMemorySave<unknown>({}),
    net: createOfflineNet(),
    quality: options.quality ?? 'high',
    device: options.device ?? 'desktop',
    setHud: (state) => {
      hudStates.push(state);
    },
    emit: (name, data) => {
      events.push({ name, data });
    },
    finish: (outcome) => {
      outcomes.push(outcome);
    },
    loadJson: async <T>(url: string): Promise<T> => {
      const response = await fetch(url);
      return (await response.json()) as T;
    },
    onQualityChange: (callback) => {
      qualityListeners.add(callback);
      return () => qualityListeners.delete(callback);
    },
    hud: {
      last: () => hudStates[hudStates.length - 1],
      all: () => [...hudStates],
    },
    outcomes,
    events,
    runStep: (game, dt = 1 / STEPS_PER_SECOND) => {
      input.beginStep();
      game.step(dt);
      input.endStep();
    },
  };
}

function noPhysics(): PhysicsWorld {
  return new Proxy({} as PhysicsWorld, {
    get: (_target, property) => {
      throw new Error(
        `Mock context has no physics. Pass \`physics\`, or declare the game with physics: false (${String(property)})`
      );
    },
  });
}
