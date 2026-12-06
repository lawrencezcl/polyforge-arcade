// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameDefinition, GameHandle, GameServices, MountOptions } from '@polyforge/game-sdk';
import { createMockStage } from '@polyforge/game-sdk/testing';
import { GameHost } from './GameHost';
import type { UiSettings } from '../game/types';
import { DEFAULT_UI_SETTINGS } from '../game/types';
import type { FakeHandle } from '../testing';
import { createFakeHandle, miniDef } from '../testing';

function createServices(): GameServices {
  return {
    input: {
      bindings: {},
      setBindings: () => undefined,
      isDown: () => false,
      pressed: () => false,
      axis: () => 0,
      pointer: () => ({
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
      }),
      isTouch: () => false,
      virtual: { set: () => undefined, setAxis: () => undefined },
      requestPointerLock: async () => undefined,
      exitPointerLock: () => undefined,
      hasGamepad: () => false,
      beginStep: () => undefined,
      endStep: () => undefined,
      dispose: () => undefined,
    },
    audio: {
      sfx: () => undefined,
      music: () => undefined,
      loop: () => ({ set: () => undefined, stop: () => undefined }),
      setVolume: () => undefined,
      getVolume: () => 1,
      setMuted: () => undefined,
      isMuted: () => false,
      loadAudio: async () => ({ duration: 0 }) as unknown as AudioBuffer,
      unlock: () => undefined,
      dispose: () => undefined,
    },
    fx: {
      burst: () => undefined,
      shake: () => undefined,
      trauma: 0,
      hitStop: () => undefined,
      hitStopRemaining: 0,
      flash: () => undefined,
      update: () => undefined,
      dispose: () => undefined,
    },
    net: {
      online: false,
      submitScore: async () => ({ accepted: false }),
      leaderboard: async () => [],
      dailySeed: async () => null,
    },
    save: { get: () => ({}), set: () => ({}), reset: () => undefined, subscribe: () => () => undefined },
  };
}

interface HarnessOptions {
  def?: GameDefinition;
  handle?: FakeHandle;
  services?: GameServices;
  mount?: (def: GameDefinition, services: GameServices) => Promise<GameHandle>;
  onExit?: () => void;
  settings?: UiSettings;
  startOptions?: { mode?: string };
  minLoadingMs?: number;
}

