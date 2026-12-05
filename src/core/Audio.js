import { settings } from './Settings.js';

/**
 * Fully procedural audio (Web Audio API): layered oscillators for the engine,
 * filtered noise for wind and tyre squeal, and synthesized impacts / beeps.
 * Nothing is downloaded, so there is no asset to go missing.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ok = true;
    this.running = false;
    settings.onChange(() => this.#applyVolume());
  }

  /** Must be called from a user gesture (button click / key press). */
  async unlock() {
    if (!this.ok) return;
    try {
      if (!this.ctx) this.#build();
      if (this.ctx.state === 'suspended') await this.ctx.resume();
    } catch (err) {
      console.warn('Audio unavailable:', err);
      this.ok = false;
    }
  }

  #build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.ok = false; return; }
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);

    // --- engine ---
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.Q.value = 2.5;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = (i / 255) * 2 - 1; curve[i] = Math.tanh(x * 2.2); }
    shaper.curve = curve;
    this.oscs = [
      this.#osc('sawtooth', 1), this.#osc('square', 2), this.#osc('triangle', 0.5),
    ];
    for (const o of this.oscs) o.gain.connect(shaper);
    shaper.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);

    // --- noise buffer shared by wind / squeal / impacts ---
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this.windGain = this.#noiseChain('lowpass', 700, 0.7);
    this.screechGain = this.#noiseChain('bandpass', 1900, 6);
    this.nitroGain = this.#noiseChain('bandpass', 1300, 0.9);
    this.#applyVolume();
  }

  #osc(type, mult) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = 50;
    const gain = this.ctx.createGain();
    gain.gain.value = type === 'square' ? 0.18 : type === 'triangle' ? 0.5 : 0.4;
    osc.connect(gain);
    osc.start();
    return { osc, gain, mult };
  }

  #noiseChain(type, freq, q) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start();
    return gain;
  }

  #applyVolume() {
    if (!this.master) return;
    const v = settings.get('muted') ? 0 : settings.get('volume');
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }

  setRunning(on) {
    this.running = on;
    if (!this.ctx) return;
    if (!on) {
      const t = this.ctx.currentTime;
      this.engineGain.gain.setTargetAtTime(0, t, 0.05);
      this.windGain.gain.setTargetAtTime(0, t, 0.05);
      this.screechGain.gain.setTargetAtTime(0, t, 0.05);
      this.nitroGain.gain.setTargetAtTime(0, t, 0.05);
    }
  }

  /** rpm 0..1, throttle 0..1, speed in m/s, slip 0..1 */
  update({ rpm, throttle, speed, slip }) {
    if (!this.ctx || !this.running) return;
    const t = this.ctx.currentTime;
    const base = 38 + rpm * 135; // fundamental, Hz
    for (const o of this.oscs) o.osc.frequency.setTargetAtTime(base * o.mult, t, 0.04);
    this.engineFilter.frequency.setTargetAtTime(350 + rpm * 1900 + throttle * 900, t, 0.06);
    this.engineGain.gain.setTargetAtTime(0.1 + throttle * 0.1 + rpm * 0.04, t, 0.06);
    this.windGain.gain.setTargetAtTime(Math.min(0.28, (speed / 75) ** 2 * 0.3), t, 0.1);
    this.screechGain.gain.setTargetAtTime(slip > 0.12 ? Math.min(0.16, slip * 0.18) : 0, t, 0.05);
  }

  /** Nitro roar: boost envelope 0..1 drives a rushing band-passed noise layer. */
  setNitro(boost) {
    if (!this.ctx || !this.nitroGain) return;
    const g = this.running ? Math.min(0.3, boost * 0.3) : 0;
    this.nitroGain.gain.setTargetAtTime(g, this.ctx.currentTime, 0.04);
  }

  impact(strength) {
    if (!this.ctx || !this.running) return;
    const t = this.ctx.currentTime;
    const vol = Math.min(1, strength / 14);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5 * vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + 0.4);
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.6 * vol, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(og); og.connect(this.master);
    o.start(t); o.stop(t + 0.35);
  }

  beep(freq = 660, dur = 0.18) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'square'; o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }
}
