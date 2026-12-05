// Records the season's key moments as one video with sound: the title, the first dawn played
// as the coach asks, Dawn 3 with its noon near miss at the lift and the night's storm, race day
// and the dump that follows it, the thaw, and the season's end with its medal.
//   node tools/record-season.mjs [--out dist/record] [--size 390x844|1920x1080|WxH] [--width <video width>] [--crf 26] [--bot planner2]
// A window narrower than 700 px is played by taps (a ring shows each one); a wider one by mouse
// (an arrow shows the pointer). The page runs with ?capture=1: its clock stands still until this
// script steps it, one frame at a time, so every frame is drawn and saved however slow the
// machine is; the page's own CSS animations are stepped with it. Between the moments the video
// cuts: the season is put on the mountain as a player would have reached it. The sound is
// rendered afterwards from the log of what the page played (audio.js) and joined to the frames
// with ffmpeg. Needs Playwright and ffmpeg.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cellIndex } from '../src/rules.js';
import { FIRST_SEASON } from '../src/content.js';
import * as Season from '../src/season.js';
import { shotsFor } from '../test/helpers/players.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.HARNESS_PLAYWRIGHT || 'playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const outDir = resolve(arg('--out', join(root, 'dist/record')));
const [W, H] = arg('--size', '390x844').split('x').map(Number);
const TOUCH = W < 700;
const BOT = arg('--bot', 'planner2');
const SCALE = TOUCH ? 2 : 1; // the page is drawn at this many pixels to one
const WIDTH = Number(arg('--width', TOUCH ? 586 : W)); // of the video
const CRF = Number(arg('--crf', 26));
const FPS = 30;
const frameDir = join(outDir, `frames-${W}x${H}`);
rmSync(frameDir, { recursive: true, force: true });
mkdirSync(frameDir, { recursive: true });

// the first season as this player reached a dawn (and, with `shots`, part-way through it)
function savedAt(dawn, shots = []) {
  const S = Season.newSeason(FIRST_SEASON);
  while (S.dawn < dawn && S.phase !== 'over') {
    for (const i of shotsFor(BOT, S)) if (S.phase === 'dawn') Season.fire(S, i);
    if (S.phase === 'dawn') Season.pressNoon(S);
    Season.next(S);
  }
  for (const name of shots) Season.fire(S, cellIndex(name));
  return S;
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
    const file = resolve(root, path);
    if (!file.startsWith(root)) throw new Error('outside');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));

