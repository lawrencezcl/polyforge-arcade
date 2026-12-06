/**
 * The full-screen flash layer of the FxKit. Lives inside the overlay element
 * the runtime hands to `createFxKit`; it never intercepts pointer events and
 * removes itself when disposed. Reduced motion halves the opacity.
 */

interface FlashState {
  remaining: number;
  total: number;
  opacity: number;
}

export interface FlashLayer {
  flash(color: string, opacity: number, seconds: number): void;
  update(dt: number): void;
  dispose(): void;
  readonly isActive: boolean;
}

export const createFlashLayer = (overlay: HTMLElement, reducedMotion: boolean): FlashLayer => {
  let layer: HTMLDivElement | null = null;
  let state: FlashState | null = null;

  const ensureLayer = (): HTMLDivElement | null => {
    if (typeof document === 'undefined') return null;
    if (layer) return layer;
    layer = document.createElement('div');
    layer.style.position = 'absolute';
    layer.style.inset = '0';
    layer.style.pointerEvents = 'none';
    layer.style.opacity = '0';
    overlay.appendChild(layer);
    return layer;
  };

  return {
    flash: (color, opacity, seconds) => {
      const el = ensureLayer();
      if (!el) return;
      const scaled = reducedMotion ? opacity * 0.5 : opacity;
      const duration = Math.max(0.016, seconds);
      el.style.backgroundColor = color;
      el.style.opacity = String(scaled);
      state = { remaining: duration, total: duration, opacity: scaled };
    },
    update: (dt) => {
      if (!state || !layer) return;
      state.remaining -= dt;
      if (state.remaining <= 0) {
        layer.style.opacity = '0';
        state = null;
        return;
      }
      layer.style.opacity = String(state.opacity * (state.remaining / state.total));
    },
    dispose: () => {
      layer?.remove();
      layer = null;
      state = null;
    },
    get isActive() {
      return state !== null;
    },
  };
};
