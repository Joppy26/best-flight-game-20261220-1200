// Procedural WebAudio: twin-engine drone that follows the throttle, scoop
// splash, gate rush, steam hiss, stall alarm and a success chime. No audio
// files. Starts on first user gesture; M toggles mute.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.noiseGain = null;
    this.lastAlarm = 0;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch tracks throttle.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineOsc = [ctx.createOscillator(), ctx.createOscillator()];
    this.engineOsc[0].type = 'sawtooth';
    this.engineOsc[1].type = 'square';
    this.engineOsc[1].detune.value = 9;
    for (const osc of this.engineOsc) { osc.connect(filter); osc.start(); }
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineFilter = filter;

    // Looping noise buffer for splash / rush / hiss, gain-shaped per event.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = ctx.createBufferSource();
    this.noise.buffer = buffer;
    this.noise.loop = true;
    this.noiseFilter = ctx.createBiquadFilter();
    this.noiseFilter.type = 'bandpass';
    this.noiseFilter.frequency.value = 900;
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0;
    this.noise.connect(this.noiseFilter);
    this.noiseFilter.connect(this.noiseGain);
    this.noiseGain.connect(this.master);
    this.noise.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  setEngine(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freq = 52 + throttle * 88 + speed * 0.22;
    this.engineOsc[0].frequency.setTargetAtTime(freq, t, 0.08);
    this.engineOsc[1].frequency.setTargetAtTime(freq * 0.5, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + throttle * 620, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.075 : 0.012, t, 0.12);
  }

  setNoise(level, freq) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noiseGain.gain.setTargetAtTime(level, t, 0.07);
    this.noiseFilter.frequency.setTargetAtTime(freq, t, 0.07);
  }

  blip(freq, dur, type = 'sine', gain = 0.16, when = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const start = ctx.currentTime + when;
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(start); osc.stop(start + dur + 0.02);
  }

  alarm(now) {
    if (now - this.lastAlarm < 0.55) return;
    this.lastAlarm = now;
    this.blip(880, 0.16, 'square', 0.07);
    this.blip(660, 0.16, 'square', 0.07, 0.18);
  }

  chime() {
    [523, 659, 784, 1047].forEach((f, i) => this.blip(f, 0.5, 'triangle', 0.18, i * 0.13));
  }

  thud() {
    this.blip(64, 0.6, 'sine', 0.4);
    this.setNoise(0.3, 240);
    setTimeout(() => this.setNoise(0, 900), 380);
  }
}
