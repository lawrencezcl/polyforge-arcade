import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudio } from '@polyforge/engine-audio';

// --- hand-written fake Web Audio graph -----------------------------------------

class FakeParam {
  calls: Array<{ method: string; args: number[] }> = [];
  value = 0;
  setValueAtTime(v: number, t: number): void {
    this.calls.push({ method: 'setValueAtTime', args: [v, t] });
    this.value = v;
  }
  linearRampToValueAtTime(v: number, t: number): void {
    this.calls.push({ method: 'linearRampToValueAtTime', args: [v, t] });
  }
  exponentialRampToValueAtTime(v: number, t: number): void {
    this.calls.push({ method: 'exponentialRampToValueAtTime', args: [v, t] });
  }
  setTargetAtTime(v: number, t: number, tc: number): void {
    this.calls.push({ method: 'setTargetAtTime', args: [v, t, tc] });
    this.value = v;
  }
  cancelScheduledValues(t: number): void {
    this.calls.push({ method: 'cancelScheduledValues', args: [t] });
  }
  callsTo(method: string): Array<{ args: number[] }> {
    return this.calls.filter((c) => c.method === method);
  }
}

class FakeNode {
  kind: string;
  params: Record<string, FakeParam> = {};
  connections: FakeNode[] = [];
  onended: (() => void) | null = null;
  endedHandlers: Array<() => void> = [];
  constructor(
    public context: FakeAudioContext,
    kind: string
  ) {
    this.kind = kind;
  }
  paramConnections: FakeParam[] = [];
  connect(target: FakeNode | FakeParam): FakeNode | FakeParam {
    if (target instanceof FakeParam) {
      this.paramConnections.push(target);
      return target;
    }
    this.context?.connections.push([this, target]);
    this.connections.push(target);
    return target;
  }
  disconnect(): void {
    this.disconnected = true;
  }
  disconnected = false;
  addEventListener(type: string, handler: () => void): void {
    this.endedHandlers.push(handler);
  }
  param(name: string): FakeParam {
    const p = new FakeParam();
    this.params[name] = p;
    return p;
  }
}

class FakeBufferSource extends FakeNode {
  buffer: { duration: number } | null = null;
  loop = false;
  started: number[] = [];
  stopped: number[] = [];
  start(t?: number): void {
    this.started.push(t ?? 0);
  }
  stop(t?: number): void {
    this.stopped.push(t ?? 0);
  }
  end(): void {
    this.onended?.();
    for (const h of this.endedHandlers) h();
  }
}

class FakeOscillator extends FakeBufferSource {
  type: OscillatorType = 'sine';
  detune: FakeParam;
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'Oscillator');
    this.frequency = this.param('frequency');
    this.detune = this.param('detune');
  }
  frequency: FakeParam;
}

class FakeBufferSourceNode extends FakeBufferSource {
  playbackRate: FakeParam;
  constructor(ctx: FakeAudioContext) {
    super(ctx, 'BufferSource');
    this.playbackRate = this.param('playbackRate');
  }
}

class FakeAudioContext {
  currentTime = 0;
  sampleRate = 48000;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  destination = new FakeNode(null as unknown as FakeAudioContext, 'Destination');
  created: FakeNode[] = [];
  connections: Array<[FakeNode, FakeNode]> = [];
  resumeCalls = 0;
  closeCalls = 0;
  /** Durations handed out by decodeAudioData, popped in order. */
  decodedDurations: number[] = [];
  failDecodeWithEmpty = true;

  /** Adds AudioParam-style properties that match the real nodes' API surface. */
  private make(kind: string, params: Record<string, FakeParam>): FakeNode {
    const node = new FakeNode(this, kind);
    Object.assign(node, params);
    node.params = params;
    this.created.push(node);
    return node;
  }

