/**
 * The game runtime (contract §3): mounting, the fixed-step frame loop,
 * start/countdown/seed rules, finish + leaderboard, pause/exit, quality
 * changes, context-loss pausing and full resource disposal.
 */
import type {
  AssetStore,
  CountdownState,
  DeviceKind,
  GameContext,
  GameDefinition,
  GameHandle,
  GameInstance,
  GamePhase,
  GameServices,
  HudState,
  LoadProgress,
  MountOptions,
  Outcome,
  PhysicsService,
  QualityTier,
  Rng,
  ReadOnlyStore,
  StartOptions,
} from '@polyforge/game-sdk';
import { createRng, dailySeed } from '@polyforge/rng';
import { createCameraRig } from './camera-rig';
import { createAssetLoader } from './assets';
import { createStore } from './store';
import { disposeDeep } from './stage';

/** Memory counters captured when a mount begins, for the dev-mode leak check. */
type RendererMemory = { geometries: number; textures: number };
const readRendererMemory = (stage: GameHandle['stage']): RendererMemory => {
  const info = (stage.renderer as unknown as { info?: { memory?: RendererMemory } }).info;
  return { geometries: info?.memory?.geometries ?? 0, textures: info?.memory?.textures ?? 0 };
};

/** Seconds a single simulation step takes; the accumulator drives off this. */
const MAX_SUBSTEPS = 5;

