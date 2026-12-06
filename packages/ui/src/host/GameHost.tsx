import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CountdownState, GamePhase, GameHandle, HudState, LoadProgress, Outcome, ReadOnlyStore } from '@polyforge/game-sdk';
import type { GameHostProps } from './types';
import { DEFAULT_UI_SETTINGS } from '../game/types';
import type { UiSettings } from '../game/types';
import { useStore } from '../hooks/useStore';
import { useHeldTrue } from '../hooks/useHeldTrue';
import { applyMotionPreference } from '../theme/ThemeProvider';
import { Hud } from '../game/Hud';
import { Countdown } from '../game/Countdown';
import { LoadingScreen } from '../game/LoadingScreen';
import { PauseMenu } from '../game/PauseMenu';
import { ResultsScreen } from '../game/ResultsScreen';
import { TouchControls } from '../game/TouchControls';
import { SettingsPanel } from '../game/SettingsPanel';
import { FpsMeter } from '../game/FpsMeter';
import { ErrorScreen } from '../game/ErrorScreen';
import { Modal } from '../components/Modal';
import '../game/game.css';

/** Stores shown before the runtime hands us the real handle. */
function constantStore<T>(value: T): ReadOnlyStore<T> {
  return { get: () => value, subscribe: () => () => undefined };
}

const LOADING_STORE = constantStore<GamePhase>('loading');
const EMPTY_HUD_STORE = constantStore<HudState>({});
const PREPARING_STORE = constantStore<LoadProgress>({ loaded: 0, total: 0, fraction: 0, label: 'Preparing' });
const NO_COUNTDOWN_STORE = constantStore<CountdownState>({ remaining: 0, total: 0 });
const NO_OUTCOME_STORE = constantStore<Outcome | null>(null);
const NO_ERROR_STORE = constantStore<{ message: string } | null>(null);

const GO_GRACE_MS = 650;

/** The brief's GO moment: the countdown store stops at 0 right as `running` begins. */
function showsGo(phase: GamePhase, last: CountdownState | null): boolean {
  return phase !== 'countdown' && last !== null && last.total > 0 && last.remaining <= 0.12;
}

/**
 * React adapter around the engine runtime. It owns the stage container and
 * the effect overlay, calls the injected `mount` (`mountGame`), then maps the
 * returned `GameHandle` stores onto the loading / countdown / HUD / pause /
 * results / error UI. Escape toggles pause (P pauses) unless the event
 * target is a form field. Unmount awaits `handle.dispose()`, so this is safe
 * under StrictMode double-mounting: a handle that resolves after cleanup is
 * disposed immediately.
 */
