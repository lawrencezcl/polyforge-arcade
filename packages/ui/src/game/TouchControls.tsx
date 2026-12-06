import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Zap } from 'lucide-react';
import type { TouchControl } from '@polyforge/game-sdk';
import type { TouchButtonDesc, TouchControlsProps, TouchStickDesc } from './types';
import './game.css';

/**
 * Maps `def.input` entries that carry a `touch` description onto screen
 * controls: labeled buttons on either side and analog sticks. Each control
 * captures its own pointer so multi-touch works independently; presses feed
 * `input.virtual.set`, sticks feed `input.virtual.setAxis` (stick up is
 * +1). Renders nothing when no binding declares a touch control.
 */

const ICONS: Record<string, typeof Zap> = {
  up: ArrowUp,
  down: ArrowDown,
  left: ArrowLeft,
  right: ArrowRight,
  jump: ArrowUp,
  action: Zap,
  boost: Zap,
  fire: Zap,
};

function vibrate(): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(10);
}

interface ButtonControlProps extends TouchButtonDesc {
  virtual: TouchControlsProps['virtual'];
}

function TouchButtonControl({ action, label, side, icon, virtual }: ButtonControlProps) {
  const [pressed, setPressed] = useState(false);
  const Icon = icon ? ICONS[icon.toLowerCase()] : undefined;
  return (
    <button
      type="button"
      aria-label={label}
      className={`pf-touch-btn${pressed ? ' pf-touch-btn--pressed' : ''}`}
      onPointerDown={(event: ReactPointerEvent<HTMLButtonElement>) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setPressed(true);
        virtual.set(action, true);
        vibrate();
      }}
      onPointerUp={(event: ReactPointerEvent<HTMLButtonElement>) => {
        event.preventDefault();
        setPressed(false);
        virtual.set(action, false);
      }}
      onPointerCancel={() => {
        setPressed(false);
        virtual.set(action, false);
      }}
      onContextMenu={(event) => event.preventDefault()}
      data-side={side}
    >
      {Icon ? <Icon aria-hidden="true" /> : <span className="pf-touch-btn__label">{label}</span>}
    </button>
  );
}

function TouchStickControl({
  xAction,
  yAction,
  virtual,
}: TouchStickDesc & { virtual: TouchControlsProps['virtual'] }) {
  const zoneRef = useRef<HTMLDivElement>(null);
  const activePointer = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const move = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const zone = zoneRef.current;
    if (!zone) return;
    const rect = zone.getBoundingClientRect();
    const radius = rect.width / 2;
    let dx = (event.clientX - (rect.left + radius)) / radius;
    let dy = (event.clientY - (rect.top + radius)) / radius;
    const length = Math.hypot(dx, dy);
    if (length > 1) {
      dx /= length;
      dy /= length;
    }
    setKnob({ x: dx, y: dy });
    virtual.setAxis(xAction, dx);
    // Screen y is down; the axis convention is up = +1, like a gamepad stick read as "amount forward".
    virtual.setAxis(yAction, -dy || 0);
  };

  const release = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (activePointer.current !== event.pointerId) return;
    activePointer.current = null;
    setKnob({ x: 0, y: 0 });
    virtual.setAxis(xAction, 0);
    virtual.setAxis(yAction, 0);
  };

  return (
    <div
      ref={zoneRef}
      className="pf-touch-stick"
      role="application"
      aria-label={`Analog stick (${xAction} / ${yAction})`}
      onPointerDown={(event: ReactPointerEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        activePointer.current = event.pointerId;
        move(event);
        vibrate();
      }}
      onPointerMove={(event: ReactPointerEvent<HTMLDivElement>) => {
        if (activePointer.current === event.pointerId) move(event);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <div
        className="pf-touch-stick__knob"
        style={{
          transform: `translate(calc(${knob.x} * var(--pf-touch-travel)), calc(${knob.y} * var(--pf-touch-travel)))`,
        }}
      />
    </div>
  );
}

export function TouchControls({ bindings, virtual }: TouchControlsProps) {
  const buttons: TouchButtonDesc[] = [];
  const sticks: (TouchStickDesc & { key: string })[] = [];
  for (const [action, binding] of Object.entries(bindings)) {
    const touch: TouchControl | undefined = binding?.touch;
    if (!touch) continue;
    if (touch.kind === 'button') buttons.push({ action, ...touch });
    else
      sticks.push({
        xAction: touch.xAction,
        yAction: touch.yAction,
        key: `${touch.xAction}-${touch.yAction}`,
      });
  }
  if (buttons.length === 0 && sticks.length === 0) return null;

  const left = buttons.filter((button) => button.side === 'left');
  const right = buttons.filter((button) => button.side === 'right');

  return (
    <div className="pf-touch" aria-hidden={false}>
      <div className="pf-touch__side pf-touch__side--left">
        {sticks.map((stick) => (
          <TouchStickControl
            key={stick.key}
            xAction={stick.xAction}
            yAction={stick.yAction}
            virtual={virtual}
          />
        ))}
        {left.map((button) => (
          <TouchButtonControl key={button.action} {...button} virtual={virtual} />
        ))}
      </div>
      <div className="pf-touch__side pf-touch__side--right">
        {right.map((button) => (
          <TouchButtonControl key={button.action} {...button} virtual={virtual} />
        ))}
      </div>
    </div>
  );
}
