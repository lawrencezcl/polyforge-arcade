/**
 * Polyforge Game SDK — the stable contract between games and the engine.
 *
 * This package contains TYPES and a few tiny helpers only. The engine packages
 * (`@polyforge/engine`, `@polyforge/engine-input`, …) implement these
 * interfaces; games consume them through `GameContext`.
 *
 * Rules:
 *  - Only the lead integrator changes this file set. Changes are versioned
 *    (see CONTRACT_VERSION) and must stay backwards compatible within a major.
 *  - Games may import `@polyforge/game-sdk` and the public API of
 *    `@polyforge/engine*` packages. Nothing else.
 *  - Plain `{ x, y, z }` objects are used on the boundary so the contract does
 *    not depend on a math library; THREE.Vector3 is structurally compatible.
 */
import type * as THREE from 'three';

/** Bump the minor for additive changes, the major for breaking ones. */
export const CONTRACT_VERSION = '1.3.0';

export type GameId = string;
export type QualityTier = 'low' | 'medium' | 'high';
export type DeviceKind = 'desktop' | 'mobile' | 'tablet';
export type CategoryId = 'physics' | 'action' | 'puzzle' | 'builder' | 'strategy' | 'creative';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

// ---------------------------------------------------------------------------
// Metadata (pure data: safe to import at build time without loading the engine)
// ---------------------------------------------------------------------------

export interface ControlHint {
  device: 'keyboard' | 'mouse' | 'touch' | 'gamepad';
  label: string;
}

export interface GameModeMeta {
  /** kebab-case, unique within the game. */
  id: string;
  name: string;
  description?: string;
  /** The mode is driven by a daily seed and is fair to compare. */
  seeded?: boolean;
  /** Scores in this mode are submitted to the online leaderboard. */
  leaderboard?: boolean;
  /** Which score is better. Default `higher`. */
  scoring?: 'higher' | 'lower';
  /** How many local players (pass-and-play) the mode takes. Default `{ min: 1, max: 1 }`. */
  players?: { min: number; max: number };
  /** Plausible score limits. Required for leaderboard modes; the server rejects anything outside them. */
  scoreRange?: { min: number; max: number };
}

export interface GameMedia {
  /**
   * Plain file names inside `games/<slug>/media/`, e.g. `poster.jpg`. The portal
   * resolves them to URLs, so `meta.ts` must not use `new URL(...)`.
   * Poster is 1200x630 (OG), thumbnail 16:9.
   */
  poster: string;
  thumbnail?: string;
  screenshots?: string[];
}

export interface GameTheme {
  /** Primary accent, any CSS color. */
  accent: string;
  /** Secondary accent. */
  accent2: string;
  /** Page / frame background. */
  surface: string;
}

export interface GameMetaInput {
  id: GameId;
  title: string;
  /** One line, at most 80 characters. */
  tagline: string;
  /** One or two sentences for the catalog and the page description. */
  description: string;
  howToPlay: string[];
  controls: ControlHint[];
  tips?: string[];
  category: CategoryId;
  tags: string[];
  difficulty: 'easy' | 'medium' | 'hard';
  media: GameMedia;
  theme: GameTheme;
  modes: GameModeMeta[];
  version: string;
  status: 'flagship' | 'classic' | 'beta';
  devices: DeviceKind[];
  orientation: 'landscape' | 'portrait' | 'both';
}

/** `GameMeta` as seen by the portal: media file names resolved to public URLs. */
export interface GameMeta extends Omit<GameMetaInput, 'media'> {
  posterUrl: string;
  thumbnailUrl: string;
  screenshotUrls: string[];
}

// ---------------------------------------------------------------------------
// HUD (declarative: the game produces data, the UI kit renders it)
// ---------------------------------------------------------------------------

export interface HudMetric {
  label: string;
  value: string;
  color?: string;
}

export interface HudBar {
  id: string;
  label?: string;
  /** 0..1 */
  value: number;
  color?: string;
  /** Text shown next to the bar, e.g. "65%". */
  text?: string;
}

