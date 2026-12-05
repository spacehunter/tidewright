// Records the end of the first season as a video with sound: race day (Dawn 10, with the
// dump on the forecast), the morning after the dump (Dawn 11, the thaw forecast), the thaw
// (Dawn 12) and the season summary with its medal, played by taps at 390x844.
//   node tools/record-season.mjs [--out dist/record] [--from 10] [--bot planner2|greedy|idle|best] [--width 586] [--crf 27]
// The page runs with ?capture=1: its clock stands still until this script steps it, one
// frame at a time, so every frame is drawn and saved however slow the machine is. The sound
// is rendered afterwards from the log of what the page played (audio.js, renderWav) and
// joined to the frames with ffmpeg. Needs Playwright and ffmpeg.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STEEP, COLS, cellName } from '../src/rules.js';
import { FIRST_SEASON } from '../src/content.js';
import * as Season from '../src/season.js';
import { shotsFor } from '../test/helpers/players.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.HARNESS_PLAYWRIGHT || 'playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const outDir = resolve(arg('--out', join(root, 'dist/record')));
const FROM = Number(arg('--from', 10));
const BOT = arg('--bot', 'planner2');
const WIDTH = Number(arg('--width', 586)); // of the video; the page is drawn at 780 and scaled down
const CRF = Number(arg('--crf', 27));
const FPS = 30;
const W = 390;
const H = 844;
const frameDir = join(outDir, 'frames');
rmSync(frameDir, { recursive: true, force: true });
mkdirSync(frameDir, { recursive: true });

const FIXTURE = JSON.parse(readFileSync(join(root, 'test/fixtures/winters.json'), 'utf8'));
const shotsOf = (S) => (BOT === 'best' ? FIXTURE.first.line[S.dawn - 1] : shotsFor(BOT, S));

// the season as the player reached Dawn FROM
const M = Season.newSeason(FIRST_SEASON);
while (M.dawn < FROM && M.phase !== 'over') {
  for (const i of shotsOf(M)) if (M.phase === 'dawn') Season.fire(M, i);
  if (M.phase === 'dawn') Season.pressNoon(M);
  Season.next(M);
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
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
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
await context.addInitScript((text) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('powder-keg-season', text); } }, Season.serialize(M));
const page = await context.newPage();
const problems = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/avalanche/index.html?capture=1`);
await page.waitForFunction(() => window.__pk && window.__pk.capture);
// a ring where each tap lands, so the video shows the finger
await page.evaluate(() => {
  const dot = document.createElement('div');
  dot.id = 'tapdot';
  dot.style.cssText = 'position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #fff;background:rgba(255,255,255,0.35);box-shadow:0 0 0 2px rgba(0,0,30,0.5);pointer-events:none;opacity:0;z-index:99';
  document.body.appendChild(dot);
});

let n = 0;
const pk = (fn, a) => page.evaluate(fn, a);
async function frame() {
  await pk((dt) => { window.__pk.step(dt); const d = document.getElementById('tapdot'); if (d.style.opacity > 0) d.style.opacity = String(Math.max(0, d.style.opacity - 0.09)); }, 1 / FPS);
  await page.screenshot({ path: join(frameDir, `f${String(n++).padStart(6, '0')}.jpg`), type: 'jpeg', quality: 92 });
}
const hold = async (seconds) => { for (let k = 0; k < Math.round(seconds * FPS); k++) await frame(); };
const until = async (test, a, most = 90) => { for (let k = 0; k < most * FPS; k++) { if (await pk(test, a)) return; await frame(); } throw new Error(`still waiting after ${most} s: ${test}`); };
async function tap(x, y) {
  await pk(([px, py]) => { const d = document.getElementById('tapdot'); d.style.left = `${px}px`; d.style.top = `${py}px`; d.style.opacity = '1'; }, [x, y]);
  await frame();
  await page.touchscreen.tap(x, y);
  await hold(0.2);
}
async function press(id) {
  const box = await page.locator(`#${id}`).boundingBox();
  await tap(box.x + box.width / 2, box.y + box.height / 2);
}
const phase = (want) => until((w) => w.includes(window.__pk.game.phase), [].concat(want));

await hold(1.5);
await press('continue');
await phase('dawn');
const notes = [];
while (M.phase !== 'over') {
  const dawn = M.dawn;
  notes.push(`${(n / FPS).toFixed(1)} s: Dawn ${dawn}`);
  await hold(3.2); // time to read what the dawn asks
  if (Season.weatherAt(M) === 'thaw') { await press('noonview'); await hold(3.2); await press('noonview'); await hold(0.6); }
  if (Season.carriesOver(M)) { await press('tomorrow'); await hold(3.2); await press('tomorrow'); await hold(0.6); }
  for (const i of shotsOf(M)) {
    if (M.phase !== 'dawn') break;
    Season.fire(M, i);
    const pt = await pk((c) => window.__pk.cellPoint(c), i);
    await tap(pt.x, pt.y); // the preview
    await hold(1.4);
    await tap(pt.x, pt.y); // fire
    await until((k) => window.__pk.game.S.shots.length === k && window.__pk.game.phase !== 'busy', M.shots.length);
    await hold(0.8);
    if (i >= STEEP * COLS) throw new Error(`not a start cell: ${cellName(i)}`);
  }
  if (M.phase === 'dawn') { Season.pressNoon(M); await press('noon'); }
  await until(() => window.__pk.game.phase === 'result' && document.getElementById('result').classList.contains('show') && window.__pk.runs.length === 0, null, 120);
  await hold(4);
  const step = Season.next(M);
  await press('next');
  if (step.over) break;
  await phase('dawn');
}
await phase('over');
await until(() => window.__pk.game.worst !== undefined);
notes.push(`${(n / FPS).toFixed(1)} s: the season's end`);
await hold(7);

// the page's season is the rules' season, and the sound is what the page played
const same = (await pk(() => window.__pk.Season.serialize(window.__pk.game.S))) === Season.serialize(M);
const seconds = n / FPS;
const wav = await pk((s) => window.__pk.audio.renderWav(undefined, s), seconds);
writeFileSync(join(outDir, 'sound.wav'), Buffer.from(wav, 'base64'));
await browser.close();
server.close();

const out = join(outDir, `powder-keg-dawn${FROM}-to-summary-390x844.mp4`);
const made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frameDir, 'f%06d.jpg'), '-i', join(outDir, 'sound.wav'),
  '-vf', `scale=${WIDTH}:-2:flags=lanczos`, '-c:v', 'libx264', '-preset', 'medium', '-crf', String(CRF), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
rmSync(frameDir, { recursive: true, force: true });
console.log(`${out}: ${seconds.toFixed(1)} s, ${n} frames; season ${same ? 'matches the rules' : 'DIFFERS FROM THE RULES'}; console ${problems.length ? problems.join(' | ') : 'clean'}`);
console.log(notes.join('\n'));
if (made.status !== 0 || !same || problems.length) process.exit(1);
