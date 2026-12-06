import { useId } from 'react';
import type { ToggleProps } from './types';
import './Toggle.css';

/**
 * Switch control. The native label/input pair keeps semantics and keyboard
 * behaviour correct (Space toggles); the whole row is the hit area.
 */
export function Toggle({ checked, onChange, label, description, disabled }: ToggleProps) {
  const id = useId();
  return (
    <label className={`pf-toggle${disabled ? ' pf-toggle--disabled' : ''}`} htmlFor={id}>
      <input
        id={id}
        className="pf-toggle__input"
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="pf-toggle__text">
        <span className="pf-toggle__label">{label}</span>
        {description && <span className="pf-toggle__description">{description}</span>}
      </span>
      <span className={`pf-toggle__track${checked ? ' pf-toggle__track--on' : ''}`} aria-hidden="true">
        <span className="pf-toggle__knob" />
      </span>
    </label>
  );
}
