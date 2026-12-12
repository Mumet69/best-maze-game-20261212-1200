// audio.js — every sound in Kitsunebi is synthesised with WebAudio.
// No audio files, no network: bells, gems, dashes and the shrine's night
// ambience are all oscillators and filtered noise, created on first input.

(function () {
"use strict";
/** A tiny synth for shrine sounds. Safe to construct before any gesture. */
class ShrineAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.ambientNodes = null;
  }

  /** Create/resume the context. Must be called from a user gesture. */
  unlock() {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
  }

  /** Toggle mute; returns the new muted flag. */
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  /** One enveloped oscillator note. */
  playTone({ freq, endFreq = null, type = "sine", seconds = 0.3, volume = 0.2, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + seconds);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  /** Short filtered-noise burst (dash whoosh, hurt thud, petal rustle). */
  playNoise({ seconds = 0.25, volume = 0.15, fromHz = 400, toHz = 1800, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(fromHz, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, toHz), t0 + seconds);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(t0);
  }

  /** Soft paw-step tick, pitch wandering a little so it never grates. */
  step() {
    this.playTone({ freq: 190 + Math.random() * 60, endFreq: 120, type: "triangle", seconds: 0.07, volume: 0.035 });
  }

  /** Foxfire dash: a rising breath of noise. */
  dash() {
    this.playNoise({ seconds: 0.28, volume: 0.16, fromHz: 500, toHz: 2600 });
    this.playTone({ freq: 620, endFreq: 1240, type: "sine", seconds: 0.22, volume: 0.05 });
  }

  /** Suzu bell: bright struck metal with a long shimmering tail. */
  bell() {
    for (const [freq, vol, delay] of [[1568, 0.20, 0], [2093, 0.12, 0.02], [2637, 0.07, 0.05], [1046, 0.10, 0]]) {
      this.playTone({ freq, type: "sine", seconds: 1.4, volume: vol, delay });
    }
  }

  /** Magatama gem: a small two-note sparkle. */
  gem() {
    this.playTone({ freq: 1318, type: "triangle", seconds: 0.18, volume: 0.12 });
    this.playTone({ freq: 1975, type: "triangle", seconds: 0.28, volume: 0.10, delay: 0.07 });
  }

  /** Wisp touch: low thud and a falling wail. */
  hurt() {
    this.playTone({ freq: 220, endFreq: 70, type: "sawtooth", seconds: 0.35, volume: 0.16 });
    this.playNoise({ seconds: 0.2, volume: 0.12, fromHz: 900, toHz: 200 });
  }

  /** The torii seal breaks: a pentatonic shrine arpeggio. */
  gateOpen() {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    scale.forEach((freq, i) => {
      this.playTone({ freq, type: "triangle", seconds: 0.9, volume: 0.14, delay: i * 0.11 });
      this.playTone({ freq: freq * 2, type: "sine", seconds: 0.6, volume: 0.04, delay: i * 0.11 });
    });
  }

  /** Depth cleared: warm major lift. */
  depthClear() {
    [392, 523.25, 659.25, 783.99].forEach((freq, i) =>
      this.playTone({ freq, type: "triangle", seconds: 0.8, volume: 0.13, delay: i * 0.13 }));
  }

  /** The gloom wins: slow descending tones. */
  gameOver() {
    [440, 349.23, 293.66, 220].forEach((freq, i) =>
      this.playTone({ freq, type: "sine", seconds: 1.1, volume: 0.14, delay: i * 0.28 }));
  }

  /** UI confirmation blip. */
  uiClick() {
    this.playTone({ freq: 880, endFreq: 1174, type: "triangle", seconds: 0.12, volume: 0.08 });
  }

  /** Start the quiet night ambience: two detuned pads breathing slowly. */
  startAmbience() {
    if (!this.ctx || this.ambientNodes) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.028;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 520;
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    oscA.type = "sine";
    oscB.type = "triangle";
    oscA.frequency.value = 196; // G3
    oscB.frequency.value = 294.5; // ~D4, slightly detuned for shimmer
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain).connect(gain.gain);
    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain).connect(this.master);
    oscA.start();
    oscB.start();
    lfo.start();
    this.ambientNodes = { oscA, oscB, lfo, gain };
  }
}

Object.assign(window.Kitsunebi, { ShrineAudio });
})();
