// Listens to the sound engine (avalanche/src/audio.js) with numbers, in headless Chromium
// with its sound muted. Nothing reaches the audio device.
//   1. every one-shot, every bed and every state of the music rendered alone: peak, RMS,
//      the loudest 400 ms, and how much of it lies below 110 Hz and above 6 kHz
//   2. one whole performance through the real log: silent before the first tap, no clipping,
//      the two sliders, mute, pause, the music gone in 'silence', and the same log twice
//      gives the same samples
//   3. the performance written as a WAV (and with --parts, every state and new sound)
//   4. the live path: unlock in a real click, level, mute, every state, the scheduler's timer
//   node tools/audio-check.mjs [--wav <file>] [--parts <dir>] [--only shots,beds,music,performance,live] [--verbose]
// Exits 1 if anything clips, is silent when it should not be, the music is louder than its
// guide by more than 4 dB, or a check fails.
// Needs Playwright: set HARNESS_PLAYWRIGHT to its folder, or install `playwright`.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.HARNESS_PLAYWRIGHT || 'playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const wavPath = resolve(arg('--wav') || join(process.env.TMPDIR || tmpdir(), 'audio-check.wav'));
const partsDir = arg('--parts') ? resolve(arg('--parts')) : null;
const only = arg('--only') ? arg('--only').split(',') : null;
const want = (name) => !only || only.includes(name);
const verbose = args.includes('--verbose');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