export interface HudToast {
  /** Unique within the current state; the UI removes a toast that disappears from the list. */
  id: string;
  text: string;
  kind?: 'info' | 'success' | 'warn' | 'score';
}

export interface HudAction {
  /** Equal to the input action name when a key binding should be hinted automatically. */
  id: string;
  label: string;
  /** Overrides the key hint derived from the bindings. */
  key?: string;
  variant?: 'primary' | 'ghost' | 'danger';
}

export interface HudState {
  score?: number;
  best?: number;
  bestLabel?: string;
  /** Up to three, shown in the top-left cluster. */
  metrics?: HudMetric[];
  bars?: HudBar[];
  combo?: { value: number; label?: string } | null;
  /** Large centered text for a moment ("Hole 3", "Birdie!", "Go!"). The UI fades it out. */
  banner?: string | null;
  toasts?: HudToast[];
  /** Contextual buttons. Clicking calls `GameInstance.action(id)`. */
  actions?: HudAction[];
  /** `auto` (default) shows touch controls on touch devices, `none` hides them. */
  touch?: 'auto' | 'none';
  /** Hide the whole HUD (cut-scenes, title). */
  hide?: boolean;
}

export interface OutcomeMetric {
  label: string;
  value: string;
  emphasize?: boolean;
}

export type OutcomeAction =
  | { id: 'replay' | 'next' | 'exit'; label: string; primary?: boolean }
  | { id: string; label: string; primary?: boolean };

