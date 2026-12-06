import type { SaveSchema } from '@polyforge/game-sdk';
import { describe, expect, it } from 'vitest';
import {
  createSaveStore,
  createSettingsStore,
  resolveQuality,
  resolveReducedMotion,
  type StorageLike,
} from './index';

/** An injectable in-memory backend that can be made to fail like real browsers do. */
function fakeStorage(failures: { set?: boolean; get?: boolean } = {}): StorageLike & {
  dump(): Map<string, string>;
} {
  const map = new Map<string, string>();
  return {
    get: (key) => {
      if (failures.get) throw new Error('storage unavailable');
      return map.get(key) ?? null;
    },
    set: (key, value) => {
      if (failures.set) throw new Error('quota exceeded');
      map.set(key, value);
    },
    dump: () => map,
  };
}

interface Profile {
  name: string;
  level: number;
  coins: number;
}

const profileSchema = (): SaveSchema => ({
  key: 'profile',
  version: 3,
  defaults: () => ({ name: 'Player', level: 1, coins: 0 }),
  migrate: (data, fromVersion) => {
    // v1 → v2: rename `username` to `name`. v2 → v3: add `coins`.
    if (fromVersion === 1) {
      const legacy = data as { username?: string; level?: number };
      return { name: legacy.username ?? 'Player', level: legacy.level ?? 1 };
    }
    if (fromVersion === 2) {
      const partial = data as { name?: string; level?: number };
      return { name: partial.name ?? 'Player', level: partial.level ?? 1, coins: 0 };
    }
    return data;
  },
});

