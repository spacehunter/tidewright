// Plays the built game in Chrome on an Android phone, over adb, with the phone's own taps
// (`adb shell input`): what a finger does, not events made up inside the page. It checks what
// only a real phone shows:
//   - no sound before the first tap, and sound running after it
//   - the picture fills the screen under Chrome's address bar, and nothing scrolls
//   - a double tap and a pinch do not zoom, a long press selects no text, a pull down does not
//     reload the page
//   - the first dawns of the first season by taps, their Noons and a night, compared with the
//     rules module after every charge, Noon and night
//   - Home and back again: the sound stops while the page is away, and the game's clock does not jump
//   - the screen turned on its side and back: the picture follows
//   - the console stays clean
// and records the screen while it plays.
//   node test/e2e/android.mjs [--build dist/jam] [--out dist/e2e-android] [--dawns 2] [--no-record]
// Needs a phone on adb with its screen on and unlocked, Chrome on it, and Playwright
// (HARNESS_PLAYWRIGHT or `playwright`). It puts back what it changes on the phone (media
// volume, rotation, stay-awake), closes the tab it opened and removes its port forwards.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { dirname, extname, join, normalize, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { COLS, STEEP } from '../../src/rules.js';
import { FIRST_SEASON } from '../../src/content.js';
import * as Season from '../../src/season.js';
import { shotsFor } from '../helpers/players.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.HARNESS_PLAYWRIGHT || 'playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const arg = (name, fallback = null) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const build = resolve(arg('--build', join(root, 'dist/jam')));
const outDir = resolve(arg('--out', join(root, 'dist/e2e-android')));
const DAWNS = Number(arg('--dawns', 2));
const record = !args.includes('--no-record');
mkdirSync(outDir, { recursive: true });
const START = STEEP * COLS;
const CDP_PORT = 9339;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', timeout: 30000 }).trim();
const shell = (cmd) => adb('shell', cmd);

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    const file = resolve(build, path || 'index.html');
    if (!file.startsWith(build)) throw new Error('outside');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const port = server.address().port;
const origin = `http://127.0.0.1:${port}`;

// what the phone is set to now, to put back afterwards
const before = {
  volume: Number((shell('cmd media_session volume --stream 3 --get').match(/volume is (\d+)/) || [])[1]),
  auto: shell('settings get system accelerometer_rotation'),
  rotation: shell('settings get system user_rotation'),
  stayOn: shell('settings get global stay_on_while_plugged_in'),
};
const device = `${shell('getprop ro.product.model')}, Android ${shell('getprop ro.build.version.release')}`;
// wake the screen if it has gone dark (a phone with a lock code still has to be unlocked by hand)
if (!/mWakefulness=Awake/.test(shell('dumpsys power'))) { shell('input keyevent KEYCODE_WAKEUP'); shell('wm dismiss-keyguard'); await sleep(1500); }
assert.match(shell('dumpsys power'), /mWakefulness=Awake/, 'the phone\'s screen is on');
assert.doesNotMatch(shell('dumpsys window'), /mDreamingLockscreen=true|isKeyguardShowing=true/, 'and it is unlocked');

const checks = [];
const problems = [];
let browser = null;
let page = null;
let recorder = null;
let failed = null;
const onPhone = '/sdcard/Download/powder-keg-phase4.mp4';
const say = (line) => { checks.push(line); console.log(`  - ${line}`); };

