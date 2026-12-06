/**
 * Polyforge Kit — input engine.
 *
 * Turns keyboard, mouse, touch (Pointer Events), gamepad and virtual (on-screen
 * UI) input into semantic actions. The semantics of `pressed` / `endStep` /
 * buffering intentionally mirror `createMockInput` in `@polyforge/game-sdk/testing`
 * so tests and the runtime are interchangeable.
 *
 * Frame contract (see docs/CONTRACT.md §3.2):
 *
 *   input.beginStep();   // advances the buffer clock, polls gamepads
 *   game.step(dt);       // reads isDown / pressed / axis / pointer
 *   input.endStep();     // clears edge flags (pressed, justDown, dx/dy)
 */
import type { InputBindings, InputService, PointerState } from '@polyforge/game-sdk';

/** Fixed-step rate the input buffer window is measured against. */
const STEPS_PER_SECOND = 60;
/** Bound keys that would otherwise scroll the page get preventDefault. */
const SCROLL_KEYS: ReadonlySet<string> = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageUp',
  'PageDown',
  'Home',
  'End',
]);
/** Where typing should never be stolen by game bindings. */
const EDITABLE_TAGS: ReadonlySet<string> = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
/** Standard-gamepad button layout, see SDK `InputBinding.gamepad`. */
const GAMEPAD_BUTTON_INDEX: Readonly<Record<string, number>> = {
  a: 0,
  b: 1,
  x: 2,
  y: 3,
  lb: 4,
  rb: 5,
  lt: 6,
  rt: 7,
  back: 8,
  start: 9,
  ls: 10,
  rs: 11,
  'dpad-up': 12,
  'dpad-down': 13,
  'dpad-left': 14,
  'dpad-right': 15,
};
const GAMEPAD_AXIS_INDEX: Readonly<Record<string, number>> = {
  'left-x': 0,
  'left-y': 1,
  'right-x': 2,
  'right-y': 3,
};
/** Radial deadzone; below this stick magnitude reads as zero. */
const GAMEPAD_DEADZONE = 0.15;
/** A locked pointer that never locks within this window rejects the request. */
const POINTER_LOCK_TIMEOUT_MS = 2000;
/** Movement beyond this many CSS px marks the pointer as dragging. */
const DRAG_THRESHOLD_PX = 3;

interface PointerRecord {
  px: number;
  py: number;
  down: boolean;
  /** Total movement while this pointer has been down, in CSS px. */
  dragDistance: number;
}

type GamepadButtons = ReadonlyMap<string, boolean>;
type GamepadAxes = readonly [number, number, number, number];