  createGain(): FakeNode {
    return this.make('Gain', { gain: new FakeParam() });
  }
  createStereoPanner(): FakeNode {
    return this.make('StereoPanner', { pan: new FakeParam() });
  }
  createDynamicsCompressor(): FakeNode {
    return this.make('Compressor', {
      threshold: new FakeParam(),
      knee: new FakeParam(),
      ratio: new FakeParam(),
      attack: new FakeParam(),
      release: new FakeParam(),
    });
  }
  createBiquadFilter(): FakeNode {
    return this.make('BiquadFilter', { frequency: new FakeParam(), Q: new FakeParam() });
  }
  createDelay(maxDelayTime = 1): FakeNode {
    void maxDelayTime;
    return this.make('Delay', { delayTime: new FakeParam() });
  }
  createBufferSource(): FakeBufferSource {
    const node = new FakeBufferSourceNode(this);
    this.created.push(node);
    return node;
  }
  createOscillator(): FakeOscillator {
    const node = new FakeOscillator(this);
    this.created.push(node);
    return node;
  }
  createBuffer(
    channels: number,
    length: number,
    sampleRate: number
  ): { duration: number; getChannelData(ch: number): Float32Array } {
    return { duration: length / sampleRate, getChannelData: () => new Float32Array(Math.max(1, channels)) };
  }
  decodeAudioData(data: ArrayBuffer): Promise<{ duration: number }> {
    if (this.failDecodeWithEmpty && data.byteLength === 0) return Promise.reject(new Error('decode failed'));
    const duration = this.decodedDurations.shift() ?? 0.5;
    return Promise.resolve({ duration });
  }
  resume(): Promise<void> {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.closeCalls += 1;
    this.state = 'closed';
    return Promise.resolve();
  }
  byKind(kind: string): FakeNode[] {
    return this.created.filter((n) => n.kind === kind);
  }
  edgesFrom(node: FakeNode): FakeNode[] {
    return this.connections.filter(([a]) => a === node).map(([, b]) => b);
  }
}

type AnyContext = Record<string, unknown>;

const installFakeContext = (): FakeAudioContext => {
  const fake = new FakeAudioContext();
  (globalThis as AnyContext).AudioContext = function AudioContext(): FakeAudioContext {
    return fake;
  };
  return fake;
};

// --- storage fake ---------------------------------------------------------------

const makeStorage = (): {
  map: Map<string, string>;
  get(key: string): string | null;
  set(key: string, v: string): void;
} => {
  const map = new Map<string, string>();
  return { map, get: (key) => map.get(key) ?? null, set: (key, value) => void map.set(key, value) };
};

// --- helpers ---------------------------------------------------------------------

const busNodes = (fake: FakeAudioContext): Record<'master' | 'sfx' | 'music' | 'limiter', FakeNode> => {
  const gains = fake.byKind('Gain');
  return {
    master: gains[0] as FakeNode,
    sfx: gains[1] as FakeNode,
    music: gains[2] as FakeNode,
    limiter: fake.byKind('Compressor')[0] as FakeNode,
  };
};

let fake: FakeAudioContext;

beforeEach(() => {
  fake = installFakeContext();
});

afterEach(() => {
  delete (globalThis as AnyContext).AudioContext;
  vi.restoreAllMocks();
});

