/**
 * @polyforge/storage — versioned saves, settings and quality inference.
 *
 * Every read path is total: a corrupt, partial, older, newer or unreadable
 * payload degrades to usable data instead of throwing, so a broken save can
 * never crash a game. See README.md for the exact rules.
 */
import type { DeviceKind, QualityTier, SaveSchema, SaveStore } from '@polyforge/game-sdk';

/** Minimal storage surface the stores need; `localStorage` satisfies it. */
export interface StorageLike {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export interface Settings {
  /** `'auto'` lets the store pick a tier from the device and its hardware. */
  quality: 'auto' | QualityTier;
  /** 0..1 */
  masterVolume: number;
  /** 0..1 */
  sfxVolume: number;
  /** 0..1 */
  musicVolume: number;
  muted: boolean;
  /** `null` follows the OS `prefers-reduced-motion` setting. */
  reducedMotion: boolean | null;
  showFps: boolean;
}

export interface SettingsStore extends SaveStore<Settings> {
  /** The user's tier, or the inferred one when set to `'auto'`. */
  resolveQuality(device: DeviceKind): QualityTier;
}

export interface SettingsStoreOptions {
  /** Defaults to namespaced `localStorage` with an in-memory fallback. */
  storage?: StorageLike;
}

export interface SaveStoreOptions {
  /** Overrides the storage backend (tests, in-memory builds, electron hosts). */
  storage?: StorageLike;
}

// ---------------------------------------------------------------------------
// Storage backend
// ---------------------------------------------------------------------------

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  get(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  set(key: string, value: string): void {
    this.map.set(key, value);
  }
}

/** Wraps a `Storage` (localStorage, session storage, …) into the minimal surface. */
export function storageAdapter(storage: Storage): StorageLike {
  return {
    get: (key) => {
      try {
        return storage.getItem(key);
      } catch {
        return null;
      }
    },
    set: (key, value) => {
      storage.setItem(key, value);
    },
  };
}

/**
 * The best available persistent backend: namespaced `localStorage`.
 *
 * Access is probed, not assumed — Safari throws on any access in private
 * mode and SSR/test environments have no `window` at all. Both fall back to
 * an in-memory backend so the session still works (saves just do not persist).
 */
function defaultStorage(namespace: string): StorageLike {
  if (typeof window === 'undefined' || !window.localStorage) return new MemoryStorage();
  try {
    const probe = `${namespace}.probe`;
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
  } catch {
    return new MemoryStorage();
  }
  return storageAdapter(window.localStorage);
}

// ---------------------------------------------------------------------------
// createSaveStore
// ---------------------------------------------------------------------------

interface Envelope {
  version: number;
  data: unknown;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A persistent, versioned save store.
 *
 * The persisted envelope is `{ version, data }`. On load: corrupt JSON,
 * a missing envelope field or an unmigratable older version all reset to
 * `schema.defaults()`; newer versions reset as well (the install rolled
 * back); older versions run `schema.migrate(data, fromVersion)` once per
 * version until they reach the current one. `defaults()` is called fresh
 * every time so no two stores ever share a mutable default object.
 */
export function createSaveStore<T>(schema: SaveSchema, options: SaveStoreOptions = {}): SaveStore<T> {
  const storage = options.storage ?? defaultStorage('polyforge');
  const storageKey = `polyforge.save.${schema.key ?? 'default'}`;

  const readPersisted = (): T => {
    const fallback = schema.defaults() as T;
    let raw: string | null = null;
    try {
      raw = storage.get(storageKey);
    } catch {
      return fallback;
    }
    if (!raw) return fallback;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      return fallback;
    }
    if (!isPlainObject(parsed)) return fallback;

    const version = parsed['version'];
    let data = parsed['data'];
    if (typeof version !== 'number' || !Number.isFinite(version)) return fallback;
    if (version > schema.version) return fallback; // future envelope: reset
    if (version < schema.version) {
      if (!schema.migrate) return fallback;
      try {
        for (let v = version; v < schema.version; v++) {
          data = schema.migrate(data, v);
        }
      } catch {
        return fallback;
      }
    }
    if (!isPlainObject(data)) return fallback;

    // Shallow-merge so a partial payload still yields a complete state.
    const base = schema.defaults();
    return isPlainObject(base)
      ? ({ ...(base as Record<string, unknown>), ...(data as Record<string, unknown>) } as T)
      : (data as T);
  };

  let state: T = readPersisted();
  const listeners = new Set<(value: T) => void>();

