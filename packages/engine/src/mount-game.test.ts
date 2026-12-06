// @vitest-environment jsdom
import * as THREE from 'three';
import type {
  GameContext,
  GameDefinition,
  GameInstance,
  GameMetaInput,
  GameServices,
  PhysicsService,
  StartOptions,
} from '@polyforge/game-sdk';
import {
  createMockAudio,
  createMockFx,
  createMockInput,
  createMockStage,
  type MockFx,
} from '@polyforge/game-sdk/testing';
import { dailySeed } from '@polyforge/rng';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountGame } from './runtime';

// ---------------------------------------------------------------------------
// Harness: a controllable rAF driver + fixture builders.
// ---------------------------------------------------------------------------

let frameCallback: ((time: number) => void) | null = null;
let now = 0;
let rafCancelled = 0;

function installFakeRaf(): void {
  now = 0;
  rafCancelled = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: (time: number) => void) => {
    frameCallback = cb;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    rafCancelled += 1;
    frameCallback = null;
  });
}

/** Advances the loop by `frames` rendered frames of `dtMs` each; stops early if the loop no longer schedules. */
function pump(frames: number, dtMs = 1000 / 60): void {
  for (let i = 0; i < frames; i++) {
    const cb = frameCallback;
    frameCallback = null;
    if (!cb) return; // the loop stopped (error/dispose) — later frames never happen
    now += dtMs;
    cb(now);
  }
}

const pendingFrames = (): number => (frameCallback ? 1 : 0);

interface StepRecorder extends GameInstance {
  steps: number;
  renders: number;
  startOptions: StartOptions[];
  disposed: boolean;
  paused: number;
  resumed: number;
  actions: string[];
}

function recorderGame(): StepRecorder {
  const game: StepRecorder = {
    steps: 0,
    renders: 0,
    startOptions: [],
    disposed: false,
    paused: 0,
    resumed: 0,
    actions: [],
    start(options) {
      game.startOptions.push({ ...options });
    },
    step() {
      game.steps += 1;
    },
    render() {
      game.renders += 1;
    },
    pause() {
      game.paused += 1;
    },
    resume() {
      game.resumed += 1;
    },
    action(id) {
      game.actions.push(id);
    },
    dispose() {
      game.disposed = true;
    },
  };
  return game;
}

function makeMeta(overrides: Partial<GameMetaInput> = {}): GameMetaInput {
  return {
    id: 'test-game',
    title: 'Test Game',
    tagline: 'A test game',
    description: 'Used by the runtime unit tests.',
    howToPlay: ['Do the thing.'],
    controls: [{ device: 'keyboard', label: 'Space — jump' }],
    category: 'action',
    tags: ['test'],
    difficulty: 'medium',
    media: { poster: 'poster.jpg' },
    theme: { accent: '#f00', accent2: '#0f0', surface: '#111' },
    modes: [{ id: 'classic', name: 'Classic' }],
    version: '1.0.0',
    status: 'classic',
    devices: ['desktop'],
    orientation: 'landscape',
    ...overrides,
  };
}

function makeServices(overrides: Partial<GameServices> = {}): GameServices {
  return {
    input: createMockInput(),
    audio: createMockAudio(),
    fx: createMockFx(),
    net: {
      online: false,
      submitScore: async () => ({ accepted: false }),
      leaderboard: async () => [],
      dailySeed: async () => null,
    },
    save: {
      get: () => ({}),
      set: (patch) => ({ ...(patch as object) }),
      reset: () => undefined,
      subscribe: () => () => undefined,
    },
    onEvent: undefined,
    ...overrides,
  };
}

function makeDef(overrides: Partial<GameDefinition> = {}): GameDefinition {
  return {
    meta: makeMeta(),
    create: () => recorderGame(),
    ...overrides,
  };
}

function mountOptions(overrides: object = {}): Parameters<typeof mountGame>[2] {
  return { stage: createMockStage(), overlay: document.createElement('div'), ...overrides };
}

/** Flushes microtasks so async mount steps (asset/physics/create) settle. */
const flush = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

