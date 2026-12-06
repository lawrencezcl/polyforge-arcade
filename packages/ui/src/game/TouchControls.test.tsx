// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import { TouchControls } from './TouchControls';
import type { InputBindings } from '@polyforge/game-sdk';

function createVirtual() {
  const set = vi.fn();
  const setAxis = vi.fn();
  return { set, setAxis };
}

// jsdom has no PointerEvent constructor; shim a minimal one for dispatch.
class PointerEventShim extends MouseEvent {
  pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
  }
}

beforeAll(() => {
  (window as unknown as { PointerEvent: typeof PointerEventShim }).PointerEvent =
    PointerEventShim as unknown as typeof PointerEvent;
  // jsdom has no pointer capture; the controls call it on every press.
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.hasPointerCapture = () => false;
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('TouchControls', () => {
  it('renders nothing when no binding declares a touch control', () => {
    const bindings: InputBindings = { jump: { keys: ['Space'] }, fire: { mouse: [0] } };
    const { container } = render(<TouchControls bindings={bindings} virtual={createVirtual()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders buttons on their configured sides', () => {
    const bindings: InputBindings = {
      boost: { keys: ['Space'], touch: { kind: 'button', label: 'Boost', side: 'right', icon: 'boost' } },
      brake: { keys: ['ArrowDown'], touch: { kind: 'button', label: 'Brake', side: 'left' } },
    };
    render(<TouchControls bindings={bindings} virtual={createVirtual()} />);
    expect(screen.getByRole('button', { name: 'Boost' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Brake' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Boost' }).dataset.side).toBe('right');
    expect(screen.getByRole('button', { name: 'Brake' }).dataset.side).toBe('left');
  });

  it('press and release drive virtual.set', async () => {
    const virtual = createVirtual();
    const bindings: InputBindings = {
      boost: { keys: ['Space'], touch: { kind: 'button', label: 'Boost', side: 'right' } },
    };
    render(<TouchControls bindings={bindings} virtual={virtual} />);
    const button = screen.getByRole('button', { name: 'Boost' });
    button.dispatchEvent(new PointerEventShim('pointerdown', { bubbles: true, pointerId: 3 }));
    expect(virtual.set).toHaveBeenCalledWith('boost', true);
    button.dispatchEvent(new PointerEventShim('pointerup', { bubbles: true, pointerId: 3 }));
    expect(virtual.set).toHaveBeenCalledWith('boost', false);
  });

  it('release via pointercancel also releases the action', () => {
    const virtual = createVirtual();
    const bindings: InputBindings = {
      fire: { touch: { kind: 'button', label: 'Fire', side: 'right' } },
    };
    render(<TouchControls bindings={bindings} virtual={virtual} />);
    const button = screen.getByRole('button', { name: 'Fire' });
    button.dispatchEvent(new PointerEventShim('pointerdown', { bubbles: true, pointerId: 1 }));
    button.dispatchEvent(new PointerEventShim('pointercancel', { bubbles: true, pointerId: 1 }));
    expect(virtual.set).toHaveBeenCalledWith('fire', false);
  });

  it('stick movement reports normalized axes with up = +1', () => {
    const virtual = createVirtual();
    const bindings: InputBindings = {
      steer: { touch: { kind: 'stick', xAction: 'steer-x', yAction: 'steer-y' } },
    };
    render(<TouchControls bindings={bindings} virtual={virtual} />);
    const stick = screen.getByRole('application');
    stick.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      width: 120,
      height: 120,
      top: 0,
      left: 0,
      bottom: 120,
      right: 120,
      toJSON: () => ({}),
    });
    // Dead center.
    stick.dispatchEvent(
      new PointerEventShim('pointerdown', { bubbles: true, pointerId: 1, clientX: 60, clientY: 60 })
    );
    expect(virtual.setAxis).toHaveBeenCalledWith('steer-x', 0);
    expect(virtual.setAxis).toHaveBeenCalledWith('steer-y', 0);
    // Up beyond the clamp: y should be +1 (screen up = positive axis).
    stick.dispatchEvent(
      new PointerEventShim('pointermove', { bubbles: true, pointerId: 1, clientX: 60, clientY: -50 })
    );
    expect(virtual.setAxis).toHaveBeenCalledWith('steer-y', 1);
    // Left: x = -1.
    stick.dispatchEvent(
      new PointerEventShim('pointermove', { bubbles: true, pointerId: 1, clientX: -80, clientY: 60 })
    );
    expect(virtual.setAxis).toHaveBeenCalledWith('steer-x', -1);
    // Release zeroes both axes.
    stick.dispatchEvent(
      new PointerEventShim('pointerup', { bubbles: true, pointerId: 1, clientX: -80, clientY: 60 })
    );
    expect(virtual.setAxis).toHaveBeenLastCalledWith('steer-y', 0);
  });

  it('ignores move events from other pointers', () => {
    const virtual = createVirtual();
    const bindings: InputBindings = {
      steer: { touch: { kind: 'stick', xAction: 'x', yAction: 'y' } },
    };
    render(<TouchControls bindings={bindings} virtual={virtual} />);
    const stick = screen.getByRole('application');
    stick.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      width: 120,
      height: 120,
      top: 0,
      left: 0,
      bottom: 120,
      right: 120,
      toJSON: () => ({}),
    });
    stick.dispatchEvent(
      new PointerEventShim('pointerdown', { bubbles: true, pointerId: 1, clientX: 60, clientY: 60 })
    );
    virtual.setAxis.mockClear();
    // Another finger drifting over the stick must not move the axis.
    stick.dispatchEvent(
      new PointerEventShim('pointermove', { bubbles: true, pointerId: 2, clientX: 0, clientY: 0 })
    );
    expect(virtual.setAxis).not.toHaveBeenCalled();
  });
});