  const persist = (): void => {
    const envelope: Envelope = { version: schema.version, data: state };
    try {
      storage.set(storageKey, JSON.stringify(envelope));
    } catch {
      // Quota exceeded or the backend went away mid-session: keep the in-memory state.
    }
  };

  return {
    get: () => state,
    set: (patch) => {
      const partial = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...partial };
      persist();
      listeners.forEach((listener) => listener(state));
      return state;
    },
    reset: () => {
      state = schema.defaults() as T;
      persist();
      listeners.forEach((listener) => listener(state));
    },
    subscribe: (callback) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

const SETTINGS_VERSION = 1;

const defaultSettings = (): Settings => ({
  quality: 'auto',
  masterVolume: 1,
  sfxVolume: 1,
  musicVolume: 1,
  muted: false,
  reducedMotion: null,
  showFps: false,
});

const clamp01 = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;

export function createSettingsStore(options: SettingsStoreOptions = {}): SettingsStore {
  const schema: SaveSchema = {
    key: 'settings',
    version: SETTINGS_VERSION,
    defaults: defaultSettings,
  };
  const store = createSaveStore<Settings>(schema, options);

  const coerceSettings = (value: unknown): Settings => {
    const base = defaultSettings();
    if (!isPlainObject(value)) return base;
    const raw = value as Record<string, unknown>;
    const quality = raw['quality'];
    return {
      quality:
        quality === 'auto' || quality === 'low' || quality === 'medium' || quality === 'high'
          ? quality
          : base.quality,
      masterVolume: clamp01(raw['masterVolume'], base.masterVolume),
      sfxVolume: clamp01(raw['sfxVolume'], base.sfxVolume),
      musicVolume: clamp01(raw['musicVolume'], base.musicVolume),
      muted: typeof raw['muted'] === 'boolean' ? raw['muted'] : base.muted,
      reducedMotion: typeof raw['reducedMotion'] === 'boolean' ? raw['reducedMotion'] : null,
      showFps: typeof raw['showFps'] === 'boolean' ? raw['showFps'] : base.showFps,
    };
  };

  const settingsStore: SettingsStore = {
    get: () => coerceSettings(store.get()),
    set: (patch) => {
      const current = settingsStore.get();
      const partial = typeof patch === 'function' ? patch(current) : patch;
      return store.set(partial);
    },
    reset: () => store.reset(),
    subscribe: (callback) => store.subscribe(() => callback(settingsStore.get())),
    resolveQuality: (device) => {
      const quality = settingsStore.get().quality;
      return quality === 'auto' ? resolveQuality(device) : quality;
    },
  };
  return settingsStore;
}

// ---------------------------------------------------------------------------
// Quality inference
// ---------------------------------------------------------------------------

export interface QualityHints {
  /** `navigator.hardwareConcurrency`, overridable for tests. */
  cores?: number;
  /** `navigator.deviceMemory` in GB (Chromium only), overridable for tests. */
  memoryGb?: number;
}

function readHints(): QualityHints {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    cores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined,
    memoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined,
  };
}

/**
 * Picks a quality tier for the current machine when the user chose `'auto'`.
 *
 * Rules (documented in the package README):
 * - mobile / tablet → `medium` — modern phones handle the medium tier fine;
 *   the bottleneck there is thermals, not raw clocks.
 * - `hardwareConcurrency` <= 4 or `deviceMemory` <= 4 GB → `low`.
 * - desktop → `high`, unless it has fewer than 8 cores → `medium`.
 * - Unknown hardware counts as capable (desktop `high`) rather than weak.
 */
export function resolveQuality(device: DeviceKind, hints: QualityHints = readHints()): QualityTier {
  const cores = hints.cores;
  const memoryGb = hints.memoryGb;
  const weakCores = typeof cores === 'number' && cores <= 4;
  const weakMemory = typeof memoryGb === 'number' && memoryGb <= 4;
  if (weakCores || weakMemory) return 'low';
  if (device === 'mobile' || device === 'tablet') return 'medium';
  if (device === 'desktop') return typeof cores === 'number' && cores < 8 ? 'medium' : 'high';
  return 'high';
}

/**
 * `settings.reducedMotion === null` means "follow the OS"; the explicit value wins.
 * Environments without `matchMedia` (tests, SSR) never report a preference.
 */
export function resolveReducedMotion(settings: Pick<Settings, 'reducedMotion'>): boolean {
  if (settings.reducedMotion !== null) return settings.reducedMotion;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
