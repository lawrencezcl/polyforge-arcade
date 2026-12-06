/**
 * Test doubles for UI tests. Test files only — never import from app code.
 *
 *   const handle = createFakeHandle({ def: miniDef() });
 *   handle.stores.phase.set('running');
 */
import type {
  CountdownState,
  GameDefinition,
  GameHandle,
  GameMetaInput,
  GamePhase,
  HudState,
  LoadProgress,
  Outcome,
  QualityTier,
  ReadOnlyStore,
  Stage,
  StartOptions,
} from '@polyforge/game-sdk';
import { createMockRig, createMockStage } from '@polyforge/game-sdk/testing';

/** A `ReadOnlyStore` the test can drive by hand. */
export interface ManualStore<T> extends ReadOnlyStore<T> {
  set(value: T): void;
}

export function createManualStore<T>(initial: T): ManualStore<T> {
  let value = initial;
  const listeners = new Set<(current: T) => void>();
  return {
    get: () => value,
    set: (next) => {
      value = next;
      listeners.forEach((listener) => listener(value));
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export interface FakeHandleCalls {
  start: StartOptions[];
  pause: number;
  resume: number;
  restart: number;
  action: string[];
  setQuality: QualityTier[];
  dispose: number;
}

export interface FakeHandle extends GameHandle {
  stores: {
    phase: ManualStore<GamePhase>;
    hud: ManualStore<HudState>;
    progress: ManualStore<LoadProgress>;
    countdown: ManualStore<CountdownState>;
    outcome: ManualStore<Outcome | null>;
    error: ManualStore<{ message: string } | null>;
  };
  calls: FakeHandleCalls;
}

export interface FakeHandleOptions {
  def?: GameDefinition;
  stage?: Stage;
  phase?: GamePhase;
}

/** A GameHandle with local stores and method spies, for GameHost tests. */
export function createFakeHandle(options: FakeHandleOptions = {}): FakeHandle {
  const stage = options.stage ?? createMockStage();
  const stores = {
    phase: createManualStore<GamePhase>(options.phase ?? 'loading'),
    hud: createManualStore<HudState>({}),
    progress: createManualStore<LoadProgress>({ loaded: 0, total: 0, fraction: 0 }),
    countdown: createManualStore<CountdownState>({ remaining: 0, total: 0 }),
    outcome: createManualStore<Outcome | null>(null),
    error: createManualStore<{ message: string } | null>(null),
  };
  const calls: FakeHandleCalls = {
    start: [],
    pause: 0,
    resume: 0,
    restart: 0,
    action: [],
    setQuality: [],
    dispose: 0,
  };
  return {
    def: options.def ?? miniDef(),
    stage,
    rig: createMockRig(stage),
    stores,
    calls,
    ...stores,
    start: (opts) => {
      calls.start.push(opts ?? {});
      stores.phase.set('countdown');
      stores.countdown.set({ remaining: 3, total: 3 });
    },
    pause: () => {
      calls.pause += 1;
      stores.phase.set('paused');
    },
    resume: () => {
      calls.resume += 1;
      stores.phase.set('running');
    },
    restart: () => {
      calls.restart += 1;
      stores.phase.set('countdown');
      stores.countdown.set({ remaining: 3, total: 3 });
    },
    setQuality: (tier) => {
      calls.setQuality.push(tier);
    },
    action: (id) => {
      calls.action.push(id);
      if (id === 'replay') {
        stores.outcome.set(null);
        stores.phase.set('countdown');
        stores.countdown.set({ remaining: 3, total: 3 });
      }
    },
    dispose: async () => {
      calls.dispose += 1;
    },
  };
}

/** A minimal valid-ish GameDefinition for component and host tests. */
export function miniDef(overrides: Partial<GameMetaInput> = {}): GameDefinition {
  return {
    meta: {
      id: 'mini',
      title: 'Mini Runner',
      tagline: 'A tiny run',
      description: 'A tiny run for tests.',
      howToPlay: ['Go right'],
      controls: [{ device: 'keyboard', label: 'Space — jump' }],
      category: 'action',
      tags: ['test'],
      difficulty: 'easy',
      media: { poster: 'poster.jpg' },
      theme: { accent: '#ffb14e', accent2: '#5fd6b4', surface: '#1d1b21' },
      modes: [{ id: 'sprint', name: 'Sprint' }],
      version: '1.0.0',
      status: 'classic',
      devices: ['desktop'],
      orientation: 'landscape',
      ...overrides,
    },
    input: {
      jump: { keys: ['Space'] },
    },
    create: () => {
      throw new Error('miniDef is not playable');
    },
  };
}

/** jsdom has no matchMedia; ThemeProvider and friends need it. */
export function mockMatchMedia(matches = false): () => void {
  const listeners = new Set<(event: { matches: boolean }) => void>();
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: (_: string, listener: (event: { matches: boolean }) => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: (event: { matches: boolean }) => void) =>
      listeners.delete(listener),
    addListener: (listener: (event: { matches: boolean }) => void) => listeners.add(listener),
    removeListener: (listener: (event: { matches: boolean }) => void) => listeners.delete(listener),
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
    listeners.clear();
  };
}
