// Sound, synthesized live with WebAudio: no audio files, nothing to download.
// A punch is a short filtered noise burst with a low thump; a block is a metallic
// ping; a special is a rising sweep; the round bell is two struck sines.
export class SoundFX {
  constructor() {
    this.context = null;
    this.muted = false;
    this.master = null;
  }

  /** Create the audio context on the first user gesture (browsers require it). */
  ensure() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      this.context = new Ctor();
      this.master = this.context.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.context.destination);
    } catch {
      this.context = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, endFreq, duration, type, volume, when = 0) {
    if (!this.context || this.muted) return;
    const t0 = this.context.currentTime + when;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + duration);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  noise(duration, volume, filterFreq, when = 0) {
    if (!this.context || this.muted) return;
    const t0 = this.context.currentTime + when;
    const length = Math.max(1, Math.floor(this.context.sampleRate * duration));
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t0);
  }

  punch() { this.noise(0.09, 0.9, 900); this.tone(160, 60, 0.12, 'sine', 0.8); }
  heavy() { this.noise(0.16, 1.0, 600); this.tone(120, 40, 0.2, 'sine', 1.0); }
  block() { this.tone(880, 660, 0.08, 'square', 0.25); this.noise(0.05, 0.3, 4000); }
  whiff() { this.noise(0.07, 0.25, 2400); }
  jump() { this.tone(280, 520, 0.12, 'sine', 0.2); }
  special() { this.tone(220, 1320, 0.28, 'sawtooth', 0.3); this.noise(0.25, 0.4, 3000); }
  fireball() { this.noise(0.3, 0.5, 1800); this.tone(440, 110, 0.3, 'sawtooth', 0.25); }
  ko() { this.noise(0.5, 1.0, 400); this.tone(90, 30, 0.6, 'sine', 1.0); }
  bell() { this.tone(1244, 1244, 0.5, 'sine', 0.5); this.tone(1244, 1244, 0.5, 'sine', 0.4, 0.18); }
  round() { this.tone(660, 660, 0.12, 'square', 0.3); this.tone(990, 990, 0.2, 'square', 0.3, 0.12); }
  click() { this.tone(700, 700, 0.05, 'square', 0.2); }
}
