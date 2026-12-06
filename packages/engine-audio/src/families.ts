/**
 * Procedural sound families for @polyforge/engine-audio.
 *
 * When a game asks for `sfx('coin_pickup')` and no sample is loaded under that
 * key, the engine still answers: the key is tokenised, matched against a family
 * table (`coin`, `hit`, `splash`, …) and a short sound is synthesised from live
 * nodes. The same table drives continuous beds for `loop()` (`roll`, `engine`,
 * `wind`, …). Everything is generated, nothing is downloaded.
 */
/** Everything a recipe needs to build nodes. Pieces connect into `out`. */
export interface SynthEnv {
  ctx: AudioContext;
  /** Shared 1 s white-noise buffer, loopable. */
  noise: AudioBuffer;
  /** The per-voice panner; all pieces connect here. */
  out: AudioNode;
  /** Sources created so far; the caller stops them at voice end. */
  sources: AudioScheduledSourceNode[];
}

/** Builds a one-shot. Returns its duration in seconds. */
export type SynthRecipe = (env: SynthEnv, t0: number, volume: number, pitch: number) => number;

/** Builds an endless bed. Returns a per-frame pitch setter (no new nodes). */
export type LoopBedRecipe = (env: SynthEnv) => (pitch: number) => void;

const MIN_GAIN = 0.0001;

/** Longest/specific families first so `wind` wins over `win`, `sink` over `sin`. */
const FAMILY_ORDER: readonly string[] = [
  'explosion',
  'splash',
  'bounce',
  'laser',
  'whoosh',
  'chime',
  'click',
  'coin',
  'jump',
  'putt',
  'sink',
  'wind',
  'water',
  'fire',
  'roll',
  'engine',
  'hum',
  'lose',
  'win',
  'hit',
];

/** Maps an asset key to a synth family; 'generic' when nothing matches. */
export const synthFamily = (key: string): string => {
  const tokens = key
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
  for (const token of tokens) {
    for (const family of FAMILY_ORDER) {
      if (token === family || token.includes(family)) return family;
    }
  }
  return 'generic';
};

// --- piece helpers -----------------------------------------------------------

/** Fast attack, exponential decay; ends above zero so the ramp is well-defined. */
const envelope = (param: AudioParam, t0: number, peak: number, duration: number): void => {
  const attack = Math.min(0.004, duration * 0.3);
  param.setValueAtTime(MIN_GAIN, t0);
  param.exponentialRampToValueAtTime(Math.max(peak, MIN_GAIN * 2), t0 + attack);
  param.exponentialRampToValueAtTime(MIN_GAIN, t0 + duration);
};

interface PieceOptions {
  f0: number;
  f1?: number;
  q?: number;
}

const noisePiece = (
  env: SynthEnv,
  type: BiquadFilterType,
  opts: PieceOptions,
  t0: number,
  duration: number,
  peak: number
): void => {
  const source = env.ctx.createBufferSource();
  source.buffer = env.noise;
  source.loop = true;
  const filter = env.ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(Math.max(opts.f0, 20), t0);
  if (opts.f1 !== undefined && opts.f1 !== opts.f0) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(opts.f1, 20), t0 + duration);
  }
  filter.Q.value = opts.q ?? 0.8;
  const gain = env.ctx.createGain();
  envelope(gain.gain, t0, peak, duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(env.out);
  source.start(t0);
  source.stop(t0 + duration + 0.03);
  env.sources.push(source);
};

const oscPiece = (
  env: SynthEnv,
  type: OscillatorType,
  opts: PieceOptions,
  t0: number,
  duration: number,
  peak: number
): void => {
  const osc = env.ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(opts.f0, 1), t0);
  if (opts.f1 !== undefined && opts.f1 !== opts.f0) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(opts.f1, 1), t0 + duration);
  }
  const gain = env.ctx.createGain();
  envelope(gain.gain, t0, peak, duration);
  osc.connect(gain);
  gain.connect(env.out);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
  env.sources.push(osc);
};

// --- one-shot families ---------------------------------------------------------

const genericOneShot: SynthRecipe = (e, t0, v, p) => {
  oscPiece(e, 'sine', { f0: 660 * p, f1: 520 * p }, t0, 0.1, v * 0.8);
  noisePiece(e, 'bandpass', { f0: 1200 * p, q: 1 }, t0, 0.05, v * 0.3);
  return 0.12;
};