const browser = await chromium.launch({ args: ['--mute-audio', '--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, hasTouch: TOUCH, isMobile: TOUCH });
const page = await context.newPage();
const problems = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/avalanche/index.html?capture=1`);
await page.waitForFunction(() => window.__pk && window.__pk.capture);
await page.evaluate(() => document.fonts.ready);
// what shows the hand: a ring where each tap lands, or an arrow for the mouse; and a curtain for the cuts
await page.evaluate((touch) => {
  const dot = document.createElement('div');
  dot.id = 'tapdot';
  dot.style.cssText = touch
    ? 'position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #fff;background:rgba(255,255,255,0.35);box-shadow:0 0 0 2px rgba(0,0,30,0.5);pointer-events:none;opacity:0;z-index:99'
    : 'position:fixed;width:0;height:0;border-left:24px solid #fff;border-top:15px solid transparent;border-bottom:15px solid transparent;transform:rotate(55deg);transform-origin:0 0;filter:drop-shadow(0 0 2px #000) drop-shadow(0 0 1px #000);pointer-events:none;opacity:1;z-index:99;left:60%;top:60%';
  document.body.appendChild(dot);
  const curtain = document.createElement('div');
  curtain.id = 'curtain';
  curtain.style.cssText = 'position:fixed;inset:0;background:#141a3c;opacity:0;pointer-events:none;z-index:98;display:grid;place-items:center;color:#fff;font:800 2.6em/1 "PK Sign",sans-serif;letter-spacing:0.08em;text-transform:uppercase';
  document.body.appendChild(curtain);
}, TOUCH);

let n = 0;
const pk = (fn, a) => page.evaluate(fn, a);
// one frame: step the game's clock and the page's own animations, then save the picture
async function frame() {
  await pk(([dt, touch]) => {
    window.__pk.step(dt);
    if (!window.__pk.stepsPage) for (const a of document.getAnimations()) { if (a.playState === 'running') a.pause(); if (a.playState === 'paused') { const end = a.effect ? a.effect.getComputedTiming().endTime : Infinity; a.currentTime = Math.min(end, (a.currentTime || 0) + dt * 1000); if (a.currentTime >= end) a.finish(); } }
    const d = document.getElementById('tapdot');
    if (touch && d.style.opacity > 0) d.style.opacity = String(Math.max(0, d.style.opacity - 0.09));
  }, [1 / FPS, TOUCH]);
  await page.screenshot({ path: join(frameDir, `f${String(n++).padStart(6, '0')}.jpg`), type: 'jpeg', quality: 92 });
}
const hold = async (seconds) => { for (let k = 0; k < Math.round(seconds * FPS); k++) await frame(); };
const until = async (test, a, most = 120) => { for (let k = 0; k < most * FPS; k++) { if (await pk(test, a)) return; await frame(); } throw new Error(`still waiting after ${most} s: ${test}`); };
const hand = { x: W * 0.6, y: H * 0.6 };
// bring the hand to a point: the mouse glides there, a finger just arrives
async function reach(x, y) {
  if (TOUCH) { hand.x = x; hand.y = y; return; }
  const from = { ...hand };
  const steps = Math.max(4, Math.round(Math.hypot(x - from.x, y - from.y) / 55));
  for (let k = 1; k <= steps; k++) {
    const f = k / steps;
    const e = f * f * (3 - 2 * f);
    hand.x = from.x + (x - from.x) * e;
    hand.y = from.y + (y - from.y) * e;
    await page.mouse.move(hand.x, hand.y);
    await pk(([px, py]) => { const d = document.getElementById('tapdot'); d.style.left = `${px}px`; d.style.top = `${py}px`; }, [hand.x, hand.y]);
    await frame();
  }
}
async function tap(x, y) {
  await reach(x, y);
  if (TOUCH) {
    await pk(([px, py]) => { const d = document.getElementById('tapdot'); d.style.left = `${px}px`; d.style.top = `${py}px`; d.style.opacity = '1'; }, [x, y]);
    await frame();
    await page.touchscreen.tap(x, y);
  } else {
    await hold(0.15);
    await page.mouse.click(x, y);
  }
  await hold(0.2);
}
async function press(id) {
  const box = await page.locator(`#${id}`).boundingBox();
  await tap(box.x + box.width / 2, box.y + box.height / 2);
}
const cell = (name) => pk((c) => window.__pk.cellPoint(c), cellIndex(name));
// look at a cell's slide, then fire it
async function charge(name, M) {
  Season.fire(M, cellIndex(name));
  const pt = await cell(name);
  if (TOUCH) { await tap(pt.x, pt.y); await hold(1.3); await tap(pt.x, pt.y); } else { await reach(pt.x, pt.y); await hold(1.4); await tap(pt.x, pt.y); }
  await until((k) => window.__pk.game.S.shots.length === k && window.__pk.game.phase !== 'busy', M.shots.length);
  await hold(0.9);
}
const resultUp = () => until(() => window.__pk.game.phase === 'result' && document.getElementById('result').classList.contains('show') && window.__pk.runs.length === 0, null, 150);
// cut to a later dawn of the same season
async function cut(M, label) {
  for (let k = 1; k <= 8; k++) { await pk((o) => { document.getElementById('curtain').style.opacity = String(o); }, k / 8); await frame(); }
  await pk(([text, words]) => { document.getElementById('curtain').textContent = words; if (!window.__pk.load(text)) throw new Error('the season did not load'); }, [Season.serialize(M), label]);
  await hold(1.1);
  for (let k = 7; k >= 0; k--) { await pk((o) => { document.getElementById('curtain').style.opacity = String(o); }, k / 8); await frame(); }
  await pk(() => { document.getElementById('curtain').textContent = ''; });
}
const notes = [];
const mark = (what) => notes.push(`${(n / FPS).toFixed(1)} s: ${what}`);
const same = async (M) => (await pk(() => window.__pk.Season.serialize(window.__pk.game.S))) === Season.serialize(M);
let agrees = true;

// ---- the title ---------------------------------------------------------------------------------
mark('the title');
await hold(4.5);
let M = Season.newSeason(FIRST_SEASON);
await press('start');
await until(() => window.__pk.game.phase === 'dawn' && window.__pk.settled());

// ---- Dawn 1, as the coach asks: bottom first -----------------------------------------------------
mark('Dawn 1');
await hold(3.6);
for (const name of ['D4', 'D3', 'E4']) await charge(name, M);
Season.pressNoon(M);
await press('noon');
await resultUp();
await hold(5.5);
agrees = agrees && await same(M);

// ---- Dawn 3: the forecast, the noon slide that stops one cell above the lift, the night's storm ------
M = savedAt(3);
await cut(M, 'Dawn 3');
mark('Dawn 3');
await hold(3.4);
await press('tomorrow');
await hold(3);
await press('tomorrow');
await hold(0.8);
for (const name of ['B4', 'D4', 'E2']) await charge(name, M);
Season.pressNoon(M);
mark('noon: the near miss at the lift');
await press('noon');
await resultUp();
await hold(5.5);
agrees = agrees && await same(M);
Season.next(M);
mark('night: the west wind');
await press('next');
await until(() => window.__pk.game.phase === 'dawn');
await hold(3.5);
agrees = agrees && await same(M);

// ---- race day, and the dump that night ------------------------------------------------------------------
M = savedAt(10);
await cut(M, 'Dawn 10');
mark('Dawn 10: race day');
await hold(4);
for (const i of shotsFor(BOT, M)) {
  if (M.phase !== 'dawn') break;
  const name = 'ABCDE'[i % 5] + (Math.floor(i / 5) + 1);
  await charge(name, M);
}
Season.pressNoon(M);
await press('noon');
await resultUp();
await hold(6);
agrees = agrees && await same(M);
Season.next(M);
mark('night: the dump');
await press('next');
await until(() => window.__pk.game.phase === 'dawn');
await hold(3);

// ---- the thaw, and the season's end ------------------------------------------------------------------------
M = savedAt(12);
await cut(M, 'Dawn 12');
mark('Dawn 12: the thaw');
await hold(3.6);
await press('noonview');
await hold(3);
await press('noonview');
await hold(0.6);
for (const i of shotsFor(BOT, M)) {
  if (M.phase !== 'dawn') break;
  await charge('ABCDE'[i % 5] + (Math.floor(i / 5) + 1), M);
}
Season.pressNoon(M);
await press('noon');
await resultUp();
await hold(4.5);
Season.next(M);
mark("the season's end");
await press('next');
await until(() => window.__pk.game.phase === 'over' && window.__pk.game.worst !== undefined);
await hold(10);
agrees = agrees && await same(M);
const medal = await pk(() => document.getElementById('summedal').textContent);

// the sound is what the page played
const seconds = n / FPS;
const wav = await pk((s) => window.__pk.audio.renderWav(undefined, s), seconds);
const wavFile = join(outDir, `sound-${W}x${H}.wav`);
writeFileSync(wavFile, Buffer.from(wav, 'base64'));
await browser.close();
server.close();

const out = join(outDir, `powder-keg-season-${W}x${H}.mp4`);
const made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frameDir, 'f%06d.jpg'), '-i', wavFile,
  '-vf', `scale=${WIDTH}:-2:flags=lanczos`, '-c:v', 'libx264', '-preset', 'medium', '-crf', String(CRF), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
rmSync(frameDir, { recursive: true, force: true });
console.log(`${out}: ${seconds.toFixed(1)} s, ${n} frames, ${TOUCH ? 'by taps' : 'by mouse'}; ${medal}; season ${agrees ? 'matches the rules' : 'DIFFERS FROM THE RULES'}; console ${problems.length ? problems.join(' | ') : 'clean'}`);
console.log(notes.join('\n'));
if (made.status !== 0 || !agrees || problems.length) process.exit(1);
