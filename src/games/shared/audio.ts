export class SoundFX {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainVal: number,
    delay = 0,
  ): void {
    if (this.muted || typeof window === 'undefined') return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime + delay;
    const jitter = 0.92 + Math.random() * 0.16;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq * jitter), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(35, endFreq * jitter), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public click(): void {
    this.playTone(520, 680, 0.06, 'triangle', 0.08);
  }

  public jump(): void {
    this.playTone(220, 480, 0.14, 'triangle', 0.12);
  }

  public land(): void {
    this.playTone(130, 65, 0.09, 'sine', 0.12);
  }

  public pickup(): void {
    this.playTone(580, 920, 0.12, 'sine', 0.11);
  }

  public hit(): void {
    this.playTone(190, 70, 0.11, 'sawtooth', 0.13);
  }

  public explosion(): void {
    this.playTone(150, 38, 0.32, 'sawtooth', 0.18);
    this.playTone(95, 36, 0.28, 'triangle', 0.16, 0.03);
  }

  public portal(): void {
    this.playTone(340, 820, 0.22, 'sine', 0.12);
    this.playTone(510, 1020, 0.22, 'triangle', 0.08, 0.05);
  }

  public build(): void {
    this.playTone(260, 420, 0.11, 'square', 0.07);
    this.playTone(420, 560, 0.11, 'triangle', 0.09, 0.06);
  }

  public sonar(): void {
    this.playTone(760, 740, 0.35, 'sine', 0.1);
  }

  public victory(): void {
    this.playTone(440, 440, 0.12, 'triangle', 0.12, 0);
    this.playTone(554, 554, 0.12, 'triangle', 0.12, 0.1);
    this.playTone(659, 659, 0.16, 'triangle', 0.14, 0.2);
    this.playTone(880, 880, 0.28, 'sine', 0.14, 0.32);
  }

  public defeat(): void {
    this.playTone(360, 300, 0.15, 'sawtooth', 0.1, 0);
    this.playTone(280, 180, 0.25, 'sawtooth', 0.11, 0.14);
  }

  public playClick(): void {
    this.click();
  }

  public playJump(): void {
    this.jump();
  }

  public playPickup(): void {
    this.pickup();
  }

  public playHurt(): void {
    this.hit();
  }

  public playCrash(intensity = 1): void {
    const clamped = Math.max(0.25, Math.min(1.4, intensity));
    this.playTone(150, 42, 0.22 * clamped, 'sawtooth', 0.13 * clamped);
  }

  public playWin(): void {
    this.victory();
  }

  public playDash(): void {
    this.playTone(260, 620, 0.12, 'triangle', 0.1);
  }

  public playShoot(): void {
    this.playTone(540, 210, 0.09, 'square', 0.08);
  }
}
