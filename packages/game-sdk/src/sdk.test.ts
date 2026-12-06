import { describe, expect, it } from 'vitest';
import { defineGame, validateGameDefinition } from './define';
import { dailySeed, dateKey } from './index';
import type { GameDefinition, GameMetaInput } from './index';
import { createMockContext, createMockRng } from './testing';

const validMeta: GameMetaInput = {
  id: 'smoke-game',
  title: 'Smoke',
  tagline: 'A smoke test',
  description: 'Smoke.',
  howToPlay: ['Press space'],
  controls: [{ device: 'keyboard', label: 'Space' }],
  category: 'puzzle',
  tags: [],
  difficulty: 'easy',
  media: { poster: 'poster.jpg' },
  theme: { accent: '#fff', accent2: '#000', surface: '#111' },
  modes: [{ id: 'course', name: 'Course' }],
  version: '1.0.0',
  status: 'beta',
  devices: ['desktop'],
  orientation: 'both',
};

const definition = (meta: Partial<GameMetaInput> = {}): GameDefinition => ({
  meta: { ...validMeta, ...meta },
  create: () => {
    throw new Error('not used in this test');
  },
});

describe('validateGameDefinition', () => {
  it('accepts a complete definition', () => {
    expect(validateGameDefinition(definition())).toEqual([]);
    expect(defineGame(definition()).meta.id).toBe('smoke-game');
  });

  it('reports every missing or malformed field', () => {
    const problems = validateGameDefinition(definition({ id: 'Bad_ID', tagline: '' }));
    expect(problems).toContain('meta.id must be kebab-case');
    expect(problems).toContain('meta.tagline is required');
  });

  it('rejects duplicate asset keys', () => {
    const def = definition();
    def.assets = {
      assets: [
        { key: 'a', url: '/a.glb', kind: 'model' },
        { key: 'a', url: '/b.glb', kind: 'model' },
      ],
    };
    expect(validateGameDefinition(def)).toContain('duplicate asset key "a"');
  });

  it('requires a score range on leaderboard modes and plain media file names', () => {
    const problems = validateGameDefinition(
      definition({
        modes: [{ id: 'daily', name: 'Daily', leaderboard: true }],
        media: { poster: 'https://cdn.example.com/poster.jpg' },
      })
    );
    expect(problems).toContain('meta.modes[0].scoreRange is required for a leaderboard mode');
    expect(problems).toContain(
      'media files must be plain names like "poster.jpg", got "https://cdn.example.com/poster.jpg"'
    );
    expect(
      validateGameDefinition(
        definition({
          modes: [
            {
              id: 'daily',
              name: 'Daily',
              leaderboard: true,
              scoring: 'lower',
              scoreRange: { min: 3, max: 60 },
            },
          ],
        })
      )
    ).toEqual([]);
  });

  it('rejects malformed modes', () => {
    const problems = validateGameDefinition(
      definition({
        modes: [
          { id: 'Daily', name: '' },
          { id: 'daily', name: 'Again', players: { min: 4, max: 2 } },
        ],
      })
    );
    expect(problems).toContain('meta.modes[0].id must be kebab-case');
    expect(problems).toContain('meta.modes[0].name is required');
    expect(problems).toContain('meta.modes[1].players needs integer bounds with 1 <= min <= max');
  });
});

