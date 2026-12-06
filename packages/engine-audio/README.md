# @polyforge/engine-audio

The `AudioService` from the SDK contract (docs/CONTRACT.md §3.7): sample
playback with pooled voices, procedural synth fallbacks, continuous loops,
cross-faded music, a limiter on the master bus, autoplay unlocking and
persisted volume/mute.

```ts
import { createAudio } from '@polyforge/engine-audio';

const audio = createAudio({ storage }); // storage = the portal's settings KV
host.addEventListener('pointerdown', () => audio.unlock(), { once: true });
// in game code (AudioBus):
audio.sfx('coin', { volume: 0.8 }); // random pitch for free
audio.loop('roll').set({ pitch: speed }); // continuous, modulate from render
audio.music('menu_theme');
```

## Key naming and synth families

Keys are asset keys (see `AssetManifest`). While a sample is missing, the
engine tokenises the key (`coin_pickup` → `coin`, `hit.wood` → `hit`) and
synthesises a short sound from that family, so a game is never silent while its
assets stream in. Unrecognised keys get a neutral tick instead of silence.

| Family         | One-shot (sfx)                      | Loop bed (loop)                              |
| -------------- | ----------------------------------- | -------------------------------------------- |
| `hit`          | filtered noise burst + low thump    | — (generic bed)                              |
| `bounce`       | sine pitch-drop                     | —                                            |
| `jump`         | upward triangle sweep               | —                                            |
| `coin`         | two-note bright arpeggio            | —                                            |
| `click`        | 30 ms tick (noise + sine)           | —                                            |
| `putt`         | soft click + low thump              | —                                            |
| `splash`       | band-pass noise sweep down          | —                                            |
| `sink`         | long descending "plop"              | —                                            |
| `win` / `lose` | major arpeggio up / minor walk down | —                                            |
| `whoosh`       | band-pass noise sweep up            | —                                            |
| `laser`        | square sweep down                   | —                                            |
| `explosion`    | noise low-pass sweep + sub          | —                                            |
| `chime`        | bell pair                           | —                                            |
| `roll`         | generic tick                        | filtered noise; `pitch` = brightness = speed |
| `engine`       | generic tick                        | two detuned saws; `pitch` = fundamental      |
| `wind`         | generic tick                        | band-pass noise (low Q)                      |
| `water`        | generic tick                        | band-pass noise (high Q)                     |
| `hum`          | generic tick                        | low sine + octave                            |
| `fire`         | generic tick                        | low-passed noise                             |

### Feel details that are handled for you

- Every `sfx()` without an explicit `pitch` gets a random ±6% pitch, so rapid
  repetition never sounds like a machine gun (the same key is also rate-limited
  to one shot per ~30 ms, and a global pool caps concurrency at 24 voices).
- One-shots get a short attack/release envelope — no clicks, no pops.
- `loop(key)` never allocates per call: `set({ volume, pitch, pan })` glides
  existing nodes (use it from `render`); `stop(fadeSeconds = 0.05)` fades out
  and is safe to call repeatedly. A maximum of 8 loops is live at once; the
  oldest is faded out when a ninth starts.

## Replacing synth with real samples

Ship audio in the game's `assets/` folder and list it in the manifest:

```ts
// game.ts
assets: { assets: [{ key: 'coin', url: './assets/coin.ogg', kind: 'audio' }, …] }
```

The runtime calls `audio.loadAudio(key, arrayBuffer)` for each entry; from then
on `sfx('coin')` plays the sample (pitched via `playbackRate`, enveloped,
panned). Music tracks are samples too, referenced by key: `music('theme_a')`
cross-fades (default 1.5 s) between loaded tracks; `music(null)` fades out;
calling `music` with the current key does not restart it. Loop beds work the
same: a loaded `loop('rolling')` sample replaces the synth bed.

## Bus graph and limiter

```
sfx ──┐
      ├─→ master ─→ DynamicsCompressor (limiter) ─→ destination
music ┘
```

- `setVolume(bus, v)` takes a user-facing 0..1 and applies a perceptual `v²`
  curve on the bus gain; `getVolume` returns the stored 0..1 value.
- `setMuted(true)` silences the master bus only (volumes are preserved).
- The limiter (ratio 12, threshold −8 dB) lets bursts of sfx get loud without
  hard clipping.
- With a `storage` (`{ get, set }` like `localStorage`), volume and mute are
  persisted under `polyforge.audio.*` and restored on the next `createAudio`.
- Nothing is audible before `unlock()` (called by the host on the first user
  gesture; idempotent; resumes the context and plays a 1-sample silent buffer
  for iOS). `loop()` is the one exception: it starts silently before unlock and
  becomes audible on the first gesture.
- `dispose()` stops all voices and closes the context. On environments without
  Web Audio (tests, odd embeds) every call is a safe no-op.