beforeEach(() => {
  installFakeRaf();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Mount sequence
// ---------------------------------------------------------------------------

describe('mountGame — mount sequence (§3.1)', () => {
  it('resolves with a handle in the ready phase and emits game_ready', async () => {
    const events: string[] = [];
    const handle = await mountGame(
      makeDef(),
      makeServices({ onEvent: (e) => events.push(e.name) }),
      mountOptions()
    );
    expect(handle.phase.get()).toBe('ready');
    expect(events[0]).toBe('game_ready');
    await handle.dispose();
  });

  it('runs setBindings → assets → physics → create in order', async () => {
    const order: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ hello: 1 }), { status: 200 }))
    );
    const handle = await mountGame(
      makeDef({
        input: { jump: { keys: ['Space'] } },
        assets: { assets: [{ key: 'level', url: '/levels/1.json', kind: 'json' }] },
        physics: true,
        create: (ctx) => {
          order.push(`create:${String(ctx.assets.has('level'))}`);
          return recorderGame();
        },
      }),
      makeServices({
        input: {
          ...createMockInput(),
          setBindings: () => {
            order.push('setBindings');
          },
        } as GameServices['input'],
        physics: async () => {
          order.push('physics');
          // Only the ordering matters here; the mock stage stands in for a live physics world.
          return createMockStage() as unknown as PhysicsService;
        },
      }),
      mountOptions()
    );
    expect(order).toEqual(['setBindings', 'physics', 'create:true']);
    expect(handle.phase.get()).toBe('ready');
    await handle.dispose();
  });

  it('fails the mount with phase error when an asset fails, with key and url', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 500, statusText: 'boom' }))
    );
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const handle = await mountGame(
      makeDef({ assets: { assets: [{ key: 'bad', url: '/x.json', kind: 'json' }] } }),
      makeServices(),
      mountOptions()
    );
    expect(handle.phase.get()).toBe('error');
    expect(handle.error.get()?.message).toContain('bad');
    expect(handle.error.get()?.message).toContain('/x.json');
    expect(consoleSpy).toHaveBeenCalled();
    await handle.dispose();
  });

  it('fails the mount when physics: true but no factory exists', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const handle = await mountGame(makeDef({ physics: true }), makeServices(), mountOptions());
    expect(handle.phase.get()).toBe('error');
    expect(handle.error.get()?.message).toMatch(/physics/);
    await handle.dispose();
  });

  it('fails the mount when the physics factory rejects', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const handle = await mountGame(
      makeDef({ physics: true }),
      makeServices({
        physics: async () => {
          throw new Error('wasm gone');
        },
      }),
      mountOptions()
    );
    expect(handle.phase.get()).toBe('error');
    expect(handle.error.get()?.message).toContain('wasm gone');
    await handle.dispose();
  });

  it('fails the mount when create throws', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const handle = await mountGame(
      makeDef({
        create: () => {
          throw new Error('no scene for you');
        },
      }),
      makeServices(),
      mountOptions()
    );
    expect(handle.phase.get()).toBe('error');
    expect(handle.error.get()?.message).toBe('no scene for you');
    expect(consoleSpy).toHaveBeenCalled();
    await handle.dispose();
  });

  it('ctx.physics is a throwing proxy when physics was not loaded', async () => {
    const captured: { ctx: GameContext | null } = { ctx: null };
    await mountGame(
      makeDef({
        create: (ctx) => {
          captured.ctx = ctx;
          return recorderGame();
        },
      }),
      makeServices(),
      mountOptions()
    );
    expect(() => captured.ctx?.physics.count).toThrow(/ctx\.physics/);
  });
});

// ---------------------------------------------------------------------------
// Frame loop
// ---------------------------------------------------------------------------