export function GameHost({
  def,
  services,
  mount,
  createStage,
  stageOptions,
  countdownSeconds,
  startOptions,
  onExit,
  settings = DEFAULT_UI_SETTINGS,
  onSettingsChange,
  minLoadingMs = 400,
  loadingTips,
  forceTouchControls = false,
}: GameHostProps): ReactNode {
  const containerRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [handle, setHandle] = useState<GameHandle | null>(null);
  const [mountError, setMountError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [goGrace, setGoGrace] = useState(false);
  const lastCountdownRef = useRef<CountdownState | null>(null);

  // Mirrors of props read from effects that intentionally run once per mount.
  const defRef = useRef(def);
  defRef.current = def;
  const servicesRef = useRef(services);
  servicesRef.current = services;
  const mountRef = useRef(mount);
  mountRef.current = mount;
  const createStageRef = useRef(createStage);
  createStageRef.current = createStage;
  const stageOptionsRef = useRef(stageOptions);
  stageOptionsRef.current = stageOptions;
  const countdownSecondsRef = useRef(countdownSeconds);
  countdownSecondsRef.current = countdownSeconds;
  const startOptionsRef = useRef(startOptions);
  startOptionsRef.current = startOptions;
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const settingsOpenRef = useRef(settingsOpen);
  settingsOpenRef.current = settingsOpen;

  // --- mount lifecycle -----------------------------------------------------

  useEffect(() => {
    const container = containerRef.current;
    const overlay = overlayRef.current;
    if (!container || !overlay) return undefined;

    let cancelled = false;
    let stage: ReturnType<typeof createStage> | null = null;
    let active: GameHandle | null = null;

    const run = async (): Promise<void> => {
      try {
        stage = createStageRef.current(container, stageOptionsRef.current);
        const created = await mountRef.current(defRef.current, servicesRef.current, {
          stage,
          overlay,
          countdownSeconds: countdownSecondsRef.current,
          autoPauseOnHidden: true,
          onExit: () => onExitRef.current?.(),
        });
        if (cancelled) {
          await created.dispose();
          return;
        }
        active = created;
        setHandle(created);
        created.start(startOptionsRef.current);
      } catch (error) {
        stage?.dispose();
        if (cancelled) return;
        setMountError(error instanceof Error ? error.message : String(error));
      }
    };
    void run();

    return () => {
      cancelled = true;
      if (active) void active.dispose();
      else if (stage) stage.dispose();
      setHandle(null);
      setMountError(null);
    };
  }, [attempt]);

  // --- store subscriptions ---------------------------------------------------

  const phase = useStore(handle?.phase ?? LOADING_STORE);
  const hud = useStore(handle?.hud ?? EMPTY_HUD_STORE);
  const progress = useStore(handle?.progress ?? PREPARING_STORE);
  const countdown = useStore(handle?.countdown ?? NO_COUNTDOWN_STORE);
  const outcome = useStore(handle?.outcome ?? NO_OUTCOME_STORE);
  const runtimeError = useStore(handle?.error ?? NO_ERROR_STORE);

  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;

  useEffect(() => {
    if (phase === 'countdown') lastCountdownRef.current = countdown;
  }, [phase, countdown]);

  useEffect(() => {
    if (phase !== 'countdown') return undefined;
    return () => {
      const last = lastCountdownRef.current;
      if (last && last.total > 0 && last.remaining <= 0.12) {
        setGoGrace(true);
        window.setTimeout(() => setGoGrace(false), GO_GRACE_MS);
      }
    };
  }, [phase]);

  const showLoading = useHeldTrue(phase === 'loading', minLoadingMs);
  const showError = mountError !== null || runtimeError !== null;
  const showHud = !showLoading && !showError && (phase === 'running' || phase === 'paused' || phase === 'countdown') && !hud.hide;
  const showTouch =
    showHud &&
    hud.touch !== 'none' &&
    Object.keys(def.input ?? {}).some((action) => def.input?.[action]?.touch !== undefined) &&
    (forceTouchControls || services.input.isTouch());

  // --- settings application ----------------------------------------------------

  useEffect(() => {
    applyMotionPreference(settings.reducedMotion);
  }, [settings.reducedMotion]);

  useEffect(() => {
    const audio = servicesRef.current.audio;
    audio.setMuted(settings.muted);
    audio.setVolume('master', settings.masterVolume);
    audio.setVolume('sfx', settings.sfxVolume);
    audio.setVolume('music', settings.musicVolume);
  }, [settings.muted, settings.masterVolume, settings.sfxVolume, settings.musicVolume]);

  useEffect(() => {
    if (!handle || settings.quality === 'auto') return;
    handle.setQuality(settings.quality);
  }, [handle, settings.quality]);

  // --- global keys -----------------------------------------------------------------

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      ) {
        return;
      }
      if (event.code === 'Escape') {
        if (settingsOpenRef.current) return; // the settings modal owns Escape while open
        if (phaseRef.current === 'running') {
          event.preventDefault();
          handle?.pause();
        } else if (phaseRef.current === 'paused') {
          event.preventDefault();
          handle?.resume();
        }
      } else if (event.code === 'KeyP' && phaseRef.current === 'running') {
        handle?.pause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handle]);

  // --- render -------------------------------------------------------------------

  const countdownState: CountdownState | null = goGrace
    ? (lastCountdownRef.current ?? { remaining: 0, total: 3 })
    : phase === 'countdown'
      ? countdown
      : null;

  const errorMessage = mountError ?? runtimeError?.message ?? null;

  return (
    <div className="pf-game-host" aria-label={`${def.meta.title} game`}>
      <div ref={containerRef} className="pf-game-host__stage" />
      <div ref={overlayRef} className="pf-game-host__overlay" />

      {showLoading && !showError && <LoadingScreen progress={progress} title={def.meta.title} tips={loadingTips} />}

      {showError && errorMessage !== null && (
        <ErrorScreen message={errorMessage} onRetry={() => setAttempt((value) => value + 1)} onExit={onExit} />
      )}

      {showCountdownSafe(phase, goGrace) && <Countdown state={countdownState} />}

      {showHud && <Hud state={hud} bindings={def.input} onAction={(id) => handle?.action(id)} />}

      {showTouch && <TouchControls bindings={def.input ?? {}} virtual={services.input.virtual} />}

      {phase === 'paused' && !settingsOpen && (
        <PauseMenu
          onResume={() => handle?.resume()}
          onRestart={() => handle?.restart()}
          onSettings={onSettingsChange ? () => setSettingsOpen(true) : undefined}
          onExit={() => onExitRef.current?.()}
        />
      )}

      {phase === 'finished' && outcome !== null && (
        <ResultsScreen outcome={outcome} onAction={(id) => handle?.action(id)} />
      )}

      {settingsOpen && (
        <Modal open title="Settings" onClose={() => setSettingsOpen(false)} size="md">
          <SettingsPanel settings={settings} onChange={onSettingsChange ?? (() => undefined)} />
        </Modal>
      )}

      {settings.showFps && !showLoading && <FpsMeter />}
    </div>
  );
}

function showCountdownSafe(phase: GamePhase, goGrace: boolean): boolean {
  return phase === 'countdown' || goGrace;
}