try {
  shell('cmd media_session volume --stream 3 --set 0'); // the test listens to the sound engine's state, not to the speaker
  shell('settings put global stay_on_while_plugged_in 7'); // awake while it is plugged in, for the length of the test
  adb('reverse', `tcp:${port}`, `tcp:${port}`);
  adb('forward', `tcp:${CDP_PORT}`, 'localabstract:chrome_devtools_remote');
  shell(`am start -a android.intent.action.VIEW -d '${origin}/index.html' -n com.android.chrome/com.google.android.apps.chrome.Main`);
  for (let k = 0; k < 40; k++) {
    try { if ((await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).ok) break; } catch { /* not up yet */ }
    await sleep(500);
  }
  let cdp = null;
  const connect = async () => {
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
    page = null;
    for (let k = 0; k < 40 && !page; k++) {
      page = browser.contexts().flatMap((c) => c.pages()).find((x) => x.url().startsWith(origin));
      if (!page) await sleep(500);
    }
    assert.ok(page, 'Chrome on the phone has the page');
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`[${m.type()}] ${m.text()}`); });
    page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
    cdp = await page.context().newCDPSession(page);
  };
  await connect();
  // from the start again, with the console listened to; no finger has touched this page
  await page.reload();
  const pk = (fn, a) => page.evaluate(fn, a);
  const firstFrame = async () => { await page.waitForFunction(() => window.__pk && window.__pk.fpsLog.firstFrameMs > 0, null, { timeout: 30000 }); await sleep(600); };
  await firstFrame();
  const info = await pk(() => ({ gl: window.__pk.fpsLog.gl, first: Math.round(window.__pk.fpsLog.firstFrameMs), w: innerWidth, h: innerHeight, dpr: devicePixelRatio, ua: navigator.userAgent.match(/Chrome\/[\d.]+/)[0], save: window.__pk.canSave ? window.__pk.canSave() : null }));
  say(`${device}, ${info.ua}, ${info.gl}: the page is ${info.w}x${info.h} CSS pixels at ${info.dpr.toFixed(2)}x; first frame ${info.first} ms after the reload`);

  if (record) {
    recorder = spawn('adb', ['shell', `screenrecord --bit-rate 3000000 --time-limit 170 ${onPhone}`], { stdio: 'ignore' });
    await sleep(1200);
  }

  // the picture fills the page, nothing scrolls, nothing is zoomed
  const fills = async (what) => {
    const v = await pk(() => {
      const c = document.getElementById('view').getBoundingClientRect();
      return { cw: Math.round(c.width), ch: Math.round(c.height), cx: Math.round(c.left), cy: Math.round(c.top), w: innerWidth, h: innerHeight, sx: scrollX, sy: scrollY, scale: visualViewport.scale, vh: Math.round(visualViewport.height), docH: document.documentElement.scrollHeight };
    });
    assert.ok(v.cx === 0 && v.cy === 0 && Math.abs(v.cw - v.w) <= 1 && Math.abs(v.ch - v.h) <= 1, `${what}: the picture fills the page (${JSON.stringify(v)})`);
    assert.ok(v.sx === 0 && v.sy === 0 && v.docH <= v.h + 1, `${what}: nothing scrolls (${JSON.stringify(v)})`);
    assert.ok(Math.abs(v.scale - 1) < 0.01, `${what}: not zoomed (${v.scale})`);
    return v;
  };
  await fills('on the first screen');

  // ---- sound: none before the first tap ---------------------------------------------------------------
  const sound = () => pk(() => (window.__pk.audio.ctx ? window.__pk.audio.ctx.state : 'none'));
  assert.notEqual(await sound(), 'running', 'no sound before the first tap');
  const soundBefore = await sound();

  // ---- where a tap on the screen lands in the page ---------------------------------------------------
  // Two taps on a sheet laid over the page for the purpose; the page says where it felt them.
  const [sw, sh] = shell('wm size').match(/(\d+)x(\d+)\s*$/).slice(1).map(Number);
  let map = null;
  const calibrate = async () => {
    await pk(() => {
      const sheet = document.createElement('div');
      sheet.id = '__sheet';
      sheet.style.cssText = 'position:fixed;inset:0;z-index:2147483647;touch-action:none';
      window.__felt = [];
      sheet.addEventListener('pointerdown', (e) => window.__felt.push([e.clientX, e.clientY]));
      document.body.appendChild(sheet);
    });
    const size = shell('dumpsys window displays').match(/cur=(\d+)x(\d+)/);
    const [w, h] = size ? [Number(size[1]), Number(size[2])] : [sw, sh];
    const pts = [[Math.round(w * 0.3), Math.round(h * 0.4)], [Math.round(w * 0.7), Math.round(h * 0.75)]];
    for (const [x, y] of pts) { shell(`input tap ${x} ${y}`); await sleep(500); }
    const felt = await pk(() => { const f = window.__felt; document.getElementById('__sheet').remove(); return f; });
    assert.equal(felt.length, 2, `the page felt both taps (${JSON.stringify(felt)})`);
    const kx = (pts[1][0] - pts[0][0]) / (felt[1][0] - felt[0][0]);
    const ky = (pts[1][1] - pts[0][1]) / (felt[1][1] - felt[0][1]);
    map = { kx, ky, ox: pts[0][0] - felt[0][0] * kx, oy: pts[0][1] - felt[0][1] * ky, w, h };
  };
  const toScreen = (x, y) => [Math.round(map.ox + x * map.kx), Math.round(map.oy + y * map.ky)];
  const tap = async (x, y) => { const [sx, sy] = toScreen(x, y); shell(`input tap ${sx} ${sy}`); await sleep(250); };
  const centre = (id) => pk((x) => { const r = document.getElementById(x).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }, id);
  const tapOn = async (id) => { await page.locator(`#${id}`).waitFor({ state: 'visible', timeout: 20000 }); const c = await centre(id); await tap(c.x, c.y); };
  await calibrate();
  // the first tap was the first input of any kind
  await page.waitForFunction(() => window.__pk.audio.ctx && window.__pk.audio.ctx.state === 'running', null, { timeout: 5000 });
  say(`before any tap the sound engine is "${soundBefore}"; after the first tap it is "running" (the phone's media volume is held at 0 for the test)`);
  say(`a tap at screen pixel (x, y) lands at page pixel ((x - ${map.ox.toFixed(0)}) / ${map.kx.toFixed(2)}, (y - ${map.oy.toFixed(0)}) / ${map.ky.toFixed(2)}): the page starts ${map.oy.toFixed(0)} px down the ${map.w}x${map.h} screen, under the status bar and Chrome's address bar, and the picture fills all of it`);

  // ---- safe areas ---------------------------------------------------------------------------------------
  const safe = await pk(() => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(d);
    const s = getComputedStyle(d);
    const insets = [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat);
    d.remove();
    const out = [];
    for (const id of ['start', 'seed', 'playseed', 'openhelp', 'opensettings', 'opencredits', 'mute', 'menu']) {
      const el = document.getElementById(id);
      if (!el || !el.getClientRects().length) { out.push(`${id} is not shown`); continue; }
      const r = el.getBoundingClientRect();
      if (r.left < insets[3] || r.top < insets[0] || r.right > innerWidth - insets[1] || r.bottom > innerHeight - insets[2]) out.push(`${id} is outside`);
      if (Math.min(r.width, r.height) < 40) out.push(`${id} is ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    return { insets, out };
  });
  assert.deepEqual(safe.out, [], 'every control of the first screen is inside the safe area and big enough for a finger');
  say(`safe-area insets here are ${safe.insets.join('/')} px (top/right/bottom/left); every control of the first screen is inside them and at least 40 px in both directions`);

  // ---- zoom, selection, pull to refresh --------------------------------------------------------------------
  const title = await centre('introtitle');
  const [tx, ty] = toScreen(title.x, title.y);
  shell(`input tap ${tx} ${ty} && input tap ${tx} ${ty}`); // a double tap on the title
  await sleep(700);
  await fills('after a double tap on the title');
  await cdp.send('Input.synthesizePinchGesture', { x: Math.round(info.w / 2), y: Math.round(info.h / 2), scaleFactor: 2.5, relativeSpeed: 600, gestureSourceType: 'touch' }).catch((e) => problems.push(`pinch: ${e.message}`));
  await sleep(500);
  await fills('after a pinch outwards');
  shell(`input swipe ${tx} ${ty} ${tx} ${ty} 1100`); // a long press on the title
  await sleep(500);
  assert.equal(await pk(() => String(getSelection())), '', 'a long press selects no text');
  await pk(() => { window.__same = 1; });
  const [px, py0] = toScreen(info.w / 2, info.h * 0.12);
  const [, py1] = toScreen(info.w / 2, info.h * 0.85);
  shell(`input swipe ${px} ${py0} ${px} ${py1} 220`); // a pull down from the top of the page
  await sleep(1800);
  assert.equal(await pk(() => window.__same), 1, 'a pull down does not reload the page');
  await fills('after a pull down');
  say('a double tap and a pinch outwards (the pinch made by Chrome\'s own gesture synthesiser) leave the page at 1x; a 1.1 s press on the title selects nothing; a fast pull down from the top neither reloads nor scrolls');

  // ---- the first dawns by taps ----------------------------------------------------------------------------
  const M = Season.newSeason(FIRST_SEASON);
  const same = async (when) => assert.equal(await pk(() => window.__pk.Season.serialize(window.__pk.game.S)), Season.serialize(M), `${when}: the page holds what the rules hold`);
  const waitPhase = (want, ms = 120000) => page.waitForFunction((w) => w.includes(window.__pk.game.phase), [].concat(want), { timeout: ms });
  const t0 = Date.now();
  await tapOn('start');
  await waitPhase('dawn');
  const toDawn = Date.now() - t0;
  let fired = 0;
  for (let d = 1; d <= DAWNS; d++) {
    await page.waitForFunction(() => window.__pk.settled(), null, { timeout: 30000 });
    await sleep(700);
    const shots = shotsFor('planner2', M);
    for (const i of shots) {
      if (M.phase !== 'dawn') break;
      await page.waitForFunction(() => window.__pk.game.phase === 'dawn' && window.__pk.runs.length === 0, null, { timeout: 60000 });
      const at = await pk((c) => window.__pk.cellPoint(c), i);
      await tap(at.x, at.y); // the first tap shows what would slide
      await page.waitForFunction((c) => window.__pk.game.selected === c, i, { timeout: 5000 });
      await tap(at.x, at.y); // the second fires
      Season.fire(M, i);
      fired += 1;
      await page.waitForFunction((n) => window.__pk.game.S.shots.length >= n, M.shots.length, { timeout: 10000 }).catch(() => {});
      await page.waitForFunction(() => window.__pk.runs.length === 0, null, { timeout: 60000 });
      await same(`Dawn ${d}, after a charge`);
    }
    if (M.phase === 'dawn') {
      await page.waitForFunction(() => window.__pk.game.phase === 'dawn' && window.__pk.runs.length === 0, null, { timeout: 60000 });
      Season.pressNoon(M);
      await tapOn('noon');
    }
    await waitPhase(['result', 'over'], 180000);
    await page.waitForFunction(() => document.getElementById('result').classList.contains('show') && window.__pk.runs.length === 0, null, { timeout: 60000 });
    await same(`Dawn ${d}, after Noon`);
    await fills(`on Dawn ${d}'s result`);
    Season.next(M);
    await sleep(900);
    await tapOn('next');
    await waitPhase(['night', 'dawn']);
    if (d === 1) await sleep(2500); // a look at the night
    await waitPhase('dawn', 120000);
    await same(`after the night of Dawn ${d}`);
  }
  say(`by taps: Start to Dawn 1 in ${(toDawn / 1000).toFixed(1)} s; ${fired} charges (a tap to look, a tap to fire), ${DAWNS} Noons and ${DAWNS} nights; after every one of them the page holds exactly what the rules module holds; the picture fills the page on every result`);

  // ---- Home, and back ----------------------------------------------------------------------------------------
  await page.waitForFunction(() => window.__pk.settled(), null, { timeout: 30000 });
  assert.equal(await sound(), 'running');
  const clock0 = await pk(() => window.__pk.now());
  // The test's connection keeps Chrome treating the page as visible, so it lets go while the
  // phone is at its home screen; the page keeps its own log of what it saw, read afterwards.
  await pk(() => {
    const pk = window.__pk;
    const away = { log: [], errors: [] };
    const note = (what) => away.log.push({ what, t: Math.round(performance.now()), sound: pk.audio.ctx ? pk.audio.ctx.state : 'none', clock: +pk.now().toFixed(2), seen: document.visibilityState });
    document.addEventListener('visibilitychange', () => { note('change'); setTimeout(() => note('after'), 400); });
    window.addEventListener('error', (e) => away.errors.push(e.message));
    away.timer = setInterval(() => note('tick'), 1000);
    note('start');
    window.__away = away;
  });
  await browser.close(); // (lets go of Chrome; it does not close it)
  browser = null;
  await sleep(600);
  shell('input keyevent KEYCODE_HOME');
  await sleep(5000);
  const onTop = shell('dumpsys activity activities | grep -E "topResumedActivity" | head -1');
  assert.match(onTop, /launcher/i, 'the phone is at its home screen');
  shell('am start -n com.android.chrome/com.google.android.apps.chrome.Main');
  await sleep(2500);
  await connect();
  const away = await pk(() => { clearInterval(window.__away.timer); return { log: window.__away.log, errors: window.__away.errors }; });
  const hiddenAt = away.log.filter((e) => e.seen === 'hidden');
  assert.ok(hiddenAt.length >= 2, `at the home screen the page is hidden (${JSON.stringify(away.log)})`);
  assert.ok(hiddenAt.slice(1).every((e) => e.sound === 'suspended'), `hidden, the sound engine is suspended (${JSON.stringify(hiddenAt)})`);
  const stood = hiddenAt[hiddenAt.length - 1].clock - hiddenAt[0].clock;
  assert.ok(stood < 0.3, `hidden, the game's clock stands still (${stood.toFixed(2)} s over ${((hiddenAt[hiddenAt.length - 1].t - hiddenAt[0].t) / 1000).toFixed(1)} s)`);
  const shown = away.log.filter((e) => e.seen === 'visible' && e.t > hiddenAt[hiddenAt.length - 1].t);
  assert.ok(shown.length > 0, 'and it is shown again');
  assert.deepEqual(away.errors, [], 'no error while away');
  const back = shown[shown.length - 1].sound;
  if (back !== 'running') { const c = await centre('view'); await tap(c.x, c.y * 1.7); await sleep(600); }
  assert.equal(await sound(), 'running', 'back in Chrome the sound runs again');
  const clock1 = await pk(() => window.__pk.now());
  const gone = (hiddenAt[hiddenAt.length - 1].t - hiddenAt[0].t) / 1000;
  assert.ok(clock1 - clock0 < 5, `the game's clock did not jump (${(clock1 - clock0).toFixed(2)} s)`);
  assert.deepEqual(await pk(() => window.__pk.quality().moves || []), [], 'and the time away was not taken for a slow phone');
  say(`Home for ${gone.toFixed(1)} s and back (the test let go of Chrome meanwhile; the page kept its own log): hidden, the sound engine went to "suspended" and the game's clock stood still (${stood.toFixed(2)} s); shown again, the sound was "${back}"${back === 'running' ? ' without a tap' : ' and "running" after the next tap'}; the picture's quality did not change`);
  await fills('back from the home screen');

  // ---- on its side, and back ------------------------------------------------------------------------------------
  const turned = async (r) => {
    shell(`settings put system accelerometer_rotation 0 && settings put system user_rotation ${r}`);
    await sleep(2200);
    const v = await fills(`turned (rotation ${r})`);
    const bad = await pk((n) => { const out = []; for (let i = 0; i < n; i++) { const at = window.__pk.cellPoint(i); const el = document.elementFromPoint(at.x, at.y); if (!(el && el.id === 'view') || window.__pk.cellAt(at.x, at.y) !== i) out.push(i); } return out; }, START);
    assert.deepEqual(bad, [], `turned (rotation ${r}): every start cell is on the screen and takes a tap`);
    return `${v.w}x${v.h}`;
  };
  const r0 = Number(before.rotation) || 0;
  const a = await turned((r0 + 1) % 4);
  const b = await turned(r0);
  say(`the phone turned on its side and back in mid-dawn: the page went to ${a} and back to ${b}; the picture filled it both times and all 20 start cells stayed on the screen and took a tap`);
  // a tap still lands where it should after the turns
  await calibrate();
  const next = shotsFor('planner2', M)[0];
  const at = await pk((c) => window.__pk.cellPoint(c), next);
  await tap(at.x, at.y);
  await page.waitForFunction((c) => window.__pk.game.selected === c, next, { timeout: 5000 });
  say('and a tap after the turns still picks the cell under the finger');

  const q = await pk(() => window.__pk.quality());
  say(`the picture stayed on step ${q.level} of the quality ladder (drawn at ${q.ratio}x) throughout`);
  assert.deepEqual(problems, [], 'the console is clean');
  say('no error or warning in Chrome\'s console from the reload to the end');
  await page.screenshot({ path: join(outDir, 'android-end.png') }).catch(() => {});
} catch (err) {
  failed = err;
} finally {
  // put the phone back as it was
  const quiet = (fn) => { try { fn(); } catch { /* nothing to undo */ } };
  if (page) await page.evaluate(() => window.__pk && window.__pk.audio.stop()).catch(() => {});
  if (recorder) {
    quiet(() => { const pid = shell('pidof screenrecord'); if (/^\d+$/.test(pid)) shell(`kill -2 ${pid}`); });
    await sleep(3000); // it finishes the file
    quiet(() => adb('pull', onPhone, join(outDir, 'android-play.mp4')));
    quiet(() => shell(`rm -f ${onPhone}`));
  }
  if (page) await page.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  quiet(() => shell(`settings put system user_rotation ${before.rotation} && settings put system accelerometer_rotation ${before.auto}`));
  if (Number.isFinite(before.volume)) quiet(() => shell(`cmd media_session volume --stream 3 --set ${before.volume}`));
  if (/^\d+$/.test(before.stayOn)) quiet(() => shell(`settings put global stay_on_while_plugged_in ${before.stayOn}`));
  quiet(() => adb('reverse', '--remove', `tcp:${port}`));
  quiet(() => adb('forward', '--remove', `tcp:${CDP_PORT}`));
  server.close();
}
writeFileSync(join(outDir, 'results.json'), JSON.stringify({ build: relative(root, build), device, ok: !failed, checks, problems, error: failed ? String(failed.message || failed) : null }, null, 1));
if (failed) { console.error(failed); process.exit(1); }
console.log(`all ${checks.length} checks passed on ${device}; results${record ? ' and the recording' : ''} in ${relative(root, outDir)}`);