describe('createAudio', () => {
  // --- graph -------------------------------------------------------------------

  it('builds the sfx/music → master → limiter → destination graph lazily', async () => {
    const audio = createAudio();
    audio.unlock();
    audio.sfx('click');
    const nodes = busNodes(fake);
    expect(fake.edgesFrom(nodes.sfx)).toContain(nodes.master);
    expect(fake.edgesFrom(nodes.music)).toContain(nodes.master);
    expect(fake.edgesFrom(nodes.master)).toContain(nodes.limiter);
    expect(fake.edgesFrom(nodes.limiter)).toContain(fake.destination);
    const compressor = nodes.limiter.params['ratio'] as FakeParam;
    expect(compressor.value).toBeGreaterThanOrEqual(12);
  });

  // --- unlock gating -----------------------------------------------------------

  it('is completely silent before unlock and normal after', () => {
    const audio = createAudio();
    audio.sfx('coin');
    expect(fake.created.length).toBe(0); // not even a context was created
    audio.unlock();
    audio.sfx('coin');
    expect(fake.byKind('StereoPanner').length).toBe(1);
  });

  it('unlock is idempotent', () => {
    const audio = createAudio();
    audio.unlock();
    audio.unlock();
    expect(fake.resumeCalls).toBe(1);
    // Exactly one silent unlock buffer was played.
    expect(fake.byKind('BufferSource').length).toBe(1);
  });

  it('starts loops before unlock (silently) and they become audible after', () => {
    const audio = createAudio();
    const loop = audio.loop('wind');
    expect(fake.state).toBe('suspended');
    audio.unlock();
    expect(fake.state).toBe('running');
    loop.set({ volume: 0.4 });
    loop.stop();
    expect(fake.state).toBe('running');
  });

  // --- sfx pooling -------------------------------------------------------------

  it('rate-limits repeats of the same key but allows spaced or delayed shots', () => {
    const audio = createAudio();
    audio.unlock();
    audio.sfx('coin');
    audio.sfx('coin'); // within 30 ms → dropped
    expect(fake.byKind('StereoPanner').length).toBe(1);
    audio.sfx('coin', { delaySeconds: 0.05 }); // scheduled 50 ms later → allowed
    expect(fake.byKind('StereoPanner').length).toBe(2);
  });

  it('enforces the global concurrency cap of 24 voices', () => {
    const audio = createAudio();
    audio.unlock();
    for (let i = 0; i < 30; i++) audio.sfx(`generic_${i}`);
    expect(fake.byKind('StereoPanner').length).toBe(24);
  });

  it('retires voices on ended so the cap frees up', () => {
    const audio = createAudio();
    audio.unlock();
    for (let i = 0; i < 24; i++) audio.sfx(`generic_${i}`);
    const panner = fake.byKind('StereoPanner')[0] as FakeNode;
    // The first voice's designated source ends and disconnects the voice.
    const sources = fake.byKind('BufferSource').concat(fake.byKind('Oscillator'));
    expect(panner.disconnected).toBe(false);
    for (const source of sources) (source as FakeBufferSource).end();
    expect(panner.disconnected).toBe(true);
    for (let i = 24; i < 30; i++) audio.sfx(`more_${i}`);
    expect(fake.byKind('StereoPanner').length).toBe(30);
  });

  it('plays loaded samples with playbackRate pitch and a click-free envelope', async () => {
    const audio = createAudio();
    await audio.loadAudio('coin', new ArrayBuffer(8));
    audio.unlock();
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // pitch exactly 1
    audio.sfx('coin', { volume: 0.5, pitch: 2 });
    const source = fake.byKind('BufferSource')[1] as unknown as FakeBufferSourceNode;
    expect(source.buffer).not.toBeNull();
    expect(source.playbackRate.value).toBe(2);
    const gain = fake.byKind('Gain')[3] as FakeNode; // after master/sfx/music bus gains
    const ramps = (gain.params['gain'] as FakeParam).callsTo('linearRampToValueAtTime');
    expect(ramps[0]?.args[0]).toBeCloseTo(0.25); // perceptual v²
    expect(ramps[ramps.length - 1]?.args[0]).toBe(0.0001); // ends silent: no click
  });

  it('resolves loadAudio with the decoded sample so the asset store can expose it', async () => {
    const audio = createAudio();
    fake.decodedDurations = [0.5];
    const decoded = await audio.loadAudio('chime', new ArrayBuffer(8));
    expect(decoded.duration).toBe(0.5);
    audio.dispose();
    await expect(audio.loadAudio('chime', new ArrayBuffer(8))).rejects.toThrow('disposed');
  });

  it('adds ±6% random pitch only when the caller did not pin one', async () => {
    const audio = createAudio();
    await audio.loadAudio('hit', new ArrayBuffer(8));
    audio.unlock();
    vi.spyOn(Math, 'random').mockReturnValue(0); // -6%
    audio.sfx('hit');
    const low = (fake.byKind('BufferSource')[1] as unknown as FakeBufferSourceNode).playbackRate.value;
    vi.spyOn(Math, 'random').mockReturnValue(0.999999);
    audio.sfx('hit', { delaySeconds: 0.05 });
    const high = (fake.byKind('BufferSource')[2] as unknown as FakeBufferSourceNode).playbackRate.value;
    expect(low).toBeCloseTo(0.94, 5);
    expect(high).toBeCloseTo(1.06, 5);
  });

  it('overwrites a reloaded sample key', async () => {
    const audio = createAudio();
    fake.decodedDurations = [0.2, 0.8];
    await audio.loadAudio('boom', new ArrayBuffer(8));
    await audio.loadAudio('boom', new ArrayBuffer(8));
    audio.unlock();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    audio.sfx('boom');
    const source = fake.byKind('BufferSource')[1] as unknown as FakeBufferSourceNode;
    expect(source.buffer?.duration).toBe(0.8);
  });

  it('rejects when decoding fails', async () => {
    const audio = createAudio();
    await expect(audio.loadAudio('bad', new ArrayBuffer(0))).rejects.toThrow('decode failed');
  });

  // --- synth families ----------------------------------------------------------

  it('synthesises one-shots from the key family when no sample exists', () => {
    const audio = createAudio();
    audio.unlock();
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // pitch 1
    audio.sfx('coin_pickup');
    const oscs = fake.byKind('Oscillator') as unknown as FakeOscillator[];
    // coin = a two-note bright arpeggio around 988/1319 Hz.
    expect(oscs.length).toBeGreaterThanOrEqual(2);
    expect(oscs[0]?.frequency.value).toBeCloseTo(988, 0);
    expect(oscs[1]?.frequency.value).toBeCloseTo(1319, 0);
  });

  it('maps noise families to filtered noise and unknown keys to a generic blip', () => {
    const audio = createAudio();
    audio.unlock();
    audio.sfx('hit_wood');
    expect(fake.byKind('BiquadFilter').length).toBeGreaterThanOrEqual(1);
    expect(fake.byKind('Oscillator').length).toBeGreaterThanOrEqual(1); // thump under the noise
    const filtersBefore = fake.byKind('BiquadFilter').length;
    const oscsBefore = fake.byKind('Oscillator').length;
    audio.sfx('totally-unknown-key');
    // generic = one sine + one noise band
    expect(fake.byKind('BiquadFilter').length).toBe(filtersBefore + 1);
    expect(fake.byKind('Oscillator').length).toBe(oscsBefore + 1);
  });

  it('scales synth pitch with the pitch option', () => {
    const audio = createAudio();
    audio.unlock();
    audio.sfx('jump', { pitch: 2 });
    const osc = fake.byKind('Oscillator')[0] as unknown as FakeOscillator;
    expect(osc.frequency.value).toBeCloseTo(440, 0); // 220 * 2
  });

  // --- music -------------------------------------------------------------------

  const loadTwo = async () => {
    const audio = createAudio();
    await audio.loadAudio('trackA', new ArrayBuffer(8));
    await audio.loadAudio('trackB', new ArrayBuffer(8));
    audio.unlock();
    return audio;
  };

  it('cross-fades between tracks over the requested time', async () => {
    const audio = await loadTwo();
    audio.music('trackA', { fadeSeconds: 2 });
    audio.music('trackB'); // default 1.5 s fade
    const gains = fake.byKind('Gain').slice(3); // after master/sfx/music
    const deckA = gains[0] as FakeNode;
    const deckB = gains[1] as FakeNode;
    const aRamps = (deckA.params['gain'] as FakeParam).callsTo('linearRampToValueAtTime');
    const bRamps = (deckB.params['gain'] as FakeParam).callsTo('linearRampToValueAtTime');
    expect(aRamps[0]?.args).toEqual([1, 2]); // fades in over 2 s
    expect(aRamps[1]?.args).toEqual([0, 1.5]); // then fades out over the default 1.5 s
    expect(bRamps[0]?.args).toEqual([1, 1.5]); // fades in over the default
    const deckASource = fake.byKind('BufferSource')[1] as unknown as FakeBufferSource;
    expect(deckASource.stopped.length).toBeGreaterThan(0);
  });

  it('does not restart the same track and fades out with null', async () => {
    const audio = await loadTwo();
    audio.unlock();
    const before = fake.byKind('BufferSource').length; // the unlock blip
    audio.music('trackA');
    audio.music('trackA');
    expect(fake.byKind('BufferSource').length).toBe(before + 1);
    audio.music(null, { fadeSeconds: 0.5 });
    const deck = fake.byKind('Gain')[3] as FakeNode;
    const outRamp = (deck.params['gain'] as FakeParam).callsTo('linearRampToValueAtTime');
    expect(outRamp[outRamp.length - 1]?.args).toEqual([0, 0.5]);
    // After fading out, the same key can start again.
    audio.music('trackA');
    expect(fake.byKind('BufferSource').length).toBe(before + 2);
  });

  it('falls back to a synth bed for keys that have no sample', async () => {
    const audio = await loadTwo();
    const before = fake.byKind('BufferSource').length;
    audio.music('missing-track'); // no deck source, but the ambient bed plays
    expect(fake.byKind('BufferSource').length).toBe(before);
    expect(fake.byKind('Oscillator').length).toBeGreaterThan(0);
    audio.music(null); // stop the bed (clears its scheduler)
  });

  it('drops music requests before unlock', async () => {
    const audio = createAudio();
    await audio.loadAudio('trackA', new ArrayBuffer(8));
    audio.music('trackA');
    expect(fake.byKind('BufferSource').length).toBe(0);
  });

  // --- loops -------------------------------------------------------------------

  it('builds synth beds per family and re-pitches them without new nodes', () => {
    const audio = createAudio();
    audio.unlock();
    const loop = audio.loop('roll');
    expect(fake.byKind('BiquadFilter').length).toBe(1);
    const nodesBefore = fake.created.length;
    loop.set({ pitch: 2 });
    const filter = fake.byKind('BiquadFilter')[0] as FakeNode;
    expect((filter.params['frequency'] as FakeParam).value).toBeCloseTo(800); // 400 * 2
    loop.set({ volume: 0.5, pan: -0.5 });
    expect(fake.created.length).toBe(nodesBefore); // modulation allocates nothing
  });

  it('maps engine to detuned saws, hum to a low sine, fire to noise', () => {
    const audio = createAudio();
    audio.unlock();
    audio.loop('engine');
    const saws = fake.byKind('Oscillator') as unknown as FakeOscillator[];
    expect(saws.length).toBe(2);
    expect(saws[0]?.type).toBe('sawtooth');
    expect(saws[0]?.frequency.value).toBeCloseTo(60, 0);
    const oscsAfterSaws = fake.byKind('Oscillator').length;
    audio.loop('hum');
    const hum = fake.byKind('Oscillator')[2] as unknown as FakeOscillator;
    expect(hum.type).toBe('sine');
    expect(hum.frequency.value).toBeCloseTo(55, 0);
    expect(fake.byKind('Oscillator').length).toBe(oscsAfterSaws + 2); // hum = fundamental + octave
    const noiseSourcesAfterSaws = fake.byKind('BufferSource').length;
    audio.loop('fire');
    expect(fake.byKind('BufferSource').length).toBe(noiseSourcesAfterSaws + 1);
  });

  it('loops with a loaded sample use the sample and follow pitch', async () => {
    const audio = createAudio();
    await audio.loadAudio('rolling', new ArrayBuffer(8));
    audio.unlock();
    const loop = audio.loop('rolling');
    const source = fake.byKind('BufferSource')[1] as unknown as FakeBufferSourceNode; // [0] = unlock blip
    expect(source.loop).toBe(true);
    loop.set({ pitch: 1.5 });
    expect(source.playbackRate.value).toBeCloseTo(1.5);
  });

  it('stop is idempotent and fades by default 0.05 s', () => {
    const audio = createAudio();
    audio.unlock();
    const loop = audio.loop('wind');
    loop.stop();
    const gain = fake.byKind('Gain')[3] as FakeNode;
    const calls = (gain.params['gain'] as FakeParam).calls;
    const stopCalls = calls.filter((c) => c.method === 'linearRampToValueAtTime').length;
    loop.stop();
    loop.stop(1);
    const stopCallsAfter = (gain.params['gain'] as FakeParam).callsTo('linearRampToValueAtTime').length;
    expect(stopCallsAfter).toBe(stopCalls);
    const source = fake.byKind('BufferSource')[1] as unknown as FakeBufferSource;
    expect(source.stopped.length).toBe(1);
  });

  it('stops the oldest loop past the cap of 8', () => {
    const audio = createAudio();
    audio.unlock();
    const loops = Array.from({ length: 9 }, (_, i) => audio.loop(`roll_${i}`));
    // [0] is the unlock blip; [1] is the first loop's noise source.
    const firstLoopSource = fake.byKind('BufferSource')[1] as unknown as FakeBufferSource;
    expect(firstLoopSource.stopped.length).toBe(1); // evicted
    // The 9th loop is still alive and controllable.
    loops[8]?.set({ volume: 0.3 });
    expect(fake.byKind('Gain').length).toBeGreaterThan(0);
  });

  // --- volume / mute / persistence ----------------------------------------------

  it('stores user volume 0..1 but applies a perceptual v² curve', () => {
    const audio = createAudio();
    audio.unlock();
    audio.setVolume('master', 0.5);
    audio.setVolume('sfx', 0.25);
    expect(audio.getVolume('master')).toBe(0.5);
    const nodes = busNodes(fake);
    expect((nodes.master.params['gain'] as FakeParam).value).toBeCloseTo(0.25);
    expect((nodes.sfx.params['gain'] as FakeParam).value).toBeCloseTo(0.0625, 5);
  });

  it('clamps volume and mutes through the master bus', () => {
    const audio = createAudio();
    audio.unlock();
    audio.setVolume('music', 7);
    expect(audio.getVolume('music')).toBe(1);
    audio.setMuted(true);
    expect(audio.isMuted()).toBe(true);
    const nodes = busNodes(fake);
    expect((nodes.master.params['gain'] as FakeParam).value).toBe(0);
    audio.setMuted(false);
    expect((nodes.master.params['gain'] as FakeParam).value).toBeCloseTo(1);
  });

  it('persists volume and mute and restores them on the next instance', () => {
    const storage = makeStorage();
    const audio = createAudio({ storage });
    audio.setVolume('sfx', 0.7);
    audio.setMuted(true);
    expect(storage.map.get('polyforge.audio.volume.sfx')).toBe('0.7');
    expect(storage.map.get('polyforge.audio.muted')).toBe('1');

    const reborn = createAudio({ storage });
    expect(reborn.getVolume('sfx')).toBe(0.7);
    expect(reborn.isMuted()).toBe(true);
    expect(reborn.getVolume('master')).toBe(1);
  });

  it('survives a storage that throws', () => {
    const throwing = {
      get: () => {
        throw new Error('boom');
      },
      set: () => {
        throw new Error('boom');
      },
    };
    const audio = createAudio({ storage: throwing });
    expect(() => audio.setVolume('master', 0.3)).not.toThrow();
    expect(audio.getVolume('master')).toBe(0.3);
  });

  // --- ambient music fallback ----------------------------------------------------

  describe('createAudio ambient music fallback', () => {
    const midiToHz = (note: number): number => 440 * Math.pow(2, (note - 69) / 12);

    it('synthesises an ambient bed when the key has no sample', () => {
      const audio = createAudio();
      audio.unlock();
      const oscsBefore = fake.byKind('Oscillator').length;
      const filtersBefore = fake.byKind('BiquadFilter').length;
      audio.music('golf_daily', { fadeSeconds: 2 });
      // pad x3 + bass + pluck + filter LFO; one shared low-pass; a pluck delay.
      expect(fake.byKind('Oscillator').length).toBe(oscsBefore + 6);
      expect(fake.byKind('BiquadFilter').length).toBe(filtersBefore + 1);
      expect(fake.byKind('Delay').length).toBe(1);
      // The bed's own gain fades in to the quiet wallpaper level (0.25 * v²).
      const gains = fake.byKind('Gain');
      const out = gains[3] as FakeNode; // after master/sfx/music
      const ramps = (out.params['gain'] as FakeParam).callsTo('linearRampToValueAtTime');
      expect(ramps[0]?.args[0]).toBeCloseTo(0.25, 5);
      expect(ramps[0]?.args[1]).toBe(2);
      audio.music(null); // clear the scheduler
    });

    it('scales the bed with the requested volume', () => {
      const audio = createAudio();
      audio.unlock();
      audio.music('menu_theme', { volume: 0.5 });
      const out = fake.byKind('Gain')[3] as FakeNode;
      const ramps = (out.params['gain'] as FakeParam).callsTo('linearRampToValueAtTime');
      expect(ramps[0]?.args[0]).toBeCloseTo(0.25 * 0.25, 5);
      audio.music(null);
    });

    it('picks the mood from the key tokens (warm vs dark)', () => {
      const audio = createAudio();
      audio.unlock();
      const before = fake.byKind('Oscillator').length;
      audio.music('golf_daily'); // warm: C-major opening, C bass
      const warmPad = fake.byKind('Oscillator')[before + 1] as unknown as FakeOscillator;
      const warmBass = fake.byKind('Oscillator')[before + 4] as unknown as FakeOscillator;
      expect(warmPad.frequency.callsTo('setTargetAtTime')[0]?.args[0]).toBeCloseTo(midiToHz(60), 1);
      expect(warmBass.frequency.callsTo('setTargetAtTime')[0]?.args[0]).toBeCloseTo(midiToHz(36), 1);
      audio.music(null);

      const beforeDark = fake.byKind('Oscillator').length;
      audio.unlock();
      audio.music('night_race'); // dark: A-minor opening, A bass, pulsing
      const darkPad = fake.byKind('Oscillator')[beforeDark + 1] as unknown as FakeOscillator;
      const darkBass = fake.byKind('Oscillator')[beforeDark + 4] as unknown as FakeOscillator;
      expect(darkPad.frequency.callsTo('setTargetAtTime')[0]?.args[0]).toBeCloseTo(midiToHz(57), 1);
      expect(darkBass.frequency.callsTo('setTargetAtTime')[0]?.args[0]).toBeCloseTo(midiToHz(33), 1);
      // The dark mood routes a slow LFO into the bass gain for the pulse.
      expect(fake.byKind('Gain').some((g) => g.paramConnections.length > 0)).toBe(true);
      audio.music(null);
    });

    it('cross-fades between beds and does not restart the same one', () => {
      const audio = createAudio();
      audio.unlock();
      audio.music('golf_daily');
      const afterFirst = fake.byKind('Oscillator').length;
      audio.music('golf_daily');
      expect(fake.byKind('Oscillator').length).toBe(afterFirst); // same key → untouched
      audio.music('night_city');
      expect(fake.byKind('Oscillator').length).toBeGreaterThan(afterFirst); // new bed built
      // The first bed fades out over the default 1.5 s.
      const firstOut = fake.byKind('Gain')[3] as FakeNode;
      const ramps = (firstOut.params['gain'] as FakeParam).callsTo('linearRampToValueAtTime');
      expect(ramps[ramps.length - 1]?.args).toEqual([0, 1.5]);
      audio.music(null);
    });

    it('music(null) stops the bed and clears the scheduler timer', async () => {
      vi.useFakeTimers();
      const audio = createAudio();
      audio.unlock();
      audio.music('menu_theme');
      expect(vi.getTimerCount()).toBe(1); // the scheduler interval
      audio.music(null);
      // Only the one-shot disconnect cleanup remains; let it run.
      vi.advanceTimersByTime(2000);
      expect(vi.getTimerCount()).toBe(0);
      // All bed voices were told to stop.
      const oscs = fake.byKind('Oscillator');
      const stopped = oscs.filter((o) => (o as unknown as FakeBufferSource).stopped.length > 0);
      expect(stopped.length).toBe(oscs.length);
    });

    it('dispose stops the bed and clears the scheduler timer', async () => {
      vi.useFakeTimers();
      const audio = createAudio();
      audio.unlock();
      audio.music('menu_theme');
      expect(vi.getTimerCount()).toBe(1); // the scheduler interval
      audio.dispose();
      // Only the one-shot disconnect cleanup remains; let it run.
      vi.advanceTimersByTime(1500);
      expect(vi.getTimerCount()).toBe(0);
      expect(fake.closeCalls).toBe(1);
    });

    it('uses the loaded sample instead of the synth bed', async () => {
      const audio = createAudio();
      await audio.loadAudio('theme', new ArrayBuffer(8));
      audio.unlock();
      const oscsBefore = fake.byKind('Oscillator').length;
      audio.music('theme');
      expect(fake.byKind('BufferSource').length).toBeGreaterThan(1); // unlock blip + deck
      expect(fake.byKind('Oscillator').length).toBe(oscsBefore); // no bed
      audio.music(null);
    });
  });

  // --- dispose -------------------------------------------------------------------

  it('stops everything and closes the context on dispose', async () => {
    const audio = createAudio();
    await audio.loadAudio('trackA', new ArrayBuffer(8));
    audio.unlock();
    audio.loop('wind');
    audio.music('trackA');
    audio.dispose();
    expect(fake.closeCalls).toBe(1);
    audio.sfx('coin');
    audio.loop('hum').stop();
    const nodesAfter = fake.created.length;
    audio.sfx('coin');
    expect(fake.created.length).toBe(nodesAfter);
  });

  it('works when no AudioContext exists (headless Node)', async () => {
    delete (globalThis as AnyContext).AudioContext;
    const audio = createAudio();
    expect(() => {
      audio.unlock();
      audio.sfx('coin');
      audio.loop('wind').stop();
      audio.music('trackA');
    }).not.toThrow();
    await expect(audio.loadAudio('x', new ArrayBuffer(1))).rejects.toThrow('Web Audio');
    expect(audio.getVolume('master')).toBe(1);
  });
});
