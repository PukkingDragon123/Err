// Audio engine.
//
// IMPORTANT / LEGAL: this does NOT contain or reproduce Metallica's
// "Master of Puppets". That recording and composition are copyrighted.
// By default it synthesizes an ORIGINAL palm-muted thrash-metal gallop
// (heavy down-picked riff in E) so the game has driving music out of the
// box. Use "Load Song" to play your own legally-owned audio file instead.
//
// A shared AnalyserNode exposes getLevel()/getBass() so the VFX and
// gameplay can pulse with whatever is playing.

import { clamp } from "./utils.js";

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.analyser = null;
    this._freq = null;
    this._time = null;
    this.bpm = 210; // ballpark thrash tempo
    this.playing = false;
    this.usingFile = false;
    this.fileBuffer = null;
    this.fileSource = null;
    this._schedTimer = null;
    this._next16 = 0; // next sixteenth-note time
    this._step = 0;
    this.beatCallbacks = [];
    this._lookahead = 0.025;
    this._scheduleAhead = 0.12;
  }

  ensureCtx() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.8;
    this._freq = new Uint8Array(this.analyser.frequencyBinCount);
    this._time = new Uint8Array(this.analyser.fftSize);
    this.master.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
    // Cache distortion curves (avoid reallocating per note).
    this._curveHeavy = this._distCurve(60);
    this._curveLead = this._distCurve(30);
  }

  onBeat(cb) {
    this.beatCallbacks.push(cb);
  }

  setVolume(v) {
    if (!this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.linearRampToValueAtTime(clamp(v, 0, 1), t + 0.1);
  }

  // ---- Analysis --------------------------------------------------------

  getLevel() {
    if (!this.analyser) return 0;
    this.analyser.getByteTimeDomainData(this._time);
    let sum = 0;
    for (let i = 0; i < this._time.length; i++) {
      const v = (this._time[i] - 128) / 128;
      sum += v * v;
    }
    return clamp(Math.sqrt(sum / this._time.length) * 2.2, 0, 1);
  }

  getBass() {
    if (!this.analyser) return 0;
    this.analyser.getByteFrequencyData(this._freq);
    // Average the low bins (~20–180 Hz region).
    let sum = 0;
    const n = 8;
    for (let i = 1; i <= n; i++) sum += this._freq[i];
    return clamp(sum / (n * 255), 0, 1);
  }

  // ---- Synth riff ------------------------------------------------------

  async start() {
    this.ensureCtx();
    if (this.ctx.state === "suspended") await this.ctx.resume();
    this.setVolume(0.7);
    if (this.usingFile && this.fileBuffer) {
      this._startFile();
    } else {
      this._startSynth();
    }
    this.playing = true;
  }

  stop() {
    this.playing = false;
    if (this._schedTimer) {
      clearInterval(this._schedTimer);
      this._schedTimer = null;
    }
    if (this.fileSource) {
      try {
        this.fileSource.stop();
      } catch (e) {}
      this.fileSource = null;
    }
    if (this.master) this.setVolume(0);
  }

  _startSynth() {
    this._step = 0;
    this._next16 = this.ctx.currentTime + 0.08;
    const sixteenth = 60 / this.bpm / 4;
    this._schedTimer = setInterval(() => {
      if (!this.playing) return;
      while (this._next16 < this.ctx.currentTime + this._scheduleAhead) {
        this._scheduleStep(this._step, this._next16);
        this._next16 += sixteenth;
        this._step++;
      }
    }, this._lookahead * 1000);
  }

  // Original gallop riff: a 16-step bar of down-picked E5-ish power chords
  // with a galloping (1-and-a) feel, plus kick/snare/hat. Not transcribed
  // from any existing song.
  _scheduleStep(step, time) {
    const s = step % 16;
    const bar = Math.floor(step / 16) % 4;

    // Gallop guitar: hits on a thrash gallop pattern.
    const gallop = [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1];
    // Root note moves a little each bar for a riff progression (E, E, G, F#).
    const roots = [82.41, 82.41, 98.0, 92.5]; // E2, E2, G2, F#2
    const root = roots[bar];
    if (gallop[s]) {
      const accent = s % 4 === 0 ? 1.0 : 0.7;
      this._powerChord(root, time, 0.11, accent);
    }
    // Lead accents on the "and" of beats in later bars.
    if (bar >= 2 && (s === 6 || s === 14)) {
      this._lead(root * 4, time, 0.18);
    }

    // Drums.
    if (s % 4 === 0) this._kick(time);
    if (s === 4 || s === 12) this._snare(time);
    if (s % 2 === 0) this._hat(time, s % 4 === 0 ? 0.12 : 0.07);
    if (s % 8 === 0) this._kick(time); // double kick feel

    // Beat callback on quarter notes (for gameplay spawns / pulses).
    if (s % 4 === 0) {
      const beatInBar = s / 4;
      for (const cb of this.beatCallbacks) cb(beatInBar, bar);
    }
  }

  _distCurve(amount = 40) {
    const n = 1024;
    const curve = new Float32Array(n);
    const k = amount;
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    return curve;
  }

  _powerChord(freq, time, dur, gain = 1) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, time);
    out.gain.exponentialRampToValueAtTime(0.5 * gain, time + 0.004);
    out.gain.exponentialRampToValueAtTime(0.0001, time + dur); // palm-mute decay

    const shaper = ctx.createWaveShaper();
    shaper.curve = this._curveHeavy;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2600, time);
    lp.frequency.exponentialRampToValueAtTime(900, time + dur);

    out.connect(shaper);
    shaper.connect(lp);
    lp.connect(this.master);

    // Root, fifth, octave — the power-chord stack — using saw oscillators.
    const ratios = [1, 1.4983, 2];
    for (const r of ratios) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = freq * r;
      o.connect(out);
      o.start(time);
      o.stop(time + dur + 0.02);
    }
  }

  _lead(freq, time, dur) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(0.18, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    const sh = ctx.createWaveShaper();
    sh.curve = this._curveLead;
    o.connect(sh);
    sh.connect(g);
    g.connect(this.master);
    o.start(time);
    o.stop(time + dur + 0.02);
  }

  _kick(time) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(150, time);
    o.frequency.exponentialRampToValueAtTime(45, time + 0.12);
    g.gain.setValueAtTime(0.9, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
    o.connect(g);
    g.connect(this.master);
    o.start(time);
    o.stop(time + 0.18);
  }

  _noiseBurst(time, dur, type, freq, gain) {
    const ctx = this.ctx;
    const len = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(time);
    src.stop(time + dur);
  }

  _snare(time) {
    this._noiseBurst(time, 0.18, "highpass", 1400, 0.5);
    // body tone
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = 180;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.3, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
    o.connect(g);
    g.connect(this.master);
    o.start(time);
    o.stop(time + 0.13);
  }

  _hat(time, gain) {
    this._noiseBurst(time, 0.04, "highpass", 7000, gain);
  }

  // ---- File playback ---------------------------------------------------

  async loadFile(file) {
    this.ensureCtx();
    const buf = await file.arrayBuffer();
    this.fileBuffer = await this.ctx.decodeAudioData(buf);
    this.usingFile = true;
    return this.fileBuffer.duration;
  }

  useSynth() {
    this.usingFile = false;
  }

  _startFile() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.fileBuffer;
    src.loop = true;
    src.connect(this.master);
    src.start();
    this.fileSource = src;

    // No transcription/beat detection of the file — drive gameplay pulses
    // from a steady tempo grid so spawns still feel rhythmic.
    this._step = 0;
    this._next16 = ctx.currentTime + 0.08;
    const sixteenth = 60 / this.bpm / 4;
    this._schedTimer = setInterval(() => {
      if (!this.playing) return;
      while (this._next16 < ctx.currentTime + this._scheduleAhead) {
        const s = this._step % 16;
        if (s % 4 === 0)
          for (const cb of this.beatCallbacks) cb(s / 4, Math.floor(this._step / 16) % 4);
        this._next16 += sixteenth;
        this._step++;
      }
    }, this._lookahead * 1000);
  }
}
