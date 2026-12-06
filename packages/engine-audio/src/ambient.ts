/**
 * Procedural ambient music for @polyforge/engine-audio.
 *
 * Fallback for `music(key)` when no sample is loaded under the key: a quiet,
 * long-woven ambient bed synthesised from Web Audio nodes only (nothing
 * downloaded, nothing licensed). A fixed set of long-lived oscillator nodes is
 * retuned by a scheduler as the chords progress — nothing is allocated per
 * frame, and stopping tears the whole graph down and clears the timers.
 *
 * The bed is intentionally quiet: through the music bus it should sit around
 * 0.25 perceived level so sound effects stay in front. Games that ship real
 * music assets never hit this path (samples take priority).
 */

export type AmbientMood = 'warm' | 'dark' | 'neutral';

/** Seconds per chord; the progression loops forever. */
const CHORD_SECONDS = 8;
/** How far ahead of a chord boundary the scheduler books the voices. */
const SCHEDULE_AHEAD_S = 2;
/** The bed's own gain: the "quiet wallpaper" level from the brief. */
const AMBIENT_LEVEL = 0.25;

interface MoodSpec {
  /** Chords as MIDI note triplets, cycled in order. */
  chords: number[][];
  /** Pentatonic pool the sparse plucks are drawn from. */
  pluckNotes: number[];
  /** Bass root per chord (MIDI), an octave below the chord. */
  bass: number[];
  /** Whether the bass pulses (dark mood) or sits (warm/neutral). */
  pulseBass: boolean;
  filterHz: number;
}

const midiToHz = (note: number): number => 440 * Math.pow(2, (note - 69) / 12);

const MOODS: Record<AmbientMood, MoodSpec> = {
  // C major I–vi–IV–V: warm, unhurried, "sunny meadow / easy Sunday golf".
  warm: {
    chords: [
      [60, 64, 67], // C
      [57, 60, 64], // Am
      [53, 57, 60], // F
      [55, 59, 62], // G
    ],
    pluckNotes: [60, 62, 64, 67, 69, 72], // C major pentatonic
    bass: [36, 33, 29, 31], // C2 A1 F1 G1 — felt more than heard
    pulseBass: false,
    filterHz: 850,
  },
  // A minor with a gently pulsing bass: night drives and neon grids.
  dark: {
    chords: [
      [57, 60, 64], // Am
      [53, 57, 60], // F
      [50, 53, 57], // Dm
      [52, 56, 59], // E
    ],
    pluckNotes: [57, 60, 62, 64, 67], // A minor pentatonic
    bass: [33, 29, 26, 28],
    pulseBass: true,
    filterHz: 700,
  },
  // Neutral C drone for menus and lobbies: present, not opinionated.
  neutral: {
    chords: [
      [60, 64, 67], // C
      [60, 65, 69], // C6 colour
    ],
    pluckNotes: [60, 62, 64, 67, 69],
    bass: [36, 36],
    pulseBass: false,
    filterHz: 750,
  },
};

/** Picks the mood for an asset key from its word tokens. */
export const moodOf = (key: string): AmbientMood => {
  const tokens = key
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
  const has = (names: string[]): boolean =>
    tokens.some((token) => names.some((name) => token === name || token.includes(name)));
  if (has(['meadow', 'garden', 'golf', 'calm'])) return 'warm';
  if (has(['night', 'neon', 'city', 'race'])) return 'dark';
  if (has(['menu', 'lobby', 'title'])) return 'neutral';
  return 'warm';
};

export interface AmbientHandle {
  /** Retunes nothing; here for symmetry and future modulation. */
  stop(fadeSeconds: number): void;
}

export interface AmbientOptions {
  destination: AudioNode;
  /** Fade-in time and final multiplier (before AMBIENT_LEVEL). */
  fadeSeconds: number;
  volume: number;
  mood: AmbientMood;
}

/**
 * Builds the ambient bed and starts its scheduler. One call allocates the
 * entire graph: 3 pad voices + 1 bass + 1 pluck voice through a shared
 * low-pass with a slow LFO, plus a feedback delay for the plucks.
 */
