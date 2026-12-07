// GARUDA STREET CUP — audio.js
// One clear job: every sound is synthesized with WebAudio — no audio files.
// Kick thump, whistle, crowd roar, UI clicks, and a crowd ambience bed that
// swells when the ball gets near a goal. Starts only after a user gesture.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.crowdGain = null;
    this.crowdSrc = null;
    this.enabled = true;
    this.crowdLevel = 0.05;
  }

  // Call from the first keydown / pointerdown. Safe to call repeatedly.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.startCrowdBed();
    } catch (e) {
      this.ctx = null; // no audio is fine — the game plays silent
    }
  }

  // Looping filtered noise = the crowd bed. Its gain follows the action.
  startCrowdBed() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 480;
    filt.Q.value = 0.6;
    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = this.crowdLevel;
    src.connect(filt).connect(this.crowdGain).connect(this.master);
    src.start();
    this.crowdSrc = src;
  }

  // Crowd excitement 0..1 — rises near a goal, peaks on a goal.
  setCrowd(level) {
    this.crowdLevel = level;
    if (this.crowdGain && this.ctx) {
      this.crowdGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.4);
    }
  }

  thump(power) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.12);
    g.gain.setValueAtTime(0.5 + 0.5 * power, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  click() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 660;
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  whistle(times) {
    if (!this.ctx || !this.enabled) return;
    const t0 = this.ctx.currentTime;
    for (let i = 0; i < times; i++) {
      const t = t0 + i * 0.28;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(2350, t);
      osc.frequency.linearRampToValueAtTime(2180, t + 0.2);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.24);
    }
  }

  // The goal roar: a big noise swell with a rising bandpass, ~2.2 seconds.
  cheer() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.Q.value = 0.8;
    filt.frequency.setValueAtTime(500, t);
    filt.frequency.linearRampToValueAtTime(1400, t + 0.7);
    filt.frequency.linearRampToValueAtTime(700, t + 2.0);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.85, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.1);
    src.connect(filt).connect(g).connect(this.master);
    src.start(t);
    // A short disappointed "oooh" for a save: same trick, lower and shorter.
  }

  groan() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const len = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) * 0.6;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 320;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    src.connect(filt).connect(g).connect(this.master);
    src.start(t);
  }
}
