// All the sound, made in the browser with WebAudio: no audio files.
// `Synth` builds the voices on any audio context, live or offline, and every
// method takes the time it should sound at. `createAudio` is what the game
// talks to: it keeps a log of every call so the same performance can be
// rendered offline (for recordings and for measuring levels). The music's notes
// come from music.js; here they are only given a sound.

import { notes, bedEvents } from './music.js';

const SOUND_RATE = 44100;
const LEVELS = { sound: 0.8, music: 0.6 }; // where the two sliders start
const SOUND_GAIN = 1; // what a slider at 1 means on each bus
const MUSIC_GAIN = 1;
const AHEAD = 0.6; // how far ahead of the clock the page schedules notes, in seconds
// what keeps sounding until told otherwise: remembered for a context that starts late
const BEDS = ['wind', 'lift', 'rumble', 'hush', 'skiers', 'drip', 'crowd', 'music'];
const BUSY = ['skiers', 'drip', 'crowd']; // beds made of separate small sounds

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noiseBuffer(ctx, seconds, kind, seed) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const rand = seeded(seed);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = rand() * 2 - 1;
    if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; data[i] = last * 3.5; } else data[i] = w;
  }
  return buffer;
}

export class Synth {
  constructor(ctx, levels = LEVELS) {
    this.ctx = ctx;
    this.rand = seeded(11);
    this.white = noiseBuffer(ctx, 2.7, 'white', 1);
    this.brown = noiseBuffer(ctx, 3.3, 'brown', 2);
    this.sounding = 0; // one-shot sources that have not ended yet
    this.made = null; // collects the oscillators of the music note being built
    this.horizon = 0; // notes are scheduled up to here
    this.late = 0; // offline: how long before the render's start this call was made

    // the voices -> sound bus, the music -> music bus; both -> limiter -> master (mute) -> out
    this.master = ctx.createGain();
    this.master.gain.value = 1;
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -6;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 10;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.2;
    this.bus = ctx.createGain();
    this.bus.gain.value = SOUND_GAIN * levels.sound;
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = MUSIC_GAIN * levels.music;
    this.ceiling = ctx.createGain();
    this.ceiling.gain.value = 0.78;
    this.bus.connect(this.limiter).connect(this.ceiling).connect(this.master).connect(ctx.destination);
    this.musicBus.connect(this.limiter);
    // the beds sit behind one gain, so a pause can pull them down
    this.beds = this.level(1);
    this.beds.connect(this.bus);

    // the far wall: one clear slap back, then a fainter one
    this.echo = ctx.createGain();
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.47;
    const wallTone = ctx.createBiquadFilter();
    wallTone.type = 'lowpass';
    wallTone.frequency.value = 1100;
    const wet = ctx.createGain();
    wet.gain.value = 0.42;
    const again = ctx.createGain();
    again.gain.value = 0.34;
    this.echo.connect(delay).connect(wallTone).connect(wet).connect(this.bus);
    wallTone.connect(again).connect(delay);

    // the music: every note -> musicIn (pulled down on pause) -> gate (shut for 'silence') -> music bus,
    // with a soft repeat behind it for some air
    this.musicIn = this.level(1);
    this.gate = this.level(1);
    const send = this.level(0.3);
    const air = ctx.createDelay(1);
    air.delayTime.value = 0.36;
    const airTone = this.filter('lowpass', 2400, 0.5);
    this.airAgain = this.level(0.36);
    this.musicIn.connect(this.gate).connect(this.musicBus);
    this.musicIn.connect(send).connect(air).connect(airTone).connect(this.gate);
    airTone.connect(this.airAgain).connect(air);
    this.playing = null; // the music's state: { state, intensity, began, done, seed, layer }
    this.tunes = 0;
    this.faded = []; // layers on their way out
    this.busy = {}; // skiers, drip, crowd: { gain, level, began, done, seed }
  }