export const startAmbient = (ctx: AudioContext, options: AmbientOptions): AmbientHandle => {
  const spec = MOODS[options.mood];
  const stopped = { value: false };
  /** Extra voices that also need an explicit stop (the bass pulse LFO). */
  const extras: OscillatorNode[] = [];

  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, ctx.currentTime);
  out.gain.linearRampToValueAtTime(
    AMBIENT_LEVEL * Math.max(0, options.volume),
    ctx.currentTime + Math.max(0.01, options.fadeSeconds)
  );
  out.connect(options.destination);

  // Shared soft low-pass with a very slow brightness wobble.
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = spec.filterHz;
  filter.Q.value = 0.4;
  filter.connect(out);
  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 0.07;
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = spec.filterHz * 0.28;
  lfo.connect(lfoDepth);
  lfoDepth.connect(filter.frequency);
  lfo.start(0);

  // Three sustained pad voices; the scheduler retunes them per chord.
  const padVoices = [0, 1, 2].map((i) => {
    const osc = ctx.createOscillator();
    osc.type = i === 2 ? 'triangle' : 'sine';
    // Slight per-voice detune keeps the pad from feeling like a single tone.
    osc.detune.value = (i - 1) * 4;
    const gain = ctx.createGain();
    gain.gain.value = 0.32;
    osc.connect(gain);
    gain.connect(filter);
    osc.start(0);
    return osc;
  });

  // Bass voice (optional slow pulse for the dark mood).
  const bassOsc = ctx.createOscillator();
  bassOsc.type = 'sine';
  const bassGain = ctx.createGain();
  bassGain.gain.value = spec.pulseBass ? 0.22 : 0.16;
  bassOsc.connect(bassGain);
  bassGain.connect(out);
  bassOsc.start(0);
  if (spec.pulseBass) {
    const pulse = ctx.createOscillator();
    pulse.type = 'sine';
    pulse.frequency.value = 1.7;
    const pulseDepth = ctx.createGain();
    pulseDepth.gain.value = 0.1;
    pulse.connect(pulseDepth);
    pulseDepth.connect(bassGain.gain);
    pulse.start(0);
    extras.push(pulse);
  }

  // Sparse plucks echo through a feedback delay; one voice, retriggered.
  const pluckOsc = ctx.createOscillator();
  pluckOsc.type = 'triangle';
  const pluckGain = ctx.createGain();
  pluckGain.gain.value = 0;
  const delay = ctx.createDelay(1.2);
  delay.delayTime.value = 0.42;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.34;
  const wet = ctx.createGain();
  wet.gain.value = 0.4;
  pluckOsc.connect(pluckGain);
  pluckGain.connect(filter);
  pluckGain.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(wet);
  wet.connect(out);
  pluckOsc.start(0);

  let chordIndex = 0;
  let nextChordAt = ctx.currentTime + 0.05;
  let nextPluckAt = ctx.currentTime + 2.5;

  const scheduleChord = (at: number): void => {
    const chord = spec.chords[chordIndex % spec.chords.length] as number[];
    for (let i = 0; i < padVoices.length; i++) {
      const voice = padVoices[i] as OscillatorNode;
      const note = chord[i] ?? chord[chord.length - 1] ?? 60;
      // Glide into the new chord: soft, muddy edge — exactly what a pad wants.
      voice.frequency.setTargetAtTime(midiToHz(note), Math.max(ctx.currentTime, at - 0.6), 0.5);
    }
    const bassNote = spec.bass[chordIndex % spec.bass.length] ?? 36;
    bassOsc.frequency.setTargetAtTime(midiToHz(bassNote), Math.max(ctx.currentTime, at - 0.6), 0.4);
    chordIndex += 1;
  };

  const schedulePluck = (at: number): void => {
    const notes = spec.pluckNotes;
    const note = notes[Math.floor(Math.random() * notes.length)] ?? 60;
    pluckOsc.frequency.setValueAtTime(midiToHz(note), at);
    const gain = pluckGain.gain;
    gain.cancelScheduledValues(at);
    gain.setValueAtTime(0.0001, at);
    gain.exponentialRampToValueAtTime(0.14, at + 0.012);
    gain.exponentialRampToValueAtTime(0.0001, at + 1.4);
  };

  scheduleChord(nextChordAt);
  nextChordAt += CHORD_SECONDS;

  const tick = (): void => {
    if (stopped.value) return;
    const now = ctx.currentTime;
    while (nextChordAt < now + SCHEDULE_AHEAD_S + CHORD_SECONDS) {
      scheduleChord(nextChordAt);
      nextChordAt += CHORD_SECONDS;
    }
    // A pluck every few seconds — sparse on purpose; silence is part of it.
    while (nextPluckAt < now + SCHEDULE_AHEAD_S) {
      schedulePluck(nextPluckAt);
      nextPluckAt += 2.5 + Math.random() * 3.5;
    }
  };
  const timer = setInterval(tick, 1000);
  tick();

  return {
    stop: (fadeSeconds: number) => {
      if (stopped.value) return;
      stopped.value = true;
      clearInterval(timer);
      const fade = Math.max(0.01, fadeSeconds);
      const now = ctx.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(out.gain.value, now);
      out.gain.linearRampToValueAtTime(0, now + fade);
      const stopAt = now + fade + 0.05;
      for (const voice of padVoices) voice.stop(stopAt);
      bassOsc.stop(stopAt);
      pluckOsc.stop(stopAt);
      lfo.stop(stopAt);
      for (const extra of extras) extra.stop(stopAt);
      // The delay tail keeps ringing under the fade; cut the echo path too.
      setTimeout(
        () => {
          try {
            out.disconnect();
          } catch {
            /* already disconnected */
          }
        },
        (fade + 0.2) * 1000
      );
    },
  };
};