describe('daily seeds', () => {
  it('is stable per game and UTC day, and differs across games and days', () => {
    const noon = new Date('2026-12-06T12:00:00Z');
    expect(dailySeed('micro-golf', noon)).toBe(dailySeed('micro-golf', noon));
    expect(dailySeed('micro-golf', '2026-12-06')).toBe(dailySeed('micro-golf', noon));
    expect(dailySeed('micro-golf', noon)).not.toBe(dailySeed('neon-drift', noon));
    expect(dailySeed('micro-golf', noon)).not.toBe(dailySeed('micro-golf', new Date('2026-12-07T12:00:00Z')));
    const value = dailySeed('micro-golf', noon);
    expect(Number.isInteger(value)).toBe(true);
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(0xffffffff);
    // 23:30 UTC on the 6th is already the 7th in Shanghai, but the seed follows the UTC day.
    expect(dailySeed('micro-golf', new Date('2026-12-06T23:30:00Z'))).toBe(
      dailySeed('micro-golf', '2026-12-06')
    );
  });

  it('formats a date key in the requested zone and survives an unknown zone', () => {
    const date = new Date('2026-12-06T23:30:00Z');
    expect(dateKey(date, 'UTC')).toBe('2026-12-06');
    expect(dateKey(date, 'Asia/Shanghai')).toBe('2026-12-07');
    expect(dateKey(date, 'Mars/Olympus_Mons')).toBe('2026-12-06');
    expect(() => dailySeed('micro-golf', '12/06/2026')).toThrow(/YYYY-MM-DD/);
  });
});

describe('createMockRng', () => {
  it('is deterministic for a seed and independent across forks', () => {
    const a = createMockRng(42);
    const b = createMockRng(42);
    expect([a.next(), a.next(), a.int(1, 6)]).toEqual([b.next(), b.next(), b.int(1, 6)]);
    expect(a.fork('fx').next()).not.toBeNaN();
    expect(a.fork('fx').next()).toBe(createMockRng(42).fork('fx').next());
  });

  it('keeps values inside the requested ranges and refuses empty picks', () => {
    const rng = createMockRng(7);
    for (let i = 0; i < 200; i++) {
      const roll = rng.int(1, 6);
      expect(roll).toBeGreaterThanOrEqual(1);
      expect(roll).toBeLessThanOrEqual(6);
      expect(rng.next()).toBeGreaterThanOrEqual(0);
      expect(rng.next()).toBeLessThan(1);
    }
    expect(rng.pick([7])).toBe(7);
    expect(() => rng.pick([])).toThrow();
  });
});