function serve() {
  const server = createServer(async (req, res) => {
    try {
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
      if (path === '__audio-check') {
        res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
        res.end('<!doctype html><meta charset="utf-8"><title>audio check</title><body style="margin:0;height:100vh"></body>');
        return;
      }
      const file = resolve(root, path);
      if (!file.startsWith(root)) throw new Error('outside');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });
  return new Promise((done) => { server.listen(0, '127.0.0.1', () => done(server)); });
}

// ---- what is rendered alone -------------------------------------------------------------
// [label, voice, arguments, seconds rendered]
const SHOTS = [
  ['thump', 'thump', [1], 2.5], ['crack', 'crack', [1], 2.5], ['settle', 'settle', [0.1, 2.2], 3], ['clank', 'clank', [1], 1],
  ['impact', 'impact', [1], 3], ['metal', 'metal', [1], 3], ['groan', 'groan', [1.1, 1], 2], ['snap', 'snap', [1], 2.5],
  ['thud', 'thud', [1], 1.5], ['till', 'till', [1], 1.5], ['tick', 'tick', [1], 0.5], ['clack', 'clack', [0.3, 600], 0.5],
  ['ui tap', 'ui', ['tap'], 0.5], ['ui open', 'ui', ['open'], 0.5], ['ui close', 'ui', ['close'], 0.5], ['ui toggle', 'ui', ['toggle'], 0.5],
  ['ui slide', 'ui', ['slide'], 0.5], ['ui deny', 'ui', ['deny'], 0.5],
  ['page', 'page', [], 1.5], ['pencil', 'pencil', [1.6], 2.2], ['radio', 'radio', [0.5], 1], ['gust', 'gust', [1], 3.2],
  ['whumpf', 'whumpf', [1], 1], ['medal gold', 'medal', ['gold'], 5], ['medal silver', 'medal', ['silver'], 4.5],
  ['medal bronze', 'medal', ['bronze'], 4], ['medal none', 'medal', ['none'], 3.2],
  ['stamp 0', 'stamp', [0], 0.5], ['stamp 1', 'stamp', [1], 0.5], ['chime 1', 'chime', [1], 1.2], ['chime 3', 'chime', [3], 1.5],
];
const OLD = ['thump', 'crack', 'settle', 'clank', 'impact', 'metal', 'groan', 'snap', 'thud', 'till', 'tick', 'clack'];
// beds at level 1 for 4 s (the rumble's level is cells of snow moving: 3 is a big slide)
const BEDS = [
  ['wind', 'wind', [1, 0.05]], ['lift', 'lift', [1, 1, 0.05]], ['rumble 3', 'rumble', [3, 1]],
  ['hush', 'hush', [1, 0.05]], ['skiers', 'skiers', [1, 0.05]], ['drip', 'drip', [1, 0.05]], ['crowd', 'crowd', [1, 0.05]],
];
// [label, state, intensity, guide: what is measured and the loudest it should be, in dBFS]
// The brief's guides: dawn -38..-30 RMS, title -30..-26 RMS, release peaks (loudest 400 ms) -26..-22.
const MUSIC = [
  ['title', 'title', 0, ['rms', -26]],
  ['dawn 0', 'dawn', 0, ['rms', -30]], ['dawn 0.5', 'dawn', 0.5, ['rms', -30]], ['dawn 1', 'dawn', 1, ['rms', -30]],
  ['held', 'held', 0, ['rms', -36]], ['silence', 'silence', 0, ['rms', -100]],
  ['release 0.3', 'release', 0.3, ['loud', -22]], ['release 1', 'release', 1, ['loud', -22]],
  ['loss', 'loss', 0, ['rms', -30]], ['night', 'night', 0, ['rms', -32]],
  ['kept', 'kept', 0, ['loud', -22]], ['lost', 'lost', 0, ['rms', -30]],
];

// ---- in the page ------------------------------------------------------------------------
// Everything the page needs: the engine, a measuring kit and the performance. Runs once per page.
async function setup() {
  const A = await import('/avalanche/src/audio.js');
  const RATE = 44100;
  const dB = (x) => 20 * Math.log10(x + 1e-12);
  const rmsOf = (x, a = 0, b = x.length) => { let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; return Math.sqrt(e / Math.max(1, b - a)); };

  // the power below `low` Hz and above `high` Hz, as shares of the whole
  function bands(x, low = 110, high = 6000) {
    const N = 8192, hop = 4096;
    const re = new Float64Array(N), im = new Float64Array(N), win = new Float64Array(N), power = new Float64Array(N / 2);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    for (let at = 0; at + N <= x.length || at === 0; at += hop) {
      for (let i = 0; i < N; i++) { re[i] = (x[at + i] || 0) * win[i]; im[i] = 0; }
      for (let i = 1, j = 0; i < N; i++) { // bit reversal
        let bit = N >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; }
      }
      for (let len = 2; len <= N; len <<= 1) {
        const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
        for (let i = 0; i < N; i += len) {
          let cr = 1, ci = 0;
          for (let k = 0; k < len / 2; k++) {
            const a = i + k, b = a + len / 2;
            const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
            re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
            const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
          }
        }
      }
      for (let k = 1; k < N / 2; k++) power[k] += re[k] * re[k] + im[k] * im[k];
    }
    let all = 0, lo = 0, hi = 0, centre = 0;
    for (let k = 1; k < N / 2; k++) {
      const f = (k * RATE) / N;
      all += power[k]; centre += power[k] * f;
      if (f < low) lo += power[k];
      if (f > high) hi += power[k];
    }
    return all > 0 ? { low: lo / all, high: hi / all, centre: centre / all } : { low: 0, high: 0, centre: 0 };
  }

  // from..to in seconds; `span` measures the RMS only between the first and last sample over -60 dBFS
  function stats(buffer, { from = 0, to = buffer.duration, span = false } = {}) {
    const x = buffer.getChannelData(0).subarray(Math.floor(from * RATE), Math.floor(to * RATE));
    let peak = 0, first = -1, last = -1;
    for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; if (a > 0.001) { if (first < 0) first = i; last = i; } }
    const win = Math.floor(0.4 * RATE), step = Math.floor(0.05 * RATE);
    let loud = 0;
    for (let at = 0; at + win <= x.length || at === 0; at += step) loud = Math.max(loud, rmsOf(x, at, Math.min(x.length, at + win)));
    // the level of each 100 ms
    const env = [];
    for (let at = 0; at + 4410 <= x.length; at += 4410) env.push(dB(rmsOf(x, at, at + 4410)));
    // sudden rises: separate events
    let onsets = 0, since = 99;
    const fine = [];
    for (let at = 0; at + 441 <= x.length; at += 441) fine.push(dB(rmsOf(x, at, at + 441)));
    for (let i = 5; i < fine.length; i++) {
      since++;
      const before = Math.max(fine[i - 2], fine[i - 3], fine[i - 4], fine[i - 5]);
      if (fine[i] > -62 && fine[i] - before > 7 && since > 5) { onsets++; since = 0; }
    }
    // swells: rises of 6 dB or more in the 100 ms levels that fall back again
    let swells = 0, lowest = 0, highest = -200, rising = false;
    for (const v of env) {
      if (!rising) { lowest = Math.min(lowest, v); if (v > lowest + 6 && v > -60) { rising = true; highest = v; } }
      else { highest = Math.max(highest, v); if (v < highest - 6) { rising = false; lowest = v; swells++; } }
    }
    const b = bands(x);
    const whole = rmsOf(x);
    return {
      peak: dB(peak), rms: dB(span && first >= 0 ? rmsOf(x, first, last + 1) : whole), loud: dB(loud), low: b.low, high: b.high, centre: b.centre,
      length: first < 0 ? 0 : (last - first + 1) / RATE, above50: env.filter((v) => v > -50).length / Math.max(1, env.length),
      above40: env.filter((v) => v > -40).length / Math.max(1, env.length), onsets, swells, env: env.map((v) => Math.round(v)),
    };
  }
  const wav64 = (buffer) => {
    const wav = A.wavFromBuffer(buffer);
    let bin = '';
    for (let i = 0; i < wav.length; i += 0x8000) bin += String.fromCharCode.apply(null, wav.subarray(i, i + 0x8000));
    return btoa(bin);
  };

  // one voice on its own synth, through the whole chain at the sliders' starting levels
  // The sound starts a second in: a context's limiter takes its first 0.3 s to open, and
  // the page's has long been running. What is measured and saved is from there on.
  const LEAD = 1;
  async function alone(voice, args, seconds, { span = false, wav = false, at = LEAD + 0.0000113 } = {}) {
    const off = new OfflineAudioContext(2, Math.ceil((LEAD + seconds) * RATE), RATE);
    const s = new A.Synth(off);
    s.startBeds(0);
    s[voice](at, ...args);
    s.run(LEAD + seconds);
    const whole = await off.startRendering();
    const buffer = new AudioBuffer({ numberOfChannels: 2, length: whole.length - LEAD * RATE, sampleRate: RATE });
    for (let c = 0; c < 2; c++) buffer.copyToChannel(whole.getChannelData(c).subarray(LEAD * RATE), c);
    return { ...stats(buffer, { span }), wav: wav ? wav64(buffer) : null };
  }

  // ---- the performance: [seconds, what the game does] ------------------------------------------
  const SHOW = { unlock: 0.5, dawn: 6.5, held: 16.5, silence: 19.5, release: 26.5, night: 36.5, kept: 44.5, end: 57 };
  const steps = [
    [0, (a) => a.play('wind', 1, 0.5)],
    [0, (a) => a.play('music', 'title', 0)], // asked for before the first tap: must wait for it
    [SHOW.unlock, (a) => a.unlock()],
    [SHOW.dawn, (a) => { a.play('music', 'dawn', 0.4); a.play('wind', 0.8, 1); a.play('lift', 1, 1, 0.4); }],
    [8.0, (a) => a.play('tick', 1)], [8.6, (a) => a.play('tick', 1.25)], [9.0, (a) => a.play('thump', 1)],
    [11.0, (a) => a.play('tick', 0.8)], [11.5, (a) => a.play('thump', 1)], [13.2, (a) => a.play('tick', 1.1)],
    [14.0, (a) => a.play('music', 'dawn', 0.7)],
    [SHOW.held, (a) => { a.play('music', 'held', 0); a.play('wind', 0.08, 0.25); a.play('lift', 0, 0, 0.5); }],
    [SHOW.silence, (a) => a.play('music', 'silence', 0)],
    [20.0, (a) => { a.play('crack', 1); a.play('rumble', 1, 0.3); }],
    [20.5, (a) => a.play('rumble', 2, 0.7)], [21.2, (a) => a.play('rumble', 3, 1)], [23.0, (a) => a.play('rumble', 2, 0.7)],
    [24.4, (a) => a.play('rumble', 1, 0.3)], [25.5, (a) => a.play('rumble', 0, 0)], [25.6, (a) => a.play('settle', 0.12, 2.4)],
    [SHOW.release, (a) => { a.play('music', 'release', 1); a.play('wind', 0.8, 1.5); a.play('lift', 1, 1, 0.25); a.play('skiers', 1, 1.2); }],
    [26.85, (a) => a.play('till', 1)],
    [SHOW.night, (a) => { a.play('music', 'night', 0); a.play('skiers', 0, 1); a.play('lift', 0, 0, 0.5); a.play('wind', 0.5, 2); a.play('hush', 1, 1.5); }],
    ...Array.from({ length: 12 }, (_, k) => [38 + k * 0.17, (a) => a.play('whumpf', 0.6 + 0.4 * ((k * 7) % 5) / 4)]),
    [SHOW.kept, (a) => { a.play('music', 'kept', 0); a.play('hush', 0, 1.5); a.play('wind', 0.4, 2); }],
    [45.0, (a) => a.play('medal', 'gold')],
  ];
  // plays the steps (and any extra ones) into a silent createAudio and returns its log
  function perform(extra = []) {
    let now = 0;
    const audio = A.createAudio(() => now, { silent: true });
    const all = [...steps, ...extra].map((s, i) => [s[0], s[1], i]).sort((a, b) => a[0] - b[0] || a[2] - b[2]);
    for (const [t, act] of all) { now = t; act(audio); }
    now = SHOW.end;
    return audio;
  }
  const diff = (a, b, from = 0, to = SHOW.end) => {
    const x = a.getChannelData(0), y = b.getChannelData(0);
    let e = 0, worst = 0;
    const i0 = Math.floor(from * RATE), i1 = Math.min(x.length, y.length, Math.floor(to * RATE));
    for (let i = i0; i < i1; i++) { const d = x[i] - y[i]; e += d * d; if (Math.abs(d) > worst) worst = Math.abs(d); }
    return { rms: dB(Math.sqrt(e / Math.max(1, i1 - i0))), worst: dB(worst) };
  };
  const level = (buffer, from, to) => dB(rmsOf(buffer.getChannelData(0), Math.floor(from * RATE), Math.floor(to * RATE)));
  const peakOf = (buffer, from = 0, to = buffer.duration) => { const x = buffer.getChannelData(0); let p = 0; for (let i = Math.floor(from * RATE); i < Math.floor(to * RATE); i++) p = Math.max(p, Math.abs(x[i])); return p; };

  async function performance() {
    const base = perform();
    const render = (audio, log = audio.log) => audio.render(log, SHOW.end);
    const a = await render(base);
    const again = await render(perform());
    const out = { log: base.log.length, wav: wav64(a), parts: {} };
    for (const [name, from, to] of [['title', SHOW.unlock, SHOW.dawn], ['dawn', SHOW.dawn, SHOW.held], ['held', SHOW.held, SHOW.silence], ['silence', SHOW.silence + 0.5, SHOW.release],
      ['release', SHOW.release, SHOW.night], ['night', SHOW.night, SHOW.kept], ['kept', SHOW.kept, SHOW.end]]) {
      const s = stats(a, { from, to });
      out.parts[name] = { peak: s.peak, rms: s.rms, loud: s.loud };
    }
    out.beforeTap = peakOf(a, 0, SHOW.unlock); // must be exactly 0
    out.afterTap = level(a, SHOW.unlock, SHOW.unlock + 2);
    out.peak = dB(peakOf(a));
    out.same = diff(a, again).worst;
    // the voices this engine had before the music, for comparison
    const old = base.log.filter((e) => ['unlock', 'wind', 'lift', 'rumble', 'thump', 'crack', 'settle', 'till', 'tick'].includes(e.name));
    out.sameOld = diff(await render(base, old), await render(base, old)).worst;
    // the music slider at 0
    const quietMusic = await render(perform([[0, (x) => x.setLevels({ music: 0 })]]));
    out.silenceWindow = diff(a, quietMusic, SHOW.silence + 0.5, SHOW.release);
    out.musicElsewhere = diff(a, quietMusic, SHOW.dawn, SHOW.held).rms; // the music is there to be removed
    const stripped = await render(base, base.log.filter((e) => e.name !== 'music'));
    out.musicOff = diff(quietMusic, stripped);
    // the sound slider at 0
    const quietSound = await render(perform([[0, (x) => x.setLevels({ sound: 0 })]]));
    const musicOnly = await render(base, base.log.filter((e) => e.name === 'music' || e.name === 'unlock'));
    out.soundOff = diff(quietSound, musicOnly);
    out.soundOffLevel = level(quietSound, SHOW.unlock, SHOW.end);
    out.thumpWithSoundOff = level(quietSound, 9.0, 9.4) - level(a, 9.0, 9.4);
    // both sliders right up: still no clipping, and the limiter does not pump (the wind under a thump keeps its level)
    const full = await render(perform([[0, (x) => x.setLevels({ sound: 1, music: 1 })]]));
    out.fullPeak = dB(peakOf(full));
    out.fullLoudest = stats(full).loud;
    out.loudest = stats(a).loud;
    // a slider moved in the middle is in the log too
    const moved = perform([[30, (x) => x.setLevels({ music: 0.2 })]]);
    out.levelsLogged = moved.log.filter((e) => e.name === 'levels').map((e) => e.args);
    out.levelsAfter = moved.levels;
    // mute
    const muted = await render(perform([[30, (x) => x.setMuted(true)]]));
    out.muted = level(muted, 30.4, SHOW.end);
    out.beforeMute = level(muted, 27, 30);
    // pause for three seconds of the afternoon: beds and music only
    const paused = await render(perform([[30, (x) => x.pause(true)], [33, (x) => x.pause(false)]]));
    out.pauseDrop = level(a, 30.3, 33) - level(paused, 30.3, 33);
    out.pauseBack = level(a, 33.6, 36) - level(paused, 33.6, 36);
    // from the middle: the same performance from 28 s on, picked up in mid-phrase
    const late = await base.render(base.log, SHOW.end - 28, 28);
    out.fromMiddle = level(late, 1, 8) - level(a, 29, 36);
    out.fromMiddleStart = dB(peakOf(late, 0, 1)) - dB(peakOf(a, 28, 29)); // the thumps and the slide from before are not played again
    return out;
  }

  window.kit = { A, alone, performance };
}