describe('createSaveStore', () => {
  it('starts from fresh defaults and never shares the default object', () => {
    const storeA = createSaveStore<Profile>(profileSchema(), { storage: fakeStorage() });
    const storeB = createSaveStore<Profile>(profileSchema(), { storage: fakeStorage() });
    expect(storeA.get()).toEqual({ name: 'Player', level: 1, coins: 0 });
    // Mutating one store's live state must never bleed into another store.
    storeA.get().name = 'mutated';
    expect(storeB.get().name).toBe('Player');
    // reset() produces a brand-new object rather than restoring a shared one.
    const before = storeA.get();
    storeA.reset();
    expect(storeA.get()).not.toBe(before);
    expect(storeA.get()).toEqual({ name: 'Player', level: 1, coins: 0 });
  });

  it('set shallow-merges objects and functions, notifies subscribers and persists', () => {
    const storage = fakeStorage();
    const store = createSaveStore<Profile>(profileSchema(), { storage });
    const seen: Profile[] = [];
    const unsubscribe = store.subscribe((state) => seen.push(state));

    store.set({ coins: 42 });
    const fromFn = store.set((prev) => ({ level: prev.level + 4 }));
    expect(fromFn).toEqual({ name: 'Player', level: 5, coins: 42 });
    expect(seen).toEqual([
      { name: 'Player', level: 1, coins: 42 },
      { name: 'Player', level: 5, coins: 42 },
    ]);

    const envelope = JSON.parse(storage.dump().get('polyforge.save.profile') ?? '') as {
      version: number;
      data: Profile;
    };
    expect(envelope.version).toBe(3);
    expect(envelope.data).toEqual({ name: 'Player', level: 5, coins: 42 });

    unsubscribe();
    store.set({ coins: 0 });
    expect(seen).toHaveLength(2);
  });

  it('reset returns to defaults and persists the reset', () => {
    const storage = fakeStorage();
    const store = createSaveStore<Profile>(profileSchema(), { storage });
    store.set({ coins: 999, level: 20 });
    store.reset();
    expect(store.get()).toEqual({ name: 'Player', level: 1, coins: 0 });
    const envelope = JSON.parse(storage.dump().get('polyforge.save.profile') ?? '') as {
      data: Profile;
    };
    expect(envelope.data.coins).toBe(0);
  });

  it('uses the namespaced key from schema.key, defaulting to `default`', () => {
    const storage = fakeStorage();
    createSaveStore(profileSchema(), { storage }).set({});
    createSaveStore({ version: 1, defaults: () => ({}) }, { storage }).set({});
    expect(storage.dump().has('polyforge.save.profile')).toBe(true);
    expect(storage.dump().has('polyforge.save.default')).toBe(true);
  });

  describe('corrupt reads never throw and fall back to usable data', () => {
    const load = (persisted: string | null, failures: { get?: boolean } = {}): Profile => {
      const storage = fakeStorage(failures);
      if (persisted !== null && !failures.get) {
        storage.set('polyforge.save.profile', persisted);
      }
      return createSaveStore<Profile>(profileSchema(), { storage }).get();
    };
    const defaults = { name: 'Player', level: 1, coins: 0 };

    it('handles corrupt JSON', () => {
      expect(load('{not json!!')).toEqual(defaults);
    });

    it('handles null, empty and non-object payloads', () => {
      expect(load(null)).toEqual(defaults);
      expect(load('')).toEqual(defaults);
      expect(load('42')).toEqual(defaults);
      expect(load('"a string"')).toEqual(defaults);
      expect(load('[]')).toEqual(defaults);
    });

    it('handles envelopes missing version or data', () => {
      expect(load(JSON.stringify({ data: { name: 'X' } }))).toEqual(defaults);
      expect(load(JSON.stringify({ version: 3 }))).toEqual(defaults);
      expect(load(JSON.stringify({ version: 'three', data: {} }))).toEqual(defaults);
      expect(load(JSON.stringify({}))).toEqual(defaults);
    });

    it('handles a storage backend that throws on read', () => {
      expect(load(JSON.stringify({ version: 3, data: {} }), { get: true })).toEqual(defaults);
    });

    it('fills in missing data fields from defaults', () => {
      const partial = load(JSON.stringify({ version: 3, data: { name: 'Ruby' } }));
      expect(partial).toEqual({ name: 'Ruby', level: 1, coins: 0 });
    });

    it('resets when the stored version is newer than the schema', () => {
      const future = load(JSON.stringify({ version: 99, data: { name: 'FromTheFuture' } }));
      expect(future).toEqual(defaults);
    });

    it('migrates older versions one step at a time through the whole chain', () => {
      // A v1 payload in the ancient `username` shape must arrive at v3 state.
      const v1 = JSON.stringify({ version: 1, data: { username: 'Ruby', level: 7 } });
      const store = createSaveStore<Profile>(profileSchema(), {
        storage: (() => {
          const storage = fakeStorage();
          storage.set('polyforge.save.profile', v1);
          return storage;
        })(),
      });
      expect(store.get()).toEqual({ name: 'Ruby', level: 7, coins: 0 });
    });

    it('migrates a mid-chain version (v2) in a single step', () => {
      const storage = fakeStorage();
      storage.set('polyforge.save.profile', JSON.stringify({ version: 2, data: { name: 'Ada', level: 3 } }));
      const store = createSaveStore<Profile>(profileSchema(), { storage });
      expect(store.get()).toEqual({ name: 'Ada', level: 3, coins: 0 });
    });

    it('resets when the version is older but no migrate function exists', () => {
      const storage = fakeStorage();
      storage.set('polyforge.save.profile', JSON.stringify({ version: 1, data: {} }));
      const schema = profileSchema();
      delete schema.migrate;
      const store = createSaveStore<Profile>(schema, { storage });
      expect(store.get()).toEqual({ name: 'Player', level: 1, coins: 0 });
    });

    it('resets instead of throwing when migrate itself throws', () => {
      const storage = fakeStorage();
      storage.set('polyforge.save.profile', JSON.stringify({ version: 1, data: {} }));
      const schema = profileSchema();
      schema.migrate = () => {
        throw new Error('boom');
      };
      const store = createSaveStore<Profile>(schema, { storage });
      expect(store.get()).toEqual({ name: 'Player', level: 1, coins: 0 });
    });
  });

  it('ignores write failures (quota exceeded) and keeps the in-memory state', () => {
    const storage = fakeStorage({ set: true });
    const store = createSaveStore<Profile>(profileSchema(), { storage });
    expect(() => store.set({ coins: 5 })).not.toThrow();
    expect(store.get().coins).toBe(5);
    const seen: number[] = [];
    store.subscribe((state) => seen.push(state.coins));
    store.set({ coins: 6 });
    expect(seen).toEqual([6]);
  });
});

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

