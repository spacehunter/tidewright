// Measures the game on real hardware: the time to the first playable frame from a cold
// start, and frame times on the title screen, through the biggest noon slide of the first
// season (the thaw brings down 16 cells into the lodge) and through the night of the dump.
// The frame times are the gaps between the browser's own animation frames, recorded by a
// small script this tool puts in the page, so the same measurement works on any version of
// the game and in any browser.
//   node tools/perf.mjs --root <folder to serve> [--path /index.html] [--engine chrome|chromium|webkit|pixel]
//                       [--size 1920x1080] [--dpr 1] [--cpu 4] [--uncapped] [--touch]
//                       [--label text] [--out file.json] [--loads 3] [--only load,title,noon,night,cost]
//   --engine chrome    Google Chrome, headless, its own empty profile, sound muted
//   --engine chromium  Playwright's Chromium, headless
//   --engine webkit    Playwright's WebKit (the engine Safari uses), headless
//   --engine pixel     Chrome on the Android device on adb (the page is served over `adb reverse`)
//   --cpu 4            slow the page's CPU four times (Chrome only)
//   --angle swiftshader  draw on the CPU (software GL), as a machine with no GPU would (Chrome only)
//   --uncapped         let frames come as fast as they can be drawn (Chrome only): the cost of a frame
// Needs Playwright: set HARNESS_PLAYWRIGHT to its folder, or install `playwright`.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { FIRST_SEASON } from '../src/content.js';
import * as Season from '../src/season.js';
import { shotsFor } from '../test/helpers/players.js';
import { QUIET } from '../test/helpers/quiet.js';

const require = createRequire(import.meta.url);
const pw = require(process.env.HARNESS_PLAYWRIGHT || 'playwright');
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, fallback = null) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const root = resolve(arg('--root', here));
const path = arg('--path', '/index.html');
const engine = arg('--engine', 'chrome');
const [W, H] = arg('--size', '1920x1080').split('x').map(Number);
const dpr = Number(arg('--dpr', 1));
const cpu = Number(arg('--cpu', 1));
const uncapped = args.includes('--uncapped');
const touch = args.includes('--touch');
const loads = Number(arg('--loads', 3));
const only = (arg('--only', 'load,title,noon,night')).split(',');
const label = arg('--label', '');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.txt': 'text/plain' };