// ---- the live path, in a page of its own -----------------------------------------------------
async function live(page, states) {
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
  await page.evaluate(async () => {
    const A = await import('/avalanche/src/audio.js');
    const audio = A.createAudio(() => performance.now() / 1000);
    window.audio = audio;
    window.loudest = async (ms) => { let best = -200; const end = performance.now() + ms; while (performance.now() < end) { const v = audio.level(); if (v !== null && v > best) best = v; await new Promise((r) => setTimeout(r, 30)); } return best; };
    // asked for before the first tap: remembered, not played
    audio.play('music', 'dawn', 0.5);
    audio.play('wind', 1, 0.3);
    document.body.addEventListener('pointerdown', () => audio.unlock(), { once: true });
  });
  const out = { before: await page.evaluate(() => ({ ctx: window.audio.ctx, level: window.audio.level(), unlocked: window.audio.unlocked })) };
  await page.mouse.click(200, 200);
  await page.waitForFunction(() => window.audio.ctx && window.audio.ctx.state === 'running', null, { timeout: 5000 });
  await page.waitForTimeout(2500);
  out.playing = await page.evaluate(() => window.loudest(500));
  await page.evaluate(() => window.audio.setMuted(true));
  await page.waitForTimeout(400);
  out.muted = await page.evaluate(() => window.loudest(300));
  await page.evaluate(() => window.audio.setMuted(false));
  await page.waitForTimeout(300);
  out.back = await page.evaluate(() => window.loudest(500));
  // pause, and both sliders
  await page.evaluate(() => { window.audio.pause(true); window.audio.setLevels({ sound: 0.5 }); window.audio.setLevels({ music: 1 }); });
  await page.waitForTimeout(300);
  out.paused = await page.evaluate(() => window.loudest(400));
  await page.evaluate(() => { window.audio.pause(false); window.audio.setLevels({ sound: 0.8, music: 0.6 }); });
  // every bed and every state, a second apart, twice round; one-shots thrown in
  out.nodes = [];
  await page.evaluate(() => { for (const bed of ['hush', 'skiers', 'drip', 'crowd']) window.audio.play(bed, 1, 0.3); });
  for (let round = 0; round < 2; round++) {
    let most = 0;
    for (const state of states) {
      await page.evaluate((s) => { window.audio.play('music', s, 0.3); window.audio.play('music', s, 1); window.audio.play('ui', 'tap'); window.audio.play('whumpf', 1); }, state);
      await page.waitForTimeout(1000);
      most = Math.max(most, await page.evaluate(() => window.audio.debug().nodes));
    }
    out.nodes.push(most);
  }
  // then quiet: what was scheduled runs out
  await page.evaluate(() => { window.audio.play('music', 'silence', 0); for (const bed of ['hush', 'skiers', 'drip', 'crowd']) window.audio.play(bed, 0, 0.2); });
  await page.waitForTimeout(6000);
  out.nodesQuiet = await page.evaluate(() => window.audio.debug().nodes);
  // the timer runs while the context does, and not after stop
  const ticks = async (ms) => { const a = await page.evaluate(() => window.audio.debug().ticks); await page.waitForTimeout(ms); return (await page.evaluate(() => window.audio.debug().ticks)) - a; };
  out.ticksRunning = await ticks(600);
  await page.evaluate(() => window.audio.stop());
  out.afterStop = await page.evaluate(() => ({ ...window.audio.debug(), ctx: window.audio.ctx }));
  out.ticksStopped = await ticks(600);
  out.problems = problems;
  return out;
}

