/* G1516: Mycelium Solenoid - Procedural Web Audio Synthesizer */
(function (global) {
  'use strict';

  const PENTATONIC = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = false;
      this.unlocked = false;
    }

    unlock() {
      if (this.unlocked) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.32;
        this.master.connect(this.ctx.destination);
        this.unlocked = true;
      } catch (_) {
        // Ignore audio init errors in restricted environments
      }
    }

    setMuted(m) {
      this.muted = Boolean(m);
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.32, this.ctx.currentTime, 0.02);
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    _ready() {
      if (!this.ctx || !this.master || this.muted) return false;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    _noiseBuffer(durationSec) {
      const length = Math.max(1, Math.floor(this.ctx.sampleRate * durationSec));
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    playBeat(accent, isLevel2) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;

      // Subterranean wooden-kick pulse
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const baseFreq = accent ? (isLevel2 ? 128 : 112) : (isLevel2 ? 96 : 86);
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.085);

      gain.gain.setValueAtTime(accent ? 0.24 : 0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.11);

      // Soft brass tick on beat
      const tick = this.ctx.createOscillator();
      const tickGain = this.ctx.createGain();
      tick.type = 'triangle';
      tick.frequency.setValueAtTime(accent ? 980 : 620, t);
      tick.frequency.exponentialRampToValueAtTime(340, t + 0.025);
      tickGain.gain.setValueAtTime(accent ? 0.06 : 0.03, t);
      tickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
      tick.connect(tickGain);
      tickGain.connect(this.master);
      tick.start(t);
      tick.stop(t + 0.035);
    }

    playMove() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(560, t + 0.028);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.04);
    }

    playPulse() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;

      // Magnetic coil thump
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(720, t);
      filter.frequency.exponentialRampToValueAtTime(140, t + 0.09);

      osc.frequency.setValueAtTime(210, t);
      osc.frequency.exponentialRampToValueAtTime(58, t + 0.09);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.11);

      // Pneumatic snap
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer(0.05);
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.setValueAtTime(1450, t);
      nFilter.Q.value = 1.8;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.09, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
      src.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.master);
      src.start(t);
    }

    playPinHit(quality, comboStep) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const idx = Math.min(PENTATONIC.length - 1, Math.max(0, comboStep % PENTATONIC.length));
      const base = PENTATONIC[idx] * (quality === 'perfect' ? 1.0 : 0.94);

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = quality === 'perfect' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(base, t);
      gain.gain.setValueAtTime(quality === 'perfect' ? 0.24 : 0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (quality === 'perfect' ? 0.34 : 0.22));
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.36);

      if (quality === 'perfect') {
        const harm = this.ctx.createOscillator();
        const hGain = this.ctx.createGain();
        harm.type = 'sine';
        harm.frequency.setValueAtTime(base * 1.5, t + 0.015);
        hGain.gain.setValueAtTime(0.11, t + 0.015);
        hGain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
        harm.connect(hGain);
        hGain.connect(this.master);
        harm.start(t + 0.015);
        harm.stop(t + 0.34);
      }
    }

    playSequenceComplete() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const notes = [392.0, 493.88, 587.33, 783.99];
      notes.forEach((freq, i) => {
        const start = t + i * 0.045;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.14, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(start);
        osc.stop(start + 0.44);
      });
    }

    playFlowActivate() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const start = t + i * 0.055;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.11, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(start);
        osc.stop(start + 0.52);
      });
    }

    playValveFlip(side) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1100;

      const f1 = side === 'A' ? 320 : 410;
      const f2 = side === 'A' ? 240 : 560;
      osc.frequency.setValueAtTime(f1, t);
      osc.frequency.exponentialRampToValueAtTime(f2, t + 0.055);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.07);
    }

    playDryClank() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(75, t + 0.075);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.085);
    }

    playSporeHit() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;

      // Dissonant double crunch
      [118, 157].forEach((f) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(640, t);
        filter.frequency.exponentialRampToValueAtTime(90, t + 0.28);
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(42, t + 0.28);
        gain.gain.setValueAtTime(0.19, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.31);
      });

      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer(0.18);
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'lowpass';
      nFilter.frequency.setValueAtTime(900, t);
      nFilter.frequency.exponentialRampToValueAtTime(180, t + 0.18);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.2, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      src.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.master);
      src.start(t);
    }

    playPhaseWarning() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      [0, 0.18].forEach((offset, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(idx === 0 ? 520 : 415, t + offset);
        gain.gain.setValueAtTime(0.18, t + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.16);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t + offset);
        osc.stop(t + offset + 0.17);
      });
    }

    playChuteFill(side) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const base = side === 'A' ? 523.25 : 659.25;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.18, t + 0.08);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.12);
    }

    playMiss() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(118, t + 0.16);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.19);
    }

    playLevelClear() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const chord = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];
      chord.forEach((f, i) => {
        const start = t + i * 0.07;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, start);
        gain.gain.setValueAtTime(0.16, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(start);
        osc.stop(start + 0.68);
      });
    }

    playGameOver() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      const notes = [293.66, 261.63, 220.0, 146.83];
      notes.forEach((f, i) => {
        const start = t + i * 0.11;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 520;
        osc.frequency.setValueAtTime(f, start);
        osc.frequency.exponentialRampToValueAtTime(f * 0.85, start + 0.25);
        gain.gain.setValueAtTime(0.12, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);
        osc.start(start);
        osc.stop(start + 0.3);
      });
    }
  }

  global.SoundEngine = SoundEngine;
})(window);
