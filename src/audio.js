// Every sound is synthesised, so there is nothing to download.
export class Sound {
  constructor() { this.muted = false; }
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.ctx = new C(); this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.8; const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination);
    const b = this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q, g) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const a = c.createGain(); a.gain.value = g; s.connect(fl).connect(a).connect(this.out); s.start(); return { fl, a }; };
    this.wind = loop('bandpass', 320, 0.7, 0.10); this.wind2 = loop('bandpass', 820, 3.5, 0.018); this.slide = loop('bandpass', 2600, 0.6, 0); const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 0.09; lg.gain.value = 170; l.connect(lg).connect(this.wind.fl.frequency); const l2 = c.createGain(); l2.gain.value = 330; l.connect(l2).connect(this.wind2.fl.frequency); l.start();
  }
  mute(m) { this.muted = m; if (this.out) this.out.gain.value = m ? 0 : 0.8; }
  move(v) { if (this.slide) this.slide.a.gain.setTargetAtTime(Math.min(v * 0.0035, 0.10), this.ctx.currentTime, 0.12); }
  burst(type, f0, f1, q, g, t, wait = 0) { const c = this.ctx; if (!c || g < 0.004) return; const n = c.currentTime + wait, s = c.createBufferSource(), f = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, n); f.frequency.exponentialRampToValueAtTime(f1, n + t); a.gain.setValueAtTime(0.0001, n); a.gain.linearRampToValueAtTime(g, n + Math.min(0.03, t * 0.2)); a.gain.exponentialRampToValueAtTime(0.0001, n + t); s.connect(f).connect(a).connect(this.out); s.start(n, Math.random() * 2); s.stop(n + t + 0.05); }
  tone(type, f0, f1, g, t, wait = 0) { const c = this.ctx; if (!c || g < 0.004) return; const n = c.currentTime + wait, o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(f1, n + t); a.gain.setValueAtTime(0.0001, n); a.gain.linearRampToValueAtTime(g, n + 0.015); a.gain.exponentialRampToValueAtTime(0.0001, n + t); o.connect(a).connect(this.out); o.start(n); o.stop(n + t + 0.05); }
  hiss(g = 1) { this.burst('highpass', 3800, 5200, 0.8, 0.22 * g, 0.5); }
  rattle(g = 1) { for (let i = 0; i < 9; i++) this.burst('bandpass', 5200, 4600, 3, 0.20 * g, 0.03, i * 0.042); }
  strike(g = 1) { this.burst('bandpass', 700, 2600, 1, 0.38 * g, 0.18); this.hiss(0.5 * g); }
  bite(g = 1) { this.burst('lowpass', 1800, 240, 1, 0.75 * g, 0.13); this.tone('sine', 150, 46, 0.5 * g, 0.18); this.burst('bandpass', 3000, 900, 2, 0.25 * g, 0.05, 0.02); }
  gulp() { this.tone('sine', 210, 62, 0.42, 0.24); this.tone('sine', 120, 50, 0.3, 0.2, 0.12); this.burst('lowpass', 700, 150, 2, 0.35, 0.25); }
  level() { [146.8, 220, 293.7, 440].forEach((f, i) => { this.tone('triangle', f, f, 0.16, 1.1, i * 0.09); this.tone('sine', f * 2.01, f * 2, 0.05, 1.3, i * 0.09); }); }
  boss() { this.tone('sawtooth', 58, 41, 0.25, 2.2); this.tone('sine', 82, 55, 0.4, 2.4); this.rattle(1); this.hiss(1); }
  death() { this.tone('sine', 110, 28, 0.6, 1.9); this.burst('lowpass', 900, 90, 0.7, 0.5, 1.6); }
  coin(g = 1) { this.tone('triangle', 1180, 1170, 0.10 * g, 0.09); this.tone('triangle', 1760, 1750, 0.12 * g, 0.28, 0.07); }
  click() { this.tone('triangle', 520, 300, 0.1, 0.06); }
}