// a static server that answers as a host would: gzip for text, nothing cached
const sent = [];
const server = createServer(async (req, res) => {
  try {
    const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
    const file = resolve(root, p || 'index.html');
    if (!file.startsWith(root)) throw new Error('outside');
    let body = await readFile(file);
    const head = { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' };
    if (/\.(html|js|css|txt)$/.test(file) && /gzip/.test(req.headers['accept-encoding'] || '')) { body = gzipSync(body); head['content-encoding'] = 'gzip'; }
    sent.push({ path: `/${p}`, bytes: body.length });
    res.writeHead(200, head);
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((done) => server.listen(Number(arg('--port', 0)), '127.0.0.1', done));
const port = server.address().port;
const address = `http://127.0.0.1:${port}${path}`;

// the seasons the measurements start from
function savedAt(dawn, bot, { noon = false } = {}) {
  const S = Season.newSeason(FIRST_SEASON);
  while (S.dawn < dawn && S.phase !== 'over') {
    for (const i of shotsFor(bot, S)) if (S.phase === 'dawn') Season.fire(S, i);
    if (S.phase === 'dawn') Season.pressNoon(S);
    Season.next(S);
  }
  if (noon) { for (const i of shotsFor(bot, S)) if (S.phase === 'dawn') Season.fire(S, i); if (S.phase === 'dawn') Season.pressNoon(S); }
  return Season.serialize(S);
}
const BIG_NOON = savedAt(12, 'planner2'); // nothing fired on the last morning: the thaw brings down 16 cells
const DUMP_NIGHT = savedAt(10, 'planner2', { noon: true }); // the result of Dawn 10: the dump falls tonight

const stats = (frames) => {
  const f = frames.filter((ms) => ms > 0).sort((a, b) => a - b);
  if (!f.length) return null;
  const sum = f.reduce((a, b) => a + b, 0);
  const worst = f.slice(Math.floor(f.length * 0.99));
  const at = (q) => +f[Math.min(f.length - 1, Math.floor(f.length * q))].toFixed(1);
  return {
    frames: f.length,
    seconds: +(sum / 1000).toFixed(1),
    avgFps: +((f.length * 1000) / sum).toFixed(1),
    low1Fps: +(1000 / (worst.reduce((a, b) => a + b, 0) / worst.length)).toFixed(1),
    medianMs: at(0.5),
    p95Ms: at(0.95),
    worstMs: +f[f.length - 1].toFixed(1),
    over20ms: f.filter((ms) => ms > 20).length,
    over33ms: f.filter((ms) => ms > 33.4).length,
    over50ms: f.filter((ms) => ms > 50).length,
  };
};

// ---- the browser ----------------------------------------------------------------------------------
let browser;
let context;
let cleanup = async () => {};
let relaunch = null; // a new browser with an empty profile, for a cold start
const chromeArgs = ['--mute-audio', `--use-angle=${arg('--angle', 'metal')}`, '--enable-gpu', '--ignore-gpu-blocklist', ...(uncapped ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])];
if (engine === 'chrome' || engine === 'chromium') {
  relaunch = () => pw.chromium.launch({ channel: engine === 'chrome' ? 'chrome' : 'chromium', headless: true, args: chromeArgs });
  browser = await relaunch();
} else if (engine === 'webkit') {
  relaunch = () => pw.webkit.launch({ headless: true });
  browser = await relaunch();
} else if (engine === 'pixel') {
  const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8' });
  adb('reverse', `tcp:${port}`, `tcp:${port}`);
  adb('forward', 'tcp:9339', 'localabstract:chrome_devtools_remote');
  adb('shell', 'am', 'start', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main', '-a', 'android.intent.action.VIEW', '-d', 'about:blank');
  // Chrome on the phone takes a moment to open its debugging port
  for (let k = 0; k < 20; k++) {
    await new Promise((r) => setTimeout(r, 1000));
    if (await fetch('http://127.0.0.1:9339/json/version').then((r) => r.ok, () => false)) break;
  }
  await new Promise((r) => setTimeout(r, 1500));
  browser = await pw.chromium.connectOverCDP('http://127.0.0.1:9339');
  context = browser.contexts()[0];
  cleanup = async () => { try { adb('reverse', '--remove', `tcp:${port}`); adb('forward', '--remove', 'tcp:9339'); } catch { /* already gone */ } };
} else {
  throw new Error(`unknown engine ${engine}`);
}

const problems = [];
async function newPage() {
  let ctx = context;
  if (engine !== 'pixel') ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch && engine !== 'webkit' });
  if (engine === 'webkit') await ctx.addInitScript(QUIET); // it has no --mute-audio
  const page = await ctx.newPage();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  let cdp = null;
  if (engine !== 'webkit') {
    cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  }
  const close = async () => { await page.close(); if (engine !== 'pixel') await ctx.close(); };
  return { page, close };
}
const firstFrame = (page) => page.waitForFunction(() => window.__pk && window.__pk.fpsLog.firstFrameMs > 0 && window.__pk.fpsLog.firstFrameMs, null, { timeout: 60000 }).then((h) => h.jsonValue());

// the gaps between animation frames, while `on`
const RECORDER = () => {
  const rec = { on: false, frames: [], long: [], last: 0 };
  const loop = (t) => {
    if (rec.on && rec.last) {
      rec.frames.push(t - rec.last);
      // a long frame, and where in the game it fell
      if (t - rec.last > 25) rec.long.push({ ms: Math.round(t - rec.last), at: +(rec.frames.reduce((a, b) => a + b, 0) / 1000).toFixed(2), clock: +window.__pk.now().toFixed(2), phase: window.__pk.game.phase, run: window.__pk.runs[0] ? +window.__pk.runs[0].time.toFixed(2) : null });
    }
    rec.last = t;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.__rec = rec;
};
const record = async (page, until, timeout = 120000) => {
  await page.evaluate(() => { window.__rec.frames = []; window.__rec.long = []; window.__rec.on = true; });
  await until();
  const got = await page.evaluate(() => { window.__rec.on = false; return { frames: window.__rec.frames, long: window.__rec.long }; });
  return { ...stats(got.frames), long: got.long.slice(0, 40) };
};

const out = { label, engine, size: `${W}x${H}`, dpr, cpu, uncapped, root, path, when: new Date().toISOString() };
try {
  // ---- cold loads: a new context each time, nothing cached -------------------------------------------
  if (only.includes('load')) {
    const times = [];
    for (let k = 0; k < loads; k++) {
      sent.length = 0;
      if (relaunch && k > 0) { await browser.close(); browser = await relaunch(); }
      const { page, close } = await newPage();
      const failed = [];
      page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
      const t0 = Date.now();
      await page.goto(address);
      const ms = await firstFrame(page);
      const wall = Date.now() - t0;
      const nav = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return n ? { dcl: Math.round(n.domContentLoadedEventEnd), response: Math.round(n.responseEnd) } : null; });
      const marks = await page.evaluate(() => (window.__pk.marks ? window.__pk.marks() : null));
      times.push({ firstFrameMs: Math.round(ms), wallMs: wall, ...nav, marks });
      if (k === 0) { out.requests = sent.map((s) => ({ ...s })); out.failed = failed; if (failed.length) console.log(`not found: ${failed.join(', ')}`); }
      await close();
    }
    const sorted = times.map((t) => t.firstFrameMs).sort((a, b) => a - b);
    out.load = { runs: times, medianFirstFrameMs: sorted[Math.floor(sorted.length / 2)], bestMs: sorted[0], worstMs: sorted[sorted.length - 1] };
    out.transfer = { files: out.requests.length, bytes: out.requests.reduce((a, r) => a + r.bytes, 0) };
    console.log(`load: first playable frame ${out.load.medianFirstFrameMs} ms (median of ${loads}: ${sorted.join(', ')}); ${out.transfer.files} files, ${Math.round(out.transfer.bytes / 1024)} kB over the wire`);
  }

  const { page, close } = await newPage();
  await page.goto(address);
  await firstFrame(page);
  await page.evaluate(RECORDER);
  // the first input starts the sound engine, as it does for a player (M twice: muted, and back)
  await page.keyboard.press('m');
  await page.keyboard.press('m');
  await page.waitForTimeout(400);
  const info = await page.evaluate(() => ({ gl: window.__pk.fpsLog.gl, ua: navigator.userAgent, inner: `${window.innerWidth}x${window.innerHeight}`, dpr: window.devicePixelRatio, canvas: `${document.getElementById('view').width}x${document.getElementById('view').height}` }));
  Object.assign(out, info);
  console.log(`${engine}: ${info.gl}; window ${info.inner} at ${info.dpr}x, drawn ${info.canvas}${cpu > 1 ? `, CPU slowed ${cpu}x` : ''}${uncapped ? ', frames uncapped' : ''}`);
  const quality = () => page.evaluate(() => ({ pixelRatio: window.__pk.pixelRatio(), detail: window.__pk.detail(), level: window.__pk.quality ? window.__pk.quality() : undefined, canvas: `${document.getElementById('view').width}x${document.getElementById('view').height}` }));
  const say = (name, s, q) => console.log(`${s.long.length ? `  long frames in ${name}: ${s.long.map((l) => `${l.ms} ms at ${l.at} s (${l.phase}${l.run !== null ? `, slide ${l.run} s` : ''})`).join('; ')}\n` : ''}` + `${name}: ${s.avgFps} fps avg, 1% low ${s.low1Fps}, median ${s.medianMs} ms, worst ${s.worstMs} ms, ${s.over20ms} frames over 20 ms, ${s.over33ms} over 33 ms, of ${s.frames} in ${s.seconds} s; drawn at ${q.pixelRatio}x (${q.canvas}), detail ${q.detail}${q.level !== undefined ? `, quality ${JSON.stringify(q.level)}` : ''}`);

  if (only.includes('title')) {
    await page.waitForTimeout(1000);
    out.title = await record(page, () => page.waitForTimeout(6000));
    out.titleQuality = await quality();
    say('title', out.title, out.titleQuality);
  }
  if (only.includes('noon')) {
    await page.evaluate((text) => window.__pk.load(text), BIG_NOON);
    await page.waitForTimeout(1500);
    out.dawn = await record(page, () => page.waitForTimeout(3000));
    say('dawn', out.dawn, await quality());
    out.noon = await record(page, async () => {
      await page.evaluate(() => document.getElementById('noon').click());
      await page.waitForFunction(() => window.__pk.game.phase === 'result', null, { timeout: 240000, polling: 250 });
    });
    out.noonQuality = await quality();
    say('noon slide', out.noon, out.noonQuality);
  }
  if (only.includes('night')) {
    await page.evaluate((text) => window.__pk.load(text), DUMP_NIGHT);
    await page.waitForTimeout(1500);
    out.night = await record(page, async () => {
      await page.evaluate(() => document.getElementById('next').click());
      await page.waitForFunction(() => window.__pk.game.phase === 'dawn', null, { timeout: 240000, polling: 250 });
    });
    out.nightQuality = await quality();
    say('night storm', out.night, out.nightQuality);
  }
  // ---- what a frame costs: each one is drawn and then waited for (a pixel is read back), so the
  // time is the processor's and the graphics card's together, whatever the screen's rate
  if (only.includes('cost')) {
    const cost = (frames = 40) => page.evaluate((n) => {
      const pk = window.__pk;
      const gl = document.getElementById('view').getContext('webgl2');
      const px = new Uint8Array(4);
      const times = [];
      for (let k = 0; k < n; k++) {
        const t0 = performance.now();
        pk.step(1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        times.push(performance.now() - t0);
      }
      times.sort((a, b) => a - b);
      const info = pk.renderInfo ? pk.renderInfo() : null;
      return { medianMs: +times[Math.floor(n / 2)].toFixed(2), p90Ms: +times[Math.floor(n * 0.9)].toFixed(2), maxMs: +times[n - 1].toFixed(2), ...info };
    }, frames);
    const at = async (name) => { out.cost[name] = await cost(); console.log(`cost ${name}: ${JSON.stringify(out.cost[name])}`); };
    out.cost = {};
    await page.evaluate(() => { const b = document.getElementById('quit'); if (window.__pk.game.phase !== 'intro' && b) b.click(); });
    await page.waitForTimeout(600);
    if (await page.evaluate(() => window.__pk.game.phase === 'intro')) await at('title');
    await page.evaluate((text) => window.__pk.load(text), BIG_NOON);
    await page.waitForTimeout(1500);
    await at('dawn');
    await page.evaluate(() => document.getElementById('noon').click());
    await page.waitForFunction(() => window.__pk.runs.length > 0 && window.__pk.runs[0].time > 2.2, null, { timeout: 60000, polling: 50 });
    await at('slide, from above');
    await page.waitForFunction(() => window.__pk.runs.length > 0 && window.__pk.runs[0].time > 3.4, null, { timeout: 60000, polling: 50 });
    await at('slide, from the valley');
    await page.waitForFunction(() => Number(document.getElementById('white').style.opacity) > 0.3 || window.__pk.game.phase === 'result', null, { timeout: 60000, polling: 30 });
    await at('inside the powder');
    await page.waitForFunction(() => window.__pk.game.phase === 'result', null, { timeout: 240000, polling: 250 });
    await page.evaluate((text) => window.__pk.load(text), DUMP_NIGHT);
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.getElementById('next').click());
    await page.waitForTimeout(4600); // dusk has gone and the storm is loading the mountain
    await at('night storm');
    out.costQuality = await quality();
  }
  out.problems = problems;
  if (problems.length) console.log(`console: ${problems.length} problem(s)\n  ${problems.slice(0, 8).join('\n  ')}`);
  await close();
} finally {
  await browser.close().catch(() => {}); // (on the phone this only lets go of Chrome; `adb shell am force-stop com.android.chrome` quits it)
  await cleanup();
  server.close();
}
if (arg('--out')) { mkdirSync(dirname(resolve(arg('--out'))), { recursive: true }); writeFileSync(resolve(arg('--out')), JSON.stringify(out, null, 1)); }
