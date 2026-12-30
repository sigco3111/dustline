// Procedural WebAudio: no asset files, everything synthesised at runtime.
// GDD §11: WebAudio, 24 concurrent voices.
export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.voices = 0;
    this.maxVoices = 24;
    this.noise = null;
    this.lastShot = 0;
  }

  // browsers require a gesture before audio can start
  init() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);

    const len = this.ctx.sampleRate * 1.0;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  voice(node) {
    if (this.voices >= this.maxVoices) return false;
    this.voices++;
    node.addEventListener?.('ended', () => { this.voices = Math.max(0, this.voices - 1); });
    return true;
  }

  // generic noise burst
  burst({ dur = 0.08, freq = 1800, q = 0.8, gain = 0.3, type = 'bandpass', decay = 0.9, detune = 0 }) {
    if (!this.ctx || this.muted) return;
    if (this.voices >= this.maxVoices) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1 + detune;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur * decay);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur);
    this.voices++;
    src.onended = () => { this.voices = Math.max(0, this.voices - 1); };
  }

  tone({ freq = 220, dur = 0.18, gain = 0.18, type = 'sine', slideTo = null }) {
    if (!this.ctx || this.muted) return;
    if (this.voices >= this.maxVoices) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur);
    this.voices++;
    osc.onended = () => { this.voices = Math.max(0, this.voices - 1); };
  }

  shot(typeId, near = 1) {
    if (!this.ctx || this.muted) return;
    const now = performance.now();
    // rate-limit so a 120-unit firefight does not turn into white noise
    if (now - this.lastShot < 26) return;
    this.lastShot = now;
    const v = 0.55 + near * 0.45;
    if (typeId === 'mg') {
      this.burst({ dur: 0.05, freq: 2400, q: 0.7, gain: 0.16 * v, detune: Math.random() * 0.2 });
    } else if (typeId === 'tank') {
      this.burst({ dur: 0.22, freq: 380, q: 0.6, gain: 0.34 * v, type: 'lowpass' });
      this.tone({ freq: 90, dur: 0.22, gain: 0.16, type: 'triangle', slideTo: 45 });
    } else if (typeId === 'at') {
      this.burst({ dur: 0.16, freq: 700, q: 0.7, gain: 0.3 * v, type: 'lowpass' });
    } else if (typeId === 'mortar') {
      this.tone({ freq: 140, dur: 0.16, gain: 0.12, type: 'sine', slideTo: 70 });
    } else {
      this.burst({ dur: 0.06, freq: 1700, q: 0.9, gain: 0.14 * v, detune: Math.random() * 0.25 });
    }
  }

  // short two-note stinger the moment squads make contact
  engagement() {
    if (!this.ctx || this.muted) return;
    this.burst({ dur: 0.28, freq: 300, q: 0.6, gain: 0.16, type: 'lowpass' });
    this.tone({ freq: 196, dur: 0.16, gain: 0.09, type: 'triangle' });
    setTimeout(() => this.tone({ freq: 262, dur: 0.22, gain: 0.08, type: 'triangle' }), 130);
  }

  boom(near = 1) {
    if (!this.ctx || this.muted) return;
    this.burst({ dur: 0.5, freq: 220, q: 0.5, gain: 0.34 * (0.6 + near * 0.4), type: 'lowpass' });
    this.tone({ freq: 70, dur: 0.45, gain: 0.2, type: 'sine', slideTo: 32 });
  }

  // continuous tank engine rumble, level 0..1 from the nearest vehicle
  engineStart() {
    if (!this.ctx || this.engine) return;
    const t = this.ctx.currentTime;
    const a = this.ctx.createOscillator();
    a.type = 'sawtooth';
    a.frequency.value = 44;
    const b = this.ctx.createOscillator();
    b.type = 'square';
    b.frequency.value = 27;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 190;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    a.connect(lp);
    b.connect(lp);
    lp.connect(g).connect(this.master);
    a.start(t);
    b.start(t);
    this.engine = { a, b, g };
  }

  setEngine(level) {
    if (!this.ctx) return;
    if (!this.engine) this.engineStart();
    if (!this.engine) return;
    const target = this.muted ? 0 : Math.max(0, Math.min(1, level)) * 0.14;
    this.engine.g.gain.setTargetAtTime(target, this.ctx.currentTime, 0.3);
  }

  // distant battle rumble: keeps the map feeling alive without a soundtrack
  ambientTick(dt) {
    if (!this.ctx || this.muted) return;
    this.ambTimer = (this.ambTimer ?? 5) - dt;
    if (this.ambTimer > 0) return;
    this.ambTimer = 9 + Math.random() * 13;
    this.burst({ dur: 0.9, freq: 110 + Math.random() * 90, q: 0.4, gain: 0.075, type: 'lowpass' });
    this.tone({ freq: 46 + Math.random() * 18, dur: 0.8, gain: 0.045, type: 'sine', slideTo: 26 });
  }

  // boot on gravel: one quiet, very short filtered thud per call
  step(near = 1) {
    if (!this.ctx || this.muted) return;
    const g = 0.05 * Math.max(0.12, Math.min(1, near));
    this.burst({ dur: 0.045, freq: 240 + Math.random() * 160, q: 1.6, gain: g, type: 'lowpass', decay: 0.55 });
    this.steps = (this.steps || 0) + 1;
  }

  click() {
    if (!this.ctx || this.muted) return;
    this.tone({ freq: 880, dur: 0.05, gain: 0.08, type: 'square', slideTo: 660 });
  }

  capture() {
    if (!this.ctx || this.muted) return;
    this.tone({ freq: 440, dur: 0.12, gain: 0.1, type: 'triangle' });
    setTimeout(() => this.tone({ freq: 660, dur: 0.16, gain: 0.1, type: 'triangle' }), 110);
  }
}
