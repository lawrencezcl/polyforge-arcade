// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInput } from '@polyforge/engine-input';
import type { InputBindings } from '@polyforge/game-sdk';

const jumpBindings: InputBindings = { jump: { keys: ['Space'] } };

const keyEvent = (type: string, init: KeyboardEventInit = {}): KeyboardEvent =>
  new KeyboardEvent(type, { cancelable: true, bubbles: true, ...init });

const pressKey = (code: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = keyEvent('keydown', { ...init, code });
  window.dispatchEvent(event);
  return event;
};

const releaseKey = (code: string): void => {
  window.dispatchEvent(keyEvent('keyup', { code }));
};

const pointerEvent = (type: string, init: PointerEventInit = {}): PointerEvent =>
  new PointerEvent(type, { bubbles: true, cancelable: true, ...init });

/** A minimal standard-layout Gamepad stand-in. */
const makePad = (
  options: { index?: number; axes?: number[]; buttons?: Array<{ pressed: boolean; value: number }> } = {}
) => ({
  index: options.index ?? 0,
  id: 'test-pad',
  connected: true,
  mapping: 'standard',
  timestamp: 0,
  axes: options.axes ?? [0, 0, 0, 0],
  buttons: options.buttons ?? [],
});

const stubGamepads = (pads: unknown[]): void => {
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
};

