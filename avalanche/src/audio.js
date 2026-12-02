// All the sound, made in the browser with WebAudio: no audio files.
// `Synth` builds the voices on any audio context, live or offline, and every
// method takes the time it should sound at. `createAudio` is what the game
// talks to: it keeps a log of every call so the same performance can be
// rendered offline (for recordings and for measuring levels).

const SOUND_RATE = 44100;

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
  constructor(ctx) {
    this.ctx = ctx;
    this.rand = seeded(11);
    this.white = noiseBuffer(ctx, 2.7, 'white', 1);
    this.brown = noiseBuffer(ctx, 3.3, 'brown', 2);

    // everything -> limiter -> master (mute) -> out
    this.master = ctx.createGain();
    this.master.gain.value = 1;
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -6;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 10;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.2;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.8;
    this.ceiling = ctx.createGain();
    this.ceiling.gain.value = 0.86;
    this.bus.connect(this.limiter).connect(this.ceiling).connect(this.master).connect(ctx.destination);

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
  }

  // ---- helpers -----------------------------------------------------------------
  noise(buffer, t, dur) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const offset = this.rand() * (buffer.duration - 0.1);
    src.start(t, offset);
    if (dur) src.stop(t + dur + 0.05);
    return src;
  }
  osc(type, freq, t, dur) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.start(t);
    if (dur) o.stop(t + dur + 0.05);
    return o;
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
    const g = this.ctx.createGain();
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
    wind.connect(windBand).connect(this.windGain).connect(this.bus);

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
    motorTone.connect(throbbed).connect(bright).connect(this.liftGain).connect(this.bus);
    const whirrDirect = this.level(0.06);
    this.whirrBand.connect(whirrDirect).connect(this.liftGain);

    // the rumble of moving snow
    this.rumbleBus = this.level(1);
    this.rumbleBus.connect(this.bus);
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
    const g = this.ctx.createGain();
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
    const g = this.ctx.createGain();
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
    [[1568, 0], [2093, 0.09], [2637, 0.18]].forEach(([f, dt]) => {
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
  const audio = { log: [], muted: false, unlocked: false, ctx: null };
  let synth = null;
  let meter = null;
  const beds = {}; // the latest wind / lift / rumble call, for a context that starts late

  // Called from the first tap: phones only let sound start inside one.
  audio.unlock = () => {
    if (audio.unlocked) { if (audio.ctx && audio.ctx.state === 'suspended' && !document.hidden) audio.ctx.resume(); return; }
    audio.unlocked = true;
    audio.log.push({ t: clock(), name: 'unlock', args: [] });
    if (silent) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      // let it sound with an iPhone's ring switch set to silent
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      audio.ctx = new Ctx({ latencyHint: 'interactive' });
      synth = new Synth(audio.ctx);
      // a meter on what actually goes out, for the tests
      meter = audio.ctx.createAnalyser();
      meter.fftSize = 2048;
      synth.master.connect(meter);
      const now = audio.ctx.currentTime + 0.02;
      synth.startBeds(now);
      synth.mute(now, audio.muted);
      for (const name of Object.keys(beds)) synth[name](now, ...beds[name]);
      audio.ctx.resume();
    } catch (err) {
      synth = null;
    }
  };

  audio.play = (name, ...args) => {
    audio.log.push({ t: clock(), name, args });
    if (name === 'wind' || name === 'lift' || name === 'rumble') beds[name] = args;
    if (synth && audio.ctx.state === 'running') synth[name](audio.ctx.currentTime + 0.012, ...args);
  };

  audio.setMuted = (on) => {
    audio.muted = on;
    audio.log.push({ t: clock(), name: 'mute', args: [on] });
    if (synth) synth.mute(audio.ctx.currentTime, on);
  };

  // nothing may keep sounding in a tab that is not being looked at
  document.addEventListener('visibilitychange', () => {
    if (!audio.ctx) return;
    if (document.hidden) audio.ctx.suspend(); else audio.ctx.resume();
  });
  // how loud the output is right now, in dBFS (null before the first tap)
  audio.level = () => {
    if (!meter) return null;
    const data = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(data);
    let e = 0;
    for (const x of data) e += x * x;
    return 20 * Math.log10(Math.sqrt(e / data.length) + 1e-9);
  };
  audio.stop = () => { if (audio.ctx) { audio.ctx.close(); audio.ctx = null; synth = null; } };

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
    for (const e of log) {
      const t = Math.max(0, e.t - from);
      if (e.name === 'unlock') continue;
      if (e.name === 'mute') { muted = e.args[0]; if (first && e.t >= first.t) s.mute(t, muted); else if (muted) s.master.gain.setValueAtTime(0, Math.max(0, (first ? first.t : 0) - from)); continue; }
      if (t > seconds) continue;
      s[e.name](t, ...e.args);
    }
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