export function mountGame(
  def: GameDefinition,
  services: GameServices,
  options: MountOptions
): Promise<GameHandle> {
  const stage = options.stage;
  const stepHz = options.stepHz ?? 60;
  const stepInterval = 1 / stepHz;
  const countdownTotal = options.countdownSeconds ?? 3;
  const autoPauseOnHidden = options.autoPauseOnHidden ?? true;
  const gameId = def.meta.id;
  const defaultMode = def.meta.modes[0]?.id ?? 'default';

  // --- observable state -----------------------------------------------------

  const phase = createStore<GamePhase>('loading');
  const progress = createStore<LoadProgress>({ loaded: 0, total: 0, fraction: 0 });
  const hud = createStore<HudState>({});
  const countdown = createStore<CountdownState>({ remaining: 0, total: countdownTotal });
  const outcome = createStore<Outcome | null>(null);
  const error = createStore<{ message: string } | null>(null);

  // --- runtime state ----------------------------------------------------------

  let game: GameInstance | null = null;
  let physics: PhysicsService | null = null;
  let assetStore: AssetStore = emptyAssetStore();
  let currentMode = defaultMode;
  let lastStartOptions: StartOptions = {};
  let lastSeed = 1;
  let currentQuality: QualityTier = stage.quality;
  let countdownRemaining = 0;
  let accumulator = 0;

  const emit = (name: string, data?: Record<string, unknown>): void => {
    services.onEvent?.({ name, gameId, mode: currentMode, at: Date.now(), data });
  };

  // One rng object for the whole mount: games may capture it once and the
  // re-seeds on `start` swap the underlying stream, not the reference.
  let rngStream = createRng(lastSeed);
  const rng: Rng & { reseed(seed: number): void } = {
    get seed() {
      return rngStream.seed;
    },
    next: () => rngStream.next(),
    int: (min, max) => rngStream.int(min, max),
    range: (min, max) => rngStream.range(min, max),
    pick: (items) => rngStream.pick(items),
    chance: (probability) => rngStream.chance(probability),
    fork: (label) => rngStream.fork(label),
    reseed: (seed) => {
      rngStream = createRng(seed);
    },
  };

  const rig = createCameraRig(stage, { getTrauma: () => services.fx.trauma });
  const qualityListeners = new Set<(tier: QualityTier) => void>();

  const ctx: GameContext = {
    gameId,
    stage,
    rig,
    input: services.input,
    audio: services.audio,
    // Throws whenever the game reads physics it did not declare (§3.1.5).
    get physics() {
      if (!physics) {
        throw new Error(
          `Game "${gameId}" accessed ctx.physics without declaring physics: true, or before the physics engine finished loading.`
        );
      }
      return physics;
    },
    rng,
    get assets() {
      return assetStore;
    },
    fx: services.fx,
    save: services.save,
    net: services.net,
    get quality() {
      return currentQuality;
    },
    device: detectDevice(),
    setHud: (state) => {
      // Games push a snapshot most steps; skipping unchanged ones keeps React
      // subscribers from re-rendering 60 times a second for nothing.
      if (!hudChanged(hud.get(), state)) return;
      hud.set(state);
    },
    emit: (name, data) => {
      emit(name, data);
    },
    finish: (result) => {
      finishRun(result);
    },
    loadJson: async <T>(url: string): Promise<T> => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`loadJson: HTTP ${response.status} for ${url}`);
      return (await response.json()) as T;
    },
    onQualityChange: (callback) => {
      qualityListeners.add(callback);
      return () => {
        qualityListeners.delete(callback);
      };
    },
  };

  // --- frame loop --------------------------------------------------------------

  let rafId = 0;
  let loopActive = false;
  let disposed = false;
  let lastTime: number | null = null;

  const scheduleFrame = (): void => {
    rafId = requestAnimationFrame(frame);
  };

  const frame = (now: number): void => {
    if (disposed || !loopActive) return;
    scheduleFrame();
    const dt = lastTime === null ? 0 : Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;
    try {
      tick(dt);
    } catch (cause) {
      failRuntime(cause, `Runtime error in game "${gameId}"`);
    }
  };

  const tick = (dt: number): void => {
    if (!game) return;
    services.fx.update(dt);

    if (phase.get() === 'countdown') {
      countdownRemaining -= dt;
      countdown.set({ remaining: Math.max(0, countdownRemaining), total: countdownTotal });
      if (countdownRemaining <= 0) phase.set('running');
    }

    const currentPhase = phase.get();
    if (services.fx.hitStopRemaining > 0) {
      // Impact freeze: fx keeps animating, simulation (and its interpolation)
      // waits a frame or two.
    } else if (currentPhase === 'running') {
      accumulator += dt;
      let substeps = 0;
      while (accumulator >= stepInterval && substeps < MAX_SUBSTEPS) {
        services.input.beginStep();
        game.step(stepInterval);
        services.input.endStep();
        accumulator -= stepInterval;
        substeps += 1;
      }
      if (substeps === MAX_SUBSTEPS) accumulator = 0; // shed the backlog instead of spiralling
    } else {
      accumulator = 0;
    }

    const alpha = Math.min(1, accumulator * stepHz);
    rig.update(dt);
    physics?.render(alpha);
    game.render({ dt, alpha });
    stage.render();
  };

  // --- failure handling ----------------------------------------------------------

  const failRuntime = (cause: unknown, prefix: string): void => {
    // Full stack stays in the console; the handle carries a readable message.
    console.error(`${prefix}:`, cause);
    error.set({ message: cause instanceof Error ? cause.message : String(cause) });
    phase.set('error');
    stopLoop();
  };

  const stopLoop = (): void => {
    loopActive = false;
  };

  // --- lifecycle -----------------------------------------------------------------

  const start = (startOptions: StartOptions = {}): void => {
    if (disposed || !game) return;
    if (phase.get() === 'error') return; // a crashed game must be remounted, not restarted
    lastStartOptions = { ...startOptions };
    currentMode = startOptions.mode ?? defaultMode;
    const modeMeta = def.meta.modes.find((mode) => mode.id === currentMode);

    // Seed rule (§3.3): explicit > daily seed for seeded modes > 1.
    const seed = startOptions.seed ?? (modeMeta?.seeded ? dailySeed(gameId) : 1);
    lastSeed = seed;
    rng.reseed(seed);
    accumulator = 0;
    outcome.set(null);

    game.start({ ...startOptions, seed });

    emit('run_start', { seed });
    if (countdownTotal > 0) {
      countdownRemaining = countdownTotal;
      countdown.set({ remaining: countdownTotal, total: countdownTotal });
      phase.set('countdown');
    } else {
      phase.set('running');
    }
  };

  const finishRun = (result: Outcome): void => {
    if (!game || disposed) return;
    const currentPhase = phase.get();
    if (currentPhase === 'finished' || currentPhase === 'error' || currentPhase === 'loading') return;
    phase.set('finished');
    game.pause();
    outcome.set(result);
    emit('run_end', { kind: result.kind, score: result.score });

    const modeMeta = def.meta.modes.find((mode) => mode.id === currentMode);
    // Pass-and-play runs have no single owner of the score; only solo runs rank.
    const solo = (lastStartOptions.players ?? 1) === 1;
    if (modeMeta?.leaderboard && solo && services.net.online) {
      services.net
        .submitScore({ gameId, mode: currentMode, score: result.score, seed: lastSeed })
        .then((reply) => {
          // Ignore stale answers and rejections: the run is over either way.
          if (outcome.get() !== result) return;
          if (reply.accepted && typeof reply.rank === 'number') {
            // A new object, not a mutation: store subscribers compare by reference.
            outcome.set({
              ...result,
              rank: { position: reply.rank, of: reply.of ?? reply.rank },
            });
          }
        })
        .catch(() => undefined);
    }
  };

  let pausedFromCountdown = false;

  const pause = (): void => {
    if (!game || disposed) return;
    const currentPhase = phase.get();
    if (currentPhase !== 'running' && currentPhase !== 'countdown') return;
    pausedFromCountdown = currentPhase === 'countdown';
    phase.set('paused');
    game.pause();
    emit('pause');
  };

  const resume = (): void => {
    if (!game || disposed) return;
    if (phase.get() !== 'paused') return;
    // Pausing during the countdown must not skip the part that is left.
    if (pausedFromCountdown && countdownRemaining > 0) phase.set('countdown');
    else phase.set('running');
    game.resume();
    emit('resume');
  };

  const restart = (): void => {
    if (!game || disposed) return;
    emit('restart');
    start(lastStartOptions);
  };

  const onVisibilityChange = (): void => {
    if (document.hidden && autoPauseOnHidden && phase.get() === 'running') pause();
  };
  // Headless environments (unit tests) have no document and no canvas; every
  // listener attach is guarded so the runtime still mounts there.
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  const canvas = stage.renderer.domElement;
  const onContextLost = (event: Event): void => {
    event.preventDefault();
    if (phase.get() === 'running' || phase.get() === 'countdown') pause();
  };
  canvas?.addEventListener('webglcontextlost', onContextLost);

  // --- mount sequence (§3.1) ------------------------------------------------------

  // The returned promise settles when the mount sequence finishes (ready or
  // error); the handle itself exists the whole time so `progress` can be
  // observed while loading.
  let resolveMount!: (handle: GameHandle) => void;
  const mountDone = new Promise<GameHandle>((resolve) => {
    resolveMount = resolve;
  });

  const failMount = (cause: unknown): void => {
    console.error(`Mount failed for game "${gameId}":`, cause);
    error.set({ message: cause instanceof Error ? cause.message : String(cause) });
    phase.set('error');
    resolveMount(handle);
  };

  const mount = async (): Promise<void> => {
    phase.set('loading');
    services.input.setBindings(def.input ?? {});

    try {
      if (def.assets && def.assets.assets.length > 0) {
        const loader = createAssetLoader({ renderer: stage.renderer });
        assetStore = await loader.load(def.assets, services.audio, (p) => progress.set(p));
      } else {
        progress.set({ loaded: 0, total: 0, fraction: 1 });
      }
    } catch (cause) {
      return failMount(cause);
    }

    if (def.physics === true) {
      if (!services.physics) {
        return failMount(
          new Error(`Game "${gameId}" declares physics: true but services.physics was not provided.`)
        );
      }
      try {
        physics = await services.physics();
      } catch (cause) {
        return failMount(cause);
      }
    }

    try {
      game = await def.create(ctx);
    } catch (cause) {
      game = null;
      return failMount(cause);
    }

    loopActive = true;
    lastTime = null;
    scheduleFrame();
    phase.set('ready');
    emit('game_ready');
    resolveMount(handle);
  };

  // --- disposal -------------------------------------------------------------------

  const leakBaseline = readRendererMemory(stage);
  let disposePromise: Promise<void> | null = null;

  const dispose = (): Promise<void> => {
    if (disposePromise) return disposePromise;
    disposePromise = (async () => {
      disposed = true;
      loopActive = false;
      try {
        game?.dispose();
      } catch (cause) {
        console.error(`dispose: game "${gameId}" threw during dispose:`, cause);
      }
      disposeDeep(stage.root);
      cancelAnimationFrame(rafId);
      // Headless hosts (unit tests, prerender) have no document to unlisten from.
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      canvas?.removeEventListener('webglcontextlost', onContextLost);
      physics?.dispose();

      if (import.meta.env.DEV) {
        const after = readRendererMemory(stage);
        const leakedGeometries = after.geometries - leakBaseline.geometries;
        const leakedTextures = after.textures - leakBaseline.textures;
        if (leakedGeometries > 0 || leakedTextures > 0) {
          console.warn(
            `[mountGame] "${gameId}" leaked GPU resources: ${leakedGeometries} geometries, ${leakedTextures} textures still alive after dispose (render targets must be disposed by the game itself).`
          );
        }
      }
    })();
    return disposePromise;
  };

  const handle: GameHandle = {
    def,
    stage,
    rig,
    hud: hud as ReadOnlyStore<HudState>,
    phase: phase as ReadOnlyStore<GamePhase>,
    progress: progress as ReadOnlyStore<LoadProgress>,
    countdown: countdown as ReadOnlyStore<CountdownState>,
    outcome: outcome as ReadOnlyStore<Outcome | null>,
    error: error as ReadOnlyStore<{ message: string } | null>,
    start: (startOptions) => start(startOptions ?? {}),
    pause,
    resume,
    restart,
    setQuality: (tier) => {
      if (disposed) return;
      currentQuality = tier;
      stage.setQuality(tier);
      qualityListeners.forEach((listener) => listener(tier));
      emit('quality_change', { tier });
    },
    action: (id) => {
      if (disposed || !game) return;
      if (phase.get() === 'finished') {
        if (id === 'replay') return restart();
        if (id === 'exit') {
          emit('exit');
          options.onExit?.();
          return;
        }
      }
      game.action?.(id);
    },
    dispose,
  };

  // Kicked off after the handle exists so a failing mount can settle the
  // promise with the same object the caller receives.
  void mount().catch((cause) => failMount(cause));

  return mountDone;
}