  // ---- helpers -----------------------------------------------------------------
  noise(buffer, t, dur) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const offset = this.rand() * (buffer.duration - 0.1);
    src.start(t, offset);
    if (dur) { src.stop(t + dur + 0.05); this.count(src); }
    return src;
  }
  osc(type, freq, t, dur) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.start(t);
    if (dur) { o.stop(t + dur + 0.05); this.count(o); }
    if (this.made) this.made.push(o);
    return o;
  }
  // keep count of the one-shots still sounding
  count(src) {
    this.sounding++;
    src.onended = () => { this.sounding--; };
  }
  filter(type, freq, q = 0.7) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }
  // a gain that jumps to `peak` and dies away over `decay` seconds
  hit(t, peak, decay, attack = 0.002) {
    const g = this.level(0.0001); // shut before it starts: a source can begin a sample ahead of the first ramp
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }
  level(v = 0) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    return g;
  }
  // a gain that comes up to `peak` over `rise` seconds, holds, and is gone again `dur` seconds after t
  swell(t, peak, dur, rise, fall = rise) {
    const g = this.level(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + rise);
    g.gain.setValueAtTime(peak, t + Math.max(rise, dur - fall));
    g.gain.linearRampToValueAtTime(0, t + Math.max(rise, dur - fall) + fall);
    return g;
  }

  // ---- the beds: wind, the lift, the slide's rumble --------------------------------
  startBeds(t) {
    const ctx = this.ctx;
    // wind
    this.windGain = this.level(0);
    const wind = this.noise(this.white, t);
    const windBand = this.filter('bandpass', 520, 0.6);
    const gust = this.osc('sine', 0.13, t);
    const gustDepth = this.level(170);
    gust.connect(gustDepth).connect(windBand.frequency);
    wind.connect(windBand).connect(this.windGain).connect(this.beds);

    // the lift: an electric motor, a whirr, and the sheaves turning
    this.liftGain = this.level(0);
    this.liftOscs = [this.osc('sawtooth', 55, t), this.osc('square', 110.7, t), this.osc('sawtooth', 164.2, t), this.osc('sawtooth', 221.3, t)];
    const motorTone = this.filter('lowpass', 950, 0.9);
    const mix = [0.34, 0.16, 0.2, 0.22];
    this.liftOscs.forEach((o, k) => { const g = this.level(mix[k]); o.connect(g).connect(motorTone); });
    const whirr = this.noise(this.white, t);
    this.whirrBand = this.filter('bandpass', 1150, 5);
    const whirrGain = this.level(0.5);
    whirr.connect(this.whirrBand).connect(whirrGain).connect(motorTone);
    const throb = this.osc('sine', 8.3, t);
    this.throb = throb;
    const throbDepth = this.level(0.3);
    const throbbed = this.level(0.7);
    throb.connect(throbDepth).connect(throbbed.gain);
    const bright = this.filter('highshelf', 1500, 0.7);
    bright.gain.value = 5;
    motorTone.connect(throbbed).connect(bright).connect(this.liftGain).connect(this.beds);
    const whirrDirect = this.level(0.06);
    this.whirrBand.connect(whirrDirect).connect(this.liftGain);

    // the rumble of moving snow
    this.rumbleBus = this.level(1);
    this.rumbleBus.connect(this.beds);
    const low = this.noise(this.brown, t);
    this.rumbleTone = this.filter('lowpass', 150, 0.5);
    this.rumbleLow = this.level(0);
    low.connect(this.rumbleTone).connect(this.rumbleLow).connect(this.rumbleBus);
    const mid = this.noise(this.white, t);
    const midBand = this.filter('bandpass', 400, 0.7);
    this.rumbleMid = this.level(0);
    const churn = this.level(0.7);
    const churnA = this.osc('sine', 5.3, t);
    const churnB = this.osc('sine', 8.9, t);
    const churnDepth = this.level(0.22);
    churnA.connect(churnDepth); churnB.connect(churnDepth); churnDepth.connect(churn.gain);
    mid.connect(midBand).connect(churn).connect(this.rumbleMid).connect(this.rumbleBus);
    const roar = this.noise(this.white, t);
    const roarBand = this.filter('bandpass', 850, 0.7);
    this.rumbleRoar = this.level(0);
    roar.connect(roarBand).connect(this.rumbleRoar).connect(this.rumbleBus);
    const sub = this.osc('sine', 43, t);
    this.rumbleSub = this.level(0);
    sub.connect(this.rumbleSub).connect(this.rumbleBus);
    const hiss = this.noise(this.white, t);
    const hissBand = this.filter('highpass', 3200, 0.5);
    this.rumbleHiss = this.level(0);
    hiss.connect(hissBand).connect(this.rumbleHiss).connect(this.rumbleBus);
  }

  wind(t, level, slew = 0.6) { this.windGain.gain.setTargetAtTime(0.1 * level, t, slew); }

  // level 0..1; rate 1 is running speed, 0 is stopped
  lift(t, level, rate = 1, slew = 0.25) {
    this.liftGain.gain.setTargetAtTime(0.3 * level, t, slew);
    const base = [55, 110.7, 164.2, 221.3];
    this.liftOscs.forEach((o, k) => o.frequency.setTargetAtTime(Math.max(1, base[k] * rate), t, slew));
    this.whirrBand.frequency.setTargetAtTime(Math.max(60, 1150 * rate), t, slew);
    this.throb.frequency.setTargetAtTime(Math.max(0.5, 8.3 * rate), t, slew);
  }

  // level is the snow in motion, in cells (0..5); the rumble grows with it
  rumble(t, level, hiss = 0) {
    const L = Math.min(1.25, Math.pow(Math.max(0, level) / 3.4, 0.7));
    const up = L > (this.lastRumble || 0);
    this.lastRumble = L;
    const slew = up ? 0.06 : 0.16;
    this.rumbleLow.gain.setTargetAtTime(0.42 * L, t, slew);
    this.rumbleMid.gain.setTargetAtTime(1.0 * L, t, slew);
    this.rumbleRoar.gain.setTargetAtTime(0.5 * Math.pow(L, 1.5), t, slew);
    this.rumbleSub.gain.setTargetAtTime(0.2 * L, t, slew);
    this.rumbleTone.frequency.setTargetAtTime(130 + 300 * L, t, slew);
    this.rumbleHiss.gain.setTargetAtTime(0.085 * hiss, t, 0.2);
  }

  // pull the rumble down for a while, so something else can be heard over it
  duck(t, depth = 0.4, hold = 1) {
    this.rumbleBus.gain.setTargetAtTime(depth, t, 0.02);
    this.rumbleBus.gain.setTargetAtTime(1, t + hold, 0.3);
  }

  // one block knocking against another
  clack(t, gain = 0.3, freq = 600) {
    const src = this.noise(this.white, t, 0.12);
    const g = this.hit(t, gain, 0.05 + this.rand() * 0.05);
    src.connect(this.filter('bandpass', freq, 1.3)).connect(g).connect(this.rumbleBus);
    const o = this.osc('sine', freq * 0.28, t, 0.12);
    o.frequency.exponentialRampToValueAtTime(freq * 0.16, t + 0.09);
    o.connect(this.hit(t, gain * 0.9, 0.08)).connect(this.rumbleBus);
  }

  // ---- one-shots --------------------------------------------------------------------
  // the charge: a flat thump, and its echo off the far wall
  thump(t, power = 1) {
    const out = this.level(power);
    out.connect(this.bus);
    out.connect(this.echo);
    const body = this.osc('sine', 150, t, 0.6);
    body.frequency.exponentialRampToValueAtTime(42, t + 0.2);
    body.connect(this.hit(t, 0.8, 0.42)).connect(out);
    const knock = this.osc('triangle', 330, t, 0.3); // so a phone speaker has something to say
    knock.frequency.exponentialRampToValueAtTime(95, t + 0.12);
    knock.connect(this.hit(t, 0.55, 0.2)).connect(out);
    const snap = this.noise(this.white, t, 0.08);
    snap.connect(this.filter('highpass', 1400)).connect(this.hit(t, 0.5, 0.035, 0.001)).connect(out);
    const bark = this.noise(this.white, t, 0.3);
    bark.connect(this.filter('bandpass', 650, 0.7)).connect(this.hit(t, 1.5, 0.18, 0.001)).connect(out);
    const blast = this.noise(this.brown, t, 0.7);
    const tone = this.filter('lowpass', 1300, 0.6);
    tone.frequency.setValueAtTime(1300, t);
    tone.frequency.exponentialRampToValueAtTime(190, t + 0.5);
    blast.connect(tone).connect(this.hit(t, 0.9, 0.55)).connect(out);
  }

  // the red band lets go: a whumpf and a tearing crack
  crack(t, power = 1) {
    const out = this.level(power);
    out.connect(this.bus);
    out.connect(this.echo);
    const whumpf = this.osc('sine', 95, t, 0.5);
    whumpf.frequency.exponentialRampToValueAtTime(48, t + 0.25);
    whumpf.connect(this.hit(t, 0.55, 0.38, 0.012)).connect(out);
    const thud = this.osc('triangle', 210, t, 0.3);
    thud.frequency.exponentialRampToValueAtTime(110, t + 0.15);
    thud.connect(this.hit(t, 0.3, 0.2, 0.01)).connect(out);
    const rip = this.noise(this.white, t, 0.4);
    rip.connect(this.filter('bandpass', 520, 0.8)).connect(this.hit(t, 1.5, 0.26, 0.004)).connect(out);
    for (const [dt, g] of [[0, 0.9], [0.035, 0.6], [0.08, 0.75], [0.15, 0.4], [0.24, 0.3]]) {
      const tear = this.noise(this.white, t + dt, 0.06);
      tear.connect(this.filter('bandpass', 2400 + this.rand() * 1500, 1.2)).connect(this.hit(t + dt, g, 0.03, 0.001)).connect(out);
    }
  }

  // powder settling: a hiss that thins out
  settle(t, gain = 0.1, dur = 2.2) {
    const src = this.noise(this.white, t, dur);
    const g = this.level(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const band = this.filter('highpass', 2600, 0.5);
    band.frequency.setValueAtTime(2600, t);
    band.frequency.linearRampToValueAtTime(5200, t + dur);
    src.connect(band).connect(g).connect(this.bus);
  }

  // a chair's grip running over the tower's sheaves: two clacks
  clank(t, gain = 1) {
    for (const [dt, g] of [[0, 1], [0.085, 0.75]]) {
      const at = t + dt;
      const n = this.noise(this.white, at, 0.06);
      n.connect(this.filter('bandpass', 1900, 3)).connect(this.hit(at, 0.2 * gain * g, 0.035, 0.001)).connect(this.bus);
      const ping = this.osc('triangle', 1245, at, 0.14);
      ping.connect(this.hit(at, 0.08 * gain * g, 0.12, 0.001)).connect(this.bus);
      const knock = this.osc('sine', 190, at, 0.08);
      knock.frequency.exponentialRampToValueAtTime(120, at + 0.05);
      knock.connect(this.hit(at, 0.09 * gain * g, 0.05, 0.001)).connect(this.bus);
    }
  }

  // the slide meets the tower
  impact(t, power = 1) {
    const out = this.level(power);
    out.connect(this.bus);
    out.connect(this.echo);
    const boom = this.osc('sine', 120, t, 1.2);
    boom.frequency.exponentialRampToValueAtTime(36, t + 0.4);
    boom.connect(this.hit(t, 1.0, 1.0)).connect(out);
    const knock = this.osc('triangle', 260, t, 0.3);
    knock.frequency.exponentialRampToValueAtTime(80, t + 0.16);
    knock.connect(this.hit(t, 0.6, 0.22)).connect(out);
    const burst = this.noise(this.white, t, 0.9);
    burst.connect(this.filter('bandpass', 800, 0.5)).connect(this.hit(t, 2.4, 0.7, 0.001)).connect(out);
  }

  // steel giving way: a clang of partials that do not agree, and a screech
  metal(t, power = 1) {
    const out = this.level(power * 1.0);
    out.connect(this.bus);
    out.connect(this.echo);
    const partials = [212, 347, 523, 811, 1290, 1876];
    partials.forEach((f, k) => {
      const o = this.osc(k % 2 ? 'square' : 'triangle', f * (1 + (this.rand() - 0.5) * 0.04), t, 1.4);
      o.frequency.exponentialRampToValueAtTime(f * 0.86, t + 1.2);
      o.connect(this.hit(t, 0.34 / (1 + k * 0.35), 0.5 + this.rand() * 0.7, 0.002)).connect(out);
    });
    const screech = this.noise(this.white, t, 0.9);
    const band = this.filter('bandpass', 2600, 9);
    band.frequency.setValueAtTime(2600, t);
    band.frequency.exponentialRampToValueAtTime(900, t + 0.8);
    screech.connect(band).connect(this.hit(t, 1.3, 0.75, 0.03)).connect(out);
  }

  // the tower bending: a slow groan
  groan(t, dur = 1.1, power = 1) {
    const o = this.osc('sawtooth', 88, t, dur);
    o.frequency.linearRampToValueAtTime(52, t + dur);
    const wob = this.osc('sine', 6.5, t, dur);
    const wobDepth = this.level(9);
    wob.connect(wobDepth).connect(o.frequency);
    const band = this.filter('bandpass', 420, 5);
    band.frequency.setValueAtTime(520, t);
    band.frequency.linearRampToValueAtTime(260, t + dur);
    const g = this.level(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1.3 * power, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(band).connect(g).connect(this.bus);
  }

  // the cable parting
  snap(t, power = 1) {
    const out = this.level(power);
    out.connect(this.bus);
    out.connect(this.echo);
    const whip = this.noise(this.white, t, 0.05);
    whip.connect(this.filter('highpass', 3500)).connect(this.hit(t, 0.7, 0.025, 0.001)).connect(out);
    const twang = this.osc('sawtooth', 620, t, 0.9);
    twang.frequency.exponentialRampToValueAtTime(130, t + 0.7);
    const vib = this.osc('sine', 31, t, 0.9);
    const vibDepth = this.level(40);
    vib.connect(vibDepth).connect(twang.frequency);
    twang.connect(this.filter('bandpass', 900, 2)).connect(this.hit(t, 0.5, 0.7, 0.004)).connect(out);
  }

  // the tower landing in the snow
  thud(t, power = 1) {
    const out = this.level(power);
    out.connect(this.bus);
    const boom = this.osc('sine', 100, t, 0.5);
    boom.frequency.exponentialRampToValueAtTime(40, t + 0.2);
    boom.connect(this.hit(t, 0.8, 0.4)).connect(out);
    const knock = this.osc('triangle', 240, t, 0.2);
    knock.frequency.exponentialRampToValueAtTime(90, t + 0.1);
    knock.connect(this.hit(t, 0.4, 0.15)).connect(out);
    const clatter = this.noise(this.white, t, 0.3);
    clatter.connect(this.filter('bandpass', 900, 0.8)).connect(this.hit(t, 0.7, 0.22, 0.001)).connect(out);
  }

  // the till, when the day pays
  till(t, power = 1) {
    [[1760, 0], [2349, 0.09], [2960, 0.18]].forEach(([f, dt]) => {
      const o = this.osc('sine', f, t + dt, 0.6);
      o.connect(this.hit(t + dt, 0.07 * power, 0.45, 0.003)).connect(this.bus);
    });
  }

  // a finger on a cell
  tick(t, pitch = 1) {
    const o = this.osc('sine', 880 * pitch, t, 0.08);
    o.frequency.exponentialRampToValueAtTime(620 * pitch, t + 0.05);
    o.connect(this.hit(t, 0.07, 0.05, 0.002)).connect(this.bus);
  }

  // ---- more beds: falling snow, skiers, the thaw, race day -------------------------------
  // snow falling at night: a high, soft hush that drifts a little
  hush(t, level, slew = 1.5) {
    if (!this.snow) {
      if (!(level > 0)) return;
      const gain = this.level(0);
      const fall = this.noise(this.white, t);
      const band = this.filter('bandpass', 4800, 0.7);
      const drift = this.osc('sine', 0.07, t);
      drift.connect(this.level(1200)).connect(band.frequency);
      const breath = this.level(0.75);
      const slow = this.osc('sine', 0.23, t);
      slow.connect(this.level(0.22)).connect(breath.gain);
      fall.connect(band).connect(breath).connect(gain).connect(this.beds);
      this.snow = { gain, running: [fall, drift, slow] };
    }
    this.snow.gain.gain.setTargetAtTime(0.045 * level, t, slew);
    if (!(level > 0)) this.snow = this.rest(this.snow, t + slew * 7);
  }
  // a bed that has gone quiet stops running; it is built again when it is next wanted
  rest(bed, t) {
    for (const src of bed.running) src.stop(t);
    return null;
  }

  // a bed made of separate small sounds: its gain, and where its pattern has got to
  part(name, t, level) {
    let b = this.busy[name];
    if (!b) {
      b = this.busy[name] = { gain: this.level(0), level: 0, began: t, done: t, seed: 0, starts: 0 };
      // the skiers are a long way off
      if (name === 'skiers') b.gain.connect(this.filter('lowpass', 5200, 0.5)).connect(this.beds); else b.gain.connect(this.beds);
    }
    if (level > 0 && !(b.level > 0)) { b.began = t - this.late; b.done = t; b.seed = b.starts++; }
    b.level = level;
    return b;
  }

  // the resort open: skiers carving, far off; level is how busy the runs are
  skiers(t, level, slew = 1.2) {
    this.part('skiers', t, level).gain.gain.setTargetAtTime(level > 0 ? 0.5 + 0.5 * level : 0, t, slew);
    this.run(this.horizon);
  }
  // one carved turn: the edge bites, the spray falls away
  swish(t, e, out) {
    const src = this.noise(this.white, t, e.dur);
    const band = this.filter('bandpass', e.freq, 1.3);
    band.frequency.setValueAtTime(e.freq * 0.55, t);
    band.frequency.exponentialRampToValueAtTime(e.freq * 1.2, t + e.dur * 0.6);
    band.frequency.exponentialRampToValueAtTime(e.freq * 0.75, t + e.dur);
    const g = this.level(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05 * e.gain, t + e.dur * 0.3);
    g.gain.linearRampToValueAtTime(0.2 * e.gain, t + e.dur * 0.62);
    g.gain.linearRampToValueAtTime(0, t + e.dur);
    src.connect(band).connect(g).connect(out);
  }

  // the thaw: meltwater dripping off the eaves
  drip(t, level, slew = 1) {
    this.part('drip', t, level).gain.gain.setTargetAtTime(level > 0 ? 0.6 + 0.4 * level : 0, t, slew);
    this.run(this.horizon);
  }
  // one drop: a plink that falls in pitch
  plink(t, e, out) {
    const o = this.osc('sine', e.freq, t, 0.12);
    o.frequency.exponentialRampToValueAtTime(e.freq * 0.6, t + 0.06);
    o.connect(this.hit(t, 0.1 * e.gain, 0.09, 0.001)).connect(out);
    if (!e.twice) return;
    const after = this.osc('sine', e.freq * 1.4, t + 0.075, 0.08);
    after.frequency.exponentialRampToValueAtTime(e.freq * 0.9, t + 0.115);
    after.connect(this.hit(t + 0.075, 0.04 * e.gain, 0.06, 0.001)).connect(out);
  }

  // race day at the finish: cowbells over a very soft murmur
  crowd(t, level, slew = 1.5) {
    this.part('crowd', t, level).gain.gain.setTargetAtTime(level > 0 ? 0.6 + 0.4 * level : 0, t, slew);
    if (!this.murmur && level > 0) {
      const gain = this.level(0);
      const people = this.noise(this.brown, t);
      const sway = this.level(0.7);
      const slow = this.osc('sine', 0.31, t);
      slow.connect(this.level(0.2)).connect(sway.gain);
      const quick = this.osc('sine', 3.7, t);
      quick.connect(this.level(0.1)).connect(sway.gain);
      people.connect(this.filter('bandpass', 520, 0.7)).connect(sway).connect(gain).connect(this.beds);
      this.murmur = { gain, running: [people, slow, quick] };
    }
    if (this.murmur) {
      this.murmur.gain.gain.setTargetAtTime(0.05 * level, t, slew);
      if (!(level > 0)) this.murmur = this.rest(this.murmur, t + slew * 7);
    }
    this.run(this.horizon);
  }
  // one knock of a cowbell: two partials that do not agree, and the clapper
  cowbell(t, e, out) {
    const band = this.filter('bandpass', e.freq * 1.7, 1.1);
    for (const k of [1, 1.48]) this.osc('square', e.freq * k, t, 0.36).connect(band);
    band.connect(this.hit(t, 0.055 * e.gain, 0.34, 0.002)).connect(out);
    const ring = this.osc('sine', e.freq * 2.67, t, 0.14);
    ring.connect(this.hit(t, 0.018 * e.gain, 0.12, 0.001)).connect(out);
  }

  // ---- more one-shots -----------------------------------------------------------------------
  // the interface: knuckles on wood, a mitten on snow. kind: tap, open, close, toggle, slide, deny
  ui(t, kind = 'tap') {
    const knock = (at, freq, gain, click = 0.5) => {
      const o = this.osc('sine', freq, at, 0.05);
      o.frequency.exponentialRampToValueAtTime(freq * 0.72, at + 0.04);
      o.connect(this.hit(at, gain, 0.045, 0.002)).connect(this.bus);
      const n = this.noise(this.white, at, 0.02);
      n.connect(this.filter('bandpass', freq * 4.5, 1.4)).connect(this.hit(at, gain * click, 0.014, 0.001)).connect(this.bus);
    };
    if (kind === 'open') { knock(t, 294, 0.06); knock(t + 0.055, 440, 0.06); }
    else if (kind === 'close') { knock(t, 440, 0.06); knock(t + 0.055, 294, 0.06); }
    else if (kind === 'toggle') knock(t, 494, 0.065, 0.9);
    else if (kind === 'slide') knock(t, 587, 0.03, 1.2);
    else if (kind === 'deny') {
      // two dull knocks, low
      for (const [dt, freq] of [[0, 196], [0.058, 165]]) {
        const o = this.osc('triangle', freq, t + dt, 0.05);
        o.frequency.exponentialRampToValueAtTime(freq * 0.75, t + dt + 0.04);
        o.connect(this.hit(t + dt, 0.09, 0.045, 0.003)).connect(this.bus);
        const n = this.noise(this.brown, t + dt, 0.04);
        n.connect(this.filter('lowpass', 700, 0.5)).connect(this.hit(t + dt, 0.12, 0.03, 0.002)).connect(this.bus);
      }
    } else knock(t, 370, 0.065);
  }

  // pencil strokes for `dur` seconds: one hiss of graphite, and the gain draws the strokes
  scratch(t, dur, gain = 1) {
    const src = this.noise(this.white, t, dur);
    const lead = this.filter('bandpass', 3300, 1);
    const desk = this.filter('bandpass', 950, 1.4); // the paper and the table under it
    const grain = this.level(0.6); // graphite catches and slips
    this.noise(this.brown, t, dur).connect(this.level(2)).connect(grain.gain);
    const g = this.level(0);
    g.gain.setValueAtTime(0, t);
    let at = t;
    while (at < t + dur - 0.04) {
      const len = Math.min(t + dur - at, 0.06 + this.rand() * 0.17);
      const peak = 0.15 * gain * (0.5 + 0.5 * this.rand());
      const from = 2500 + this.rand() * 1600;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(peak, at + len * 0.3);
      g.gain.linearRampToValueAtTime(peak * 0.6, at + len * 0.8);
      g.gain.linearRampToValueAtTime(0, at + len);
      lead.frequency.setValueAtTime(from, at);
      lead.frequency.linearRampToValueAtTime(from * (0.75 + this.rand() * 0.6), at + len);
      at += len + (this.rand() < 0.25 ? 0.1 + this.rand() * 0.16 : 0.015 + this.rand() * 0.04);
    }
    src.connect(lead).connect(grain).connect(g).connect(this.bus);
    src.connect(desk).connect(this.level(0.35)).connect(grain);
  }

  // a page of the notebook turned, and a line pencilled in
  page(t) {
    const leaf = this.noise(this.white, t, 0.36);
    const band = this.filter('bandpass', 900, 0.8);
    band.frequency.setValueAtTime(900, t);
    band.frequency.exponentialRampToValueAtTime(3400, t + 0.2);
    band.frequency.exponentialRampToValueAtTime(1700, t + 0.34);
    const g = this.level(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.13);
    g.gain.linearRampToValueAtTime(0.04, t + 0.23);
    g.gain.linearRampToValueAtTime(0.13, t + 0.265); // it lands
    g.gain.linearRampToValueAtTime(0, t + 0.35);
    leaf.connect(band).connect(g).connect(this.bus);
    this.scratch(t + 0.45, 0.32, 0.7);
  }

  // a pencil signing a name
  pencil(t, dur = 1.6) { this.scratch(t, dur, 1); }

  // a hand radio opening: the squelch, a breath of static with a faint carrier, and off
  radio(t, dur = 0.5) {
    const speaker = this.filter('bandpass', 1700, 0.9);
    speaker.connect(this.bus);
    const on = this.noise(this.white, t, 0.02);
    on.connect(this.hit(t, 0.5, 0.012, 0.001)).connect(speaker);
    const air = this.noise(this.white, t, dur + 0.06);
    const g = this.level(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.02);
    g.gain.linearRampToValueAtTime(0.17, t + dur);
    g.gain.linearRampToValueAtTime(0.45, t + dur + 0.012); // the squelch tail
    g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
    air.connect(g).connect(speaker);
    const carrier = this.osc('sine', 1230, t, dur);
    carrier.connect(this.swell(t, 0.012, dur, 0.02)).connect(speaker);
  }

  // one gust arriving: the storm coming in
  gust(t, power = 1) {
    const src = this.noise(this.white, t, 2.6);
    const band = this.filter('bandpass', 380, 0.8);
    band.frequency.setValueAtTime(380, t);
    band.frequency.exponentialRampToValueAtTime(950, t + 1);
    band.frequency.exponentialRampToValueAtTime(430, t + 2.5);
    const whistle = this.filter('bandpass', 1300, 5);
    whistle.frequency.setValueAtTime(1300, t);
    whistle.frequency.exponentialRampToValueAtTime(2100, t + 1.1);
    whistle.frequency.exponentialRampToValueAtTime(1500, t + 2.5);
    const g = this.level(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.1 * power, t + 0.5);
    g.gain.linearRampToValueAtTime(0.4 * power, t + 1.05);
    g.gain.linearRampToValueAtTime(0.13 * power, t + 1.7);
    g.gain.linearRampToValueAtTime(0, t + 2.55);
    src.connect(band).connect(g).connect(this.bus);
    src.connect(whistle).connect(this.level(0.25)).connect(g);
  }

  // new snow settling under its own weight: a low soft thud and a breath of hiss
  whumpf(t, power = 1) {
    const f = 60 * (0.85 + 0.3 * this.rand());
    const body = this.osc('sine', f * 1.5, t, 0.36);
    body.frequency.exponentialRampToValueAtTime(f * 0.75, t + 0.18);
    body.connect(this.hit(t, 0.075 * power, 0.24, 0.02)).connect(this.bus);
    const felt = this.osc('triangle', f * 3, t, 0.2); // for a small speaker
    felt.frequency.exponentialRampToValueAtTime(f * 1.7, t + 0.12);
    felt.connect(this.hit(t, 0.05 * power, 0.16, 0.015)).connect(this.bus);
    const hiss = this.noise(this.white, t, 0.26);
    hiss.connect(this.filter('highpass', 3000, 0.5)).connect(this.hit(t, 0.03 * power, 0.22, 0.03)).connect(this.bus);
  }

  // the season's medal, in the music's key. rank: gold, silver, bronze, none
  medal(t, rank = 'none') {
    const out = this.level({ gold: 1.25, silver: 1.2, bronze: 0.85 }[rank] || 1);
    out.connect(this.bus);
    const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);
    const both = (at, n, vel, dur) => { this.brass(at, hz(n), vel, dur, out); this.bell(at, hz(n + 12), vel * 0.7, out); };
    if (rank === 'gold') {
      // up the chord of D, and home: brass under bells
      [69, 74, 78, 81].forEach((n, i) => both(t + 0.13 * i, n, 0.6 + 0.08 * i, 0.16));
      for (const n of [62, 74, 78, 81]) this.brass(t + 0.52, hz(n), 0.75, 1.3, out);
      [[86, 0.52, 1], [90, 0.78, 0.6], [93, 1.04, 0.6], [98, 1.3, 0.5]].forEach(([n, dt, vel]) => this.bell(t + dt, hz(n), vel, out));
    } else if (rank === 'silver') {
      [74, 78, 81].forEach((n, i) => both(t + 0.13 * i, n, 0.55, 0.16));
      for (const n of [62, 74, 81]) this.brass(t + 0.39, hz(n), 0.7, 0.7, out);
      this.bell(t + 0.39, hz(86), 0.8, out);
    } else if (rank === 'bronze') {
      this.pluck(t, hz(69), 0.45, out);
      this.brass(t, hz(69), 0.4, 0.14, out);
      this.pluck(t + 0.16, hz(74), 0.5, out);
      this.brass(t + 0.16, hz(74), 0.45, 0.45, out);
    } else {
      // two low notes that fall and are left hanging
      this.pad(t, hz(59), 0.85, 1.3, out, 0.12, 0.8);
      this.pad(t + 0.75, hz(55), 0.75, 1.7, out, 0.12, 1.1);
    }
  }

  // a day of the season summary stamped in; pitch 0..1 climbs with the days
  stamp(t, pitch = 0) {
    const f = 250 * (1 + 0.8 * pitch);
    const o = this.osc('sine', f, t, 0.07);
    o.frequency.exponentialRampToValueAtTime(f * 0.62, t + 0.045);
    o.connect(this.hit(t, 0.1, 0.055, 0.002)).connect(this.bus);
    const n = this.noise(this.white, t, 0.03);
    n.connect(this.filter('bandpass', 1500 + 1300 * pitch, 1.2)).connect(this.hit(t, 0.06, 0.018, 0.001)).connect(this.bus);
  }

  // the coach's "that's right": one, two or three soft notes going up
  chime(t, n = 1) {
    [880, 1174.7, 1480].slice(0, Math.max(1, Math.min(3, n))).forEach((f, i) => {
      const at = t + 0.12 * i;
      const o = this.osc('sine', f, at, 0.6);
      o.connect(this.hit(at, 0.05, 0.55, 0.004)).connect(this.bus);
      const over = this.osc('sine', f * 2, at, 0.25);
      over.connect(this.hit(at, 0.008, 0.2, 0.003)).connect(this.bus);
    });
  }

  // ---- the music's instruments: each returns the gain its note goes out through ---------------
  // a felt piano: soft, round, dying away
  pluck(t, freq, vel, out) {
    if (!this.felt) this.felt = this.ctx.createPeriodicWave(new Float32Array(6), new Float32Array([0, 1, 0.42, 0.14, 0.07, 0.02]));
    const ring = Math.min(3.8, Math.max(1.5, 2.8 * Math.sqrt(330 / freq)));
    const v = this.level(0.3 * vel);
    const o = this.osc('sine', freq, t, ring);
    o.setPeriodicWave(this.felt);
    o.connect(this.hit(t, 1, ring, 0.006)).connect(v);
    const hammer = this.osc('sine', freq * 4, t, 0.09);
    hammer.connect(this.hit(t, 0.1, 0.07, 0.002)).connect(v);
    v.connect(out);
    return v;
  }
  // a warm pad: two triangles a little apart (the second softer, so they never cancel), slow in and slow out
  pad(t, freq, vel, dur, out, rise = Math.min(3, dur * 0.35), fall = Math.min(4, dur * 0.4)) {
    const v = this.swell(t, 0.085 * vel, dur, rise, fall);
    const a = this.osc('triangle', freq, t, dur);
    a.detune.value = -4;
    a.connect(v);
    const b = this.osc('triangle', freq, t, dur);
    b.detune.value = 5;
    b.connect(this.level(0.55)).connect(v);
    v.connect(out);
    return v;
  }
  // a glass bell: partials that do not quite agree
  bell(t, freq, vel, out) {
    const v = this.level(0.12 * vel);
    for (const [k, gain, ring] of [[1, 1, 3.2], [2.76, 0.3, 1.6], [5.4, 0.1, 0.7]]) {
      if (freq * k > 7000) continue;
      this.osc('sine', freq * k, t, ring).connect(this.hit(t, gain, ring, 0.003)).connect(v);
    }
    v.connect(out);
    return v;
  }
  // a low bowed string
  drone(t, freq, vel, dur, out) {
    const v = this.swell(t, 0.06 * vel, dur, Math.min(3.5, dur * 0.35), Math.min(4, dur * 0.4));
    const tone = this.filter('lowpass', freq * 3, 0.7);
    const a = this.osc('sawtooth', freq, t, dur);
    a.detune.value = -6;
    a.connect(tone);
    const b = this.osc('sawtooth', freq, t, dur);
    b.detune.value = 7;
    b.connect(this.level(0.55)).connect(tone);
    tone.connect(v).connect(out);
    return v;
  }
  // one thin note; with no `dur` it is held until its layer goes (`holds` collects it)
  tone(t, freq, vel, dur, out, holds) {
    const v = this.level(0);
    v.gain.setValueAtTime(0, t);
    v.gain.linearRampToValueAtTime(0.03 * vel, t + 1.2);
    if (dur) v.gain.setTargetAtTime(0, t + Math.max(1.2, dur - 1), 0.3);
    const o = this.osc('sine', freq, t, dur);
    if (!dur) { this.count(o); holds.push(o); }
    o.connect(v).connect(out);
    return v;
  }
  // brass, near enough: a saw that opens as it is blown
  brass(t, freq, vel, dur, out) {
    const o = this.osc('sawtooth', freq, t, dur + 0.3);
    const tone = this.filter('lowpass', freq * 1.5, 0.8);
    tone.frequency.setValueAtTime(freq * 1.5, t);
    tone.frequency.linearRampToValueAtTime(freq * 4.5, t + 0.07);
    tone.frequency.exponentialRampToValueAtTime(freq * 2.2, t + dur + 0.25);
    const v = this.level(0);
    v.gain.setValueAtTime(0, t);
    v.gain.linearRampToValueAtTime(0.09 * vel, t + 0.04);
    v.gain.linearRampToValueAtTime(0.06 * vel, t + dur);
    v.gain.linearRampToValueAtTime(0, t + dur + 0.25);
    o.connect(tone).connect(v).connect(out);
    return v;
  }

  // ---- the music ---------------------------------------------------------------------------
  // state: title, dawn, held, silence, release, loss, night, kept, lost. intensity 0..1.
  // The same state again only changes its intensity; a new one fades the old one out.
  music(t, state = 'silence', intensity = 0) {
    const was = this.playing;
    if (was && was.state === state) { was.intensity = intensity; return; }
    const quiet = state === 'silence';
    if (was && was.layer) this.fade(was.layer, t, quiet ? 0.07 : state === 'held' ? 0.35 : 0.55);
    const gate = this.gate.gain;
    gate.cancelScheduledValues(t);
    if (quiet) { gate.setTargetAtTime(0, t, 0.07); gate.setValueAtTime(0, t + 0.45); } else gate.setTargetAtTime(1, t, 0.03);
    this.airAgain.gain.setValueAtTime(quiet ? 0 : 0.36, t);
    const now = { state, intensity, began: t - this.late, done: t, seed: this.tunes++, layer: quiet ? null : this.layer() };
    this.playing = now;
    // offline, from the middle of a state: pick up the long notes already sounding
    if (this.late > 0 && now.layer) {
      for (const e of notes(state, intensity, Math.max(0, this.late - 24), this.late, now.seed)) {
        const left = e.hold ? 0 : e.t + (e.dur || 0) - this.late;
        if (e.hold || left > 0.5) this.note(now.layer, t, { ...e, dur: left, rise: Math.min(e.rise || 1, 0.3) });
      }
    }
    this.run(this.horizon);
  }
  // what one state's notes go through, so the whole state can be faded
  layer() {
    const gain = this.level(1);
    const pad = this.filter('lowpass', 1100, 0.5);
    pad.connect(gain).connect(this.musicIn);
    return { gain, pad, holds: [], notes: [], end: 0 };
  }
  fade(layer, t, tau) {
    const end = t + tau * 8;
    layer.gain.gain.setTargetAtTime(0, t, tau);
    layer.gain.gain.setValueAtTime(0, end);
    for (const o of layer.holds) o.stop(end + 0.05);
    for (const n of layer.notes) {
      // notes already scheduled for later are not played, and long ones stop with the layer
      if (n.t >= t) { n.v.gain.cancelScheduledValues(0); n.v.gain.value = 0; }
      if (n.end > end) for (const o of n.made) { try { o.stop(Math.max(end, n.t) + 0.05); } catch (err) { /* an old browser: it stops when it would have */ } }
    }
    layer.notes = [];
    layer.end = end + 0.1;
    this.faded.push(layer);
  }
  note(layer, t, e) {
    const freq = 440 * Math.pow(2, (e.note - 69) / 12);
    let v;
    this.made = [];
    if (e.inst === 'pluck') v = this.pluck(t, freq, e.vel, layer.gain);
    else if (e.inst === 'bell') v = this.bell(t, freq, e.vel, layer.gain);
    else if (e.inst === 'pad') v = this.pad(t, freq, e.vel, e.dur, layer.pad, e.rise);
    else if (e.inst === 'drone') v = this.drone(t, freq, e.vel, e.dur, layer.gain);
    else v = this.tone(t, freq, e.vel, e.hold ? 0 : e.dur, layer.gain, layer.holds);
    layer.notes.push({ t, end: t + (e.dur || 4), v, made: this.made });
    this.made = null;
  }

  // Schedule what the music and the busy beds play up to `to`. The page calls this from a
  // timer, a little ahead of the clock, with `floor` the time now (nothing is scheduled in
  // the past); an offline render calls it before each change and once at the end.
  run(to, floor = 0) {
    this.horizon = to;
    const p = this.playing;
    if (p && to > p.done) {
      if (p.layer) {
        const from = Math.max(p.done, floor);
        for (const e of notes(p.state, p.intensity, from - p.began, to - p.began, p.seed)) this.note(p.layer, p.began + e.t, e);
        if (floor) p.layer.notes = p.layer.notes.filter((n) => n.end >= floor);
      }
      p.done = to;
    }
    for (const name of BUSY) {
      const b = this.busy[name];
      if (!b || !(to > b.done)) continue;
      if (b.level > 0) {
        const from = Math.max(b.done, floor);
        const voice = name === 'skiers' ? 'swish' : name === 'drip' ? 'plink' : 'cowbell';
        for (const e of bedEvents(name, b.level, from - b.began, to - b.began, b.seed)) this[voice](b.began + e.t, e, b.gain);
      }
      b.done = to;
    }
    // layers that have faded right out are let go
    if (floor && this.faded.length) {
      this.faded = this.faded.filter((layer) => {
        if (layer.end > floor) return true;
        layer.gain.disconnect();
        return false;
      });
    }
  }

  // ---- the two sliders, pause and mute -----------------------------------------------------------
  // sound and music 0..1; either may be left out
  levels(t, sound, music) {
    const set = (param, v) => {
      param.cancelScheduledValues(t);
      param.setTargetAtTime(v, t, 0.03);
      param.setValueAtTime(v, t + 0.25);
    };
    if (typeof sound === 'number') set(this.bus.gain, SOUND_GAIN * sound);
    if (typeof music === 'number') set(this.musicBus.gain, MUSIC_GAIN * music);
  }
  // the game paused: the beds and the music drop to about a third
  pause(t, on) {
    this.beds.gain.setTargetAtTime(on ? 0.33 : 1, t, 0.05);
    this.musicIn.gain.setTargetAtTime(on ? 0.33 : 1, t, 0.05);
  }
  mute(t, on) { this.master.gain.setTargetAtTime(on ? 0 : 1, t, 0.015); }
}

