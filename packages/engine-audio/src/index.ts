/**
 * Polyforge Kit — audio engine.
 *
 * Implements the SDK `AudioService` (docs/CONTRACT.md §3.7): an
 * `AudioContext` created lazily, a sfx/music → master → limiter bus graph,
 * pooled sample playback with per-key rate limiting, procedural synth fallbacks
 * for every sound family (see ./families.ts), continuous loops, cross-faded
 * music and persisted volume/mute.
 *
 * Semantics shared with the SDK test doubles: nothing is audible before
 * `unlock()`; loops are the exception — they start (silently, the context is
 * suspended) and become audible at the first gesture.
 */
import type { AudioLoop, AudioService, AudioBusName } from '@polyforge/game-sdk';
import { startAmbient, moodOf } from './ambient';
import type { AmbientHandle } from './ambient';
import { createNoiseBuffer, loopBedRecipe, oneShotRecipe, synthFamily } from './families';
import type { SynthEnv } from './families';

/** Simultaneous one-shot voices; further requests are dropped, never queued. */
const MAX_VOICES = 24;
/** Minimum gap between two shots of the same key, so repetition never machine-guns. */
const MIN_KEY_INTERVAL_S = 0.03;
/** Live loops; starting another stops the oldest. */
const MAX_LOOPS = 8;
/** Random pitch spread applied when the caller did not pin a pitch. */
const RANDOM_PITCH_SPREAD = 0.06;
const STORAGE_PREFIX = 'polyforge.audio.';
const DEFAULT_MUSIC_FADE_S = 1.5;
const DEFAULT_LOOP_FADE_S = 0.05;

type StorageLike = { get(key: string): string | null; set(key: string, value: string): void };

interface LoopInternals {
  gain: GainNode;
  panner: StereoPannerNode;
  sources: AudioScheduledSourceNode[];
  stopped: boolean;
  fadeOut(fadeSeconds: number): void;
  applyVolume(volume: number): void;
  applyPitch(pitch: number): void;
  applyPan(pan: number): void;
}