const ONE_SHOT_RECIPES: Readonly<Record<string, SynthRecipe>> = {
  hit: (e, t0, v, p) => {
    noisePiece(e, 'lowpass', { f0: 1600 * p, f1: 300 * p }, t0, 0.12, v);
    oscPiece(e, 'sine', { f0: 170 * p, f1: 55 * p }, t0, 0.11, v * 0.9);
    return 0.14;
  },
  bounce: (e, t0, v, p) => {
    oscPiece(e, 'sine', { f0: 260 * p, f1: 110 * p }, t0, 0.13, v);
    return 0.15;
  },
  jump: (e, t0, v, p) => {
    oscPiece(e, 'triangle', { f0: 220 * p, f1: 560 * p }, t0, 0.16, v);
    return 0.18;
  },
  coin: (e, t0, v, p) => {
    oscPiece(e, 'sine', { f0: 988 * p }, t0, 0.07, v * 0.7);
    oscPiece(e, 'sine', { f0: 1319 * p }, t0 + 0.06, 0.14, v);
    oscPiece(e, 'sine', { f0: 2637 * p }, t0 + 0.06, 0.14, v * 0.25);
    return 0.22;
  },
  click: (e, t0, v, p) => {
    noisePiece(e, 'highpass', { f0: 2500 * p, q: 0.7 }, t0, 0.03, v * 0.8);
    oscPiece(e, 'sine', { f0: 1800 * p, f1: 1200 * p }, t0, 0.03, v * 0.5);
    return 0.05;
  },
  splash: (e, t0, v, p) => {
    noisePiece(e, 'bandpass', { f0: 1400 * p, f1: 450 * p, q: 1 }, t0, 0.35, v);
    noisePiece(e, 'highpass', { f0: 3000, q: 0.7 }, t0, 0.08, v * 0.4);
    return 0.4;
  },
  sink: (e, t0, v, p) => {
    oscPiece(e, 'sine', { f0: 340 * p, f1: 70 * p }, t0, 0.4, v);
    noisePiece(e, 'lowpass', { f0: 600 * p, f1: 200 * p }, t0, 0.12, v * 0.5);
    return 0.45;
  },
  win: (e, t0, v, p) => {
    const notes = [523, 659, 784, 1047];
    notes.forEach((note, i) => {
      oscPiece(e, 'triangle', { f0: note * p }, t0 + i * 0.11, 0.16, i === notes.length - 1 ? v : v * 0.7);
    });
    oscPiece(e, 'sine', { f0: 2094 * p }, t0 + 0.33, 0.3, v * 0.2);
    return 0.65;
  },
  lose: (e, t0, v, p) => {
    const notes = [392, 311, 247];
    notes.forEach((note, i) => {
      oscPiece(e, 'triangle', { f0: note * p, f1: note * p * 0.97 }, t0 + i * 0.16, 0.22, v);
    });
    return 0.68;
  },
  putt: (e, t0, v, p) => {
    noisePiece(e, 'highpass', { f0: 2000 * p, q: 0.7 }, t0, 0.02, v * 0.6);
    oscPiece(e, 'sine', { f0: 150 * p, f1: 90 * p }, t0, 0.08, v);
    return 0.1;
  },
  whoosh: (e, t0, v, p) => {
    noisePiece(e, 'bandpass', { f0: 300 * p, f1: 2200 * p, q: 1.2 }, t0, 0.3, v * 0.8);
    return 0.35;
  },
  laser: (e, t0, v, p) => {
    oscPiece(e, 'square', { f0: 1500 * p, f1: 180 * p }, t0, 0.16, v * 0.5);
    return 0.18;
  },
  explosion: (e, t0, v, p) => {
    noisePiece(e, 'lowpass', { f0: 2800 * p, f1: 90 * p, q: 1 }, t0, 0.55, v);
    oscPiece(e, 'sine', { f0: 70, f1: 35 }, t0, 0.5, v * 0.8);
    return 0.6;
  },
  chime: (e, t0, v, p) => {
    oscPiece(e, 'sine', { f0: 880 * p }, t0, 0.4, v * 0.6);
    oscPiece(e, 'sine', { f0: 1760 * p }, t0, 0.5, v * 0.3);
    return 0.55;
  },
};

