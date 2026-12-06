import { useEffect, useRef } from 'react';
import type { FpsMeterProps } from './types';
import './game.css';

/**
 * Frames-per-second chip. It samples rAF and writes the text node directly,
 * so a running game never re-renders the React tree because of it.
 */
export function FpsMeter({ className }: FpsMeterProps) {
  const valueRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (typeof window.requestAnimationFrame !== 'function') return undefined;
    let raf = 0;
    let frames = 0;
    let windowStart = performance.now();
    const tick = (now: number): void => {
      frames += 1;
      const elapsed = now - windowStart;
      if (elapsed >= 500) {
        const node = valueRef.current;
        if (node) node.textContent = String(Math.round((frames * 1000) / elapsed));
        frames = 0;
        windowStart = now;
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  return (
    <div className={`pf-fps${className ? ` ${className}` : ''}`} aria-hidden="true">
      <span ref={valueRef} className="pf-fps__value pf-num">
        –
      </span>
      <span>fps</span>
    </div>
  );
}