describe('mountGame — frame loop (§3.2)', () => {
  it('renders every frame but never steps before start', async () => {
    const game = recorderGame();
    const handle = await mountGame(makeDef({ create: () => game }), makeServices(), mountOptions());
    pump(10);
    expect(game.renders).toBe(10);
    expect(game.steps).toBe(0);
    await handle.dispose();
  });

  it('runs 2 steps for a 1/30 s frame and 4 for a 1/15 s frame', async () => {
    const game = recorderGame();
    const handle = await mountGame(
      makeDef({ create: () => game }),
      makeServices(),
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({});
    pump(1); // settle: the first frame ever has dt 0
    const before = game.steps;
    pump(1, 34); // 34 ms ≈ 2.04 steps → exactly 2 consumed
    expect(game.steps - before).toBe(2);
    const before2 = game.steps;
    pump(1, 67); // 67 ms ≈ 4.02 steps → exactly 4 consumed
    expect(game.steps - before2).toBe(4);
    await handle.dispose();
  });

  it('clamps dt to 0.1 s and caps substeps at 5 per frame', async () => {
    const game = recorderGame();
    const handle = await mountGame(
      makeDef({ create: () => game }),
      makeServices(),
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({});
    pump(1, 1000 / 60);
    const before = game.steps;
    pump(1, 1000); // a one-second freeze must not simulate 60 catch-up steps
    expect(game.steps - before).toBe(5);
    await handle.dispose();
  });

  it('skips simulation while hitStopRemaining > 0 but keeps rendering', async () => {
    const game = recorderGame();
    const services = makeServices();
    const handle = await mountGame(
      makeDef({ create: () => game }),
      services,
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({});
    pump(1, 1000 / 60);
    (services.fx as MockFx).hitStopRemaining = 1;
    const beforeSteps = game.steps;
    const beforeRenders = game.renders;
    pump(2, 1000 / 60);
    expect(game.steps).toBe(beforeSteps);
    expect(game.renders).toBe(beforeRenders + 2);
    await handle.dispose();
  });

  it('does not step during the countdown and ticks the countdown store', async () => {
    const game = recorderGame();
    const handle = await mountGame(
      makeDef({ create: () => game }),
      makeServices(),
      mountOptions({ countdownSeconds: 0.2 })
    );
    handle.start({});
    expect(handle.phase.get()).toBe('countdown');
    pump(2); // first frame has dt 0; second ticks the countdown
    expect(game.steps).toBe(0);
    expect(handle.countdown.get().remaining).toBeLessThan(0.2);
    expect(handle.countdown.get().remaining).toBeGreaterThan(0);
    pump(20); // 1/3 s > 0.2 s countdown
    expect(handle.phase.get()).toBe('running');
    expect(game.steps).toBeGreaterThan(0);
    await handle.dispose();
  });

  it('passes dt and alpha to game.render (alpha = leftover accumulator fraction)', async () => {
    const frames: Array<{ dt: number; alpha: number }> = [];
    const game: GameInstance = {
      start: () => undefined,
      step: () => undefined,
      render: (frame) => frames.push({ dt: frame.dt, alpha: frame.alpha }),
      pause: () => undefined,
      resume: () => undefined,
      dispose: () => undefined,
    };
    const handle = await mountGame(
      makeDef({ create: () => game }),
      makeServices(),
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({});
    pump(1); // settle: dt 0 on the very first frame
    pump(1, 41.67); // ≈ 2.5 steps → 2 consumed, half a step left → alpha 0.5
    expect(frames[1]?.alpha).toBeCloseTo(0.5, 3);
    expect(frames[1]?.dt).toBeCloseTo(41.67 / 1000, 5);
    // Every alpha stays inside [0, 1] (float noise never leaks out).
    for (const frame of frames) {
      expect(frame.alpha).toBeGreaterThanOrEqual(0);
      expect(frame.alpha).toBeLessThanOrEqual(1);
    }
    await handle.dispose();
  });
});

// ---------------------------------------------------------------------------
// Start / seed / restart
// ---------------------------------------------------------------------------

describe('mountGame — seeds (§3.3)', () => {
  it('uses dailySeed(gameId) for the first mode when it is marked seeded', async () => {
    const game = recorderGame();
    const def = makeDef({
      meta: makeMeta({
        id: 'daily-run',
        modes: [
          { id: 'daily', name: 'Daily', seeded: true },
          { id: 'free', name: 'Free' },
        ],
      }),
      create: () => game,
    });
    const handle = await mountGame(def, makeServices(), mountOptions());
    handle.start({});
    expect(game.startOptions[0]?.seed).toBe(dailySeed('daily-run'));
    await handle.dispose();
  });

  it('uses 1 for non-seeded modes without an explicit seed', async () => {
    const game = recorderGame();
    const handle = await mountGame(
      makeDef({ meta: makeMeta({ modes: [{ id: 'free', name: 'Free' }] }), create: () => game }),
      makeServices(),
      mountOptions()
    );
    handle.start({});
    expect(game.startOptions[0]?.seed).toBe(1);
    await handle.dispose();
  });

  it('an explicit seed always wins and is passed to game.start', async () => {
    const game = recorderGame();
    const handle = await mountGame(
      makeDef({
        meta: makeMeta({ modes: [{ id: 'daily', name: 'Daily', seeded: true }] }),
        create: () => game,
      }),
      makeServices(),
      mountOptions()
    );
    handle.start({ seed: 4242 });
    expect(game.startOptions[0]?.seed).toBe(4242);
    await handle.dispose();
  });

  it('keeps one rng object across re-seeds and re-seeds its stream', async () => {
    const game = recorderGame();
    const rngs: Array<{ seed: number }> = [];
    const handle = await mountGame(
      makeDef({
        create: (ctx) => {
          rngs.push(ctx.rng);
          return game;
        },
      }),
      makeServices(),
      mountOptions()
    );
    handle.start({ seed: 9 });
    handle.start({ seed: 10 });
    expect(rngs).toHaveLength(1); // same reference — games may capture it once
    expect(rngs[0]?.seed).toBe(10);
    await handle.dispose();
  });

  it('restart replays with the previous options, including a re-derived daily seed', async () => {
    const game = recorderGame();
    const def = makeDef({
      meta: makeMeta({ id: 'daily-run', modes: [{ id: 'daily', name: 'Daily', seeded: true }] }),
      create: () => game,
    });
    const events: string[] = [];
    const handle = await mountGame(
      def,
      makeServices({ onEvent: (e) => events.push(e.name) }),
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({ seed: 7 });
    handle.restart();
    expect(game.startOptions[1]).toEqual({ seed: 7 });
    expect(events).toContain('restart');
    expect(events.filter((name) => name === 'run_start')).toHaveLength(2);
    // After a start without a seed, restart re-derives the daily seed.
    handle.start({});
    handle.restart();
    expect(game.startOptions[3]?.seed).toBe(dailySeed('daily-run'));
    await handle.dispose();
  });
});

// ---------------------------------------------------------------------------
// Finish / pause / actions / quality / visibility
// ---------------------------------------------------------------------------

describe('mountGame — finish, pause, actions (§3.4)', () => {
  it('finish pauses the game, stores the outcome and emits run_end', async () => {
    const events: Array<{ name: string; data?: Record<string, unknown> }> = [];
    const captured: { ctx: GameContext | null } = { ctx: null };
    const handle = await mountGame(
      makeDef({
        create: (ctx) => {
          captured.ctx = ctx;
          return recorderGame();
        },
      }),
      makeServices({ onEvent: (e) => events.push({ name: e.name, data: e.data }) }),
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({});
    captured.ctx?.finish({ kind: 'win', title: 'You win', score: 100 });
    expect(handle.phase.get()).toBe('finished');
    expect(handle.outcome.get()?.score).toBe(100);
    expect(events.find((e) => e.name === 'run_end')?.data).toMatchObject({ score: 100, kind: 'win' });
    await handle.dispose();
  });

  it('submits the score for leaderboard modes when online and backfills the rank', async () => {
    const submitted: Array<{ gameId: string; mode: string; score: number; seed?: number }> = [];
    const captured: { ctx: GameContext | null } = { ctx: null };
    const handle = await mountGame(
      makeDef({
        meta: makeMeta({ id: 'lb-game', modes: [{ id: 'ranked', name: 'Ranked', leaderboard: true }] }),
        create: (ctx) => {
          captured.ctx = ctx;
          return recorderGame();
        },
      }),
      makeServices({
        net: {
          online: true,
          submitScore: async (input) => {
            submitted.push(input);
            return { accepted: true, rank: 7 };
          },
          leaderboard: async () => [],
          dailySeed: async () => null,
        },
      }),
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({ seed: 3 });
    captured.ctx?.finish({ kind: 'complete', title: 'Done', score: 250 });
    await flush();
    expect(submitted).toEqual([{ gameId: 'lb-game', mode: 'ranked', score: 250, seed: 3 }]);
    expect(handle.outcome.get()?.rank).toEqual({ position: 7, of: 7 });
    await handle.dispose();
  });

  it('does not submit offline or for non-leaderboard modes', async () => {
    let calls = 0;
    const captured: { ctx: GameContext | null } = { ctx: null };
    const services = makeServices({
      net: {
        online: false,
        submitScore: async () => {
          calls += 1;
          throw new Error('network down');
        },
        leaderboard: async () => [],
        dailySeed: async () => null,
      },
    });
    const handle = await mountGame(
      makeDef({
        create: (ctx) => {
          captured.ctx = ctx;
          return recorderGame();
        },
      }),
      services,
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({});
    captured.ctx?.finish({ kind: 'lose', title: 'Lost', score: 1 });
    await flush();
    expect(calls).toBe(0);
    expect(handle.outcome.get()?.rank).toBeUndefined();
    await handle.dispose();
  });

  it('backfills the rank as a new outcome object, using the board size from the reply', async () => {
    const captured: { ctx: GameContext | null } = { ctx: null };
    const handle = await mountGame(
      makeDef({
        meta: makeMeta({ id: 'lb-game', modes: [{ id: 'ranked', name: 'Ranked', leaderboard: true }] }),
        create: (ctx) => {
          captured.ctx = ctx;
          return recorderGame();
        },
      }),
      makeServices({
        net: {
          online: true,
          submitScore: async () => ({ accepted: true, rank: 3, of: 120 }),
          leaderboard: async () => [],
          dailySeed: async () => null,
        },
      }),
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({});
    const seen: unknown[] = [];
    handle.outcome.subscribe((value) => {
      if (value) seen.push(value);
    });
    const result = { kind: 'complete' as const, title: 'Done', score: 9 };
    captured.ctx?.finish(result);
    await flush();
    expect(handle.outcome.get()?.rank).toEqual({ position: 3, of: 120 });
    // The game's own object stays untouched and subscribers saw a second snapshot.
    expect(result).not.toHaveProperty('rank');
    expect(seen).toHaveLength(2);
    expect(seen[1]).not.toBe(seen[0]);
    await handle.dispose();
  });

  it('does not submit a pass-and-play run to the leaderboard', async () => {
    const submitScore = vi.fn(async () => ({ accepted: true as const }));
    const captured: { ctx: GameContext | null } = { ctx: null };
    const handle = await mountGame(
      makeDef({
        meta: makeMeta({ id: 'lb-game', modes: [{ id: 'ranked', name: 'Ranked', leaderboard: true }] }),
        create: (ctx) => {
          captured.ctx = ctx;
          return recorderGame();
        },
      }),
      makeServices({
        net: { online: true, submitScore, leaderboard: async () => [], dailySeed: async () => null },
      }),
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({ players: 2 });
    captured.ctx?.finish({ kind: 'complete', title: 'Done', score: 30 });
    await flush();
    expect(submitScore).not.toHaveBeenCalled();
    await handle.dispose();
  });

  it('drops HUD snapshots that did not change and forwards the ones that did', async () => {
    const captured: { ctx: GameContext | null } = { ctx: null };
    const handle = await mountGame(
      makeDef({
        create: (ctx) => {
          captured.ctx = ctx;
          return recorderGame();
        },
      }),
      makeServices(),
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({});
    let notifications = 0;
    const unsubscribe = handle.hud.subscribe(() => {
      notifications += 1;
    });
    const ctx = captured.ctx as GameContext;
    ctx.setHud({ score: 1, metrics: [{ label: 'Hole', value: '3/9' }], toasts: [] });
    // Same values in a fresh object, and the same again without the empty array.
    ctx.setHud({ score: 1, metrics: [{ label: 'Hole', value: '3/9' }], toasts: [] });
    ctx.setHud({ score: 1, metrics: [{ label: 'Hole', value: '3/9' }] });
    ctx.setHud({ score: 2, metrics: [{ label: 'Hole', value: '3/9' }], toasts: [] });
    ctx.setHud({ score: 2, metrics: [{ label: 'Hole', value: '4/9' }], toasts: [] });
    ctx.setHud({ score: 2, metrics: [{ label: 'Hole', value: '4/9' }], toasts: [{ id: 't', text: 'hi' }] });
    expect(notifications).toBe(4);
    expect(handle.hud.get().score).toBe(2);
    unsubscribe();
    await handle.dispose();
  });

  it('while running every action id goes to the game', async () => {
    const game = recorderGame();
    const handle = await mountGame(
      makeDef({ create: () => game }),
      makeServices(),
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({});
    handle.action('replay');
    handle.action('exit');
    expect(game.actions).toEqual(['replay', 'exit']);
    await handle.dispose();
  });

  it('while finished, replay restarts, exit calls onExit, other ids reach the game', async () => {
    const game = recorderGame();
    const events: string[] = [];
    const onExit = vi.fn();
    const captured: { ctx: GameContext | null } = { ctx: null };
    const handle = await mountGame(
      makeDef({
        create: (ctx) => {
          captured.ctx = ctx;
          return game;
        },
      }),
      makeServices({ onEvent: (e) => events.push(e.name) }),
      mountOptions({ countdownSeconds: 0, onExit })
    );
    handle.start({});
    captured.ctx?.finish({ kind: 'win', title: 'x', score: 5 });
    handle.action('replay');
    expect(events).toContain('restart');
    expect(handle.phase.get()).toBe('running'); // countdownSeconds: 0 → straight to running
    captured.ctx?.finish({ kind: 'win', title: 'x', score: 5 });
    handle.action('exit');
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(events).toContain('exit');
    handle.action('extra');
    expect(game.actions).toEqual(['extra']);
    await handle.dispose();
  });

  it('pause/resume toggle phase, notify the game and emit events', async () => {
    const game = recorderGame();
    const events: string[] = [];
    const handle = await mountGame(
      makeDef({ create: () => game }),
      makeServices({ onEvent: (e) => events.push(e.name) }),
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({});
    handle.pause();
    expect(handle.phase.get()).toBe('paused');
    expect(game.paused).toBe(1);
    const stepsAfterPause = game.steps;
    pump(5);
    expect(game.steps).toBe(stepsAfterPause);
    handle.resume();
    expect(handle.phase.get()).toBe('running');
    expect(game.resumed).toBe(1);
    expect(events).toEqual(expect.arrayContaining(['pause', 'resume']));
    await handle.dispose();
  });

  it('resuming a run paused during the countdown finishes the countdown first', async () => {
    const game = recorderGame();
    const handle = await mountGame(
      makeDef({ create: () => game }),
      makeServices(),
      mountOptions({ countdownSeconds: 1 })
    );
    handle.start({});
    pump(3); // frame 1 has dt 0; frames 2 and 3 tick the countdown
    expect(handle.phase.get()).toBe('countdown');
    const remaining = handle.countdown.get().remaining;
    expect(remaining).toBeGreaterThan(0.5);
    handle.pause();
    expect(handle.phase.get()).toBe('paused');
    handle.resume();
    expect(handle.phase.get()).toBe('countdown');
    expect(handle.countdown.get().remaining).toBe(remaining);
    pump(2);
    expect(game.steps).toBe(0); // nothing simulates until the rest of the countdown elapsed
    pump(90); // 1.5 s
    expect(handle.phase.get()).toBe('running');
    expect(game.steps).toBeGreaterThan(0);
    await handle.dispose();
  });

  it('auto-pauses when the tab is hidden (default on) and stays put when disabled', async () => {
    const hiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden');
    const setHidden = (value: boolean): void => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    };
    try {
      const game = recorderGame();
      const handle = await mountGame(
        makeDef({ create: () => game }),
        makeServices(),
        mountOptions({ countdownSeconds: 0 })
      );
      handle.start({});
      setHidden(true);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(handle.phase.get()).toBe('paused');

      const game2 = recorderGame();
      const handle2 = await mountGame(
        makeDef({ create: () => game2 }),
        makeServices(),
        mountOptions({ countdownSeconds: 0, autoPauseOnHidden: false })
      );
      handle2.start({});
      setHidden(true);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(handle2.phase.get()).toBe('running');
      setHidden(false);
      await handle.dispose();
      await handle2.dispose();
    } finally {
      if (hiddenDescriptor) Object.defineProperty(document, 'hidden', hiddenDescriptor);
    }
  });

  it('setQuality reaches the stage, the game callback and the event stream', async () => {
    const stage = createMockStage();
    const setQuality = vi.fn();
    stage.setQuality = setQuality;
    const events: Array<{ name: string; data?: Record<string, unknown> }> = [];
    const onQuality: string[] = [];
    const handle = await mountGame(
      makeDef({
        create: (ctx) => {
          ctx.onQualityChange((tier) => onQuality.push(tier));
          return recorderGame();
        },
      }),
      makeServices({ onEvent: (e) => events.push({ name: e.name, data: e.data }) }),
      { stage, overlay: document.createElement('div') }
    );
    handle.setQuality('low');
    expect(setQuality).toHaveBeenCalledWith('low');
    expect(onQuality).toEqual(['low']);
    expect(events.find((e) => e.name === 'quality_change')?.data).toEqual({ tier: 'low' });
    await handle.dispose();
  });
});

// ---------------------------------------------------------------------------
// Errors and disposal
// ---------------------------------------------------------------------------

describe('mountGame — errors and dispose', () => {
  it('a throwing step sets phase error, surfaces a message, stops the loop and keeps the stack', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const game = recorderGame();
    game.step = () => {
      throw new Error('physics exploded');
    };
    const handle = await mountGame(
      makeDef({ create: () => game }),
      makeServices(),
      mountOptions({ countdownSeconds: 0 })
    );
    handle.start({});
    pump(2); // frame 1 has dt 0; frame 2 runs the step that throws
    expect(handle.phase.get()).toBe('error');
    expect(handle.error.get()?.message).toBe('physics exploded');
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('Runtime error'), expect.anything());
    const rendersAtError = game.renders;
    pump(5);
    expect(game.renders).toBe(rendersAtError); // loop stopped
    expect(pendingFrames()).toBe(0);
    await handle.dispose();
  });
});

describe('mountGame — errors and dispose (render path)', () => {
  it('a throwing render also lands in the error phase', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const game: GameInstance = {
      start: () => undefined,
      step: () => undefined,
      render: () => {
        throw new Error('draw failed');
      },
      pause: () => undefined,
      resume: () => undefined,
      dispose: () => undefined,
    };
    const handle = await mountGame(makeDef({ create: () => game }), makeServices(), mountOptions());
    pump(1);
    expect(handle.phase.get()).toBe('error');
    expect(handle.error.get()?.message).toBe('draw failed');
    await handle.dispose();
  });

  it('dispose runs game.dispose → traversal disposal → cancels rAF → removes listeners, idempotently', async () => {
    const stage = createMockStage();
    const game = recorderGame();
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshBasicMaterial();
    const texture = new THREE.Texture();
    material.map = texture;
    const geoSpy = vi.spyOn(geometry, 'dispose');
    const matSpy = vi.spyOn(material, 'dispose');
    const texSpy = vi.spyOn(texture, 'dispose');
    let gameDisposeCalled = false;
    game.dispose = () => {
      gameDisposeCalled = true;
      game.disposed = true;
      // At game.dispose time the runtime must not have released things yet.
      expect(geoSpy).not.toHaveBeenCalled();
    };
    const handle = await mountGame(
      makeDef({
        create: () => {
          stage.root.add(new THREE.Mesh(geometry, material));
          return game;
        },
      }),
      makeServices(),
      { stage, overlay: document.createElement('div') }
    );
    pump(3);
    await handle.dispose();
    expect(gameDisposeCalled).toBe(true);
    expect(geoSpy).toHaveBeenCalled();
    expect(matSpy).toHaveBeenCalled();
    expect(texSpy).toHaveBeenCalled();
    expect(rafCancelled).toBe(1);
    // Idempotent: a second call is a no-op.
    await handle.dispose();
    expect(game.disposed).toBe(true);
  });
});