export interface Outcome {
  kind: 'win' | 'lose' | 'complete';
  title: string;
  subtitle?: string;
  score: number;
  scoreLabel?: string;
  metrics?: OutcomeMetric[];
  stars?: 0 | 1 | 2 | 3;
  newBest?: boolean;
  /** Filled in by the runtime when a leaderboard is available. */
  rank?: { position: number; of: number } | null;
  /** `replay` and `exit` are handled by the runtime; any other id goes to `GameInstance.action`. */
  actions?: OutcomeAction[];
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

export type TouchControl =
  | { kind: 'button'; label: string; side: 'left' | 'right'; icon?: string }
  | { kind: 'stick'; xAction: string; yAction: string };

export interface InputBinding {
  /** `KeyboardEvent.code` values, e.g. `KeyA`, `Space`, `ArrowLeft`. */
  keys?: string[];
  /** Mouse buttons: 0 left, 1 middle, 2 right. */
  mouse?: number[];
  /** Gamepad buttons: `a` `b` `x` `y` `lb` `rb` `lt` `rt` `back` `start` `ls` `rs` `dpad-up` `dpad-down` `dpad-left` `dpad-right`. */
  gamepad?: string[];
  touch?: TouchControl;
  /** Makes this a 1-D axis in -1..1 (keys/buttons give -1 / +1, sticks and triggers give continuous values). */
  axis?: {
    negative?: string[];
    positive?: string[];
    gamepadAxis?: 'left-x' | 'left-y' | 'right-x' | 'right-y';
    invert?: boolean;
  };
}

export interface InputBindings {
  [action: string]: InputBinding;
}

export interface PointerState {
  /** Normalized device coordinates (-1..1, y up). */
  x: number;
  y: number;
  /** Position in CSS pixels relative to the stage. */
  px: number;
  py: number;
  down: boolean;
  /** True only in the first step after the press. */
  justDown: boolean;
  /** True only in the first step after the release. */
  justUp: boolean;
  dragging: boolean;
  /** Movement since the previous step, in CSS pixels. */
  dx: number;
  dy: number;
  locked: boolean;
}

export interface ActionMap {
  /** True while the action is held by any device. */
  isDown(action: string): boolean;
  /**
   * True once per press. A press stays reportable for `bufferSeconds` (default 0)
   * so a slightly early press still counts. The flag is cleared at the end of
   * the step in which it was first reported, not by this call.
   */
  pressed(action: string, bufferSeconds?: number): boolean;
  /** -1..1 for axis-bound actions, 0 otherwise. */
  axis(action: string): number;
  pointer(): PointerState;
  isTouch(): boolean;
}

export interface InputService extends ActionMap {
  readonly bindings: InputBindings;
  /** Replaces the bindings, e.g. when a game is mounted or rebinds controls. */
  setBindings(bindings: InputBindings): void;
  /** Driven by the touch controls rendered by the UI kit. */
  readonly virtual: {
    set(action: string, down: boolean): void;
    setAxis(action: string, value: number): void;
  };
  requestPointerLock(): Promise<void>;
  exitPointerLock(): void;
  hasGamepad(): boolean;
  /** Called by the runtime around each fixed step. */
  beginStep(): void;
  endStep(): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Audio
// ---------------------------------------------------------------------------

export interface SfxOptions {
  /** 0..1, default 1. */
  volume?: number;
  /** Playback-rate multiplier with a small random variation added by the engine, default 1. */
  pitch?: number;
  delaySeconds?: number;
  /** -1 (left) .. 1 (right). */
  pan?: number;
}

export interface MusicOptions {
  fadeSeconds?: number;
  volume?: number;
}

export type AudioBusName = 'master' | 'sfx' | 'music';

export interface LoopOptions {
  /** 0..1, default 1. */
  volume?: number;
  /** Playback-rate multiplier, default 1. */
  pitch?: number;
  /** -1 (left) .. 1 (right), default 0. */
  pan?: number;
}

/** A sound that keeps playing until stopped, modulated from `render` or `step`: rolling, engines, wind. */
export interface AudioLoop {
  /** Changes volume, pitch or pan without restarting the sound. */
  set(opts?: LoopOptions): void;
  /** Fades out over `fadeSeconds` (default 0.05) and releases the voice. Safe to call more than once. */
  stop(fadeSeconds?: number): void;
}

export interface AudioBus {
  /** Plays a loaded sample by its asset key; falls back to a short synth blip while assets are missing. */
  sfx(key: string, opts?: SfxOptions): void;
  /** Cross-fades to a loaded track by asset key, or stops playback with `null`. */
  music(key: string | null, opts?: MusicOptions): void;
  /**
   * Starts a sound that loops until `stop`. Without a loaded sample the engine
   * synthesises a bed from the key's family (`roll`, `engine`, `wind`, `water`,
   * `hum`, `fire`). Never throws; before `unlock` the loop starts silently and
   * becomes audible on the first gesture.
   */
  loop(key: string, opts?: LoopOptions): AudioLoop;
  setVolume(bus: AudioBusName, volume: number): void;
  getVolume(bus: AudioBusName): number;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
}

export interface AudioService extends AudioBus {
  /** Decodes and registers a sample; resolves with the decoded buffer. */
  loadAudio(key: string, data: ArrayBuffer): Promise<AudioBuffer>;
  /** Must be called from a user gesture; safe to call repeatedly. */
  unlock(): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Physics
// ---------------------------------------------------------------------------

/** Collision groups: bits for `membership` and `filter`. */
export const COLLISION_GROUPS = {
  world: 1 << 0,
  ball: 1 << 1,
  player: 1 << 2,
  prop: 1 << 3,
  sensor: 1 << 4,
} as const;

export type BodyKind = 'dynamic' | 'fixed' | 'kinematicPosition' | 'kinematicVelocity';

export type ShapeDesc =
  | { type: 'ball'; radius: number }
  | { type: 'box'; halfExtents: Vec3 }
  | { type: 'cylinder'; halfHeight: number; radius: number }
  | { type: 'capsule'; halfHeight: number; radius: number }
  | { type: 'cone'; halfHeight: number; radius: number }
  | { type: 'trimesh'; vertices: ArrayLike<number>; indices: ArrayLike<number>; scale?: Vec3 };

/** A shape placed on a body. Offsets only matter for compound bodies. */
export type PositionedShape = ShapeDesc & {
  offset?: Vec3;
  rotation?: Quat;
  friction?: number;
  restitution?: number;
  sensor?: boolean;
};

export interface BodyDesc {
  kind: BodyKind;
  /** A single shape, or several shapes for a compound body. */
  shapes: PositionedShape[];
  position?: Vec3;
  rotation?: Quat;
  /** Defaults to density 1 on every shape. Either set `mass` or per-shape density behaviour, not both. */
  mass?: number;
  density?: number;
  friction?: number;
  restitution?: number;
  linearDamping?: number;
  angularDamping?: number;
  /** Continuous collision detection; enable for fast small bodies (balls, pucks). */
  ccd?: boolean;
  gravityScale?: number;
  canSleep?: boolean;
  groups?: { membership: number; filter: number };
  /** Free-form tags copied onto the body for game logic. */
  tag?: string;
  data?: unknown;
}

export interface RigidBody {
  readonly handle: number;
  readonly kind: BodyKind;
  readonly tag: string | undefined;
  data: unknown;
  position(): Vec3;
  rotation(): Quat;
  setTranslation(value: Vec3, wake?: boolean): void;
  setRotation(value: Quat, wake?: boolean): void;
  linvel(): Vec3;
  setLinvel(value: Vec3, wake?: boolean): void;
  angvel(): Vec3;
  setAngvel(value: Vec3, wake?: boolean): void;
  applyImpulse(value: Vec3, wake?: boolean): void;
  applyImpulseAtPoint(value: Vec3, point: Vec3, wake?: boolean): void;
  applyTorqueImpulse(value: Vec3, wake?: boolean): void;
  addForce(value: Vec3, wake?: boolean): void;
  mass(): number;
  isEnabled(): boolean;
  setEnabled(enabled: boolean): void;
  isSleeping(): boolean;
  wakeUp(): void;
}

export interface RaycastHit {
  body: RigidBody | null;
  point: Vec3;
  normal: Vec3;
  distance: number;
}

export type PhysicsEvent =
  | { type: 'collisionStart'; a: RigidBody | null; b: RigidBody | null; impulse: number }
  | { type: 'collisionEnd'; a: RigidBody | null; b: RigidBody | null }
  | { type: 'sensorEnter'; a: RigidBody | null; b: RigidBody | null }
  | { type: 'sensorExit'; a: RigidBody | null; b: RigidBody | null };

export interface PhysicsWorld {
  createBody(desc: BodyDesc): RigidBody;
  removeBody(body: RigidBody): void;
  raycast(
    origin: Vec3,
    direction: Vec3,
    maxDistance: number,
    filter?: (body: RigidBody) => boolean
  ): RaycastHit | null;
  /** Advances the simulation. The game decides when (and how often) to call it inside `step`. */
  step(dt: number): void;
  /** Callbacks run synchronously after each `step`. Returns an unsubscribe function. */
  onEvent(callback: (event: PhysicsEvent) => void): () => void;
  /** Copies the body transform onto the object every rendered frame (with interpolation when available). */
  bind(body: RigidBody, target: THREE.Object3D): () => void;
  setGravity(gravity: Vec3): void;
  /** Number of live bodies. */
  readonly count: number;
}

export interface PhysicsService extends PhysicsWorld {
  /** Escape hatch for advanced games: the native Rapier `World` and the `RAPIER` module. */
  readonly raw: { world: unknown; RAPIER: unknown };
  /** Called by the runtime once per rendered frame. */
  render(alpha: number): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// FX
// ---------------------------------------------------------------------------

export interface BurstOptions {
  position: Vec3;
  color?: number | string;
  colors?: Array<number | string>;
  count?: number;
  /** Mean speed in metres per second. */
  speed?: number;
  size?: number;
  lifetime?: number;
  gravity?: number;
  /** 0..1, 1 = full sphere. */
  spread?: number;
  direction?: Vec3;
}

export interface FxKit {
  burst(opts: BurstOptions): void;
  /** Adds trauma (0..1) that decays over about half a second; the camera rig turns it into shake. Respects the reduced-motion setting. */
  shake(amount: number): void;
  /** Current trauma, 0..1. */
  readonly trauma: number;
  /** Freezes the simulation for a few frames on impact. */
  hitStop(seconds: number): void;
  /** Seconds of hit-stop still to play; the runtime skips simulation steps while it is above zero. */
  readonly hitStopRemaining: number;
  /** Full-screen colour flash. */
  flash(color?: string, opacity?: number, seconds?: number): void;
  /** Called by the runtime once per rendered frame. */
  update(dt: number): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// RNG, save, net
// ---------------------------------------------------------------------------

export interface Rng {
  readonly seed: number;
  /** 0 inclusive .. 1 exclusive. */
  next(): number;
  /** Integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  range(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  chance(probability: number): boolean;
  /** An independent stream derived from this one. */
  fork(label: string): Rng;
}

export interface SaveStore<T> {
  get(): T;
  set(patch: Partial<T> | ((previous: T) => Partial<T>)): T;
  reset(): void;
  subscribe(callback: (state: T) => void): () => void;
}

export interface SaveSchema {
  /** Storage key; defaults to the game id. */
  key?: string;
  version: number;
  defaults: () => unknown;
  /** Upgrades stored data from an older version, one version at a time. */
  migrate?: (data: unknown, fromVersion: number) => unknown;
}

export interface LeaderboardEntry {
  rank: number;
  name: string;
  score: number;
  mode: string;
  achievedAt: string;
  isSelf?: boolean;
}

/** Which board a ranking refers to. `daily` and `weekly` follow the UTC calendar. */
export type LeaderboardScope = 'all' | 'daily' | 'weekly';

export interface SubmitScoreInput {
  gameId: string;
  mode: string;
  score: number;
  /** Board the rank is computed on. Omitted: `daily` for seeded modes, otherwise `all`. */
  scope?: LeaderboardScope;
  seed?: number;
  replay?: unknown;
  /** Display name for the board. Omitted or cleaned-empty names appear as "anon". */
  name?: string;
}

export interface SubmitScoreResult {
  accepted: boolean;
  /** 1-based position on the board named by `scope`; absent when rejected or ranked offline. */
  rank?: number;
  /** Entries on that board, so the results screen can say "#3 of 120". */
  of?: number;
  scope?: LeaderboardScope;
  /** `false` when the player already held a better score today and nothing was written. */
  improved?: boolean;
}

export interface NetApi {
  readonly online: boolean;
  submitScore(input: SubmitScoreInput): Promise<SubmitScoreResult>;
  leaderboard(input: {
    gameId: string;
    mode: string;
    scope?: LeaderboardScope;
    limit?: number;
  }): Promise<LeaderboardEntry[]>;
  dailySeed(gameId: string, dateKey?: string): Promise<number | null>;
}

// ---------------------------------------------------------------------------
// Stage
// ---------------------------------------------------------------------------

export type PostProfile = 'none' | 'soft' | 'neon' | 'flat';
export type EnvironmentPreset = 'studio' | 'day' | 'sunset' | 'night';

export interface StageOptions {
  quality?: QualityTier;
  /** Default `'soft'`. */
  post?: PostProfile;
  /** Default `'studio'`. */
  environment?: EnvironmentPreset;
  /** Default `true` except on the `low` tier. */
  antialias?: boolean;
  /** Upper bound for the device pixel ratio. Default 2. */
  maxDpr?: number;
  /** Default `true` except on the `low` tier. */
  shadows?: boolean;
}

export interface StageSize {
  width: number;
  height: number;
  dpr: number;
}

export interface Stage {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  /** The game's own container. Everything under it is disposed when the game unloads. */
  readonly root: THREE.Group;
  /**
   * The stage's key light: a shadow-casting directional light that each
   * environment preset aims and tints. Games may re-aim it, change its colour,
   * or set its intensity to 0 when they bring their own lighting.
   */
  readonly sun: THREE.DirectionalLight;
  /** Sky/ground fill that matches the environment preset. */
  readonly fill: THREE.HemisphereLight;
  readonly quality: QualityTier;
  readonly size: StageSize;
  setPost(profile: PostProfile): void;
  /** Image-based lighting from a procedural sky or an equirectangular texture. */
  setEnvironment(env: EnvironmentPreset | { url: string; intensity?: number }): Promise<void>;
  setClearColor(color: THREE.ColorRepresentation, alpha?: number): void;
  setFog(
    fog:
      | { color: THREE.ColorRepresentation; near: number; far: number }
      | { color: THREE.ColorRepresentation; density: number }
      | null
  ): void;
  setShadows(enabled: boolean): void;
  /**
   * Keeps a play area in sharp shadow focus: `center` and `radius` in metres
   * size the shadow camera. Default is a 20 m radius around the origin; a
   * larger area spreads the same shadow map thinner.
   */
  setShadowBounds(center: Vec3, radius: number): void;
  /** Applies a tier: pixel ratio, shadows and the post-processing features that fit it. */
  setQuality(tier: QualityTier): void;
  /** Draws the scene through the active post-processing profile. Called by the runtime after `game.render`. */
  render(): void;
  isContextLost(): boolean;
  onContextRestored(callback: () => void): () => void;
  onResize(callback: (size: StageSize) => void): () => void;
  dispose(): void;
}

export interface CameraFollowOptions {
  /** Camera position relative to the target. */
  offset: Vec3;
  /** Extra offset added to the look-at point. */
  lookOffset?: Vec3;
  /** 0..1 per second smoothing factor; higher is tighter. */
  damping?: number;
  fov?: number;
}

export interface CameraRig {
  /** Moves the camera immediately, or eases towards the pose when `immediate` is false. */
  setPose(position: Vec3, lookAt: Vec3, immediate?: boolean): void;
  follow(target: THREE.Object3D | (() => Vec3), options: CameraFollowOptions): void;
  stopFollowing(): void;
  setFov(fov: number): void;
  /** Called by the runtime once per rendered frame. Shake is read from the trauma source given at creation. */
  update(dt: number): void;
}

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------

export type AssetKind = 'model' | 'texture' | 'audio' | 'json' | 'binary';

export interface AssetEntry {
  /** Unique within the manifest. Audio keys are the names passed to `audio.sfx` / `audio.music`. */
  key: string;
  url: string;
  kind: AssetKind;
  /** Size in bytes when known; used for progress display. */
  bytes?: number;
}

export interface AssetManifest {
  assets: AssetEntry[];
}

export interface AssetStore {
  /** A fresh clone of a loaded glTF scene. */
  model(key: string): THREE.Object3D;
  texture(key: string): THREE.Texture;
  /** The decoded sample registered under `key`, for custom playback; `null` when none was loaded. */
  audio(key: string): AudioBuffer | null;
  json<T = unknown>(key: string): T;
  /** Raw bytes of a `binary` asset; `null` when none was loaded. */
  binary(key: string): ArrayBuffer | null;
  has(key: string): boolean;
}

// ---------------------------------------------------------------------------
// Game
// ---------------------------------------------------------------------------

export interface StartOptions {
  mode?: string;
  seed?: number;
  players?: number;
  levelId?: string;
}

export interface FrameInfo {
  /** Real frame delta in seconds. */
  dt: number;
  /** Interpolation factor between the last two simulation steps, 0..1. */
  alpha: number;
}

export interface GameContext {
  readonly gameId: GameId;
  readonly stage: Stage;
  /** The one owner of the camera transform: use it instead of writing `stage.camera` directly. */
  readonly rig: CameraRig;
  readonly input: InputService;
  readonly audio: AudioBus;
  /** Throws if the game did not declare `physics: true`. */
  readonly physics: PhysicsWorld;
  /** Re-seeded on every `start`. The only randomness source a seeded mode may use. */
  readonly rng: Rng;
  readonly assets: AssetStore;
  readonly fx: FxKit;
  readonly save: SaveStore<unknown>;
  readonly net: NetApi;
  readonly quality: QualityTier;
  readonly device: DeviceKind;
  /** Replaces the HUD snapshot. Cheap; the runtime throttles React updates. */
  setHud(state: HudState): void;
  emit(event: string, data?: Record<string, unknown>): void;
  /** Ends the run and shows the results screen. */
  finish(outcome: Outcome): void;
  loadJson<T>(url: string): Promise<T>;
  /** The player or the runtime changed the quality tier; scale particles, shadows and detail accordingly. */
  onQualityChange(callback: (tier: QualityTier) => void): () => void;
}

export interface GameInstance {
  /** Starts a fresh run. Must fully reset game state and may be called again instead of re-creating the instance. */
  start(options: StartOptions): void;
  /** Fixed-step simulation. Never called before `start` or while paused. */
  step(dt: number): void;
  /** Called every rendered frame, including before `start` (title) and while paused. Must be side-effect free for gameplay. */
  render(frame: FrameInfo): void;
  pause(): void;
  resume(): void;
  /** Handles `HudAction` and custom `OutcomeAction` ids. */
  action?(id: string): void;
  dispose(): void;
}

export interface GameDefinition {
  meta: GameMetaInput;
  assets?: AssetManifest;
  /** Loads the physics engine (adds ~1 MB compressed) before `create`. */
  physics?: boolean;
  /** Default bindings for every action the game reads. */
  input?: InputBindings;
  save?: SaveSchema;
  create(ctx: GameContext): GameInstance | Promise<GameInstance>;
}

// ---------------------------------------------------------------------------
// Runtime
// ---------------------------------------------------------------------------

export type GamePhase = 'loading' | 'ready' | 'countdown' | 'running' | 'paused' | 'finished' | 'error';

export interface LoadProgress {
  loaded: number;
  total: number;
  /** 0..1 */
  fraction: number;
  label?: string;
}

export interface CountdownState {
  remaining: number;
  total: number;
}

export interface ReadOnlyStore<T> {
  get(): T;
  subscribe(callback: (value: T) => void): () => void;
}

export interface GameEvent {
  name: string;
  gameId: GameId;
  mode: string;
  /** Unix epoch milliseconds. */
  at: number;
  data?: Record<string, unknown>;
}

export interface GameHandle {
  readonly def: GameDefinition;
  readonly stage: Stage;
  readonly rig: CameraRig;
  readonly hud: ReadOnlyStore<HudState>;
  readonly phase: ReadOnlyStore<GamePhase>;
  readonly progress: ReadOnlyStore<LoadProgress>;
  readonly countdown: ReadOnlyStore<CountdownState>;
  readonly outcome: ReadOnlyStore<Outcome | null>;
  readonly error: ReadOnlyStore<{ message: string } | null>;
  start(options?: StartOptions): void;
  pause(): void;
  resume(): void;
  /** Starts a new run with the previous options. */
  restart(): void;
  setQuality(tier: QualityTier): void;
  action(id: string): void;
  dispose(): Promise<void>;
}

export interface GameServices {
  input: InputService;
  audio: AudioService;
  fx: FxKit;
  net: NetApi;
  /** Lazy factory; required when the game declares `physics: true`. */
  physics?: () => Promise<PhysicsService>;
  save: SaveStore<unknown>;
  onEvent?: (event: GameEvent) => void;
}

export interface MountOptions {
  stage: Stage;
  /** Element the engine may draw full-screen effects into. */
  overlay: HTMLElement;
  /** Seconds between `start` and the first simulation step. 0 disables. */
  countdownSeconds?: number;
  /** Pauses automatically when the tab is hidden. Default true. */
  autoPauseOnHidden?: boolean;
  /** Simulation rate. Default 60. */
  stepHz?: number;
  /** Called when the player chooses "exit" on the pause menu or results screen. */
  onExit?: () => void;
}

export { defineGame, validateGameDefinition, validateGameMeta } from './define';
export { dateKey, dailySeed } from './daily';