// ---- run it ----------------------------------------------------------------------------------
const failures = [];
const fail = (text) => { failures.push(text); console.log(`  FAIL ${text}`); };
const check = (ok, text) => { if (ok) console.log(`  ok   ${text}`); else fail(text); };
const n1 = (v) => (v <= -200 ? '  -inf' : v.toFixed(1).padStart(6));
const pct = (v) => `${(v * 100).toFixed(1).padStart(5)}%`;
const row = (label, s, extra = '') => console.log(`  ${label.padEnd(14)} peak ${n1(s.peak)}  rms ${n1(s.rms)}  loudest 400 ms ${n1(s.loud)}  <110 Hz ${pct(s.low)}  >6 kHz ${pct(s.high)}  ${extra}`);
const spark = (env) => env.map((v) => ' .:-=+*#%@'[Math.max(0, Math.min(9, Math.floor((v + 70) / 6)))]).join('');
const save = (path, b64) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, Buffer.from(b64, 'base64')); };
const fileOf = (label) => label.replace(/[^a-z0-9.]+/gi, '-');

const server = await serve();
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const page = await browser.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
  await page.goto(`${origin}/__audio-check`);
  await page.evaluate(setup);
  const alone = (voice, a, seconds, opts) => page.evaluate(([v, x, s, o]) => window.kit.alone(v, x, s, o), [voice, a, seconds, opts]);
  const { STATES } = await import('../avalanche/src/music.js');

  if (want('shots')) {
    console.log('\nOne-shots (sliders at their starting levels; rms is over the sound itself)');
    for (const [label, voice, a, seconds] of SHOTS) {
      try {
        const isNew = !OLD.includes(label);
        const s = await alone(voice, a, seconds, { span: true, wav: !!partsDir && isNew });
        row(label, s, `${(s.length * 1000).toFixed(0).padStart(5)} ms${verbose ? `  centre ${s.centre.toFixed(0)} Hz` : ''}`);
        if (s.peak > -1) fail(`${label} clips (peak ${s.peak.toFixed(1)} dBFS)`);
        if (s.rms < -75) fail(`${label} is silent (${s.rms.toFixed(1)} dBFS)`);
        if (voice === 'ui' && s.length > 0.12) fail(`${label} lasts ${(s.length * 1000).toFixed(0)} ms, over 120`);
        if (s.wav) save(join(partsDir, `shot-${fileOf(label)}.wav`), s.wav);
        // started a hair after a sample boundary, a source can run one sample ahead of its envelope
        const after = await alone(voice, a, seconds, { at: 1.5000000000000002 });
        const before = await alone(voice, a, seconds, { at: 1.4999999999999998 });
        if (Math.abs(after.peak - before.peak) > 1) fail(`${label} clicks when it starts on a sample boundary (peak ${after.peak.toFixed(1)} a hair after it, ${before.peak.toFixed(1)} a hair before)`);
      } catch (err) { fail(`${label} threw: ${err.message.split('\n')[0]}`); }
    }
    // the storm loading twenty cells in two seconds
    const many = await page.evaluate(async () => {
      const off = new OfflineAudioContext(2, 4 * 44100, 44100);
      const s = new window.kit.A.Synth(off);
      s.startBeds(0);
      for (let k = 0; k < 20; k++) s.whumpf(1 + k * 0.1, 1);
      const x = (await off.startRendering()).getChannelData(0).subarray(44100);
      let p = 0, e = 0;
      for (const v of x) { p = Math.max(p, Math.abs(v)); e += v * v; }
      return { peak: 20 * Math.log10(p), rms: 10 * Math.log10(e / x.length) };
    });
    console.log(`  20 whumpfs in 2 s: peak ${n1(many.peak)}  rms ${n1(many.rms)}`);
    check(many.peak < -12, `twenty whumpfs in two seconds stay light (peak ${many.peak.toFixed(1)} dBFS)`);
  }

  if (want('beds')) {
    console.log('\nBeds at level 1, 4 s');
    for (const [label, voice, a] of BEDS) {
      try {
        const s = await alone(voice, a, 4, { wav: !!partsDir });
        row(label, s, verbose ? `centre ${s.centre.toFixed(0)} Hz  ${spark(s.env)}` : '');
        if (s.peak > -1) fail(`${label} clips (peak ${s.peak.toFixed(1)} dBFS)`);
        if (s.rms < -75) fail(`${label} is silent (${s.rms.toFixed(1)} dBFS)`);
        if (s.wav) save(join(partsDir, `bed-${fileOf(label)}.wav`), s.wav);
      } catch (err) { fail(`${label} threw: ${err.message.split('\n')[0]}`); }
    }
    console.log('  the busy beds over 30 s: separate events, not a wash');
    for (const [voice, lo, hi, count] of [['skiers', 12, 45, 'swells'], ['drip', 12, 60, 'onsets'], ['crowd', 20, 200, 'onsets']]) {
      for (const lvl of [0.3, 1]) {
        const s = await alone(voice, [lvl, 0.05], 30, { wav: !!partsDir && lvl === 1 });
        console.log(`  ${`${voice} ${lvl}`.padEnd(14)} rms ${n1(s.rms)}  loudest 400 ms ${n1(s.loud)}  events ${String(s[count]).padStart(3)}  over -50 dBFS ${pct(s.above50)}${verbose ? `\n    ${spark(s.env)}` : ''}`);
        if (lvl === 1) check(s[count] >= lo && s[count] <= hi, `${voice}: ${s[count]} separate events in 30 s (${lo} to ${hi} wanted)`);
        if (s.wav) save(join(partsDir, `bed-${voice}-30s.wav`), s.wav);
      }
    }
  }

  if (want('music')) {
    console.log('\nMusic alone, 30 s each (sliders at their starting levels)');
    const got = {};
    for (const [label, state, x, [what, guide]] of MUSIC) {
      try {
        const s = await alone('music', [state, x], 30, { wav: !!partsDir });
        got[label] = s;
        row(label, s, `over -50 ${pct(s.above50)}  over -40 ${pct(s.above40)}${verbose ? `\n    ${spark(s.env)}` : ''}`);
        if (s.peak > -1) fail(`${label} clips (peak ${s.peak.toFixed(1)} dBFS)`);
        if (state === 'silence') check(s.peak < -120, `silence is silent (peak ${n1(s.peak)} dBFS)`);
        else {
          if (s.rms < -75) fail(`${label} is silent (${s.rms.toFixed(1)} dBFS)`);
          if (s[what] > guide + 4) fail(`${label}: ${what} ${s[what].toFixed(1)} dBFS is more than 4 dB over its guide of ${guide}`);
          if (s.low > 0.1) fail(`${label}: ${(s.low * 100).toFixed(1)}% of the music's energy is below 110 Hz`);
          if (s.high > 0.05) fail(`${label}: ${(s.high * 100).toFixed(1)}% of the music's energy is above 6 kHz`);
        }
        if (s.wav) save(join(partsDir, `music-${fileOf(label)}.wav`), s.wav);
      } catch (err) { fail(`${label} threw: ${err.message.split('\n')[0]}`); }
    }
    // do the numbers say what the words say?
    const spread = (env) => { const m = env.reduce((a, b) => a + b, 0) / env.length; return Math.sqrt(env.reduce((a, b) => a + (b - m) * (b - m), 0) / env.length); };
    const mean = (env) => env.reduce((a, b) => a + b, 0) / env.length;
    if (got['dawn 0']) check(got['dawn 0'].above50 < 0.4, `the dawn is sparse: ${pct(got['dawn 0'].above50).trim()} of its 100 ms windows are over -50 dBFS`);
    if (got['dawn 1']) check(got['dawn 1'].above40 < 0.45, `the dawn at full intensity is still not busy: ${pct(got['dawn 1'].above40).trim()} of its windows are over -40 dBFS`);
    if (got['dawn 0'] && got['dawn 1']) check(got['dawn 1'].rms > got['dawn 0'].rms + 1, `intensity adds to the dawn (${n1(got['dawn 0'].rms).trim()} -> ${n1(got['dawn 1'].rms).trim()} dBFS)`);
    if (got.held) check(spread(got.held.env.slice(25)) < 0.6, `held has no rhythm: after 2.5 s its level moves by ${spread(got.held.env.slice(25)).toFixed(2)} dB`);
    if (got['release 1']) {
      const e = got['release 1'].env;
      check(mean(e.slice(10, 90)) > mean(e.slice(140)) + 6, `release swells and settles: the phrase ${mean(e.slice(10, 90)).toFixed(1)} dBFS, the afternoon after it ${mean(e.slice(140)).toFixed(1)}`);
      check(mean(e.slice(8, 30)) > mean(e.slice(0, 5)) + 6, `release comes in as a swell, not a bang (${mean(e.slice(0, 5)).toFixed(1)} -> ${mean(e.slice(8, 30)).toFixed(1)} dBFS)`);
    }
    if (got['release 1'] && got['release 0.3']) check(got['release 1'].loud > got['release 0.3'].loud + 1.5, `a full day's release is the fullest (${n1(got['release 0.3'].loud).trim()} -> ${n1(got['release 1'].loud).trim()} dBFS)`);
    if (got.loss && got.title) check(got.loss.centre < got.title.centre, `loss is lower than the title (centre ${got.loss.centre.toFixed(0)} Hz against ${got.title.centre.toFixed(0)} Hz)`);

    // transitions: how long the old state takes to go
    const fades = await page.evaluate(async () => {
      const out = {};
      for (const [to, after] of [['held', 1.5], ['silence', 0.4], ['night', 2.5]]) {
        const render = async (change) => {
          const off = new OfflineAudioContext(2, 12 * 44100, 44100);
          const s = new window.kit.A.Synth(off);
          s.startBeds(0);
          s.music(0.05, 'title', 0);
          s.run(6);
          if (change) s.music(6, to, 0);
          s.run(12);
          return (await off.startRendering()).getChannelData(0);
        };
        const kept = await render(false), changed = await render(true), next = to === 'silence' ? null : await (async () => {
          const off = new OfflineAudioContext(2, 12 * 44100, 44100);
          const s = new window.kit.A.Synth(off);
          s.startBeds(0);
          s.run(6);
          s.music(6, to, 0);
          s.run(12);
          return (await off.startRendering()).getChannelData(0);
        })();
        // what is left of the title: the changed render less the new state on its own
        const at = Math.floor((6 + after) * 44100), n = Math.floor(0.5 * 44100);
        let left = 0, was = 0;
        for (let i = at; i < at + n; i++) { const d = changed[i] - (next ? next[i] : 0); left += d * d; was += kept[i] * kept[i]; }
        out[to] = { left: 10 * Math.log10(left / n + 1e-24), was: 10 * Math.log10(was / n + 1e-24) };
      }
      // the same state again does nothing; a new intensity does not start it over
      const twice = async (again) => {
        const off = new OfflineAudioContext(2, 14 * 44100, 44100);
        const s = new window.kit.A.Synth(off);
        s.startBeds(0);
        s.music(0.05, 'dawn', 0.5);
        if (again) { s.run(5); s.music(5, 'dawn', 0.5); }
        s.run(14);
        return (await off.startRendering()).getChannelData(0);
      };
      const a = await twice(false), b = await twice(true);
      let worst = 0;
      for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
      out.sameAgain = worst;
      return out;
    });
    check(fades.held.left < fades.held.was - 25, `into held: 1.5 s on, the title is ${(fades.held.was - fades.held.left).toFixed(0)} dB down (${fades.held.left.toFixed(1)} dBFS)`);
    check(fades.silence.left < -100, `into silence: 0.4 s on, ${fades.silence.left <= -200 ? 'nothing' : `${fades.silence.left.toFixed(1)} dBFS`} is left`);
    check(fades.night.left < fades.night.was - 25, `into night: 2.5 s on, the title is ${(fades.night.was - fades.night.left).toFixed(0)} dB down (${fades.night.left.toFixed(1)} dBFS)`);
    check(fades.sameAgain < 1e-6, `the same state and intensity again changes nothing (largest difference ${fades.sameAgain})`);
  }

  if (want('performance')) {
    console.log('\nThe performance, through the log (57 s)');
    let p = null;
    try { p = await page.evaluate(() => window.kit.performance()); } catch (err) { fail(`the performance threw: ${err.message.split('\n')[0]}`); }
    if (p) {
      for (const [name, s] of Object.entries(p.parts)) console.log(`  ${name.padEnd(14)} peak ${n1(s.peak)}  rms ${n1(s.rms)}  loudest 400 ms ${n1(s.loud)}`);
      check(p.beforeTap === 0, `nothing before the first tap (peak of the first 0.5 s: ${p.beforeTap})`);
      check(p.afterTap > -60, `and sound after it (${p.afterTap.toFixed(1)} dBFS)`);
      check(p.peak <= -1, `no clipping (peak ${p.peak.toFixed(1)} dBFS)`);
      // Chromium adds up a node's inputs in no fixed order, so two renders can differ in the last bit
      check(p.same <= -120, `the same log twice gives the same performance: largest difference ${n1(p.same).trim()} dB (float rounding; ${n1(p.sameOld).trim()} dB for the old voices alone)`);
      check(p.silenceWindow.rms < -60, `in 'silence' the music is gone: with and without the music slider differ by ${n1(p.silenceWindow.rms).trim()} dBFS there (and by ${p.musicElsewhere.toFixed(1)} in the dawn)`);
      check(p.musicElsewhere > -60, 'the music is there in the dawn to be removed');
      check(p.musicOff.rms < -60 && p.musicOff.worst < -60, `music slider at 0 = the music's calls taken out of the log (difference ${n1(p.musicOff.rms).trim()} dBFS, worst sample ${n1(p.musicOff.worst).trim()})`);
      check(p.soundOff.rms < -60 && p.soundOff.worst < -60, `sound slider at 0 leaves only the music (difference from the music alone ${n1(p.soundOff.rms).trim()} dBFS, worst sample ${n1(p.soundOff.worst).trim()})`);
      check(p.soundOffLevel > -60, `which is still playing (${p.soundOffLevel.toFixed(1)} dBFS)`);
      check(p.fullPeak <= -1, `both sliders at 1: no clipping (peak ${p.fullPeak.toFixed(1)} dBFS; loudest 400 ms ${p.fullLoudest.toFixed(1)} against ${p.loudest.toFixed(1)} at the start levels)`);
      check(p.levelsLogged.length === 1 && p.levelsLogged[0][0] === 0.8 && p.levelsLogged[0][1] === 0.2 && p.levelsAfter.music === 0.2 && p.levelsAfter.sound === 0.8, `a slider moved is logged as 'levels' (${JSON.stringify(p.levelsLogged)})`);
      check(p.muted < -100, `mute silences everything (${n1(p.muted).trim()} dBFS after it, ${p.beforeMute.toFixed(1)} before)`);
      check(p.pauseDrop >= 6 && p.pauseDrop <= 14, `pause drops the beds and the music by ${p.pauseDrop.toFixed(1)} dB`);
      check(Math.abs(p.pauseBack) < 1, `and they come back (${p.pauseBack.toFixed(2)} dB from where they were)`);
      check(Math.abs(p.fromMiddle) < 2 && p.fromMiddleStart < 3, `rendered from 28 s in, the afternoon is at the same level (${p.fromMiddle.toFixed(1)} dB apart; the first second's peak ${p.fromMiddleStart.toFixed(1)} dB from the whole render's)`);
      save(wavPath, p.wav);
      console.log(`  written: ${wavPath}`);
    }
  }
  if (problems.length) fail(`the page complained: ${problems.join(' | ')}`);
  await page.close();

  if (want('live')) {
    console.log('\nLive, in the page (sound muted by the browser)');
    const page2 = await browser.newPage();
    await page2.goto(`${origin}/__audio-check`);
    let l = null;
    try { l = await live(page2, STATES); } catch (err) { fail(`the live path threw: ${err.message.split('\n')[0]}`); }
    if (l) {
      check(l.before.ctx === null && l.before.level === null && !l.before.unlocked, 'no context before the first tap');
      check(l.playing > -70, `dawn and wind playing: ${l.playing.toFixed(1)} dBFS`);
      check(l.muted < -100, `muted: ${n1(l.muted).trim()} dBFS`);
      check(l.back > -70, `sound back on: ${l.back.toFixed(1)} dBFS`);
      check(l.paused > -100 && l.paused < l.back, `paused: ${l.paused.toFixed(1)} dBFS`);
      check(l.nodes.every((n) => n < 160) && l.nodes[1] <= l.nodes[0] + 12, `one-shots sounding while every state takes its turn: at most ${l.nodes[0]}, then ${l.nodes[1]} the second time round`);
      check(l.nodesQuiet <= 2, `and ${l.nodesQuiet} once it is quiet`);
      check(l.ticksRunning >= 2, `the scheduler runs (${l.ticksRunning} times in 0.6 s)`);
      check(l.afterStop.timer === false && l.afterStop.ctx === null && l.ticksStopped === 0, `and stops with audio.stop() (${l.ticksStopped} runs after it)`);
      check(l.problems.length === 0, `the console stays clean${l.problems.length ? `: ${l.problems.join(' | ')}` : ''}`);
    }
    await page2.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.log(`\n${failures.length} failed:`);
  for (const f of failures) console.log(`  ${f}`);
  process.exit(1);
}
console.log('\nAll good.');