function createHarness(options: HarnessOptions = {}) {
  const def = options.def ?? miniDef();
  const handle = options.handle ?? createFakeHandle({ def, stage: createMockStage() });
  const services = options.services ?? createServices();
  const mount = options.mount ? vi.fn(options.mount) : vi.fn(async () => handle);
  const createStage = vi.fn(() => createMockStage());
  const onExit = options.onExit ?? vi.fn();
  const view = render(
    <StrictMode>
      <GameHost
        def={def}
        services={services}
        mount={mount}
        createStage={createStage}
        startOptions={options.startOptions}
        onExit={onExit}
        settings={options.settings ?? DEFAULT_UI_SETTINGS}
        minLoadingMs={options.minLoadingMs ?? 0}
      />
    </StrictMode>
  );
  return { def, handle, services, mount, createStage, onExit, view };
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('GameHost lifecycle', () => {
  it('walks loading → countdown → running → finished, rendering the matching UI', async () => {
    const handle = createFakeHandle({ def: miniDef(), stage: createMockStage() });
    let resolveMount: ((value: GameHandle) => void) | null = null;
    const { mount } = createHarness({
      handle,
      mount: () =>
        new Promise<GameHandle>((resolve) => {
          resolveMount = resolve;
        }),
    });

    // 1. loading: brand + progress + tips, before the runtime is up.
    expect(await screen.findByText('Preparing')).toBeInTheDocument();
    expect(document.querySelector('.pf-loading')).toBeInTheDocument();

    // 2. the runtime resolves; the host starts the run (countdown 3-2-1).
    handle.stores.progress.set({ loaded: 3, total: 4, fraction: 0.75, label: 'Loading karts' });
    await act(async () => {
      resolveMount?.(handle);
    });
    await waitFor(() => expect(handle.calls.start).toHaveLength(1));
    expect(await screen.findByText('3')).toBeInTheDocument();
    handle.stores.countdown.set({ remaining: 0.8, total: 3 });
    expect(await screen.findByText('1')).toBeInTheDocument();

    // 3. running: HUD mirrors the store.
    handle.stores.hud.set({ score: 250, toasts: [{ id: 't', text: 'Nice drift', kind: 'score' }] });
    handle.stores.phase.set('running');
    expect(await screen.findByText('250')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Nice drift');

    // 4. finished: results dialog with the outcome.
    handle.stores.outcome.set({ kind: 'win', title: 'Race complete', score: 9000 });
    handle.stores.phase.set('finished');
    expect(await screen.findByRole('dialog', { name: 'Race complete' })).toBeInTheDocument();
    void mount;
  });

  it('keeps the loading screen up for at least minLoadingMs', async () => {
    vi.useFakeTimers();
    try {
      const { handle } = createHarness({ minLoadingMs: 400 });
      await act(async () => {
        await Promise.resolve();
      });
      expect(handle.calls.start).toHaveLength(1);
      // Phase already countdown → without the hold, loading would be gone instantly.
      handle.stores.phase.set('countdown');
      expect(document.querySelector('.pf-loading')).toBeInTheDocument();
      await act(async () => {
        vi.advanceTimersByTime(400);
      });
      expect(document.querySelector('.pf-loading')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the error screen when mount fails and retries by remounting', async () => {
    const mount = vi.fn(async () => {
      throw new Error('physics module unavailable');
    });
    const { view, mount: mountSpy } = createHarness({ mount });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/physics module unavailable/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mountSpy.mock.calls.length).toBeGreaterThanOrEqual(2));
    view.unmount();
  });

  it('Escape pauses a running game and resumes a paused one; P pauses', async () => {
    const user = userEvent.setup();
    const { handle } = createHarness();
    await waitFor(() => expect(handle.calls.start).toHaveLength(1));
    handle.stores.hud.set({ score: 500 });
    handle.stores.phase.set('running');
    await screen.findByText('500'); // running phase is committed

    await user.keyboard('{Escape}');
    expect(handle.calls.pause).toBe(1);
    expect(await screen.findByRole('dialog', { name: 'Paused' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(handle.calls.resume).toBe(1);
    expect(screen.queryByRole('dialog', { name: 'Paused' })).not.toBeInTheDocument();

    handle.stores.phase.set('running');
    await screen.findByText('500'); // running again before pressing P
    await user.keyboard('p');
    expect(handle.calls.pause).toBe(2);
    expect(handle.calls.resume).toBe(1);
  });

  it('does not hijack Escape typed into an input', async () => {
    const user = userEvent.setup();
    const { handle } = createHarness();
    await waitFor(() => expect(handle.calls.start).toHaveLength(1));
    handle.stores.phase.set('running');
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    await user.keyboard('{Escape}');
    expect(handle.calls.pause).toBe(0);
    input.remove();
  });

  it('pause menu actions call exit, restart and resume', async () => {
    const user = userEvent.setup();
    const { handle, onExit } = createHarness();
    await waitFor(() => expect(handle.calls.start).toHaveLength(1));
    handle.stores.phase.set('paused');
    expect(await screen.findByRole('dialog', { name: 'Paused' })).toBeInTheDocument();
    // Exit leaves the phase alone (the portal routes away), the menu stays open.
    await user.click(screen.getByRole('button', { name: /Exit to lobby/ }));
    expect(onExit).toHaveBeenCalledOnce();
    // Restart begins a new run: the fake runtime flips to countdown and the menu closes.
    await user.click(screen.getByRole('button', { name: /Restart/ }));
    expect(handle.calls.restart).toBe(1);
    // Pause again, then resume from the menu.
    handle.stores.phase.set('paused');
    await user.click(await screen.findByRole('button', { name: /Resume/ }));
    expect(handle.calls.resume).toBe(1);
  });

  it('routes results actions through handle.action', async () => {
    const user = userEvent.setup();
    const { handle } = createHarness();
    await waitFor(() => expect(handle.calls.start).toHaveLength(1));
    handle.stores.outcome.set({
      kind: 'complete',
      title: 'Run finished',
      score: 58250,
      actions: [
        { id: 'exit', label: 'Exit to lobby' },
        { id: 'replay', label: 'Race again', primary: true },
      ],
    });
    handle.stores.phase.set('finished');
    await screen.findByRole('dialog', { name: 'Run finished' });
    // Exit first: `replay` resets the run in the fake runtime and unmounts the screen.
    await user.click(screen.getByRole('button', { name: 'Exit to lobby' }));
    await user.click(screen.getByRole('button', { name: 'Race again' }));
    expect(handle.calls.action).toEqual(['exit', 'replay']);
  });

  it('disposes the handle on unmount', async () => {
    const { handle, view } = createHarness();
    await waitFor(() => expect(handle.calls.start).toHaveLength(1));
    view.unmount();
    await waitFor(() => expect(handle.calls.dispose).toBeGreaterThan(0));
  });

  it('disposes a handle that resolves after unmount (StrictMode race)', async () => {
    const handle = createFakeHandle({ def: miniDef(), stage: createMockStage() });
    let resolveMount: ((value: GameHandle) => void) | null = null;
    const { view } = createHarness({
      handle,
      mount: () =>
        new Promise<GameHandle>((resolve) => {
          resolveMount = resolve;
        }),
    });
    view.unmount();
    await act(async () => {
      resolveMount?.(handle);
    });
    await waitFor(() => expect(handle.calls.dispose).toBeGreaterThanOrEqual(1));
    // Never started: the host does not drive a handle that lost the race.
    expect(handle.calls.start).toHaveLength(0);
  });

  it('applies audio settings to the injected services and quality to the handle', async () => {
    const setVolume = vi.fn();
    const setMuted = vi.fn();
    const services = createServices();
    (services.audio as unknown as { setVolume: (bus: string, v: number) => void }).setVolume = setVolume;
    (services.audio as unknown as { setMuted: (m: boolean) => void }).setMuted = setMuted;
    const settings: UiSettings = { ...DEFAULT_UI_SETTINGS, quality: 'low', masterVolume: 0.5, muted: true };
    const { handle } = createHarness({ services, settings });
    await waitFor(() => expect(handle.calls.start).toHaveLength(1));
    // StrictMode runs effects twice; the tier must have been pushed at least once.
    await waitFor(() => expect(handle.calls.setQuality).toContain('low'));
    expect(setVolume).toHaveBeenCalledWith('master', 0.5);
    expect(setMuted).toHaveBeenCalledWith(true);
  });

  it('passes startOptions to start and hands the host exit callback to the runtime', async () => {
    const onExit = vi.fn();
    const { mount, handle } = createHarness({ startOptions: { mode: 'grand-prix' }, onExit });
    await waitFor(() => expect(handle.calls.start).toHaveLength(1));
    expect(handle.calls.start[0]).toEqual({ mode: 'grand-prix' });
    const calls = mount.mock.calls as unknown as Array<[GameDefinition, GameServices, MountOptions]>;
    const options = calls[0]?.[2];
    expect(options).toMatchObject({ autoPauseOnHidden: true });
    expect(typeof options?.onExit).toBe('function');
  });
});