describe('createSettingsStore', () => {
  it('defaults: auto quality, full volumes, unmuted, OS-reduced-motion, no fps', () => {
    const store = createSettingsStore({ storage: fakeStorage() });
    expect(store.get()).toEqual({
      quality: 'auto',
      masterVolume: 1,
      sfxVolume: 1,
      musicVolume: 1,
      muted: false,
      reducedMotion: null,
      showFps: false,
    });
  });

  it('persists and reloads settings through the versioned envelope', () => {
    const storage = fakeStorage();
    const store = createSettingsStore({ storage });
    store.set({ masterVolume: 0.4, muted: true, quality: 'medium' });

    const reloaded = createSettingsStore({ storage });
    expect(reloaded.get()).toMatchObject({ masterVolume: 0.4, muted: true, quality: 'medium' });
  });

  it('repairs stored junk field by field instead of resetting everything', () => {
    const storage = fakeStorage();
    storage.set(
      'polyforge.save.settings',
      JSON.stringify({
        version: 1,
        data: {
          quality: 'banana',
          masterVolume: 7,
          sfxVolume: -3,
          musicVolume: 'loud',
          muted: 'yes',
          reducedMotion: 1,
          showFps: true,
        },
      })
    );
    const store = createSettingsStore({ storage });
    expect(store.get()).toEqual({
      quality: 'auto',
      masterVolume: 1, // out of range → default
      sfxVolume: 0, // clamped into 0..1
      musicVolume: 1,
      muted: false,
      reducedMotion: null,
      showFps: true,
    });
  });

  it('resolveQuality returns the explicit tier and infers only for auto', () => {
    const storage = fakeStorage();
    const store = createSettingsStore({ storage });
    store.set({ quality: 'low' });
    expect(store.resolveQuality('desktop')).toBe('low');
    store.set({ quality: 'auto' });
    // Inference is covered below; here we only check the wiring.
    expect(['low', 'medium', 'high']).toContain(store.resolveQuality('desktop'));
  });
});

describe('resolveQuality', () => {
  it('returns non-auto tiers untouched via the settings store only', () => {
    // The raw resolver never sees a tier; it always infers.
    expect(resolveQuality('desktop', { cores: 16 })).toBe('high');
  });

  it('infers low from weak cores or memory regardless of device kind', () => {
    expect(resolveQuality('desktop', { cores: 4 })).toBe('low');
    expect(resolveQuality('mobile', { cores: 2 })).toBe('low');
    expect(resolveQuality('desktop', { cores: 16, memoryGb: 2 })).toBe('low');
    expect(resolveQuality('tablet', { cores: 8, memoryGb: 4 })).toBe('low');
  });

  it('gives mobile and tablet medium when the hardware is not weak', () => {
    expect(resolveQuality('mobile', { cores: 8, memoryGb: 8 })).toBe('medium');
    expect(resolveQuality('tablet', { cores: 6, memoryGb: 6 })).toBe('medium');
  });

  it('gives desktop high, medium below 8 cores', () => {
    expect(resolveQuality('desktop', { cores: 16, memoryGb: 16 })).toBe('high');
    expect(resolveQuality('desktop', { cores: 6, memoryGb: 16 })).toBe('medium');
    expect(resolveQuality('desktop', { cores: 8 })).toBe('high');
  });

  it('treats unknown hardware as capable', () => {
    expect(resolveQuality('desktop', {})).toBe('high');
    expect(resolveQuality('mobile', {})).toBe('medium');
  });
});

describe('resolveReducedMotion', () => {
  it('the explicit setting wins', () => {
    expect(resolveReducedMotion({ reducedMotion: true })).toBe(true);
    expect(resolveReducedMotion({ reducedMotion: false })).toBe(false);
  });
});
