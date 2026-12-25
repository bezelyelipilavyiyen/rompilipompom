// Audio engine.
// Music: the two ROMPILIPOMPOM roar loops are scored in ArtCraft SoundCraft
// (scripts/music/compose_music.py renders them from the .scraft sessions) —
// music_loop.mp3 is the 45 s / 128 BPM main loop and music_boost.mp3 is the
// overdrive layer that fades in over it while the ROAR is active. Both are
// decoded into Web Audio buffers and looped sample-locked so the boost stem
// stays in phase with the main loop. If the MP3s cannot be loaded, a built-in
// Web Audio synthwave sequencer takes over as a fallback.
// Everything else (SFX, harbor ambience, foghorn, the ROMPILIPOMPOM voice
// line and the three coin-combo callouts) is synthesized or shaped live in
// Web Audio around small pre-mastered WAVs in public/assets/audio/.

import { assetUrl } from '../game/materials.js';

const CHORDS = [
  [57, 60, 64], // Am (A3 C4 E4)
  [53, 57, 60], // F  (F3 A3 C4)
  [48, 52, 55], // C  (C3 E3 G3)
  [55, 59, 62], // G  (G3 B3 D4)
];
const BASS_ROOT = [33, 29, 36, 31]; // A1, F1, C2, G1
const PROG = [0, 1, 2, 3, 0, 1, 3, 2]; // 8-bar loop
const ARP_PATTERN = [0, 1, 2, 1, 2, 0, 1, 2, 0, 1, 2, 1, 2, 0, 1, 2];
const ARP_OCT = [24, 24, 24, 24, 24, 24, 24, 24, 31, 31, 31, 31, 24, 24, 24, 24];
const COIN_STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rnd = (a, b) => a + Math.random() * (b - a);

