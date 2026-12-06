import { useId } from 'react';
import type { SliderProps } from './types';
import './Slider.css';

/** Labelled range input with a numeric readout. Used for volume levels. */
export function Slider({
  label,
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.05,
  formatValue,
  disabled,
}: SliderProps) {
  const id = useId();
  const readout = formatValue ? formatValue(value) : String(Math.round(value * 100) / 100);
  return (
    <div className={`pf-slider${disabled ? ' pf-slider--disabled' : ''}`}>
      <div className="pf-slider__head">
        <label className="pf-slider__label" htmlFor={id}>
          {label}
        </label>
        <span className="pf-slider__value pf-num">{readout}</span>
      </div>
      <input
        id={id}
        className="pf-slider__input"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label={label}
      />
    </div>
  );
}
