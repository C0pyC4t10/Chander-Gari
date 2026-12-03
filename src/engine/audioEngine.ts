import type { AudioMixerConfig, TerrainSurface } from '../types/vehicle';

/**
 * 100% Procedural Web Audio Engine for the Chander Gari in Marine Drive:
 * - Multi-oscillator vintage 4-cylinder diesel chug synced to RPM & throttle load
 * - Metallic diesel valve/injector clatter + warm asymmetric exhaust saturation
 * - Gear-shift mechanical clunk & pneumatic transient
 * - Iconic Bangladeshi multi-tone highway horn (3 selectable horn styles)
 * - Velocity-sensitive metallic leaf-spring suspension creaks
 * - Surface-adaptive tire grit (asphalt hum, beach sand hiss, hill gravel crackle)
 * - Continuous Bay of Bengal coastal surf & ocean breeze ambience
 */
export class ChanderGariAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Diesel engine graph
  private engineBus: GainNode | null = null;
  private primaryOsc: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;
  private exhaustRumbleGain: GainNode | null = null;
  private clatterGain: GainNode | null = null;
  private clatterModOsc: OscillatorNode | null = null;
  private clatterModGain: GainNode | null = null;

  // Tire grit & surface noise graph
  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;

  // Ocean surf ambience graph
  private oceanGain: GainNode | null = null;
  private oceanFilter: BiquadFilterNode | null = null;

  // Horn graph
  private hornOscA: OscillatorNode | null = null;
  private hornOscB: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private hornActive = false;
  private hornStepTimer = 0;
  private hornStepIdx = 0;

  private config: AudioMixerConfig;
  private isReady = false;
  private lastCreakTime = 0;

  constructor(initialConfig: AudioMixerConfig) {
    this.config = { ...initialConfig };
  }

  public isRunning(): boolean {
    return this.isReady && this.ctx !== null && this.ctx.state === 'running';
  }

  public isHornPlaying(): boolean {
    return this.hornActive;
  }

  private createSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
    const samples = 256;
    const buf = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buf);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      // Asymmetric warm diesel combustion clip
      curve[i] = Math.tanh(x * amount + 0.12 * x * x);
    }
    return curve;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds = 3): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Warm pink-ish noise via simple 3-tap filter for organic sand/surf/clatter
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.18) * 1.4;
    }
    return buffer;
  }

  /**
   * Unlocks and constructs the Web Audio synthesis graph upon user interaction.
   */
  public unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.buildGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private buildGraph(ctx: AudioContext) {
    const master = ctx.createGain();
    master.gain.value = this.config.muted ? 0 : this.config.masterVolume;
    master.connect(ctx.destination);
    this.masterGain = master;

    const noiseBuffer = this.createNoiseBuffer(ctx, 3);

    // -------------------------------------------------------------------------
    // 1. VINTAGE 4-CYLINDER DIESEL ENGINE SYNTHESIZER
    // -------------------------------------------------------------------------
    const engineBus = ctx.createGain();
    engineBus.gain.value = this.config.engineVolume * 0.36;
    engineBus.connect(master);
    this.engineBus = engineBus;

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.createSaturationCurve(3.4);
    shaper.oversample = '2x';

    const exhaustFilter = ctx.createBiquadFilter();
    exhaustFilter.type = 'lowpass';
    exhaustFilter.frequency.value = 185;
    exhaustFilter.Q.value = 3.2;
    this.exhaustFilter = exhaustFilter;

    // Resonant exhaust muffler warmth
    const mufflerPeak = ctx.createBiquadFilter();
    mufflerPeak.type = 'peaking';
    mufflerPeak.frequency.value = 92;
    mufflerPeak.Q.value = 2.0;
    mufflerPeak.gain.value = 9;

    const primaryOsc = ctx.createOscillator();
    primaryOsc.type = 'sawtooth';
    primaryOsc.frequency.value = 26; // ~780 RPM 4-cyl firing rate
    this.primaryOsc = primaryOsc;

    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.value = 13;
    this.subOsc = subOsc;

    const exhaustRumbleGain = ctx.createGain();
    exhaustRumbleGain.gain.value = 0.65;
    this.exhaustRumbleGain = exhaustRumbleGain;

    primaryOsc.connect(shaper);
    subOsc.connect(exhaustRumbleGain);
    exhaustRumbleGain.connect(shaper);
    shaper.connect(exhaustFilter);
    exhaustFilter.connect(mufflerPeak);
    mufflerPeak.connect(engineBus);

    // Metallic diesel injector/valve clatter modulated at cylinder firing rate
    const clatterNoise = ctx.createBufferSource();
    clatterNoise.buffer = noiseBuffer;
    clatterNoise.loop = true;

    const clatterBand = ctx.createBiquadFilter();
    clatterBand.type = 'bandpass';
    clatterBand.frequency.value = 1350;
    clatterBand.Q.value = 2.4;

    const clatterVca = ctx.createGain();
    clatterVca.gain.value = 0.08;

    const clatterModOsc = ctx.createOscillator();
    clatterModOsc.type = 'square';
    clatterModOsc.frequency.value = 26;
    this.clatterModOsc = clatterModOsc;

    const clatterModGain = ctx.createGain();
    clatterModGain.gain.value = 0.08;
    this.clatterModGain = clatterModGain;

    const clatterOutGain = ctx.createGain();
    clatterOutGain.gain.value = this.config.dieselClatter * 0.45;
    this.clatterGain = clatterOutGain;

    clatterModOsc.connect(clatterModGain);
    clatterModGain.connect(clatterVca.gain);
    clatterNoise.connect(clatterBand);
    clatterBand.connect(clatterVca);
    clatterVca.connect(clatterOutGain);
    clatterOutGain.connect(engineBus);

    primaryOsc.start();
    subOsc.start();
    clatterModOsc.start();
    clatterNoise.start();

    // -------------------------------------------------------------------------
    // 2. SURFACE-ADAPTIVE TIRE GRIT & ROLLING NOISE
    // -------------------------------------------------------------------------
    const tireSource = ctx.createBufferSource();
    tireSource.buffer = noiseBuffer;
    tireSource.loop = true;

    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 420;
    tireFilter.Q.value = 0.9;
    this.tireFilter = tireFilter;

    const tireGain = ctx.createGain();
    tireGain.gain.value = 0;
    this.tireGain = tireGain;

    tireSource.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(master);
    tireSource.start();

    // -------------------------------------------------------------------------
    // 3. BAY OF BENGAL OCEAN SURF & COASTAL WIND AMBIENCE
    // -------------------------------------------------------------------------
    const oceanSource = ctx.createBufferSource();
    oceanSource.buffer = noiseBuffer;
    oceanSource.loop = true;

    const oceanFilter = ctx.createBiquadFilter();
    oceanFilter.type = 'lowpass';
    oceanFilter.frequency.value = 340;
    oceanFilter.Q.value = 0.7;
    this.oceanFilter = oceanFilter;

    const oceanGain = ctx.createGain();
    oceanGain.gain.value = this.config.oceanVolume * 0.14;
    this.oceanGain = oceanGain;

    // Slow Cox's Bazar wave-wash LFO
    const surfLfo = ctx.createOscillator();
    surfLfo.type = 'sine';
    surfLfo.frequency.value = 0.14;
    const surfLfoDepth = ctx.createGain();
    surfLfoDepth.gain.value = 180;
    surfLfo.connect(surfLfoDepth);
    surfLfoDepth.connect(oceanFilter.frequency);

    oceanSource.connect(oceanFilter);
    oceanFilter.connect(oceanGain);
    oceanGain.connect(master);

    oceanSource.start();
    surfLfo.start();

    // -------------------------------------------------------------------------
    // 4. ICONIC MULTI-TONE BANGLADESHI HIGHWAY HORN
    // -------------------------------------------------------------------------
    const hornOscA = ctx.createOscillator();
    hornOscA.type = 'sawtooth';
    hornOscA.frequency.value = 349.23; // F4
    this.hornOscA = hornOscA;

    const hornOscB = ctx.createOscillator();
    hornOscB.type = 'sawtooth';
    hornOscB.frequency.value = 440.0; // A4
    this.hornOscB = hornOscB;

    const hornFormant = ctx.createBiquadFilter();
    hornFormant.type = 'bandpass';
    hornFormant.frequency.value = 920;
    hornFormant.Q.value = 1.9;

    const hornGain = ctx.createGain();
    hornGain.gain.value = 0;
    this.hornGain = hornGain;

    hornOscA.connect(hornFormant);
    hornOscB.connect(hornFormant);
    hornFormant.connect(hornGain);
    hornGain.connect(master);

    hornOscA.start();
    hornOscB.start();

    this.isReady = true;
  }

  public setConfig(next: AudioMixerConfig) {
    this.config = { ...next };
    if (!this.ctx || !this.isReady) return;
    const now = this.ctx.currentTime;
    this.masterGain?.gain.setTargetAtTime(next.muted ? 0 : next.masterVolume, now, 0.04);
    this.engineBus?.gain.setTargetAtTime(next.engineVolume * 0.36, now, 0.04);
    this.exhaustRumbleGain?.gain.setTargetAtTime(0.25 + next.exhaustRumble * 0.95, now, 0.04);
    this.clatterGain?.gain.setTargetAtTime(next.dieselClatter * 0.48, now, 0.04);
    this.oceanGain?.gain.setTargetAtTime(next.oceanVolume * 0.14, now, 0.08);
  }

  public setHornActive(active: boolean) {
    if (active) this.unlock();
    this.hornActive = active;
    if (!this.ctx || !this.isReady || !this.hornGain) return;

    const now = this.ctx.currentTime;
    if (active) {
      this.hornStepTimer = 0;
      this.hornStepIdx = 0;
      this.applyHornPitch(now);
      this.hornGain.gain.setTargetAtTime(0.32, now, 0.015);
    } else {
      this.hornGain.gain.setTargetAtTime(0, now, 0.03);
    }
  }

  private applyHornPitch(now: number) {
    if (!this.hornOscA || !this.hornOscB) return;

    if (this.config.hornStyle === 'melodic') {
      // Classic Bangladeshi highway musical multi-reed air horn cadence!
      const notes = [
        [349.23, 440.0], // F4 + A4
        [440.0, 523.25], // A4 + C5
        [523.25, 659.25], // C5 + E5
        [440.0, 523.25], // A4 + C5
        [392.0, 493.88], // G4 + B4
        [440.0, 523.25], // A4 + C5
      ];
      const [fA, fB] = notes[this.hornStepIdx % notes.length];
      this.hornOscA.frequency.setTargetAtTime(fA, now, 0.012);
      this.hornOscB.frequency.setTargetAtTime(fB, now, 0.012);
    } else if (this.config.hornStyle === 'twin-reed') {
      // Classic rugged Bangladeshi Jeep twin-reed blast
      this.hornOscA.frequency.setTargetAtTime(370, now, 0.01);
      this.hornOscB.frequency.setTargetAtTime(448, now, 0.01);
    } else {
      // Deep Bandarban mountain air horn
      this.hornOscA.frequency.setTargetAtTime(278, now, 0.018);
      this.hornOscB.frequency.setTargetAtTime(416, now, 0.018);
    }
  }

  /**
   * Fires a realistic mechanical gearbox clunk when shifting gears.
   */
  public playGearShift() {
    if (!this.ctx || !this.isReady || !this.masterGain || this.config.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);

    gain.gain.setValueAtTime(0.22 * this.config.fxVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /**
   * Fires a velocity-sensitive metallic leaf-spring suspension creak & bump thud.
   */
  public triggerSuspensionCreak(intensity: number) {
    if (!this.ctx || !this.isReady || !this.masterGain || this.config.muted) return;
    if (intensity < 0.12 || this.config.fxVolume < 0.02) return;

    const now = this.ctx.currentTime;
    if (now - this.lastCreakTime < 0.22) return;
    this.lastCreakTime = now;

    // Low leaf-spring bump thump
    const thudOsc = this.ctx.createOscillator();
    const thudGain = ctxGain(this.ctx, 0.26 * intensity * this.config.fxVolume);
    thudOsc.type = 'sine';
    thudOsc.frequency.setValueAtTime(84, now);
    thudOsc.frequency.exponentialRampToValueAtTime(32, now + 0.14);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thudOsc.connect(thudGain);
    thudGain.connect(this.masterGain);
    thudOsc.start(now);
    thudOsc.stop(now + 0.17);

    // Metallic leaf-spring iron squeak/groan
    const creakOsc = this.ctx.createOscillator();
    const creakFilter = this.ctx.createBiquadFilter();
    creakFilter.type = 'bandpass';
    creakFilter.frequency.value = 620 + Math.random() * 240;
    creakFilter.Q.value = 9;

    const creakGain = ctxGain(this.ctx, 0.09 * intensity * this.config.fxVolume);
    creakOsc.type = 'sawtooth';
    creakOsc.frequency.setValueAtTime(215 + Math.random() * 60, now);
    creakOsc.frequency.linearRampToValueAtTime(165, now + 0.18);
    creakGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    creakOsc.connect(creakFilter);
    creakFilter.connect(creakGain);
    creakGain.connect(this.masterGain);
    creakOsc.start(now);
    creakOsc.stop(now + 0.23);
  }

  /**
   * Continuous per-frame modulation synced to RPM, load, surface, speed, and horn cadence.
   */
  public update(
    dt: number,
    rpm: number,
    throttle: number,
    speedKmh: number,
    surface: TerrainSurface,
    avgSlip: number,
  ) {
    if (!this.ctx || !this.isReady) return;
    const now = this.ctx.currentTime;

    // 4-cylinder 4-stroke firing frequency = (RPM / 60) * 2
    const firingHz = Math.max(16, (rpm / 60) * 2 * this.config.enginePitch);
    this.primaryOsc?.frequency.setTargetAtTime(firingHz, now, 0.03);
    this.subOsc?.frequency.setTargetAtTime(firingHz * 0.5, now, 0.03);
    this.clatterModOsc?.frequency.setTargetAtTime(firingHz, now, 0.03);

    // Exhaust filter opens dramatically under heavy diesel throttle load & exhaust rumble knob
    const cutoff =
      115 +
      (rpm / 4200) * 340 +
      throttle * 290 +
      this.config.exhaustRumble * 120;
    this.exhaustFilter?.frequency.setTargetAtTime(cutoff, now, 0.04);

    // Surface-adaptive tire grit & wheelspin noise
    const speedFactor = Math.min(1, speedKmh / 55);
    const surfaceFreq: Record<TerrainSurface, number> = {
      asphalt: 280 + speedFactor * 260,
      bridge: 190 + speedFactor * 160,
      sand: 860 + speedFactor * 520,
      dirt: 560 + speedFactor * 440,
    };
    const surfaceGainMult: Record<TerrainSurface, number> = {
      asphalt: 0.08,
      bridge: 0.16,
      sand: 0.22,
      dirt: 0.24,
    };

    const tireLevel =
      (speedFactor * surfaceGainMult[surface] + avgSlip * 0.22) * this.config.fxVolume;
    this.tireFilter?.frequency.setTargetAtTime(surfaceFreq[surface], now, 0.06);
    this.tireGain?.gain.setTargetAtTime(tireLevel, now, 0.06);

    // Melodic Bangladeshi highway horn cadence stepping while held
    if (this.hornActive && this.config.hornStyle === 'melodic') {
      this.hornStepTimer += dt;
      if (this.hornStepTimer >= 0.15) {
        this.hornStepTimer = 0;
        this.hornStepIdx += 1;
        this.applyHornPitch(now);
      }
    }
  }

  public dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.isReady = false;
    }
  }
}

function ctxGain(ctx: AudioContext, initial: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(initial, ctx.currentTime);
  return g;
}