// Level of the ROAR overdrive stem on top of the main loop (the stem is
// mastered about 4 dB under the main loop, so ~0.85 lands as a clear lift).
const BOOST_LAYER_GAIN = 0.85;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this._initing = null;
    this.voiceBuf = null;
    this.voiceLoading = false;
    this.comboVoiceBufs = { pompa: null, amonga: null, kongalala: null };
    this.comboVoiceLoading = false;
    this.musicBuf = null;
    this.boostBuf = null;
    this.musicLoading = false;
    this._trackState = 'loading'; // loading | track | fallback
    this._musicSrc = null;
    this._boostSrc = null;
    this._boostGain = null;
    this._boostOn = false;
    this.vol = { master: 0.85, music: 0.62, sfx: 0.88, muted: false };
    this.mode = 'menu';
    this._paused = false;
    this._suspended = false;

    this.bpm = 112;
    this._stepDur = 60 / this.bpm / 4;
    this._step = 0;
    this._nextStepTime = 0;
    this._timer = null;
    this._nextHorn = 0;
    this._ducked = false;
    this._duckUntil = 0;
    this._combo = 0;
    this._comboTime = 0;
    this._timers = new Set();
  }

  // ------------------------------------------------------------------ setup
  init() {
    if (this.ready) return Promise.resolve(true);
    if (this._initing) return this._initing;
    this._initing = this._boot().catch((err) => {
      console.warn('Audio init failed:', err);
      this._initing = null;
      return false;
    });
    return this._initing;
  }

  async _boot() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;

    // ---- master chain ----
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 22;
    comp.ratio.value = 4;
    comp.attack.value = 0.006;
    comp.release.value = 0.22;
    const master = ctx.createGain();
    master.gain.value = 0.0001;
    comp.connect(master);
    master.connect(ctx.destination);
    this.comp = comp;
    this.masterGain = master;

    // ---- buses ----
    const mkBus = (g = 1) => {
      const n = ctx.createGain();
      n.gain.value = g;
      n.connect(comp);
      return n;
    };
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 1500;
    this.musicFilter.Q.value = 0.5;
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.0001;
    this.musicFilter.connect(this.musicGain);
    this.musicGain.connect(comp);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 1;
    this.musicBus.connect(this.musicFilter);

    this.sfxGain = mkBus(0.0001);
    this.ambGain = mkBus(0.0001);
    this.voiceGain = mkBus(1.0);
    this.sfxBus = this.sfxGain;
    this.ambBus = this.ambGain;
    this.voiceBus = this.voiceGain;

    // ---- delay send for arp / plucks ----
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = this._stepDur * 3;
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2300;
    const wet = ctx.createGain();
    wet.gain.value = 0.26;
    delay.connect(damp);
    damp.connect(fb);
    fb.connect(delay);
    damp.connect(wet);
    wet.connect(this.musicBus);
    this.delayIn = delay;

    // ---- shared noise buffer ----
    const len = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    this.ready = true;
    this._applyVolumes(true);
    this._startAmbience();
    this._nextStepTime = ctx.currentTime + 0.1;
    this._nextHorn = ctx.currentTime + 4;
    this._timer = setInterval(() => this._scheduler(), 25);
    this._loadVoice();
    this._loadComboVoices();
    this._loadMusic();
    return true;
  }

  _decode(ab) {
    return new Promise((resolve, reject) => {
      const p = this.ctx.decodeAudioData(ab, resolve, reject);
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
  }

  async _fetchBuffer(path) {
    const res = await fetch(assetUrl(path));
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + path);
    const ab = await res.arrayBuffer();
    return this._decode(ab);
  }

  async _loadVoice() {
    if (this.voiceBuf || this.voiceLoading || !this.ctx) return;
    this.voiceLoading = true;
    try {
      this.voiceBuf = await this._fetchBuffer('assets/audio/rompilipompom.wav');
    } catch (err) {
      console.warn('Voice clip unavailable, using synth fallback.', err);
      this.voiceBuf = null;
    } finally {
      this.voiceLoading = false;
    }
  }

  /** Load the three coin-combo callouts; each clip is independent of the roar. */
  async _loadComboVoices() {
    if (this.comboVoiceLoading || !this.ctx) return;
    this.comboVoiceLoading = true;
    const names = ['pompa', 'amonga', 'kongalala'];
    try {
      const bufs = await Promise.all(
        names.map((n) => this._fetchBuffer(`assets/audio/combo_${n}.wav`).catch(() => null))
      );
      names.forEach((n, i) => {
        if (bufs[i]) this.comboVoiceBufs[n] = bufs[i];
      });
    } catch {
      /* synth fallback in playComboVoice covers missing clips */
    } finally {
      this.comboVoiceLoading = false;
    }
  }

  async _loadMusic() {
    if (this._trackState !== 'loading' || this.musicLoading || !this.ctx) return;
    this.musicLoading = true;
    try {
      const [main, boost] = await Promise.all([
        this._fetchBuffer('assets/audio/music_loop.mp3'),
        this._fetchBuffer('assets/audio/music_boost.mp3'),
      ]);
      this.musicBuf = main;
      this.boostBuf = boost;
      this._trackState = 'track';
      this._startTrackMusic();
    } catch (err) {
      // keep the game scored even if the MP3s are missing: fall back to the
      // built-in synthwave sequencer (see _scheduleStep)
      console.warn('Music loops unavailable, using synth fallback.', err);
      this._trackState = 'fallback';
      this._nextStepTime = this.ctx.currentTime + 0.1;
    } finally {
      this.musicLoading = false;
    }
  }

  /** Start the sample-locked main + boost loop pair. */
  _startTrackMusic() {
    if (this._trackState !== 'track' || this._musicSrc || !this.ctx || !this.musicBuf || !this.boostBuf) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.06;

    const main = ctx.createBufferSource();
    main.buffer = this.musicBuf;
    main.loop = true;
    main.connect(this.musicBus);

    const boost = ctx.createBufferSource();
    boost.buffer = this.boostBuf;
    boost.loop = true;
    const bg = ctx.createGain();
    bg.gain.value = this._boostOn ? BOOST_LAYER_GAIN : 0;
    boost.connect(bg);
    bg.connect(this.musicBus);

    // identical buffer lengths (45.000 s = 2,160,000 samples) keep the two
    // sources in phase through every loop wrap
    main.start(t0);
    boost.start(t0);
    this._musicSrc = main;
    this._boostSrc = boost;
    this._boostGain = bg;
  }

  /** Fade the ROAR overdrive layer in/out (it keeps looping in sync behind the main loop). */
  _setBoost(on) {
    this._boostOn = !!on;
    if (!this._boostGain || !this.ctx) return;
    const t = this.ctx.currentTime;
    const p = this._boostGain.gain;
    p.cancelScheduledValues(t);
    p.setTargetAtTime(on ? BOOST_LAYER_GAIN : 0, t, on ? 0.06 : 0.22);
  }

  _startAmbience() {
    const ctx = this.ctx;
    const loopNoise = (rate = 1) => {
      const s = ctx.createBufferSource();
      s.buffer = this.noiseBuf;
      s.loop = true;
      s.playbackRate.value = rate;
      s.start();
      return s;
    };
    // harbor wind — low rumble breathing slowly
    const wind = loopNoise(0.55);
    const windLp = ctx.createBiquadFilter();
    windLp.type = 'lowpass';
    windLp.frequency.value = 360;
    windLp.Q.value = 0.6;
    const windG = ctx.createGain();
    windG.gain.value = 0.11;
    wind.connect(windLp).connect(windG).connect(this.ambBus);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.045;
    lfo.connect(lfoG).connect(windG.gain);
    lfo.start();

    // drizzle hiss
    const rain = loopNoise(1.0);
    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 3200;
    const rainG = ctx.createGain();
    rainG.gain.value = 0.03;
    rain.connect(rainHp).connect(rainG).connect(this.ambBus);
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.13;
    const lfo2G = ctx.createGain();
    lfo2G.gain.value = 0.012;
    lfo2.connect(lfo2G).connect(rainG.gain);
    lfo2.start();

    // distant city hum
    const hum = loopNoise(0.3);
    const humBp = ctx.createBiquadFilter();
    humBp.type = 'bandpass';
    humBp.frequency.value = 110;
    humBp.Q.value = 1.6;
    const humG = ctx.createGain();
    humG.gain.value = 0.07;
    hum.connect(humBp).connect(humG).connect(this.ambBus);
  }

  // ---------------------------------------------------------------- volumes
  setVolumes(v) {
    Object.assign(this.vol, v);
    if (this.ready) this._applyVolumes(false);
  }

  _applyVolumes(immediate) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const set = (param, val) => {
      param.cancelScheduledValues(t);
      if (immediate) param.setValueAtTime(Math.max(0.0001, val), t);
      else param.setTargetAtTime(Math.max(0.0001, val), t, 0.04);
    };
    set(this.masterGain.gain, this.vol.muted ? 0 : this.vol.master);
    set(this.sfxGain.gain, this.vol.sfx);
    set(this.ambGain.gain, 0.55 * (0.6 + 0.4 * this.vol.master));
    const musicTarget = this.vol.music * (this._ducked ? 0.3 : 1);
    set(this.musicGain.gain, musicTarget);
    this._applyMusicFilter(immediate);
  }

  _applyMusicFilter(immediate) {
    if (!this.ready) return;
    // playing opens the loop fully; dying / game over / menu keep it warm and
    // slightly muffled (the SoundCraft master is bright, so the menu filter
    // sits higher than a synth-only mix would need)
    const target =
      this.mode === 'playing' ? 16000 : this.mode === 'dying' ? 1800 : this.mode === 'gameover' ? 2400 : 2800;
    const p = this.musicFilter.frequency;
    const t = this.ctx.currentTime;
    p.cancelScheduledValues(t);
    if (immediate) p.setValueAtTime(target, t);
    else p.setTargetAtTime(target, t, 0.25);
  }

  setMode(mode) {
    this.mode = mode;
    if (mode !== 'playing') this._setBoost(false);
    if (this.ready) this._applyMusicFilter(false);
  }

  /** Suspend the whole audio graph (pause / hidden tab). */
  async suspend() {
    if (!this.ctx) return;
    this._suspended = true;
    try {
      if (this.ctx.state === 'running') await this.ctx.suspend();
    } catch {
      /* ignore */
    }
  }

  async resume() {
    if (!this.ctx) return;
    this._suspended = false;
    try {
      if (this.ctx.state !== 'running') await this.ctx.resume();
      this._nextStepTime = Math.max(this._nextStepTime, this.ctx.currentTime + 0.06);
    } catch {
      /* ignore */
    }
  }

  // ------------------------------------------------------------------ utils
  _t(offset = 0.004) {
    return this.ctx.currentTime + offset;
  }

  /**
   * Run part of a big SFX cue on a later task. The cue's absolute AudioContext
   * times stay anchored to the original trigger, so splitting it across a few
   * timers keeps the musical timing identical while avoiding one huge burst
   * of Web Audio node creation on the main thread.
   */
  _later(ms, fn) {
    const id = setTimeout(() => {
      this._timers.delete(id);
      if (this.ctx) fn();
    }, ms);
    this._timers.add(id);
  }

  _ok() {
    return this.ready && this.ctx && this.ctx.state === 'running';
  }

  _tone(type, f0, f1, t, dur, gain, dest, opts = {}) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, f0), t);
    if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    if (opts.detune) osc.detune.value = opts.detune;
    const g = ctx.createGain();
    const attack = Math.min(dur * 0.5, opts.attack ?? 0.005);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    if (opts.hold) g.gain.setValueAtTime(Math.max(0.0002, gain), t + attack + opts.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = g;
    if (opts.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(opts.lp, t);
      if (opts.lpTo) f.frequency.exponentialRampToValueAtTime(opts.lpTo, t + dur);
      f.Q.value = opts.q ?? 0.8;
      g.connect(f);
      node = f;
    }
    osc.connect(g);
    node.connect(dest || this.sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    return { osc, g };
  }

  _noise(t, dur, opts = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = opts.type || 'bandpass';
    filt.frequency.setValueAtTime(Math.max(20, opts.f0 || 1000), t);
    if (opts.f1) filt.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1), t + dur);
    filt.Q.value = opts.Q ?? 0.8;
    const g = ctx.createGain();
    const peak = opts.gain ?? 0.2;
    const attack = Math.min(dur * 0.6, opts.attack ?? 0.004);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    if (opts.hold) g.gain.setValueAtTime(Math.max(0.0002, peak), t + attack + opts.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(opts.dest || this.sfxBus);
    src.start(t, Math.random() * 1.4);
    src.stop(t + dur + 0.06);
    return { src, filt, g };
  }

  // =================================================================== MUSIC
  _scheduler() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // resume music after ducking
    if (this._ducked && now >= this._duckUntil) {
      this._ducked = false;
      this.musicGain.gain.setTargetAtTime(this.vol.music, now, 0.3);
    }

    // recover if timers stalled (background tab, long suspend)
    if (this._nextStepTime < now - 0.25) this._nextStepTime = now + 0.05;

    // synth fallback sequencer (only runs if the SoundCraft loops failed to load)
    if (this._trackState === 'fallback') {
      while (this._nextStepTime < now + 0.14) {
        this._scheduleStep(this._step, this._nextStepTime);
        this._step = (this._step + 1) % 128;
        this._nextStepTime += this._stepDur;
      }
    }

    // occasional distant foghorn
    if (now >= this._nextHorn) {
      this._nextHorn = now + rnd(17, 34);
      this._foghorn(now + 0.1);
    }
  }

  _scheduleStep(step, t) {
    const s = step % 16;
    const bar = Math.floor(step / 16) % 8;
    const chordIdx = PROG[bar];
    const chord = CHORDS[chordIdx];
    const root = BASS_ROOT[chordIdx];
    const mb = this.musicBus;

    // ---- drums ----
    if (s === 0 || s === 4 || s === 8 || s === 12) this._mKick(t);
    if (bar === 7 && s === 14) this._mKick(t, 0.75);
    if (s === 4 || s === 12) this._mSnare(t);
    if (s % 2 === 0) this._mHat(t, s % 4 === 2 ? 1 : 0.55, false);
    if (s === 14 && bar % 2 === 1) this._mHat(t, 0.9, true);

    // ---- bass: 8th-note pulse with an octave pickup ----
    if (s % 2 === 0) {
      const pickup = s === 6 || s === 14;
      const f = mtof(root + (pickup ? 12 : 0));
      const dur = this._stepDur * 1.85;
      this._tone('sawtooth', f, f, t, dur, 0.3, mb, { attack: 0.008, lp: 560, lpTo: 150, q: 3.5 });
      this._tone('sine', f, f, t, dur * 0.9, 0.28, mb, { attack: 0.01 });
      this._tone('square', f * 0.5, f * 0.5, t, dur, 0.12, mb, { attack: 0.01, lp: 180 });
    }

    // ---- pad: sustained chord at bar start ----
    if (s === 0) {
      const padDur = this._stepDur * 16 * 1.06;
      for (let i = 0; i < chord.length; i++) {
        const f = mtof(chord[i] + 12);
        for (const det of [-8, 7]) {
          this._tone('sawtooth', f, f, t, padDur, 0.03, mb, {
            attack: 0.55,
            detune: det,
            lp: 980 + i * 120,
            q: 0.6,
          });
        }
      }
    }

    // ---- arp: 16th-note pluck into the dotted delay ----
    const arpOn = this.mode === 'playing' || this.mode === 'gameover' || this.mode === 'dying' || s % 2 === 0;
    if (arpOn) {
      const note = chord[ARP_PATTERN[s] % 3] + ARP_OCT[s];
      const f = mtof(note);
      const accent = s % 4 === 0 ? 1 : 0.72;
      const pl = this._tone('triangle', f, f, t, 0.24, 0.062 * accent, mb, { attack: 0.004 });
      const pl2 = this._tone('sawtooth', f * 2, f * 2, t, 0.13, 0.014 * accent, mb, {
        attack: 0.003,
        lp: 3200,
      });
      // delay sends
      pl.g.connect(this.delayIn);
      pl2.g.connect(this.delayIn);
    }

    // ---- sparse lead motif in the back half of the loop ----
    if (bar >= 4 && (s === 0 || s === 6 || s === 10)) {
      const lead = chord[2] + 24 + (s === 6 ? 3 : 0) + (bar === 7 ? -2 : 0);
      const f = mtof(lead);
      const ld = this._tone('sine', f, f, t, 0.9, 0.05, mb, { attack: 0.02 });
      this._tone('triangle', f, f, t, 0.5, 0.028, mb, { attack: 0.02 });
      ld.g.connect(this.delayIn);
    }
  }

  _mKick(t, amp = 1) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, t);
    osc.frequency.exponentialRampToValueAtTime(43, t + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.62 * amp, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(g).connect(this.musicBus);
    osc.start(t);
    osc.stop(t + 0.34);
    this._noise(t, 0.02, { type: 'highpass', f0: 2800, gain: 0.12 * amp, dest: this.musicBus });
  }

  _mSnare(t) {
    this._noise(t, 0.19, { type: 'bandpass', f0: 1900, Q: 0.7, gain: 0.24, dest: this.musicBus });
    this._noise(t, 0.12, { type: 'highpass', f0: 4800, gain: 0.1, dest: this.musicBus });
    this._tone('triangle', 195, 120, t, 0.12, 0.15, this.musicBus, { attack: 0.002 });
    // small tail into the delay for space
  }

  _mHat(t, amp = 1, open = false) {
    if (open) {
      this._noise(t, 0.2, { type: 'highpass', f0: 6800, gain: 0.072 * amp, dest: this.musicBus });
    } else {
      this._noise(t, 0.045, { type: 'highpass', f0: 7600, gain: 0.085 * amp, dest: this.musicBus });
    }
  }

  _foghorn(t) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.085, t + 0.9);
    g.gain.setValueAtTime(0.085, t + 2.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    lp.Q.value = 1.2;
    g.connect(lp).connect(this.ambBus);
    for (const [f, det, type] of [
      [98, 0, 'sawtooth'],
      [147, 6, 'sawtooth'],
      [49, -4, 'triangle'],
    ]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f + rnd(-0.4, 0.4);
      o.detune.value = det;
      o.connect(g);
      o.start(t);
      o.stop(t + 4.0);
    }
  }

  _setMusicDuck(ducked, duration = 2.5) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this._ducked = ducked;
    this._duckUntil = now + duration;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(this.vol.music * (ducked ? 0.2 : 1), now, ducked ? 0.05 : 0.4);
  }

  // ===================================================================== SFX
  step(alt = 0) {
    if (!this._ok()) return;
    const t = this._t(0.002);
    const p = alt ? 1.12 : 1.0;
    this._noise(t, 0.085, { type: 'lowpass', f0: 420 * p, f1: 120, Q: 0.9, gain: 0.11, attack: 0.003 });
    this._tone('sine', 88 * p, 52 * p, t, 0.075, 0.14, this.sfxBus, { attack: 0.003 });
  }

  lane(dir) {
    if (!this._ok()) return;
    const t = this._t(0.002);
    this._noise(t, 0.15, { type: 'bandpass', f0: 520, f1: 1500 + dir * 180, Q: 1.1, gain: 0.13, attack: 0.025 });
    this._tone('sine', 150, 110, t, 0.08, 0.045);
  }

  jump() {
    if (!this._ok()) return;
    const t = this._t();
    this._tone('triangle', 205, 520, t, 0.22, 0.16, this.sfxBus, { attack: 0.01 });
    this._tone('sine', 410, 1040, t, 0.2, 0.06, this.sfxBus, { attack: 0.012 });
    this._noise(t, 0.24, { type: 'bandpass', f0: 650, f1: 2600, Q: 0.7, gain: 0.09, attack: 0.04 });
  }

  land() {
    if (!this._ok()) return;
    const t = this._t(0.002);
    this._tone('sine', 118, 42, t, 0.2, 0.42, this.sfxBus, { attack: 0.004 });
    this._noise(t, 0.15, { type: 'lowpass', f0: 900, f1: 180, gain: 0.26, attack: 0.003 });
  }

  slide() {
    if (!this._ok()) return;
    const t = this._t(0.005);
    this._noise(t, 0.56, { type: 'bandpass', f0: 2700, f1: 480, Q: 1.3, gain: 0.23, attack: 0.03 });
    this._noise(t, 0.5, { type: 'lowpass', f0: 520, f1: 140, gain: 0.16, attack: 0.03 });
    this._tone('sawtooth', 96, 58, t, 0.45, 0.05, this.sfxBus, { attack: 0.03, lp: 420 });
  }

  coin() {
    if (!this._ok()) return;
    const ctx = this.ctx;
    const t = this._t(0.002);
    if (ctx.currentTime - this._comboTime > 2.0) this._combo = 0;
    else this._combo = Math.min(this._combo + 1, COIN_STEPS.length - 1);
    this._comboTime = ctx.currentTime;
    const semi = COIN_STEPS[this._combo];
    const f = 1046.5 * Math.pow(2, semi / 12);
    this._tone('triangle', f, f, t, 0.075, 0.085, this.sfxBus, { attack: 0.003 });
    this._tone('triangle', f * 1.5, f * 1.5, t + 0.055, 0.18, 0.105, this.sfxBus, { attack: 0.004 });
    this._tone('sine', f * 3, f * 3, t + 0.055, 0.14, 0.03, this.sfxBus, { attack: 0.004 });
    // punchy body + glittering tail that grows with the chain
    const heat = this._combo / (COIN_STEPS.length - 1);
    this._tone('sine', 220, 110, t, 0.07, 0.11, this.sfxBus, { attack: 0.002 });
    this._noise(t, 0.05 + heat * 0.08, { type: 'highpass', f0: 6500, gain: 0.03 + heat * 0.03, attack: 0.002 });
    if (heat > 0.45) this._tone('sine', f * 4, f * 4, t + 0.11, 0.16, 0.025 * heat, this.sfxBus, { attack: 0.003 });
  }

  whoosh() {
    if (!this._ok()) return;
    const t = this._t(0.002);
    this._noise(t, 0.3, { type: 'bandpass', f0: 500, f1: 4500, Q: 1.8, gain: 0.3, attack: 0.08 });
    this._tone('sine', 880, 1760, t + 0.08, 0.18, 0.07, this.sfxBus, { attack: 0.01 });
  }

  fanfare() {
    if (!this._ok()) return;
    const t = this._t(0.002);
    [523, 659, 784, 1047, 1319].forEach((f, i) => this._tone('triangle', f, f, t + i * 0.08, 0.35, 0.11, this.sfxBus, { attack: 0.004 }));
  }

  /** Level-up stinger: riser, bass drop and a chord that climbs with the tier. */
  comboTier(tier) {
    if (!this._ok()) return;
    const t = this._t(0.002);
    const root = 523.25 * Math.pow(2, (tier * 3) / 12);
    this._noise(t, 0.22, { type: 'bandpass', f0: 600, f1: 7000, Q: 2, gain: 0.12, attack: 0.16 });
    this._tone('sine', 160, 45, t + 0.18, 0.4, 0.26, this.sfxBus, { attack: 0.004 });
    // cymbal crash and a second boom on the drop
    this._noise(t + 0.18, 0.9 + tier * 0.25, { type: 'highpass', f0: 4200, gain: 0.14, attack: 0.004 });
    this._tone('sawtooth', 82, 41, t + 0.18, 0.6, 0.12 + tier * 0.02, this.sfxBus, { attack: 0.004, lp: 600 });
    [1, 1.26, 1.498, 2, 2.52].slice(0, 3 + Math.min(tier, 2)).forEach((r, i) => {
      const s = t + 0.18 + i * 0.045;
      this._tone('square', root * r, root * r, s, 0.24, 0.045, this.sfxBus, { attack: 0.004, lp: 4200 });
      this._tone('triangle', root * r * 2, root * r * 2, s, 0.34, 0.05, this.sfxBus, { attack: 0.004 });
    });
  }

  /** Harbor amber pickup: bright rising chime over a warm thump. */
  amber() {
    if (!this._ok()) return;
    const t = this._t(0.002);
    const notes = [1318.5, 1661.2, 1975.5, 2637.0]; // E6 · G#6 · B6 · E7
    for (let i = 0; i < notes.length; i++) {
      const f = notes[i];
      const s = t + i * 0.052;
      this._tone('triangle', f, f, s, 0.3, 0.1, this.sfxBus, { attack: 0.003 });
      this._tone('sine', f * 2, f * 2, s, 0.22, 0.032, this.sfxBus, { attack: 0.003 });
    }
    this._tone('sine', 196, 92, t, 0.3, 0.24, this.sfxBus, { attack: 0.004 });
    this._tone('sine', 392, 196, t, 0.22, 0.1, this.sfxBus, { attack: 0.004 });
    this._noise(t, 0.55, { type: 'highpass', f0: 5200, gain: 0.07, attack: 0.02 });
  }

  smash() {
    if (!this._ok()) return;
    const t = this._t(0.002);
    this._noise(t, 0.5, { type: 'lowpass', f0: 3200, f1: 260, gain: 0.5, attack: 0.004 });
    this._tone('sine', 132, 40, t, 0.45, 0.52, this.sfxBus, { attack: 0.004 });
    this._tone('square', 230, 68, t, 0.26, 0.075, this.sfxBus, { attack: 0.003, lp: 900 });
    this._noise(t + 0.01, 0.36, { type: 'bandpass', f0: 1300, Q: 5.5, gain: 0.11, attack: 0.004 });
  }

  /** Lucky star coin pickup: twinkling ascending chime — the sound of the meter ticking up. */
  lucky() {
    if (!this._ok()) return;
    const t = this._t(0.002);
    const sb = this.sfxBus;
    const notes = [1760.0, 2349.3, 2637.0]; // A6 · D7 · E7
    for (let i = 0; i < notes.length; i++) {
      const f = notes[i];
      const s = t + i * 0.055;
      this._tone('triangle', f, f, s, 0.3, 0.135, sb, { attack: 0.002 });
      this._tone('sine', f * 2, f * 2, s, 0.2, 0.05, sb, { attack: 0.002 });
    }
    this._tone('sine', 5274.0, 5274.0, t + 0.045, 0.16, 0.045, sb, { attack: 0.002 });
    this._tone('sine', 7040.0, 7040.0, t + 0.11, 0.2, 0.035, sb, { attack: 0.002 });
    this._tone('sine', 240, 120, t, 0.14, 0.16, sb, { attack: 0.003 });
    this._noise(t, 0.26, { type: 'highpass', f0: 6000, gain: 0.05, attack: 0.01 });
  }

  /**
   * ROAR ignition: the call ("ROMPILIPOMPOM!") is already ringing from
   * playVoice(), then the reel spins, clunks to a stop and pays out a slot
   * machine jackpot — bell arpeggio, cha-ching and a coin cascade.
   *
   * The cue is ~250 Web Audio nodes; creating them all in the frame the roar
   * fires visibly hitched the run on slower devices. It is split into timed
   * batches (all anchored to the same audio-clock time t), so the sound is
   * bit-for-bit the same cue with a smooth main thread.
   */
  boostStart() {
    if (!this._ok()) return;
    this._setBoost(true);
    const t = this._t(0.004);
    const sb = this.sfxBus;

    const tick = (i) => {
      const k = i / 27;
      this._noise(t + 0.08 + k * 1.12, 0.02, {
        type: 'bandpass',
        f0: 2100 + 700 * k,
        Q: 5,
        gain: 0.05 + 0.045 * k,
        attack: 0.001,
      });
    };

    // ---- batch 1 (now): lever pull + reel motor + first ticks ----
    this._tone('sine', 150, 62, t, 0.14, 0.46, sb, { attack: 0.004 });
    this._noise(t, 0.09, { type: 'bandpass', f0: 760, f1: 280, Q: 2.2, gain: 0.26, attack: 0.002 });
    this._noise(t, 0.03, { type: 'highpass', f0: 3200, gain: 0.1, attack: 0.001 });

    this._tone('sawtooth', 190, 520, t + 0.06, 1.16, 0.045, sb, { attack: 0.08, lp: 1500, q: 2.5 });
    this._tone('square', 95, 260, t + 0.06, 1.16, 0.025, sb, { attack: 0.08, lp: 800, q: 1.2 });
    for (let i = 0; i < 6; i++) tick(i);

    // ---- batch 2: spinning reel ticks ----
    this._later(24, () => {
      for (let i = 6; i < 15; i++) tick(i);
    });
    this._later(52, () => {
      for (let i = 15; i < 22; i++) tick(i);
    });
    this._later(80, () => {
      for (let i = 22; i < 28; i++) tick(i);
    });

    // ---- batch 3: three reels lock in: thunk · thunk · THUNK ----
    this._later(104, () => {
      const stops = [1.28, 1.44, 1.6];
      for (let i = 0; i < stops.length; i++) {
        const ts = t + stops[i];
        this._tone('sine', 135 - i * 14, 54, ts, 0.16, 0.4 + i * 0.06, sb, { attack: 0.003 });
        this._noise(ts, 0.11, { type: 'lowpass', f0: 1800, f1: 240, gain: 0.28, attack: 0.002 });
        this._noise(ts, 0.035, { type: 'bandpass', f0: 4200, Q: 3, gain: 0.1, attack: 0.001 });
      }
    });

    // ---- batch 4: jackpot bells: ding-ding-ding-ding-ding-ding! ----
    this._later(128, () => {
      const bells = [1568.0, 1975.5, 2349.3, 2637.0, 3136.0, 3951.1];
      for (let i = 0; i < bells.length; i++) {
        const f = bells[i];
        const ts = t + 1.67 + i * 0.07;
        this._tone('triangle', f, f, ts, 0.5, 0.19, sb, { attack: 0.003 });
        this._tone('sine', f * 2, f * 2, ts, 0.3, 0.065, sb, { attack: 0.003 });
        this._tone('sine', f * 1.5, f * 1.5, ts + 0.008, 0.22, 0.042, sb, { attack: 0.003 });
      }
    });

    // ---- batch 5: cha-ching metallic cash hit ----
    this._later(152, () => {
      const tc = t + 1.72;
      this._noise(tc - 0.05, 0.07, { type: 'bandpass', f0: 3200, f1: 8200, Q: 1.2, gain: 0.2, attack: 0.02 });
      for (const [f, g] of [
        [4186.0, 0.13],
        [5274.0, 0.09],
        [6271.9, 0.06],
      ]) {
        this._tone('sine', f, f * 0.995, tc, 0.65, g, sb, { attack: 0.002 });
        this._tone('triangle', f * 0.5, f * 0.5, tc, 0.42, g * 0.5, sb, { attack: 0.002 });
      }
    });

    // deterministic coin-cascade sequence (computed once, played in two batches)
    const cascade = [];
    {
      let seed = 7;
      const r = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      const tc = t + 1.72;
      for (let i = 0; i < 28; i++) {
        const k = i / 27;
        cascade.push({
          ts: tc + 0.02 + k * 0.9 + r() * 0.05,
          f: 2500 + r() * 4200,
          dur: 0.05 + r() * 0.08,
          wave: r() > 0.5 ? 'triangle' : 'sine',
          gain: 0.036 + 0.034 * (1 - k),
        });
      }
    }
    const playCascade = (i0, i1) => {
      for (let i = i0; i < i1; i++) {
        const n = cascade[i];
        this._tone(n.wave, n.f, n.f * 0.985, n.ts, n.dur, n.gain, sb, { attack: 0.002 });
      }
    };

    // ---- batches 6-7: coin cascade, bright pings raining out ----
    this._later(176, () => playCascade(0, 14));
    this._later(200, () => playCascade(14, 28));

    // ---- batch 8: surge whoosh + sub boom under the payout ----
    this._later(224, () => {
      this._tone('sine', 130, 36, t + 1.6, 1.15, 0.5, sb, { attack: 0.006 });
      this._noise(t + 1.58, 0.8, { type: 'bandpass', f0: 300, f1: 5600, Q: 0.8, gain: 0.16, attack: 0.3 });
      this._noise(t + 1.7, 1.3, { type: 'highpass', f0: 6200, gain: 0.07, attack: 0.15 });
    });
  }

  boostEnd() {
    if (!this._ok()) return;
    this._setBoost(false);
    const t = this._t();
    this._tone('sawtooth', 540, 128, t, 0.42, 0.11, this.sfxBus, { attack: 0.008, lp: 1600, lpTo: 380 });
    this._noise(t, 0.45, { type: 'bandpass', f0: 2400, f1: 420, Q: 0.9, gain: 0.15, attack: 0.02 });
  }

  death() {
    if (!this._ok()) return;
    const t = this._t(0.003);
    this._noise(t, 0.85, { type: 'lowpass', f0: 4200, f1: 110, gain: 0.6, attack: 0.004 });
    this._tone('sine', 172, 26, t, 0.95, 0.72, this.sfxBus, { attack: 0.004 });
    this._tone('square', 300, 48, t, 0.55, 0.11, this.sfxBus, { attack: 0.004, lp: 900, lpTo: 220 });
    this._noise(t + 0.02, 0.6, { type: 'bandpass', f0: 760, Q: 3, gain: 0.2, attack: 0.005 });
  }

  startRun() {
    if (!this._ok()) return;
    const t = this._t(0.01);
    this._noise(t, 0.38, { type: 'bandpass', f0: 380, f1: 3200, Q: 0.8, gain: 0.2, attack: 0.12 });
    this._tone('triangle', 440, 440, t + 0.02, 0.16, 0.09, this.sfxBus, { attack: 0.006 });
    this._tone('triangle', 660, 660, t + 0.1, 0.26, 0.1, this.sfxBus, { attack: 0.006 });
    this._tone('sine', 880, 880, t + 0.1, 0.3, 0.04, this.sfxBus, { attack: 0.006 });
  }

  record() {
    if (!this._ok()) return;
    const t = this._t(0.02);
    const notes = [72, 76, 79, 84, 88, 91, 96];
    notes.forEach((m, i) => {
      const f = mtof(m);
      const tt = t + i * 0.095;
      this._tone('triangle', f, f, tt, 0.32, 0.11, this.sfxBus, { attack: 0.006 });
      this._tone('sine', f * 2, f * 2, tt, 0.22, 0.035, this.sfxBus, { attack: 0.006 });
    });
    this._noise(t, 1.0, { type: 'highpass', f0: 5200, gain: 0.09, attack: 0.25 });
  }

  ui() {
    if (!this._ok()) return;
    const t = this._t(0.002);
    this._tone('sine', 620, 880, t, 0.07, 0.1, this.sfxBus, { attack: 0.004 });
    this._tone('triangle', 1240, 1760, t, 0.06, 0.035, this.sfxBus, { attack: 0.004 });
  }

  uiBack() {
    if (!this._ok()) return;
    const t = this._t(0.002);
    this._tone('sine', 560, 330, t, 0.09, 0.09, this.sfxBus, { attack: 0.004 });
  }

  // =================================================================== VOICE
  playVoice() {
    if (!this._ok()) return 2.4;
    const ctx = this.ctx;
    const t = this._t(0.03);
    let dur = 1.6;

    if (this.voiceBuf) {
      dur = Math.min(2.4, this.voiceBuf.duration);
      // main voice: presence + air lift so every syllable cuts over the mix
      const src = ctx.createBufferSource();
      src.buffer = this.voiceBuf;
      src.playbackRate.value = 1.0;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 55;
      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 2900;
      presence.Q.value = 0.85;
      presence.gain.value = 4.5;
      const air = ctx.createBiquadFilter();
      air.type = 'highshelf';
      air.frequency.value = 6200;
      air.gain.value = 3.0;
      const g = ctx.createGain();
      g.gain.value = 1.45;
      src.connect(hp).connect(presence).connect(air).connect(g).connect(this.voiceBus);
      src.start(t);

      // subtle deep double for chest weight, lowpassed below the consonants
      const low = ctx.createBufferSource();
      low.buffer = this.voiceBuf;
      low.playbackRate.value = 0.75;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      lp.Q.value = 0.6;
      const lg = ctx.createGain();
      lg.gain.value = 0.22;
      low.connect(lp).connect(lg).connect(this.voiceBus);
      low.start(t + 0.015);
    } else {
      // synth fallback: growling formant sweep
      const f = mtof(38);
      this._tone('sawtooth', f * 2, f, t, 1.1, 0.35, this.voiceBus, { attack: 0.03, lp: 720, lpTo: 240, q: 6 });
      this._tone('square', f * 1.5, f * 0.75, t + 0.15, 0.9, 0.2, this.voiceBus, { attack: 0.03, lp: 620, q: 4 });
      this._noise(t, 1.0, { type: 'bandpass', f0: 420, f1: 180, Q: 3, gain: 0.25, attack: 0.05, dest: this.voiceBus });
    }

    // sub thump under the word, short enough not to cloud the clip
    this._tone('sine', 110, 38, t, 0.85, 0.20, this.voiceBus, { attack: 0.006 });

    this._setMusicDuck(true, dur + 2.0);
    return dur;
  }

  /**
   * Coin-combo callout. `name` is 'pompa' (15), 'amonga' (30) or 'kongalala'
   * (60). Each WAV is already mastered for its own voice character, so the
   * live chain only trims level and ducks the music under the call.
   */
  playComboVoice(name) {
    if (!this._ok()) return 0.9;
    const ctx = this.ctx;
    const t = this._t(0.2); // lands on the stinger's drop
    const buf = this.comboVoiceBufs ? this.comboVoiceBufs[name] : null;
    let dur = 0.9;

    if (buf) {
      dur = Math.min(2.2, buf.duration);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 1.0;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 60;
      const g = ctx.createGain();
      g.gain.value = name === 'pompa' ? 1.15 : name === 'amonga' ? 1.3 : 1.32;
      src.connect(hp).connect(g).connect(this.voiceBus);
      src.start(t);
    } else if (name === 'pompa') {
      // synth fallbacks: a short voiced motif per tier
      this._tone('triangle', 392, 294, t, 0.5, 0.2, this.voiceBus, { attack: 0.06, lp: 1500, lpTo: 700 });
      this._tone('sine', 784, 588, t, 0.4, 0.05, this.voiceBus, { attack: 0.08 });
      this._noise(t, 0.45, { type: 'bandpass', f0: 2200, Q: 1.4, gain: 0.05, attack: 0.12, dest: this.voiceBus });
    } else if (name === 'amonga') {
      this._tone('square', 392, 523, t, 0.16, 0.12, this.voiceBus, { attack: 0.008, lp: 3600, q: 2 });
      this._tone('square', 523, 659, t + 0.13, 0.2, 0.12, this.voiceBus, { attack: 0.008, lp: 3800, q: 2 });
      this._tone('square', 659, 784, t + 0.27, 0.26, 0.1, this.voiceBus, { attack: 0.008, lp: 4000, q: 2 });
    } else {
      this._tone('sawtooth', 196, 131, t, 0.7, 0.22, this.voiceBus, { attack: 0.02, lp: 1100, lpTo: 500, q: 3 });
      this._tone('sine', 98, 65, t, 0.75, 0.18, this.voiceBus, { attack: 0.02 });
    }

    this._setMusicDuck(true, dur + 1.2);
    return dur;
  }

  dispose() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    for (const id of this._timers) clearTimeout(id);
    this._timers.clear();
    for (const src of [this._musicSrc, this._boostSrc]) {
      try {
        src?.stop();
      } catch {
        /* ignore */
      }
    }
    this._musicSrc = null;
    this._boostSrc = null;
    this._boostGain = null;
    try {
      this.ctx?.close();
    } catch {
      /* ignore */
    }
    this.ctx = null;
    this.ready = false;
  }
}