/** Resolves a family to a one-shot recipe; unknown families get a neutral tick. */
export const oneShotRecipe = (family: string): SynthRecipe => ONE_SHOT_RECIPES[family] ?? genericOneShot;

// --- loop beds -----------------------------------------------------------------

/** Lowpass/bandpass noise bed; `pitch` becomes brightness, i.e. speed. */
const noiseBed = (
  env: SynthEnv,
  type: BiquadFilterType,
  base: number,
  q: number,
  peak: number
): ((pitch: number) => void) => {
  const source = env.ctx.createBufferSource();
  source.buffer = env.noise;
  source.loop = true;
  const filter = env.ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = base;
  filter.Q.value = q;
  const gain = env.ctx.createGain();
  gain.gain.value = peak;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(env.out);
  source.start(0);
  env.sources.push(source);
  return (pitch) => {
    filter.frequency.setTargetAtTime(Math.min(5000, Math.max(60, base * pitch)), env.ctx.currentTime, 0.05);
  };
};

/** Detuned saw pair through a lowpass; `pitch` sets the fundamental. */
const engineBed = (env: SynthEnv, base: number, peak: number): ((pitch: number) => void) => {
  const filter = env.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  const gain = env.ctx.createGain();
  gain.gain.value = peak;
  filter.connect(gain);
  gain.connect(env.out);
  const oscs: OscillatorNode[] = [];
  for (const multiple of [1, 2.02]) {
    const osc = env.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = base * multiple;
    osc.detune.value = multiple === 1 ? -6 : 6;
    osc.connect(filter);
    osc.start(0);
    env.sources.push(osc);
    oscs.push(osc);
  }
  return (pitch) => {
    const now = env.ctx.currentTime;
    oscs.forEach((osc, i) => {
      osc.frequency.setTargetAtTime(Math.max(20, base * (i === 0 ? 1 : 2.02) * pitch), now, 0.05);
    });
    filter.frequency.setTargetAtTime(Math.min(5000, Math.max(120, 900 * pitch)), now, 0.05);
  };
};

const oscBed = (env: SynthEnv, base: number, peak: number, harmonicPeak = 0): ((pitch: number) => void) => {
  const gain = env.ctx.createGain();
  gain.gain.value = peak;
  gain.connect(env.out);
  const oscs: OscillatorNode[] = [];
  const build = (frequency: number, level: number): void => {
    const osc = env.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    const levelGain = env.ctx.createGain();
    levelGain.gain.value = level;
    osc.connect(levelGain);
    levelGain.connect(gain);
    osc.start(0);
    env.sources.push(osc);
    oscs.push(osc);
  };
  build(base, 1);
  if (harmonicPeak > 0) build(base * 2, harmonicPeak);
  return (pitch) => {
    const now = env.ctx.currentTime;
    oscs.forEach((osc, i) => {
      osc.frequency.setTargetAtTime(Math.max(15, base * (i + 1) * pitch), now, 0.05);
    });
  };
};

const genericBed: LoopBedRecipe = (e) => oscBed(e, 200, 0.5);

const LOOP_BED_RECIPES: Readonly<Record<string, LoopBedRecipe>> = {
  roll: (e) => noiseBed(e, 'lowpass', 400, 0.9, 1),
  engine: (e) => engineBed(e, 60, 0.7),
  wind: (e) => noiseBed(e, 'bandpass', 500, 0.6, 1),
  water: (e) => noiseBed(e, 'bandpass', 1000, 1.4, 1),
  hum: (e) => oscBed(e, 55, 1, 0.3),
  fire: (e) => noiseBed(e, 'lowpass', 800, 1, 0.9),
};

/** Resolves a family to a continuous bed; unknown families get a quiet tone. */
export const loopBedRecipe = (family: string): LoopBedRecipe => LOOP_BED_RECIPES[family] ?? genericBed;

/** Creates the shared white-noise buffer used by every noise piece and bed. */
export const createNoiseBuffer = (ctx: AudioContext): AudioBuffer => {
  const sampleRate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(sampleRate)), sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
};