interface MusicDeck {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const clampPan = (value: number): number => Math.min(1, Math.max(-1, value));

export function createAudio(options?: { storage?: StorageLike }): AudioService {
  const storage = options?.storage;
  const volumes: Record<AudioBusName, number> = { master: 1, sfx: 1, music: 1 };
  let muted = false;
  let unlocked = false;
  let disposed = false;
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let musicGain: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  const samples = new Map<string, AudioBuffer>();
  const lastShotAt = new Map<string, number>();
  const loopVoices: LoopInternals[] = [];
  let deck: MusicDeck | null = null;
  /** Procedural fallback while the matching sample is missing. */
  let ambient: AmbientHandle | null = null;
  let deckKey: string | null = null;
  let activeVoices = 0;

  // --- persisted settings ----------------------------------------------------

  const readStored = (key: string): string | null => {
    if (!storage) return null;
    try {
      return storage.get(STORAGE_PREFIX + key);
    } catch {
      return null;
    }
  };

  const writeStored = (key: string, value: string): void => {
    if (!storage) return;
    try {
      storage.set(STORAGE_PREFIX + key, value);
    } catch {
      /* persistence is best-effort */
    }
  };

  const restoreSettings = (): void => {
    for (const bus of ['master', 'sfx', 'music'] as const) {
      const stored = Number.parseFloat(readStored(`volume.${bus}`) ?? '');
      if (Number.isFinite(stored)) volumes[bus] = clamp01(stored);
    }
    if (readStored('muted') === '1') muted = true;
  };
  restoreSettings();

  // --- context & buses ---------------------------------------------------------

  const applyBusGains = (): void => {
    if (!ctx || !masterGain || !sfxGain || !musicGain) return;
    const now = ctx.currentTime;
    // Perceptual curve: user-facing 0..1 maps to gain v².
    masterGain.gain.setTargetAtTime(muted ? 0 : volumes.master ** 2, now, 0.01);
    sfxGain.gain.setTargetAtTime(volumes.sfx ** 2, now, 0.01);
    musicGain.gain.setTargetAtTime(volumes.music ** 2, now, 0.01);
  };

  const ensureContext = (): AudioContext | null => {
    if (disposed) return null;
    if (ctx) return ctx;
    if (typeof AudioContext === 'undefined') return null;
    ctx = new AudioContext();
    noiseBuffer = createNoiseBuffer(ctx);
    masterGain = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    // Soft limiter so stacked sfx never clip harshly.
    limiter.threshold.value = -8;
    limiter.knee.value = 4;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    sfxGain = ctx.createGain();
    musicGain = ctx.createGain();
    sfxGain.connect(masterGain);
    musicGain.connect(masterGain);
    masterGain.connect(limiter);
    limiter.connect(ctx.destination);
    applyBusGains();
    return ctx;
  };

  // --- one-shots ---------------------------------------------------------------

  /** Counts the voice and wires cleanup when its designated source ends. */
  const trackVoiceEnd = (
    voicePanner: AudioNode,
    endSource: AudioScheduledSourceNode,
    stopAt: number
  ): void => {
    activeVoices += 1;
    endSource.onended = () => {
      activeVoices = Math.max(0, activeVoices - 1);
      try {
        voicePanner.disconnect();
      } catch {
        /* already disconnected */
      }
    };
    // Safety stop; recipes schedule their own stops just before this.
    endSource.stop(stopAt + 0.06);
  };

  const playSample = (buffer: AudioBuffer, t0: number, volume: number, pitch: number, pan: number): void => {
    const context = ctx as AudioContext;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = pitch;
    const gain = context.createGain();
    const panner = context.createStereoPanner();
    panner.pan.value = clampPan(pan);
    const peak = volume * volume;
    const duration = buffer.duration / pitch;
    const attack = Math.min(0.005, duration * 0.2);
    const release = Math.min(0.05, duration * 0.3);
    // Short linear envelope: no click at start or end.
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + attack);
    gain.gain.setValueAtTime(peak, Math.max(t0 + attack, t0 + duration - release));
    gain.gain.linearRampToValueAtTime(0.0001, t0 + duration);
    source.connect(gain);
    gain.connect(panner);
    panner.connect(sfxGain as GainNode);
    source.start(t0);
    source.stop(t0 + duration);
    trackVoiceEnd(panner, source, t0 + duration);
  };

  const playSynth = (key: string, t0: number, volume: number, pitch: number, pan: number): void => {
    const context = ctx as AudioContext;
    const panner = context.createStereoPanner();
    panner.pan.value = clampPan(pan);
    panner.connect(sfxGain as GainNode);
    const env: SynthEnv = {
      ctx: context,
      noise: noiseBuffer as AudioBuffer,
      out: panner,
      sources: [],
    };
    const recipe = oneShotRecipe(synthFamily(key));
    const duration = recipe(env, t0, volume * volume, pitch);
    trackVoiceEnd(panner, env.sources[0] as AudioScheduledSourceNode, t0 + duration);
  };

  // --- loops -------------------------------------------------------------------

