import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  CountdownState,
  GamePhase,
  GameHandle,
  HudState,
  LoadProgress,
  Outcome,
  ReadOnlyStore,
} from '@polyforge/game-sdk';
import type { GameHostProps } from './types';
import { DEFAULT_UI_SETTINGS } from '../game/types';
import { useStore } from '../hooks/useStore';
import { useHeldTrue } from '../hooks/useHeldTrue';
import { applyMotionPreference } from '../theme/motion';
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

  // --- store subscriptions (declared before the mirrors that read them) --------

  const phase = useStore(handle?.phase ?? LOADING_STORE);
  const hud = useStore(handle?.hud ?? EMPTY_HUD_STORE);
  const progress = useStore(handle?.progress ?? PREPARING_STORE);
  const countdown = useStore(handle?.countdown ?? NO_COUNTDOWN_STORE);
  const outcome = useStore(handle?.outcome ?? NO_OUTCOME_STORE);
  const runtimeError = useStore(handle?.error ?? NO_ERROR_STORE);

  // Mirrors of props read from one-shot effects. Written in an effect (never
  // during render) and declared before those effects so first runs see the
  // current values.
  const defRef = useRef(def);
  const servicesRef = useRef(services);
  const mountRef = useRef(mount);
  const createStageRef = useRef(createStage);
  const stageOptionsRef = useRef(stageOptions);
  const countdownSecondsRef = useRef(countdownSeconds);
  const startOptionsRef = useRef(startOptions);
  const onExitRef = useRef(onExit);
  const settingsOpenRef = useRef(settingsOpen);
  const phaseRef = useRef<GamePhase>('loading');

  useEffect(() => {
    defRef.current = def;
    servicesRef.current = services;
    mountRef.current = mount;
    createStageRef.current = createStage;
    stageOptionsRef.current = stageOptions;
    countdownSecondsRef.current = countdownSeconds;
    startOptionsRef.current = startOptions;
    onExitRef.current = onExit;
    settingsOpenRef.current = settingsOpen;
    phaseRef.current = phase;
  });

  // --- mount lifecycle -------------------------------------------------------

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

  // --- the GO moment -------------------------------------------------------------

  // While the countdown runs, keep the Countdown component mounted; after the
  // phase leaves `countdown`, hold it for a grace period so the final "GO"
  // frame survives the store reset. State changes ride on timers, not effect
  // bodies.
  const [goVisible, setGoVisible] = useState(false);
  const [goTotal, setGoTotal] = useState(3);

  useEffect(() => {
    if (phase === 'countdown') {
      const arm = window.setTimeout(() => setGoVisible(true), 0);
      return () => window.clearTimeout(arm);
    }
    const disarm = window.setTimeout(() => setGoVisible(false), GO_GRACE_MS);
    return () => window.clearTimeout(disarm);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'countdown' || countdown.total <= 0) return undefined;
    const record = window.setTimeout(() => setGoTotal(countdown.total), 0);
    return () => window.clearTimeout(record);
  }, [phase, countdown]);

  const showLoading = useHeldTrue(phase === 'loading', minLoadingMs);
  const showError = mountError !== null || runtimeError !== null;
  const showHud =
    !showLoading &&
    !showError &&
    (phase === 'running' || phase === 'paused' || phase === 'countdown') &&
    !hud.hide;
  const showTouch =
    showHud &&
    hud.touch !== 'none' &&
    Object.keys(def.input ?? {}).some((action) => def.input?.[action]?.touch !== undefined) &&
    (forceTouchControls || services.input.isTouch());

  // --- settings application ---------------------------------------------------------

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

  // --- global keys -------------------------------------------------------------------

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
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

  // --- render --------------------------------------------------------------------------

  const showCountdown = phase === 'countdown' || (goVisible && !showError);
  const countdownState: CountdownState | null =
    phase === 'countdown' ? countdown : showCountdown ? { remaining: 0, total: goTotal } : null;

  const errorMessage = mountError ?? runtimeError?.message ?? null;

  return (
    <div className="pf-game-host" aria-label={`${def.meta.title} game`}>
      <div ref={containerRef} className="pf-game-host__stage" />
      <div ref={overlayRef} className="pf-game-host__overlay" />

      {showLoading && !showError && (
        <LoadingScreen progress={progress} title={def.meta.title} tips={loadingTips} />
      )}

      {showError && errorMessage !== null && (
        <ErrorScreen
          message={errorMessage}
          onRetry={() => setAttempt((value) => value + 1)}
          onExit={onExit}
        />
      )}

      {showCountdown && <Countdown state={countdownState} />}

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
