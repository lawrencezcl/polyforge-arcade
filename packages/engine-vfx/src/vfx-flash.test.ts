// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createFxKit } from '@polyforge/engine-vfx';
import { createMockStage } from '@polyforge/game-sdk/testing';
import type { FxKit } from '@polyforge/game-sdk';

/** The flash layer lives in the DOM; this suite exercises it under jsdom. */
describe('createFxKit flash (jsdom)', () => {
  let overlay: HTMLElement;

  beforeEach(() => {
    overlay = document.createElement('div');
    document.body.appendChild(overlay);
  });

  it('adds a non-interactive layer that fades out over the duration', () => {
    const stage = createMockStage();
    const fx = createFxKit(stage, { overlay }) as FxKit & { pools: unknown };
    fx.flash('#ff0044', 0.8, 0.2);
    const layer = overlay.firstElementChild as HTMLElement | null;
    expect(layer).not.toBeNull();
    expect(layer?.style.pointerEvents).toBe('none');
    expect(layer?.style.position).toBe('absolute');
    expect(layer?.style.backgroundColor).toBe('rgb(255, 0, 68)');
    expect(layer?.style.opacity).toBe('0.8');
    fx.update(0.1); // half-way
    expect(layer?.style.opacity).toBe('0.4');
    fx.update(0.2); // past the end
    expect(layer?.style.opacity).toBe('0');
    fx.dispose();
  });

  it('reuses one layer for repeated flashes and removes it on dispose', () => {
    const stage = createMockStage();
    const fx = createFxKit(stage, { overlay });
    fx.flash('#ffffff', 1, 0.2);
    fx.flash('#00ff88', 0.5, 0.3);
    expect(overlay.children.length).toBe(1);
    const layer = overlay.firstElementChild as HTMLElement;
    expect(layer.style.backgroundColor).toBe('rgb(0, 255, 136)');
    expect(layer.style.opacity).toBe('0.5');
    fx.dispose();
    expect(overlay.children.length).toBe(0);
  });

  it('survives bursts with the DOM present (canvas fallback path)', () => {
    const stage = createMockStage();
    const fx = createFxKit(stage, { overlay, reducedMotion: true });
    expect(() => {
      fx.burst({ position: { x: 0, y: 0, z: 0 }, count: 12, colors: [0xffcc00, 0x88ccff] });
      fx.update(1 / 60);
    }).not.toThrow();
    fx.dispose();
  });
});