  const buildLoop = (
    context: AudioContext,
    key: string,
    opts: { volume?: number; pitch?: number; pan?: number } = {}
  ): LoopInternals => {
    const gain = context.createGain();
    const panner = context.createStereoPanner();
    gain.connect(panner);
    panner.connect(sfxGain as GainNode);
    const sources: AudioScheduledSourceNode[] = [];
    let applyPitch: (pitch: number) => void;

    const sample = samples.get(key);
    if (sample) {
      const source = context.createBufferSource();
      source.buffer = sample;
      source.loop = true;
      source.playbackRate.value = opts.pitch ?? 1;
      source.connect(gain);
      source.start(0);
      sources.push(source);
      applyPitch = (pitch) => source.playbackRate.setTargetAtTime(pitch, context.currentTime, 0.04);
    } else {
      const env: SynthEnv = { ctx: context, noise: noiseBuffer as AudioBuffer, out: gain, sources };
      const bed = loopBedRecipe(synthFamily(key));
      applyPitch = bed(env);
    }
    sources[0]?.addEventListener('ended', () => {
      try {
        panner.disconnect();
      } catch {
        /* already disconnected */
      }
    });
    if (opts.pitch !== undefined) applyPitch(opts.pitch);

    const voice: LoopInternals = {
      gain,
      panner,
      sources,
      stopped: false,
      fadeOut: (fadeSeconds) => {
        const fade = Math.max(0.01, fadeSeconds);
        const now = context.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0, now + fade);
        const stopAt = now + fade + 0.05;
        for (const source of sources) {
          try {
            source.stop(stopAt);
          } catch {
            /* source already stopped */
          }
        }
      },
      applyVolume: (volume) => gain.gain.setTargetAtTime(clamp01(volume) ** 2, context.currentTime, 0.04),
      applyPitch,
      applyPan: (pan) => panner.pan.setTargetAtTime(clampPan(pan), context.currentTime, 0.04),
    };
    // Fade in; before unlock the suspended context keeps this inaudible.
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.linearRampToValueAtTime(clamp01(opts.volume ?? 1) ** 2, context.currentTime + 0.08);
    voice.applyPan(opts.pan ?? 0);
    return voice;
  };

  // --- public service ----------------------------------------------------------

  const audio: AudioService = {
    sfx: (key, opts) => {
      if (disposed || !unlocked) return; // silent until the first user gesture
      const context = ensureContext();
      if (!context) return;
      const delay = opts?.delaySeconds ?? 0;
      const t0 = context.currentTime + delay;
      const last = lastShotAt.get(key);
      if (last !== undefined && t0 - last < MIN_KEY_INTERVAL_S) return;
      if (activeVoices >= MAX_VOICES) return;
      lastShotAt.set(key, t0);
      const pinnedPitch = opts?.pitch;
      const pitch =
        pinnedPitch !== undefined ? pinnedPitch : 1 + (Math.random() * 2 - 1) * RANDOM_PITCH_SPREAD;
      const sample = samples.get(key);
      if (sample) playSample(sample, t0, opts?.volume ?? 1, pitch, opts?.pan ?? 0);
      else playSynth(key, t0, opts?.volume ?? 1, pitch, opts?.pan ?? 0);
    },

    music: (key, opts) => {
      if (disposed || !unlocked) return;
      const context = ensureContext();
      if (!context) return;
      if (key === null) {
        if (deck) fadeOutDeck(deck, opts?.fadeSeconds ?? DEFAULT_MUSIC_FADE_S);
        ambient?.stop(opts?.fadeSeconds ?? DEFAULT_MUSIC_FADE_S);
        ambient = null;
        deck = null;
        deckKey = null;
        return;
      }
      if (key === deckKey) return; // already playing it
      const fade = Math.max(0.01, opts?.fadeSeconds ?? DEFAULT_MUSIC_FADE_S);
      const now = context.currentTime;
      if (deck) fadeOutDeck(deck, fade);
      ambient?.stop(fade);
      ambient = null;
      const buffer = samples.get(key);
      if (buffer) {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const gain = context.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(clamp01(opts?.volume ?? 1) ** 2, now + fade);
        source.connect(gain);
        gain.connect(musicGain as GainNode);
        source.start(now);
        deck = { source, gain };
      } else {
        // No sample yet: keep the game company with a synthesised ambient bed
        // until real assets land. Same fade semantics as the sample deck.
        ambient = startAmbient(context, {
          destination: musicGain as GainNode,
          fadeSeconds: fade,
          volume: clamp01(opts?.volume ?? 1) ** 2,
          mood: moodOf(key),
        });
        deck = null;
      }
      deckKey = key;
    },

    loop: (key, opts) => {
      const deadHandle: AudioLoop = { set: () => undefined, stop: () => undefined };
      if (disposed) return deadHandle;
      // The context is created even before unlock: the suspended context keeps
      // the loop silent until the first gesture makes it audible (SDK AudioBus.loop).
      const context = ensureContext();
      if (!context) return deadHandle;
      const voice = buildLoop(context, key, opts);
      loopVoices.push(voice);
      while (loopVoices.length > MAX_LOOPS) {
        const oldest = loopVoices.shift();
        if (oldest) {
          oldest.stopped = true;
          oldest.fadeOut(DEFAULT_LOOP_FADE_S);
        }
      }
      const handle: AudioLoop = {
        set: (next) => {
          if (voice.stopped || disposed) return;
          if (next?.volume !== undefined) voice.applyVolume(next.volume);
          if (next?.pitch !== undefined) voice.applyPitch(next.pitch);
          if (next?.pan !== undefined) voice.applyPan(next.pan);
        },
        stop: (fadeSeconds) => {
          if (voice.stopped || disposed) return;
          voice.stopped = true;
          const index = loopVoices.indexOf(voice);
          if (index >= 0) loopVoices.splice(index, 1);
          voice.fadeOut(fadeSeconds ?? DEFAULT_LOOP_FADE_S);
        },
      };
      return handle;
    },

    setVolume: (bus, volume) => {
      volumes[bus] = clamp01(volume);
      applyBusGains();
      writeStored(`volume.${bus}`, String(volumes[bus]));
    },
    getVolume: (bus) => volumes[bus],
    setMuted: (value) => {
      muted = value;
      applyBusGains();
      writeStored('muted', value ? '1' : '0');
    },
    isMuted: () => muted,

    loadAudio: async (key, data) => {
      // Resolving without a buffer is not an option, so a disposed or
      // AudioContext-less service fails the load instead of staying silent.
      if (disposed) throw new Error('The audio service has been disposed');
      const context = ensureContext();
      if (!context) throw new Error('Web Audio is not available in this environment');
      // decodeAudioData detaches the buffer; keep the caller's copy intact.
      const buffer = await context.decodeAudioData(data.slice(0));
      samples.set(key, buffer);
      // Handed back so the asset loader can expose it through AssetStore.audio.
      return buffer;
    },

    unlock: () => {
      if (unlocked || disposed) return;
      unlocked = true;
      const context = ensureContext();
      if (!context) return;
      void context.resume().catch(() => undefined);
      // A silent buffer started inside the gesture unlocks iOS Safari.
      const silent = context.createBuffer(1, 1, context.sampleRate);
      const source = context.createBufferSource();
      source.buffer = silent;
      source.connect(context.destination);
      source.start(0);
    },

    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const voice of loopVoices) {
        voice.stopped = true;
        for (const source of voice.sources) {
          try {
            source.stop(0);
          } catch {
            /* already stopped */
          }
        }
      }
      loopVoices.length = 0;
      if (deck) {
        try {
          deck.source.stop(0);
        } catch {
          /* already stopped */
        }
        deck = null;
      }
      deckKey = null;
      ambient?.stop(0.01);
      ambient = null;
      samples.clear();
      lastShotAt.clear();
      activeVoices = 0;
      const context = ctx;
      ctx = null;
      masterGain = null;
      sfxGain = null;
      musicGain = null;
      if (context) void context.close().catch(() => undefined);
    },
  };
  return audio;
}

/** Fades the active music deck out over `fadeSeconds` and stops its source. */
const fadeOutDeck = (deck: MusicDeck, fadeSeconds: number): void => {
  const now = deck.source.context.currentTime;
  const fade = Math.max(0.01, fadeSeconds);
  deck.gain.gain.cancelScheduledValues(now);
  deck.gain.gain.setValueAtTime(deck.gain.gain.value, now);
  deck.gain.gain.linearRampToValueAtTime(0, now + fade);
  try {
    deck.source.stop(now + fade + 0.05);
  } catch {
    /* already stopped */
  }
};