describe('createInput', () => {
  let element: HTMLElement;

  beforeEach(() => {
    element = document.createElement('div');
    Object.defineProperty(element, 'getBoundingClientRect', {
      configurable: true,
      value: () =>
        ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0 }) as DOMRect,
    });
    document.body.appendChild(element);
  });

  afterEach(() => {
    delete (navigator as { getGamepads?: unknown }).getGamepads;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  // --- keyboard ---------------------------------------------------------------

  it('reports isDown while a bound key is held', () => {
    const input = createInput({ element, bindings: jumpBindings });
    expect(input.isDown('jump')).toBe(false);
    pressKey('Space');
    expect(input.isDown('jump')).toBe(true);
    releaseKey('Space');
    expect(input.isDown('jump')).toBe(false);
    input.dispose();
  });

  it('reports pressed only during the step that follows the press', () => {
    const input = createInput({ element, bindings: jumpBindings });
    pressKey('Space');
    input.beginStep();
    expect(input.pressed('jump')).toBe(true);
    // Every call within the same step reports the press.
    expect(input.pressed('jump')).toBe(true);
    input.endStep();
    input.beginStep();
    expect(input.pressed('jump')).toBe(false);
    input.endStep();
    input.dispose();
  });

  it('buffers an unreported press for bufferSeconds, then forgets it', () => {
    const input = createInput({ element, bindings: jumpBindings });
    pressKey('Space');
    // A step runs without anyone asking about the press.
    input.beginStep();
    input.endStep();
    input.beginStep();
    // 0.1 s at 60 Hz = 6 steps; we are 2 steps after the press.
    expect(input.pressed('jump', 0.1)).toBe(true);
    input.endStep();
    input.beginStep();
    // A buffered press is reported once, never revived.
    expect(input.pressed('jump', 0.1)).toBe(false);
    input.endStep();
    input.dispose();
  });

  it('lets an expired buffer press go', () => {
    const input = createInput({ element, bindings: jumpBindings });
    pressKey('Space');
    for (let i = 0; i < 8; i++) {
      input.beginStep();
      input.endStep();
    }
    input.beginStep();
    expect(input.pressed('jump', 0.1)).toBe(false);
    input.endStep();
    input.dispose();
  });

  it('does not revive a press that was already reported', () => {
    const input = createInput({ element, bindings: jumpBindings });
    pressKey('Space');
    input.beginStep();
    expect(input.pressed('jump')).toBe(true);
    input.endStep();
    input.beginStep();
    expect(input.pressed('jump', 1)).toBe(false);
    input.endStep();
    input.dispose();
  });

  it('ignores key repeat', () => {
    const input = createInput({ element, bindings: jumpBindings });
    pressKey('Space');
    input.beginStep();
    expect(input.pressed('jump')).toBe(true); // reported, so buffering cannot revive it
    input.endStep();
    // OS key repeat fires keydown again; it must not count as a new press.
    window.dispatchEvent(keyEvent('keydown', { code: 'Space', repeat: true }));
    input.beginStep();
    expect(input.pressed('jump', 0.5)).toBe(false);
    input.endStep();
    input.dispose();
  });

  it('ignores keys typed into editable targets', () => {
    const input = createInput({ element, bindings: jumpBindings });
    for (const tag of ['input', 'textarea', 'select']) {
      const field = document.createElement(tag);
      document.body.appendChild(field);
      field.dispatchEvent(keyEvent('keydown', { code: 'Space' }));
      expect(input.isDown('jump'), tag).toBe(false);
    }
    const editable = document.createElement('div');
    Object.defineProperty(editable, 'isContentEditable', { configurable: true, value: true });
    document.body.appendChild(editable);
    editable.dispatchEvent(keyEvent('keydown', { code: 'Space' }));
    expect(input.isDown('jump')).toBe(false);
    input.dispose();
  });

  it('ignores chords with Ctrl, Meta or Alt and does not preventDefault them', () => {
    const input = createInput({ element, bindings: jumpBindings });
    const ctrl = pressKey('Space', { ctrlKey: true });
    const meta = pressKey('Space', { metaKey: true });
    const alt = pressKey('Space', { altKey: true });
    expect(input.isDown('jump')).toBe(false);
    expect(ctrl.defaultPrevented).toBe(false);
    expect(meta.defaultPrevented).toBe(false);
    expect(alt.defaultPrevented).toBe(false);
    input.dispose();
  });

  it('preventDefaults bound page-scrolling keys only', () => {
    const input = createInput({
      element,
      bindings: { jump: { keys: ['Space'] }, left: { keys: ['ArrowLeft'] } },
    });
    expect(pressKey('Space').defaultPrevented).toBe(true);
    expect(pressKey('ArrowLeft').defaultPrevented).toBe(true);
    // Unbound scroll key stays native.
    expect(pressKey('ArrowDown').defaultPrevented).toBe(false);
    // Bound non-scroll key needs no prevention.
    expect(pressKey('KeyA', {}).defaultPrevented).toBe(false);
    input.dispose();
  });

  it('releases held actions on window blur and on hidden tab', () => {
    const input = createInput({ element, bindings: jumpBindings });
    pressKey('Space');
    window.dispatchEvent(new Event('blur'));
    expect(input.isDown('jump')).toBe(false);
    // A blurred press must not fire later through the buffer.
    input.beginStep();
    expect(input.pressed('jump', 1)).toBe(false);
    input.endStep();

    const hidden = Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    pressKey('Space');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(input.isDown('jump')).toBe(false);
    expect(hidden).toBeDefined();
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    input.dispose();
  });

  // --- axes -----------------------------------------------------------------

  it('sums keyboard, gamepad and virtual axis input and clamps to -1..1', () => {
    const input = createInput({
      element,
      bindings: { steer: { axis: { positive: ['KeyD'], negative: ['KeyA'] } } },
    });
    pressKey('KeyD');
    expect(input.axis('steer')).toBe(1);
    releaseKey('KeyD');
    input.virtual.setAxis('steer', 0.4);
    expect(input.axis('steer')).toBe(0.4);
    pressKey('KeyD');
    expect(input.axis('steer')).toBe(1); // 1 + 0.4 clamped
    releaseKey('KeyD');
    pressKey('KeyA');
    expect(input.axis('steer')).toBe(-0.6); // -1 + 0.4
    releaseKey('KeyA');
    input.virtual.setAxis('steer', 5);
    expect(input.axis('steer')).toBe(1);
    // Unbound actions read as zero.
    expect(input.axis('nothing')).toBe(0);
    input.dispose();
  });

  it('applies a radial deadzone with rescaling to gamepad axes', () => {
    stubGamepads([makePad({ axes: [0.5, 0, 0.1, 0] })]);
    const input = createInput({
      element,
      bindings: {
        moveX: { axis: { gamepadAxis: 'left-x' } },
        lookX: { axis: { gamepadAxis: 'right-x' } },
      },
    });
    input.beginStep();
    // 0.5 raw rescales to (0.5 - 0.15) / 0.85.
    expect(input.axis('moveX')).toBeCloseTo((0.5 - 0.15) / 0.85, 6);
    // Below the deadzone reads as zero.
    expect(input.axis('lookX')).toBe(0);
    input.endStep();
    input.dispose();
  });

  it('keeps full deflection at full scale and honors invert', () => {
    stubGamepads([makePad({ axes: [0, -1, 0, 0] })]);
    const input = createInput({
      element,
      bindings: {
        moveY: { axis: { gamepadAxis: 'left-y' } },
        aimY: { axis: { gamepadAxis: 'left-y', invert: true } },
      },
    });
    input.beginStep();
    expect(input.axis('moveY')).toBe(-1);
    expect(input.axis('aimY')).toBe(1);
    input.endStep();
    input.dispose();
  });

  it('shrinks a diagonal stick magnitude but keeps it pointing the same way', () => {
    stubGamepads([makePad({ axes: [0.35, -0.7, 0, 0] })]);
    const input = createInput({
      element,
      bindings: { moveX: { axis: { gamepadAxis: 'left-x' } }, moveY: { axis: { gamepadAxis: 'left-y' } } },
    });
    input.beginStep();
    const x = input.axis('moveX');
    const y = input.axis('moveY');
    const raw = Math.hypot(0.35, -0.7);
    // The whole vector is rescaled by (mag - deadzone) / (1 - deadzone) ...
    expect(Math.hypot(x, y)).toBeCloseTo((raw - 0.15) / 0.85, 6);
    // ... without changing its direction.
    expect(x / y).toBeCloseTo(0.35 / -0.7, 6);
    input.endStep();
    input.dispose();
  });

  it('turns gamepad button presses into one-step presses', () => {
    stubGamepads([makePad({ buttons: [{ pressed: true, value: 1 }] })]);
    const input = createInput({ element, bindings: { jump: { gamepad: ['a'] } } });
    input.beginStep();
    expect(input.isDown('jump')).toBe(true);
    expect(input.pressed('jump')).toBe(true);
    input.endStep();
    input.beginStep();
    expect(input.isDown('jump')).toBe(true);
    expect(input.pressed('jump')).toBe(false); // edge only
    input.endStep();
    // Release.
    stubGamepads([makePad({ buttons: [{ pressed: false, value: 0 }] })]);
    input.beginStep();
    expect(input.isDown('jump')).toBe(false);
    input.endStep();
    input.dispose();
  });

  it('releases gamepad-held actions when the pad disconnects', () => {
    stubGamepads([makePad({ buttons: [{ pressed: true, value: 1 }] })]);
    const input = createInput({ element, bindings: { jump: { gamepad: ['a'] } } });
    input.beginStep();
    expect(input.isDown('jump')).toBe(true);
    input.endStep();
    stubGamepads([]);
    input.beginStep();
    expect(input.isDown('jump')).toBe(false);
    input.endStep();
    expect(input.hasGamepad()).toBe(false);
    input.dispose();
  });

  it('counts analog triggers past half travel as pressed', () => {
    const buttons = Array.from({ length: 8 }, () => ({ pressed: false, value: 0 }));
    buttons[7] = { pressed: false, value: 0.7 };
    stubGamepads([makePad({ buttons })]);
    const input = createInput({ element, bindings: { shoot: { gamepad: ['rt'] } } });
    input.beginStep();
    expect(input.isDown('shoot')).toBe(true);
    input.endStep();
    input.dispose();
  });

  // --- virtual input ----------------------------------------------------------

  it('drives actions and axes from virtual input', () => {
    const input = createInput({ element, bindings: jumpBindings });
    input.virtual.set('jump', true);
    expect(input.isDown('jump')).toBe(true);
    input.beginStep();
    expect(input.pressed('jump')).toBe(true);
    input.endStep();
    input.virtual.set('jump', false);
    expect(input.isDown('jump')).toBe(false);
    input.dispose();
  });

  // --- pointer ----------------------------------------------------------------

  it('tracks pointer position in CSS pixels and NDC', () => {
    const input = createInput({ element });
    element.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, clientX: 600, clientY: 150 }));
    const pointer = input.pointer();
    expect(pointer.px).toBe(600);
    expect(pointer.py).toBe(150);
    expect(pointer.x).toBeCloseTo(0.5, 6);
    expect(pointer.y).toBeCloseTo(0.5, 6);
    expect(pointer.down).toBe(true);
    input.dispose();
  });

  it('accumulates movement since the previous step and clears it at endStep', () => {
    const input = createInput({ element });
    element.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, clientX: 400, clientY: 300 }));
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, clientX: 450, clientY: 320 }));
    window.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, clientX: 460, clientY: 310 }));
    const pointer = input.pointer();
    expect(pointer.dx).toBe(60);
    expect(pointer.dy).toBe(10);
    expect(pointer.dragging).toBe(true);
    input.endStep();
    expect(pointer.dx).toBe(0);
    expect(pointer.dy).toBe(0);
    input.dispose();
  });

  it('flags justDown and justUp for exactly one step', () => {
    const input = createInput({ element });
    element.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1 }));
    expect(input.pointer().justDown).toBe(true);
    expect(input.pointer().justUp).toBe(false);
    input.endStep();
    expect(input.pointer().justDown).toBe(false);
    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 1 }));
    expect(input.pointer().justUp).toBe(true);
    expect(input.pointer().down).toBe(false);
    input.endStep();
    expect(input.pointer().justUp).toBe(false);
    input.dispose();
  });

  it('keeps down true while any pointer is still held', () => {
    const input = createInput({ element });
    element.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch' }));
    element.dispatchEvent(pointerEvent('pointerdown', { pointerId: 2, pointerType: 'touch' }));
    expect(input.pointer().down).toBe(true);
    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 1 }));
    expect(input.pointer().down).toBe(true);
    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 2 }));
    expect(input.pointer().down).toBe(false);
    input.dispose();
  });

  it('maps mouse buttons to actions and blocks contextmenu for a bound right button', () => {
    const input = createInput({ element, bindings: { fire: { mouse: [0] }, aim: { mouse: [2] } } });
    element.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0 }));
    expect(input.isDown('fire')).toBe(true);
    expect(input.isDown('aim')).toBe(false);
    element.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 2 }));
    expect(input.isDown('aim')).toBe(true);
    const menu = new MouseEvent('contextmenu', { cancelable: true, bubbles: true });
    element.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 1, pointerType: 'mouse', button: 2 }));
    expect(input.isDown('aim')).toBe(false);
    expect(input.isDown('fire')).toBe(true);
    window.dispatchEvent(pointerEvent('pointerup', { pointerId: 1, pointerType: 'mouse', button: 0 }));
    expect(input.isDown('fire')).toBe(false);
    input.dispose();
  });

  it('leaves contextmenu alone when no right-button binding exists', () => {
    const input = createInput({ element, bindings: { fire: { mouse: [0] } } });
    const menu = new MouseEvent('contextmenu', { cancelable: true, bubbles: true });
    element.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(false);
    input.dispose();
  });

  it('releases mouse-held actions on pointercancel', () => {
    const input = createInput({ element, bindings: { fire: { mouse: [0] } } });
    element.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0 }));
    window.dispatchEvent(pointerEvent('pointercancel', { pointerId: 1 }));
    expect(input.isDown('fire')).toBe(false);
    input.dispose();
  });

  it('reports touch devices via coarse pointer or recent touch input', () => {
    const input = createInput({ element });
    expect(input.isTouch()).toBe(false);
    element.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch' }));
    expect(input.isTouch()).toBe(true);
    input.dispose();
  });

  // --- pointer lock -----------------------------------------------------------

  it('resolves requestPointerLock on pointerlockchange and reports locked', async () => {
    const input = createInput({ element });
    Object.defineProperty(element, 'requestPointerLock', {
      configurable: true,
      value: vi.fn(() => {
        Object.defineProperty(document, 'pointerLockElement', {
          configurable: true,
          value: element,
        });
        document.dispatchEvent(new Event('pointerlockchange'));
      }),
    });
    await input.requestPointerLock();
    expect(input.pointer().locked).toBe(true);
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, value: null });
    document.dispatchEvent(new Event('pointerlockchange'));
    expect(input.pointer().locked).toBe(false);
    input.dispose();
  });

  it('rejects requestPointerLock on pointerlockerror', async () => {
    const input = createInput({ element });
    Object.defineProperty(element, 'requestPointerLock', {
      configurable: true,
      value: vi.fn(() => {
        document.dispatchEvent(new Event('pointerlockerror'));
      }),
    });
    await expect(input.requestPointerLock()).rejects.toThrow('Pointer lock request failed');
    input.dispose();
  });

  it('rejects requestPointerLock after a timeout', async () => {
    vi.useFakeTimers();
    const input = createInput({ element });
    Object.defineProperty(element, 'requestPointerLock', { configurable: true, value: vi.fn() });
    const pending = input.requestPointerLock();
    const assertion = expect(pending).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(2100);
    await assertion;
    input.dispose();
  });

  // --- bindings / lifecycle ---------------------------------------------------

  it('replaces bindings at runtime', () => {
    const input = createInput({ element, bindings: { jump: { keys: ['KeyJ'] } } });
    pressKey('KeyJ');
    expect(input.isDown('jump')).toBe(true);
    releaseKey('KeyJ');
    input.setBindings({ kick: { keys: ['KeyK'] } });
    expect(input.bindings.kick).toBeDefined();
    pressKey('KeyJ');
    expect(input.isDown('jump')).toBe(false);
    expect(input.isDown('kick')).toBe(false);
    pressKey('KeyK');
    expect(input.isDown('kick')).toBe(true);
    input.dispose();
  });

  it('stops listening after dispose', () => {
    const input = createInput({ element, bindings: jumpBindings });
    input.dispose();
    pressKey('Space');
    expect(input.isDown('jump')).toBe(false);
    expect(() => input.dispose()).not.toThrow();
  });
});
