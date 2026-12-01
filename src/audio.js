// The sound of the sea, made in the browser: no audio files.
//
// Filtered noise that follows the real motion of the water (a hush when it
// creeps, a rush when it runs), a brighter pour while a hollow fills, a low
// boom when a wave lands on the rock, and one long sung note for each pool
// that comes alive, which stays. Nothing sounds before the first click.

const NOTES = [196.0, 293.66, 246.94]; // G3, D4, B3: each living pool adds one to the chord
const FORMANTS = [[430, 7, 1.0], [860, 9, 0.42], [2550, 10, 0.12]]; // a soft "oh"

export class SeaSound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.voices = [];
    this.lastBoom = 0;
    this.level = { wash: 0, pour: 0, boom: 0, booms: 0 };
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !this.asleep) this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const out = (this.out = ctx.createGain());
    out.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.3;
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 2048;
    out.connect(comp); comp.connect(this.analyser); this.analyser.connect(ctx.destination);

    // three seconds of noise, different in each ear
    const len = Math.floor(ctx.sampleRate * 3);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    let seed = 12345;
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) { seed = (seed * 1664525 + 1013904223) | 0; d[i] = (seed >>> 8) / 8388608 - 1; }
    }
    const noise = (this.noise = ctx.createBufferSource());
    noise.buffer = buf; noise.loop = true; noise.start();

    const band = (type, freq, q, gain) => {
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gain;
      noise.connect(f); f.connect(g); g.connect(out);
      return { f, g };
    };
    this.wash = band('lowpass', 400, 0.4, 0.012);   // the body of moving water
    this.deep = band('lowpass', 110, 0.7, 0.0);     // its weight
    this.pour = band('bandpass', 1100, 1.6, 0.0);   // water falling into a hollow
    this.hiss = band('highpass', 3200, 0.5, 0.0);   // foam
    if (ctx.state === 'suspended') ctx.resume();
    if (this.pendingNotes) { for (const i of this.pendingNotes) this.sing(i); this.pendingNotes = null; }
  }

  update(sea, dt) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, st = sea.stats;
    const run = Math.min(1, Math.sqrt(Math.max(0, st.energy)) * 6.5); // 0 still .. 1 a thrown wave
    this.wash.g.gain.setTargetAtTime(0.012 + 0.44 * run, t, 0.06);
    this.wash.f.frequency.setTargetAtTime(330 + 2500 * run * run, t, 0.08);
    this.deep.g.gain.setTargetAtTime(0.5 * run, t, 0.1);
    this.hiss.g.gain.setTargetAtTime(0.05 * run * run, t, 0.1);
    let inflow = 0, fill = 0;
    for (let i = 0; i < sea.poolInflow.length; i++) {
      if (sea.poolInflow[i] > inflow) { inflow = sea.poolInflow[i]; fill = sea.poolFill[i]; }
    }
    const pour = Math.min(1, Math.max(0, inflow) * 0.9);
    this.pour.g.gain.setTargetAtTime(0.30 * pour, t, 0.05);
    // the pitch climbs as the hollow fills, the way a jug tells you it is nearly full
    this.pour.f.frequency.setTargetAtTime(800 + 1700 * Math.min(1.1, fill), t, 0.1);
    this.level.wash = run; this.level.pour = pour;

    // a wave landing on the rock
    const hit = st.surge;
    if (hit > 0.012 && t - this.lastBoom > 0.45 && hit > (this.prevSurge || 0)) {
      this.boom(Math.min(1, hit / 0.07));
      this.lastBoom = t;
    }
    this.prevSurge = hit;
  }

  boom(strength) {
    const ctx = this.ctx, t = ctx.currentTime;
    this.level.boom = strength; this.level.booms++;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(82, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.5);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.10 + 0.5 * strength, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 1);
    // and the slap of it
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500 + 900 * strength;
    const n = ctx.createGain();
    n.gain.setValueAtTime(0.0001, t);
    n.gain.exponentialRampToValueAtTime(0.05 + 0.22 * strength, t + 0.03);
    n.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    this.noise.connect(f); f.connect(n); n.connect(this.out);
    setTimeout(() => { try { this.noise.disconnect(f); f.disconnect(); n.disconnect(); } catch { /* already gone */ } }, 1200);
  }

  // One long sung note for a pool that has come alive. It stays.
  sing(i) {
    const ctx = this.ctx;
    if (!ctx) { (this.pendingNotes ||= []).push(i); return; }
    if (this.voices[i]) return;
    const t = ctx.currentTime, f0 = NOTES[i % NOTES.length];
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.5, t + 2.6);
    env.gain.setTargetAtTime(0.22, t + 2.6, 4.0);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (pan.pan) pan.pan.value = [-0.25, 0.3, 0.05][i % 3];
    const vib = ctx.createOscillator(), vibAmt = ctx.createGain();
    vib.frequency.value = 4.6 + 0.3 * i;
    vibAmt.gain.setValueAtTime(0, t); vibAmt.gain.linearRampToValueAtTime(9, t + 3.5); // cents
    vib.connect(vibAmt); vib.start(t);
    const mix = ctx.createGain(); mix.gain.value = 0.9;
    const oscs = [];
    for (const [type, mul, cents, gain] of [['sawtooth', 1, -5, 1], ['sawtooth', 1, 6, 0.8], ['triangle', 2, 2, 0.25]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = f0 * mul; o.detune.value = cents; g.gain.value = gain;
      vibAmt.connect(o.detune); o.connect(g); g.connect(mix); o.start(t); oscs.push(o);
    }
    for (const [freq, q, gain] of FORMANTS) {
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gain;
      mix.connect(f); f.connect(g); g.connect(env);
    }
    env.connect(pan); pan.connect(this.out);
    this.voices[i] = { env, oscs: [...oscs, vib] };
  }

  clearNotes() {
    this.pendingNotes = null;
    const ctx = this.ctx;
    for (const v of this.voices) {
      if (!v) continue;
      const t = ctx.currentTime;
      v.env.gain.cancelScheduledValues(t); v.env.gain.setTargetAtTime(0, t, 0.3);
      for (const o of v.oscs) o.stop(t + 2);
    }
    this.voices = [];
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.03);
    return this.muted;
  }

  sleep() { this.asleep = true; if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  wake() { this.asleep = false; if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  // loudest sample right now, for the verify script
  peak() {
    if (!this.analyser) return 0;
    const d = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(d);
    let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
    return m;
  }
}