export function createInput(options: { element: HTMLElement; bindings?: InputBindings }): InputService {
  const element = options.element;
  let currentBindings: InputBindings = options.bindings ?? {};

  // --- action bookkeeping (mirrors createMockInput in the SDK test doubles) ---
  const heldCounts = new Map<string, number>();
  const pressedAtStep = new Map<string, number>();
  const fresh = new Set<string>();
  const consumed = new Set<string>();
  const virtualAxes = new Map<string, number>();
  let step = 0;

  // --- binding indexes, rebuilt on every setBindings ---
  const keyActions = new Map<string, string[]>();
  const mouseActions = new Map<number, string[]>();
  const padActions = new Map<string, string[]>();
  const axisPositiveKeys = new Map<string, string[]>();
  const axisNegativeKeys = new Map<string, string[]>();
  const axisPad = new Map<string, { axis: number; invert: boolean }>();
  let rightButtonBound = false;

  // --- keyboard ---
  const heldCodes = new Set<string>();

  // --- pointer ---
  const pointerState: PointerState = {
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
  const pointers = new Map<number, PointerRecord>();
  /** pointerId -> mouse button -> actions pressed by that button (for symmetric release). */
  const pointerPressed = new Map<number, Map<number, string[]>>();
  let displayPointerId: number | null = null;
  let rectWidth = 0;
  let rectHeight = 0;
  let touchSeen = false;
  const coarsePointer = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  // --- gamepad ---
  const prevPadButtons = new Map<number, GamepadButtons>();
  const padAxes = new Map<number, GamepadAxes>();
  let activePadIndex: number | null = null;

  const listeners: Array<{ target: EventTarget; type: string; fn: EventListener }> = [];
  let disposed = false;

  // --- helpers ---------------------------------------------------------------

  const clampAxis = (value: number): number => Math.min(1, Math.max(-1, value));

  const pressAction = (action: string): void => {
    heldCounts.set(action, (heldCounts.get(action) ?? 0) + 1);
    pressedAtStep.set(action, step);
    fresh.add(action);
    consumed.delete(action);
  };

  const releaseAction = (action: string): void => {
    heldCounts.set(action, Math.max(0, (heldCounts.get(action) ?? 0) - 1));
  };

  /** Window blur / hidden tab: let go of everything so no key sticks. */
  const releaseAll = (): void => {
    heldCodes.clear();
    heldCounts.clear();
    fresh.clear();
    pressedAtStep.clear();
    consumed.clear();
    pointerPressed.clear();
    // Gamepad edge state is kept on purpose: a physically held trigger must not
    // re-fire as a fresh press when the player tabs back.
  };

  const rebuildIndex = (): void => {
    keyActions.clear();
    mouseActions.clear();
    padActions.clear();
    axisPositiveKeys.clear();
    axisNegativeKeys.clear();
    axisPad.clear();
    rightButtonBound = false;

    const push = (map: Map<string, string[]>, key: string, action: string): void => {
      const list = map.get(key);
      if (list) list.push(action);
      else map.set(key, [action]);
    };

    for (const [action, binding] of Object.entries(currentBindings)) {
      for (const code of binding.keys ?? []) push(keyActions, code, action);
      if (binding.mouse) {
        for (const button of binding.mouse) {
          const list = mouseActions.get(button);
          if (list) list.push(action);
          else mouseActions.set(button, [action]);
          if (button === 2) rightButtonBound = true;
        }
      }
      for (const name of binding.gamepad ?? []) push(padActions, name, action);
      const axis = binding.axis;
      if (axis) {
        for (const code of axis.positive ?? []) {
          push(keyActions, code, action);
          push(axisPositiveKeys, code, action);
        }
        for (const code of axis.negative ?? []) {
          push(keyActions, code, action);
          push(axisNegativeKeys, code, action);
        }
        if (axis.gamepadAxis !== undefined) {
          const index = GAMEPAD_AXIS_INDEX[axis.gamepadAxis];
          if (index !== undefined) axisPad.set(action, { axis: index, invert: axis.invert === true });
        }
      }
    }
  };
  rebuildIndex();

  const isEditableTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    if (EDITABLE_TAGS.has(target.tagName)) return true;
    return (target as HTMLElement).isContentEditable === true;
  };

  const isLocked = (): boolean => typeof document !== 'undefined' && document.pointerLockElement === element;

  const syncPointerState = (): void => {
    const record = displayPointerId !== null ? pointers.get(displayPointerId) : undefined;
    if (record) {
      pointerState.px = record.px;
      pointerState.py = record.py;
    }
    const width = rectWidth > 0 ? rectWidth : 1;
    const height = rectHeight > 0 ? rectHeight : 1;
    pointerState.x = (pointerState.px / width) * 2 - 1;
    pointerState.y = -(pointerState.py / height) * 2 + 1;
    let anyDown = false;
    for (const other of pointers.values()) anyDown = anyDown || other.down;
    pointerState.down = anyDown;
    pointerState.dragging = record !== undefined && record.down && record.dragDistance > DRAG_THRESHOLD_PX;
    pointerState.locked = isLocked();
  };

  // --- keyboard --------------------------------------------------------------

  const onKeyDown = (event: Event): void => {
    if (disposed) return;
    const e = event as KeyboardEvent;
    if (e.repeat) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableTarget(e.target)) return;
    const actions = keyActions.get(e.code);
    if (!actions) return;
    // Only bound, page-scrolling keys are swallowed; everything else stays native.
    if (SCROLL_KEYS.has(e.code)) e.preventDefault();
    if (heldCodes.has(e.code)) return;
    heldCodes.add(e.code);
    for (const action of actions) pressAction(action);
  };

  const onKeyUp = (event: Event): void => {
    if (disposed) return;
    const e = event as KeyboardEvent;
    const actions = keyActions.get(e.code);
    if (!actions) return;
    heldCodes.delete(e.code);
    for (const action of actions) releaseAction(action);
  };

  // --- pointer ---------------------------------------------------------------

  const notePointerType = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') touchSeen = true;
  };

  const trackElementRect = (e: PointerEvent): { px: number; py: number } => {
    const rect = element.getBoundingClientRect();
    rectWidth = rect.width;
    rectHeight = rect.height;
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
  };

  const onPointerDown = (event: Event): void => {
    if (disposed) return;
    const e = event as PointerEvent;
    notePointerType(e);
    const pos = trackElementRect(e);
    // Drop stale records of pointers that ended earlier; keeps the map small.
    for (const [id, record] of pointers) if (!record.down) pointers.delete(id);
    pointers.set(e.pointerId, { px: pos.px, py: pos.py, down: true, dragDistance: 0 });
    displayPointerId = e.pointerId;
    pointerState.justDown = true;
    if (e.pointerType === 'mouse') {
      const actions = mouseActions.get(e.button);
      if (actions && actions.length > 0) {
        let byButton = pointerPressed.get(e.pointerId);
        if (!byButton) {
          byButton = new Map<number, string[]>();
          pointerPressed.set(e.pointerId, byButton);
        }
        byButton.set(e.button, [...actions]);
        for (const action of actions) pressAction(action);
      }
    }
    syncPointerState();
  };

  const onPointerMove = (event: Event): void => {
    if (disposed) return;
    const e = event as PointerEvent;
    notePointerType(e);
    const pos = trackElementRect(e);
    let record = pointers.get(e.pointerId);
    if (!record) {
      record = { px: pos.px, py: pos.py, down: false, dragDistance: 0 };
      pointers.set(e.pointerId, record);
    }
    if (isLocked()) {
      // While locked, clientX/Y freeze; movementX/Y is the only real delta.
      pointerState.dx += e.movementX || 0;
      pointerState.dy += e.movementY || 0;
    } else {
      const dx = pos.px - record.px;
      const dy = pos.py - record.py;
      pointerState.dx += dx;
      pointerState.dy += dy;
      record.dragDistance += Math.hypot(dx, dy);
    }
    record.px = pos.px;
    record.py = pos.py;
    const display = displayPointerId !== null ? pointers.get(displayPointerId) : undefined;
    if (display === undefined || !display.down) displayPointerId = e.pointerId;
    syncPointerState();
  };

  const endPointer = (event: Event, cancelled: boolean): void => {
    if (disposed) return;
    const e = event as PointerEvent;
    const record = pointers.get(e.pointerId);
    if (record) record.down = false;
    pointerState.justUp = true;
    const byButton = pointerPressed.get(e.pointerId);
    if (byButton) {
      const release = (actions: string[] | undefined): void => {
        if (actions) for (const action of actions) releaseAction(action);
      };
      if (cancelled) {
        for (const actions of byButton.values()) release(actions);
        pointerPressed.delete(e.pointerId);
      } else {
        release(byButton.get(e.button));
        byButton.delete(e.button);
        if (byButton.size === 0) pointerPressed.delete(e.pointerId);
      }
    }
    syncPointerState();
  };

  const onPointerUp = (event: Event): void => endPointer(event, false);
  const onPointerCancel = (event: Event): void => endPointer(event, true);

  const onContextMenu = (event: Event): void => {
    if (disposed) return;
    if (rightButtonBound) event.preventDefault();
  };

  // --- focus / visibility ----------------------------------------------------

  const onBlur = (): void => {
    if (!disposed) releaseAll();
  };

  const onVisibilityChange = (): void => {
    if (!disposed && typeof document !== 'undefined' && document.hidden) releaseAll();
  };

  // --- pointer lock ----------------------------------------------------------

  const onPointerLockChange = (): void => {
    if (!disposed) syncPointerState();
  };

  const exitPointerLock = (): void => {
    if (typeof document !== 'undefined' && typeof document.exitPointerLock === 'function') {
      document.exitPointerLock();
    }
  };

  const requestPointerLock = (): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      const target = element as HTMLElement & { requestPointerLock?: () => unknown };
      if (disposed || typeof target.requestPointerLock !== 'function') {
        reject(new Error('Pointer lock is not supported in this environment'));
        return;
      }
      let settled = false;
      const finish = (error?: Error): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        document.removeEventListener('pointerlockchange', onChange);
        document.removeEventListener('pointerlockerror', onError);
        if (error) reject(error);
        else resolve();
      };
      const onChange = (): void => {
        if (document.pointerLockElement === element) finish();
      };
      const onError = (): void => finish(new Error('Pointer lock request failed'));
      const timer = setTimeout(
        () => finish(new Error('Pointer lock request timed out')),
        POINTER_LOCK_TIMEOUT_MS
      );
      document.addEventListener('pointerlockchange', onChange);
      document.addEventListener('pointerlockerror', onError);
      try {
        // Chrome returns a Promise of its own; swallow its rejection because the
        // pointerlockerror path above is the single source of the result.
        const result = target.requestPointerLock();
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch(() => undefined);
        }
      } catch {
        finish(new Error('Pointer lock request failed'));
      }
    });

  // --- gamepad ---------------------------------------------------------------

  const getGamepads = (): Array<Gamepad | null> => {
    const nav = navigator as Navigator & { getGamepads?: () => Array<Gamepad | null> };
    if (typeof nav.getGamepads !== 'function') return [];
    try {
      return Array.from(nav.getGamepads());
    } catch {
      return [];
    }
  };

  const applyDeadzone = (x: number, y: number): { x: number; y: number } => {
    const magnitude = Math.hypot(x, y);
    if (magnitude <= GAMEPAD_DEADZONE) return { x: 0, y: 0 };
    const scale = (magnitude - GAMEPAD_DEADZONE) / (1 - GAMEPAD_DEADZONE) / magnitude;
    return { x: x * scale, y: y * scale };
  };

  const pollGamepads = (): void => {
    const pads = getGamepads();
    const seen = new Set<number>();
    for (const pad of pads) {
      if (!pad) continue;
      seen.add(pad.index);

      const previous = prevPadButtons.get(pad.index) ?? new Map<string, boolean>();
      const updated = new Map<string, boolean>();
      for (const [name, index] of Object.entries(GAMEPAD_BUTTON_INDEX)) {
        const button = pad.buttons[index];
        const down = button !== undefined && (button.pressed || button.value > 0.5);
        updated.set(name, down);
        if (down === (previous.get(name) ?? false)) continue;
        const actions = padActions.get(name);
        if (!actions) continue;
        for (const action of actions) {
          if (down) pressAction(action);
          else releaseAction(action);
        }
      }
      prevPadButtons.set(pad.index, updated);

      const raw = (i: number): number => pad.axes[i] ?? 0;
      const left = applyDeadzone(raw(0), raw(1));
      const right = applyDeadzone(raw(2), raw(3));
      padAxes.set(pad.index, [left.x, left.y, right.x, right.y]);
    }
    for (const index of [...prevPadButtons.keys()]) {
      if (seen.has(index)) continue;
      // Pad unplugged: let go of whatever it was holding.
      const previous = prevPadButtons.get(index);
      if (previous) {
        for (const [name, down] of previous) {
          if (!down) continue;
          const actions = padActions.get(name);
          if (actions) for (const action of actions) releaseAction(action);
        }
      }
      prevPadButtons.delete(index);
      padAxes.delete(index);
    }
    activePadIndex = null;
    for (const index of [...padAxes.keys()].sort((a, b) => a - b)) {
      activePadIndex = index;
      break;
    }
  };

  const padAxisValue = (index: number): number => {
    const axes = activePadIndex !== null ? padAxes.get(activePadIndex) : undefined;
    return axes ? (axes[index] ?? 0) : 0;
  };

  // --- loop hooks ------------------------------------------------------------

  const beginStep = (): void => {
    if (disposed) return;
    step += 1;
    // Polled once per fixed step, not per rendered frame.
    pollGamepads();
  };

  const endStep = (): void => {
    fresh.clear();
    pointerState.justDown = false;
    pointerState.justUp = false;
    pointerState.dx = 0;
    pointerState.dy = 0;
  };

  // --- ActionMap -------------------------------------------------------------

  const isDown = (action: string): boolean => (heldCounts.get(action) ?? 0) > 0;

  const pressed = (action: string, bufferSeconds = 0): boolean => {
    // Identical rules to createMockInput: reported on every call within the
    // step the press happened in, then optionally once more within the buffer
    // window if it went unreported; a reported press never revives.
    if (fresh.has(action)) {
      consumed.add(action);
      return true;
    }
    const at = pressedAtStep.get(action);
    if (at === undefined || consumed.has(action)) return false;
    if (step - at > Math.round(bufferSeconds * STEPS_PER_SECOND)) return false;
    consumed.add(action);
    return true;
  };

  const axis = (action: string): number => {
    let value = 0;
    const binding = currentBindings[action];
    const axisBinding = binding?.axis;
    if (axisBinding) {
      for (const code of axisBinding.positive ?? []) if (heldCodes.has(code)) value += 1;
      for (const code of axisBinding.negative ?? []) if (heldCodes.has(code)) value -= 1;
      if (axisBinding.gamepadAxis !== undefined) {
        const index = GAMEPAD_AXIS_INDEX[axisBinding.gamepadAxis];
        if (index !== undefined) {
          const raw = padAxisValue(index);
          value += axisBinding.invert ? -raw : raw;
        }
      }
    }
    value += virtualAxes.get(action) ?? 0;
    return clampAxis(value);
  };

  const hasGamepad = (): boolean => getGamepads().some((pad) => pad !== null);

  // --- wiring ----------------------------------------------------------------

  const addListener = (target: EventTarget, type: string, fn: EventListener): void => {
    target.addEventListener(type, fn);
    listeners.push({ target, type, fn });
  };

  addListener(window, 'keydown', onKeyDown);
  addListener(window, 'keyup', onKeyUp);
  addListener(element, 'pointerdown', onPointerDown);
  addListener(window, 'pointermove', onPointerMove);
  addListener(window, 'pointerup', onPointerUp);
  addListener(window, 'pointercancel', onPointerCancel);
  addListener(element, 'contextmenu', onContextMenu);
  addListener(window, 'blur', onBlur);
  addListener(document, 'visibilitychange', onVisibilityChange);
  addListener(document, 'pointerlockchange', onPointerLockChange);

  const input: InputService = {
    get bindings() {
      return currentBindings;
    },
    setBindings(next) {
      currentBindings = next;
      rebuildIndex();
    },
    isDown,
    pressed,
    axis,
    pointer: () => pointerState,
    isTouch: () => coarsePointer || touchSeen,
    virtual: {
      set: (action, down) => {
        if (disposed) return;
        if (down) pressAction(action);
        else releaseAction(action);
      },
      setAxis: (action, value) => {
        if (disposed) return;
        virtualAxes.set(action, clampAxis(value));
      },
    },
    requestPointerLock,
    exitPointerLock,
    hasGamepad,
    beginStep,
    endStep,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      releaseAll();
      virtualAxes.clear();
      pointers.clear();
      prevPadButtons.clear();
      padAxes.clear();
      activePadIndex = null;
      for (const { target, type, fn } of listeners) target.removeEventListener(type, fn);
      listeners.length = 0;
    },
  };
  return input;
}
