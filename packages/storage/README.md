# @polyforge/storage

Versioned saves, player settings and quality inference for Polyforge games.

## Exports

| Export                    | Purpose                                                           |
| ------------------------- | ----------------------------------------------------------------- |
| `createSaveStore(schema)` | Persistent, versioned save store (localStorage + memory fallback) |
| `createSettingsStore()`   | A `SaveStore<Settings>` plus `resolveQuality(device)`             |
| `Settings`                | The settings shape (contract §2)                                  |
| `resolveQuality(device)`  | Infer a `QualityTier` from device kind + hardware                 |
| `resolveReducedMotion(s)` | `null` → follow the OS `prefers-reduced-motion`                   |
| `StorageLike`             | `{ get(key): string \| null; set(key, value): void }`             |

## createSaveStore

```ts
import { createSaveStore } from '@polyforge/storage';

const schema = {
  key: 'mini-golf', // storage key suffix; omit → 'default'
  version: 2, // bump when the shape changes
  defaults: () => ({ coins: 0, unlocked: ['hole-1'] }), // MUST return a fresh object
  migrate: (data, fromVersion) => {
    if (fromVersion === 1) return { ...data, unlocked: ['hole-1'] };
    return data;
  },
};
const save = createSaveStore(schema);
save.set({ coins: 42 });
save.set((prev) => ({ coins: prev.coins + 1 }));
save.reset();
const unsub = save.subscribe((state) => console.log(state));
unsub();
```

Persisted envelope: `{ "version": 2, "data": { … } }` under
`polyforge.save.<schema.key ?? 'default'>`.

### Load rules (all total — nothing throws)

| Stored payload                            | Result                                            |
| ----------------------------------------- | ------------------------------------------------- |
| valid current version                     | loaded; missing data fields filled from defaults  |
| corrupt JSON / null / non-object envelope | `defaults()`                                      |
| envelope missing `version` or `data`      | `defaults()`                                      |
| `version` older, `migrate` present        | `migrate(data, v)` once per version until current |
| `version` older, no `migrate`             | `defaults()`                                      |
| `migrate` throws                          | `defaults()` (never surfaces the error)           |
| `version` newer (rolled-back install)     | `defaults()`, and the reset is persisted          |
| localStorage unavailable / throws on read | `defaults()` (session continues in memory)        |
| write fails (quota, private mode)         | ignored; in-memory state still updates + notifies |

`defaults()` is called fresh on construction, on every fallback and on `reset()`, so no two
stores ever share a mutable default object. Subscribers fire only on `set`/`reset` — not on a
failed write (the state did not change).

## Settings

```ts
import { createSettingsStore } from '@polyforge/storage';

const settings = createSettingsStore();
settings.get(); // full Settings object, always complete
settings.set({ masterVolume: 0.4 });
settings.resolveQuality('desktop'); // explicit tier, or inferred when 'auto'
```

Defaults: `quality: 'auto'`, `masterVolume/sfxVolume/musicVolume: 1`, `muted: false`,
`reducedMotion: null` (follow the OS), `showFps: false`. Persisted under
`polyforge.save.settings` with the same corruption rules as any save store; on top of that,
each field is individually repaired (bad types/ranges fall back per-field, so one broken
entry does not wipe the rest).

## Quality tiers (`resolveQuality`)

| Input                                                    | Tier     |
| -------------------------------------------------------- | -------- |
| `hardwareConcurrency` <= 4 **or** `deviceMemory` <= 4 GB | `low`    |
| mobile / tablet (not weak)                               | `medium` |
| desktop with < 8 cores (not weak)                        | `medium` |
| desktop with >= 8 cores, unknown cores                   | `high`   |

Unknown hardware (no `navigator`, no `deviceMemory`) counts as capable, never weak — a weird
UA must not lock players out of the good-looking tier. An explicit non-`auto` tier always
wins (`settingsStore.resolveQuality`).

`resolveReducedMotion(settings)`: returns the explicit boolean, or
`matchMedia('(prefers-reduced-motion: reduce)').matches` when the setting is `null`
(false in environments without `matchMedia`, e.g. tests or SSR).

## Known limitations

- Saves live in `localStorage` only — no cross-device sync (the net package may add cloud
  saves later).
- Migration merges are shallow; a deep schema change needs a full `migrate` that rebuilds
  nested objects itself.