export function wavFromBuffer(buffer) {
  const channels = buffer.numberOfChannels;
  const n = buffer.length;
  const bytes = new DataView(new ArrayBuffer(44 + n * channels * 2));
  const text = (o, s) => { for (let i = 0; i < s.length; i++) bytes.setUint8(o + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); bytes.setUint32(4, 36 + n * channels * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, channels, true);
  bytes.setUint32(24, buffer.sampleRate, true); bytes.setUint32(28, buffer.sampleRate * channels * 2, true);
  bytes.setUint16(32, channels * 2, true); bytes.setUint16(34, 16, true); text(36, 'data'); bytes.setUint32(40, n * channels * 2, true);
  const data = [];
  for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) { bytes.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 32767, true); o += 2; }
  return new Uint8Array(bytes.buffer);
}

// What the game uses. `clock()` gives the game's time in seconds.
export function createAudio(clock, { silent = false } = {}) {
  const audio = { log: [], muted: false, paused: false, unlocked: false, ctx: null, levels: { ...LEVELS } };
  let synth = null;
  let meter = null;
  let timer = null;
  let ticks = 0;
  const beds = {}; // the latest call of each bed and of the music, for a context that starts late

  // the music and the busy beds are scheduled a little ahead of the clock, while the page is in view
  const tick = () => {
    if (!synth || document.hidden || audio.ctx.state !== 'running') return;
    ticks++;
    synth.run(audio.ctx.currentTime + AHEAD, audio.ctx.currentTime);
  };
  // when the context starts or comes back, bring the beds and the music up to date
  const sync = () => {
    if (!synth || audio.ctx.state !== 'running') return;
    const now = audio.ctx.currentTime + 0.02;
    for (const name of Object.keys(beds)) synth[name](now, ...beds[name]);
    tick();
  };

  // Called from the first tap: phones only let sound start inside one.
  audio.unlock = () => {
    // later presses wake it if the system put it to sleep ("suspended", or "interrupted" on an iPhone after a call or another app)
    if (audio.unlocked) { if (audio.ctx && audio.ctx.state !== 'running' && audio.ctx.state !== 'closed' && !document.hidden) audio.ctx.resume().catch(() => {}); return; }
    audio.unlocked = true;
    audio.log.push({ t: clock(), name: 'unlock', args: [] });
    if (silent) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      // let it sound with an iPhone's ring switch set to silent
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      audio.ctx = new Ctx({ latencyHint: 'interactive' });
      synth = new Synth(audio.ctx, audio.levels);
      // a meter on what actually goes out, for the tests
      meter = audio.ctx.createAnalyser();
      meter.fftSize = 2048;
      synth.master.connect(meter);
      const now = audio.ctx.currentTime + 0.02;
      synth.startBeds(now);
      synth.mute(now, audio.muted);
      if (audio.paused) synth.pause(now, true);
      for (const name of Object.keys(beds)) synth[name](now, ...beds[name]);
      synth.run(now + AHEAD);
      timer = setInterval(tick, 150);
      audio.ctx.addEventListener('statechange', sync);
      audio.ctx.resume().catch(() => {});
    } catch (err) {
      synth = null;
    }
  };

  audio.play = (name, ...args) => {
    audio.log.push({ t: clock(), name, args });
    if (BEDS.includes(name)) beds[name] = args;
    if (synth && audio.ctx.state === 'running') synth[name](audio.ctx.currentTime + 0.012, ...args);
  };

  audio.setMuted = (on) => {
    audio.muted = on;
    audio.log.push({ t: clock(), name: 'mute', args: [on] });
    if (synth) synth.mute(audio.ctx.currentTime, on);
  };

  // The two sliders, each 0..1; either may be left out. Works before the first tap too.
  audio.setLevels = ({ sound, music } = {}) => {
    const fit = (v, was) => (typeof v === 'number' && v === v ? Math.max(0, Math.min(1, v)) : was);
    audio.levels = { sound: fit(sound, audio.levels.sound), music: fit(music, audio.levels.music) };
    audio.log.push({ t: clock(), name: 'levels', args: [audio.levels.sound, audio.levels.music] });
    if (synth) synth.levels(audio.ctx.currentTime, audio.levels.sound, audio.levels.music);
  };

  // The game paused: the beds and the music drop to about a third until it goes on.
  audio.pause = (on) => {
    on = !!on;
    if (on === audio.paused) return;
    audio.paused = on;
    audio.log.push({ t: clock(), name: 'pause', args: [on] });
    if (synth) synth.pause(audio.ctx.currentTime, on);
  };

  // nothing may keep sounding in a tab that is not being looked at
  const away = (gone) => {
    if (!audio.ctx || audio.ctx.state === 'closed') return;
    // (a resume the system refuses, as an iPhone may until the next tap, is tried again by that tap)
    if (gone) audio.ctx.suspend().catch(() => {}); else audio.ctx.resume().catch(() => {});
  };
  document.addEventListener('visibilitychange', () => away(document.hidden));
  // a page put away whole (the back button, an app switch on a phone) and brought back
  window.addEventListener('pagehide', () => away(true));
  window.addEventListener('pageshow', () => away(document.hidden));
  // how loud the output is right now, in dBFS (null before the first tap)
  audio.level = () => {
    if (!meter) return null;
    const data = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(data);
    let e = 0;
    for (const x of data) e += x * x;
    return 20 * Math.log10(Math.sqrt(e / data.length) + 1e-9);
  };
  audio.stop = () => {
    if (timer !== null) { clearInterval(timer); timer = null; }
    if (audio.ctx) { audio.ctx.close(); audio.ctx = null; synth = null; }
  };
  // for the tests: one-shots still sounding, how often the scheduler has run, and whether its timer is set
  audio.debug = () => ({ nodes: synth ? synth.sounding : 0, ticks, timer: timer !== null });

  // Render a log of calls offline (the whole performance, or any list of calls).
  audio.render = async (log = audio.log, seconds = clock() + 0.5, from = 0) => {
    const off = new OfflineAudioContext(2, Math.ceil(seconds * SOUND_RATE), SOUND_RATE);
    const s = new Synth(off);
    s.startBeds(0);
    // silent until the first tap, as on the page
    const first = log.find((e) => e.name === 'unlock');
    s.master.gain.setValueAtTime(0, 0);
    let muted = false;
    if (first) s.master.gain.setValueAtTime(1, Math.max(0, first.t - from));
    // the music and the busy beds asked for before the first tap start with it, as on the page
    const early = {};
    const call = (e, t) => {
      s.run(t);
      s.late = t - (e.t - from);
      s[e.name](t, ...e.args);
    };
    for (const e of log) {
      const t = Math.max(0, e.t - from);
      if (e.name === 'unlock') {
        if (e === first) for (const name of Object.keys(early)) call({ t: e.t, name, args: early[name] }, t);
        continue;
      }
      if (first && e.t < first.t && (e.name === 'music' || BUSY.includes(e.name))) { early[e.name] = e.args; continue; }
      if (e.name === 'mute') { muted = e.args[0]; if (first && e.t >= first.t) s.mute(t, muted); else if (muted) s.master.gain.setValueAtTime(0, Math.max(0, (first ? first.t : 0) - from)); continue; }
      if (t > seconds) continue;
      // of what came before the render's start, only what is still sounding is wanted: the beds, the sliders, pause
      if (e.t < from && !BEDS.includes(e.name) && e.name !== 'levels' && e.name !== 'pause') continue;
      call(e, t);
    }
    s.run(seconds);
    return off.startRendering();
  };
  audio.renderWav = async (log, seconds, from) => {
    const wav = wavFromBuffer(await audio.render(log, seconds, from));
    let bin = '';
    for (let i = 0; i < wav.length; i += 0x8000) bin += String.fromCharCode.apply(null, wav.subarray(i, i + 0x8000));
    return btoa(bin);
  };

  return audio;
}