describe('createMockContext', () => {
  it('reports a press in the step it happened, once', () => {
    const ctx = createMockContext();
    let seen = 0;
    const listener = { step: () => void (ctx.input.pressed('jump') && seen++) };
    ctx.runStep(listener);
    expect(seen).toBe(0);
    ctx.input.press('jump');
    ctx.runStep(listener);
    expect(seen).toBe(1);
    ctx.runStep(listener);
    expect(seen).toBe(1);
  });

  it('keeps an unheard press alive for the buffer window, then reports it once', () => {
    const ctx = createMockContext();
    const deaf = { step: () => undefined };
    ctx.input.press('jump');
    ctx.runStep(deaf);
    expect(ctx.input.pressed('jump')).toBe(false);
    expect(ctx.input.pressed('jump', 0.2)).toBe(true);
    expect(ctx.input.pressed('jump', 0.2)).toBe(false);

    ctx.input.setDown('jump', false);
    ctx.input.press('jump');
    for (let i = 0; i < 20; i++) ctx.runStep(deaf);
    expect(ctx.input.pressed('jump', 0.2)).toBe(false);
  });

  it('does not revive a press that was already reported', () => {
    const ctx = createMockContext();
    let seen = 0;
    const listener = { step: () => void (ctx.input.pressed('jump') && seen++) };
    ctx.input.press('jump');
    ctx.runStep(listener);
    expect(seen).toBe(1);
    expect(ctx.input.pressed('jump', 0.2)).toBe(false);
  });

  it('exposes axes and pointer state set by the test', () => {
    const ctx = createMockContext();
    ctx.input.setAxis('move', 0.5);
    expect(ctx.input.axis('move')).toBe(0.5);
    ctx.input.setPointer({ px: 10, py: 20, down: true, justDown: true });
    expect(ctx.input.pointer()).toMatchObject({ px: 10, py: 20, down: true, justDown: true });
    ctx.runStep({ step: () => undefined });
    expect(ctx.input.pointer().justDown).toBe(false);
  });

  it('decays trauma and hit-stop like the real kit', () => {
    const ctx = createMockContext();
    ctx.fx.shake(0.5);
    ctx.fx.hitStop(0.1);
    expect(ctx.fx.trauma).toBeCloseTo(0.5);
    expect(ctx.fx.hitStopRemaining).toBeCloseTo(0.1);
    ctx.fx.update(0.05);
    expect(ctx.fx.hitStopRemaining).toBeCloseTo(0.05);
    ctx.fx.update(1);
    expect(ctx.fx.trauma).toBe(0);
    expect(ctx.fx.hitStopRemaining).toBe(0);
    expect(ctx.fx.shakes).toEqual([0.5]);
    expect(ctx.fx.hitStops).toEqual([0.1]);
  });

  it('records HUD snapshots, outcomes, events and audio calls', () => {
    const ctx = createMockContext();
    ctx.setHud({ score: 3 });
    ctx.setHud({ score: 4 });
    ctx.finish({ kind: 'win', title: 'Done', score: 4 });
    ctx.emit('hole_complete', { hole: 1 });
    ctx.audio.sfx('hit');
    expect(ctx.hud.last()?.score).toBe(4);
    expect(ctx.hud.all()).toHaveLength(2);
    expect(ctx.outcomes).toHaveLength(1);
    expect(ctx.events[0]).toEqual({ name: 'hole_complete', data: { hole: 1 } });
    expect(ctx.audio.calls).toEqual([{ kind: 'sfx', key: 'hit' }]);
  });

  it('records loops and the changes made to them', () => {
    const ctx = createMockContext();
    const roll = ctx.audio.loop('roll', { volume: 0.2 });
    roll.set({ pitch: 1.5 });
    roll.set({ volume: 0.8 });
    roll.stop(0.3);
    expect(ctx.audio.loops).toHaveLength(1);
    expect(ctx.audio.loops[0]).toMatchObject({
      key: 'roll',
      changes: [{ pitch: 1.5 }, { volume: 0.8 }],
      stopped: true,
    });
    ctx.audio.loop('wind');
    expect(ctx.audio.loops.map((loop) => loop.key)).toEqual(['roll', 'wind']);
  });

  it('exposes a sun and a fill light the game can retune', () => {
    const ctx = createMockContext();
    ctx.stage.sun.position.set(1, 2, 3);
    ctx.stage.sun.intensity = 0;
    expect(() => ctx.stage.setShadowBounds({ x: 0, y: 0, z: 0 }, 12)).not.toThrow();
    expect(ctx.stage.fill.isHemisphereLight).toBe(true);
  });

  it('throws a helpful error when a game without physics touches the physics world', () => {
    const ctx = createMockContext();
    expect(() => ctx.physics.count).toThrow(/physics/);
  });

  it('snaps to an immediate pose and eases towards a follow pose', () => {
    const ctx = createMockContext();
    ctx.rig.setPose({ x: 0, y: 5, z: 10 }, { x: 0, y: 0, z: 0 });
    ctx.rig.update(1 / 60);
    expect(ctx.stage.camera.position.toArray()).toEqual([0, 5, 10]);

    const target = { position: { x: 4, y: 0, z: 0 } } as never;
    ctx.rig.follow(target, { offset: { x: 0, y: 2, z: 4 }, damping: 8 });
    ctx.rig.update(1);
    expect(ctx.stage.camera.position.x).toBeCloseTo(4, 1);
  });

  it('shakes the camera only while there is trauma', () => {
    const ctx = createMockContext();
    ctx.rig.setPose({ x: 0, y: 5, z: 10 }, { x: 0, y: 0, z: 0 });
    ctx.fx.shake(0.4);
    ctx.rig.update(1 / 60);
    const shaken = ctx.stage.camera.rotation.z;
    ctx.fx.update(1);
    ctx.rig.setPose({ x: 0, y: 5, z: 10 }, { x: 0, y: 0, z: 0 });
    ctx.rig.update(1 / 60);
    expect(shaken).not.toBe(0);
    expect(ctx.stage.camera.rotation.z).toBe(0);
  });
});