// ---------------------------------------------------------------------------

function detectDevice(): DeviceKind {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet';
  if (/Mobi|Android|iPhone/i.test(ua)) return 'mobile';
  return 'desktop';
}

/** Store handed to games that shipped no manifest — reading from it is a bug. */
function emptyAssetStore(): AssetStore {
  const missing = (key: string): never => {
    throw new Error(`No assets were declared for key "${key}" (the game has no asset manifest)`);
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

/** Whether two HUD snapshots differ in anything a subscriber could render. */
function hudChanged(previous: HudState, next: HudState): boolean {
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  for (const key of keys) {
    const name = key as keyof HudState;
    const before = previous[name];
    const after = next[name];
    // `undefined`, `null` and an empty list all mean "nothing to show".
    if (before == null && after == null) continue;
    if (Array.isArray(before) && after === undefined && before.length === 0) continue;
    if (before === undefined && Array.isArray(after) && after.length === 0) continue;
    if (before === after) continue;
    if (Array.isArray(before) && Array.isArray(after)) {
      if (before.length !== after.length || before.some((item, i) => !sameRecord(item, after[i]))) {
        return true;
      }
    } else if (isRecord(before) && isRecord(after)) {
      if (!sameRecord(before, after)) return true;
    } else {
      return true;
    }
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** One-level comparison; HUD entries (metrics, bars, toasts, actions) hold only primitives. */
function sameRecord(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!isRecord(a) || !isRecord(b)) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  return aKeys.length === bKeys.length && aKeys.every((key) => a[key] === b[key]);
}
