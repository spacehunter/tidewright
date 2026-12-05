// What the polish tools share (polish-shots, polish-video, polish-timing): the arguments, a
// static server over a built folder, the browser, the season as a player reached a dawn, the
// search for the biggest noon near miss at the lift, and a page that is stepped frame by frame.
//
// Every tool takes --root <folder with index.html at its root> (dist/jam by default) and works on
// any built folder, phase 4's included: it uses only the page's test hooks (window.__pk) and
// asks first for the two that are new with the polish pass (__pk.look, __pk.panels).
//
// The browser is Google Chrome, headless, drawing on the real GPU (ANGLE on Metal on a Mac, on
// GL elsewhere; Playwright's Chromium where Chrome is not installed), as tools/perf.mjs does.
// A page that falls back to software drawing or does not draw at the top of the quality ladder
// stops the tool: such pictures are not the game as a player's GPU draws it.
// The page runs with ?capture=1: its clock stands still until the tool steps it, no sound plays
// (the browser is muted as well), and the page's own CSS animations are stepped with the clock,
// so the same moment gives the same picture every time.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLS, STEEP, MOUNTAIN, cellIndex, cellName } from '../src/rules.js';
import { FIRST_SEASON } from '../src/content.js';
import * as Season from '../src/season.js';
import { shotsFor } from '../test/helpers/players.js';

export { Season, cellIndex, cellName };
const require = createRequire(import.meta.url);
export const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
export const arg = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
export const flag = (name) => argv.includes(name);

export const BOT = 'planner2';
export const START_CELLS = STEEP * COLS;
export const TOWER = MOUNTAIN.feat.indexOf('W');
export const LODGE = MOUNTAIN.feat.indexOf('L');
export const BOARD = { COLS, START_CELLS, TOWER, LODGE };

// ---- the built folder, served ------------------------------------------------------------------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.txt': 'text/plain' };
export async function serve(rootArg) {
  const root = resolve(rootArg);
  if (!existsSync(join(root, 'index.html'))) throw new Error(`${root} has no index.html: build the game first (npm run build) or pass --root <built folder>`);
  const server = createServer(async (req, res) => {
    try {
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '') || 'index.html';
      const file = resolve(root, path);
      if (!file.startsWith(root)) throw new Error('outside');
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(await readFile(file));
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return { root, origin, address: `${origin}/index.html?capture=1`, close: () => new Promise((done) => server.close(done)) };
}

// ---- the browser -------------------------------------------------------------------------------
export async function launch() {
  const pw = require(process.env.HARNESS_PLAYWRIGHT || 'playwright');
  const args = ['--mute-audio', `--use-angle=${process.platform === 'darwin' ? 'metal' : 'gl'}`, '--enable-gpu', '--ignore-gpu-blocklist'];
  try {
    const browser = await pw.chromium.launch({ channel: 'chrome', headless: true, args });
    return { browser, engine: `Google Chrome ${browser.version()}` };
  } catch (err) {
    const browser = await pw.chromium.launch({ headless: true, args });
    return { browser, engine: `Chromium ${browser.version()} (Google Chrome was not found: ${String(err.message).split('\n')[0]})` };
  }
}

// ---- seasons -----------------------------------------------------------------------------------
const specFor = () => FIRST_SEASON;
// the first season as the bot reached a dawn; then `shots` (cell names) fired on that morning,
// `botShots` for the bot's own charges instead, and `noon` for Noon pressed after them
export function savedAt(dawn, { shots = [], botShots = false, noon = false, bot = BOT } = {}) {
  const S = Season.newSeason(FIRST_SEASON);
  while (S.dawn < dawn && S.phase !== 'over') {
    for (const i of shotsFor(bot, S)) if (S.phase === 'dawn') Season.fire(S, i);
    if (S.phase === 'dawn') Season.pressNoon(S);
    Season.next(S);
  }
  if (S.dawn !== dawn || S.phase !== 'dawn') throw new Error(`the ${bot} season does not reach Dawn ${dawn}`);
  for (const name of shots) if (!Season.fire(S, cellIndex(name))) throw new Error(`Dawn ${dawn}: ${name} cannot be fired`);
  if (botShots) for (const i of shotsFor(bot, S)) if (S.phase === 'dawn') Season.fire(S, i);
  if (noon && S.phase === 'dawn') Season.pressNoon(S);
  return S;
}
export const text = (S) => Season.serialize(S);
export const forecast = (S) => ({ storm: Season.stormAfter(S) || 'none', weather: Season.weatherAt(S), race: Season.raceAt(S) });

// what Noon does on a morning: null unless the slide dies one cell above a standing lift tower
function nearMiss(base, shots) {
  const S = Season.deserialize(base, specFor);
  for (const i of shots) { const fired = Season.fire(S, i); if (!fired || S.phase !== 'dawn') return null; }
  if (S.state.towerDown !== 0) return null;
  const log = Season.pressNoon(S).noonLog;
  if (!log || log.tower || log.lodge || S.state.towerDown || S.state.lodgeHit) return null;
  if (!log.stops.includes(TOWER - COLS)) return null;
  return { mass: log.mass, stops: log.stops.map(cellName), open: S.day.open.join(''), income: S.day.income };
}

// The biggest noon slide of the first season (as the bot plays it) that is a near miss at the
// lift: every dawn from 3 to 12 and every ordered set of 0 to 3 charges on it is tried by the
// rules; kept are the days whose noon slide takes neither the tower nor the lodge and stops in
// the cell above the tower; the one that moves the most snow wins (then the earlier dawn, then
// the fewer charges). --scenario <dawn>:<cells> (12:C4, 3:B4,D4,E2) names one instead.
export function findScenario(named = arg('--scenario', '')) {
  if (named) {
    const [d, cells = ''] = named.split(':');
    const shots = cells ? cells.split(',') : [];
    const hit = nearMiss(text(savedAt(Number(d))), shots.map(cellIndex));
    if (!hit) throw new Error(`--scenario ${named}: its noon slide is not a near miss at the lift`);
    return { dawn: Number(d), shots, ...hit, how: `named with --scenario ${named}` };
  }
  const t0 = Date.now();
  const found = [];
  let tried = 0;
  for (let dawn = 3; dawn <= Season.DAWNS; dawn++) {
    let base;
    try { base = text(savedAt(dawn)); } catch { continue; }
    const walk = (shots) => { tried++; const hit = nearMiss(base, shots); if (hit) found.push({ dawn, shots: shots.map(cellName), ...hit }); };
    walk([]);
    for (let a = 0; a < START_CELLS; a++) {
      walk([a]);
      for (let b = 0; b < START_CELLS; b++) {
        if (b === a) continue;
        walk([a, b]);
        for (let c = 0; c < START_CELLS; c++) if (c !== a && c !== b) walk([a, b, c]);
      }
    }
  }
  if (!found.length) throw new Error('no noon near miss at the lift in the first season');
  found.sort((x, y) => y.mass - x.mass || x.dawn - y.dawn || x.shots.length - y.shots.length);
  return { ...found[0], how: `searched: ${tried} mornings (dawns 3 to ${Season.DAWNS} of the first season as ${BOT} reaches them, every ordered set of 0 to 3 charges), ${found.length} near misses at the lift, the one moving the most snow kept; ${Date.now() - t0} ms` };
}
export const scenarioLine = (sc) => `near miss: Dawn ${sc.dawn}, ${sc.shots.length ? `charge${sc.shots.length > 1 ? 's' : ''} ${sc.shots.join(', ')}` : 'no charge'}, then Noon: ${sc.mass} cells slide, stopping at ${sc.stops.join(', ')} (the lift tower is ${cellName(TOWER)}, the lodge ${cellName(LODGE)}); runs open ${sc.open || 'none'}, income ${sc.income}`;
export const scenarioSave = (sc) => savedAt(sc.dawn, { shots: sc.shots });
// a charge whose own slide takes the lift tower (the page stages it from the valley, as it does the
// noon slide): on the scenario's morning if one does, else on the first morning of the bot's season where one does
export function towerCharge(sc) {
  const dawns = [sc.dawn];
  for (let d = 1; d <= Season.DAWNS; d++) if (d !== sc.dawn) dawns.push(d);
  for (const dawn of dawns) {
    let base;
    try { base = text(savedAt(dawn)); } catch { continue; }
    for (let i = 0; i < START_CELLS; i++) {
      const S = Season.deserialize(base, specFor);
      if (S.state.towerDown !== 0) break;
      const fired = Season.fire(S, i);
      if (fired && fired.log && fired.log.tower) return { dawn, cell: cellName(i) };
    }
  }
  return null;
}

// ---- a page, stepped ---------------------------------------------------------------------------
// One frame of the game's clock and of the page's own CSS animations and transitions.
// (Runs in the page.)
const STEPPER = `window.__polishStep = (dt) => {
  window.__pk.step(dt);
  if (dt <= 0 || window.__pk.stepsPage) return; // (a game that steps the page's animations with its own clock has done it)
  for (const a of document.getAnimations()) {
    if (a.playState === 'running') a.pause();
    if (a.playState === 'paused') {
      const end = a.effect ? a.effect.getComputedTiming().endTime : Infinity;
      a.currentTime = Math.min(end, (Number(a.currentTime) || 0) + dt * 1000);
      if (a.currentTime >= end) a.finish();
    }
  }
};
// between two frames the page gets a turn, as it does between two frames of a played game:
// what waits on a tween or a timer of the game's clock (its promises) runs before the next frame
window.__polishTurn = () => new Promise((done) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); done(); }; c.port2.postMessage(0); });`;

// Opens the built game in a window of w x h. `save` is a season put in the page's storage before
// it loads, so the title offers Continue. Console errors and warnings, page errors and any request
// that leaves the folder go to `problems`. Stops if the page does not draw on the GPU at full quality.
export async function open(browser, site, w, h, { save = null, problems = [], label = `${w}x${h}` } = {}) {
  const touch = w < 700;
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch });
  if (save) await context.addInitScript((t) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('powder-keg-season', t); } }, typeof save === 'string' ? save : text(save));
  const page = await context.newPage();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${label} [${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`${label} [pageerror] ${e.message}`));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(site.origin) && !u.startsWith('data:') && !u.startsWith('blob:')) problems.push(`${label} [request outside the folder] ${u}`); });
  page.on('requestfailed', (r) => problems.push(`${label} [request failed] ${r.url()}`));
  await page.goto(site.address);
  await page.waitForFunction(() => window.__pk && window.__pk.capture, null, { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(STEPPER);
  const p = { page, context, touch, w, h, label };
  p.pk = (fn, a) => page.evaluate(fn, a);
  p.info = await p.pk(() => ({ gl: window.__pk.fpsLog.gl, quality: window.__pk.quality ? window.__pk.quality() : null, look: typeof window.__pk.look === 'function', panels: typeof window.__pk.panels === 'function', canvas: `${document.getElementById('view').width}x${document.getElementById('view').height}`, dpr: window.devicePixelRatio, ua: navigator.userAgent }));
  const q = p.info.quality;
  if (!q || q.software || q.level > 0 || /swiftshader|llvmpipe|software/i.test(p.info.gl)) {
    await context.close();
    throw new Error(`${label}: the page is not drawing on the GPU at full quality (GL "${p.info.gl}", quality ${q ? `level ${q.level} of ${q.of}, software ${q.software}` : 'unknown'}): these would not be the real pictures`);
  }
  p.step = (seconds, fps = 30) => p.pk(async ([s, f]) => { for (let k = 0; k < Math.round(s * f); k++) { window.__polishStep(1 / f); await window.__polishTurn(); } }, [seconds, fps]);
  p.redraw = () => p.pk(() => window.__pk.step(0));
  p.press = async (id) => { const el = page.locator(`#${id}`); if (!(await el.isVisible())) throw new Error(`${label}: #${id} is not on the screen`); if (touch) await el.tap(); else await el.click(); };
  p.noteOpen = () => p.pk(() => Boolean(window.__pk.story && window.__pk.story.open && window.__pk.story.open()));
  // step until `test` holds (in the page); story notes are closed as they come unless `notes` is 'keep'
  p.until = async (test, a, { most = 120, fps = 30, slice = 0.1, notes = 'skip', what = '' } = {}) => {
    for (let t = 0; t < most; t += slice) {
      if (await p.pk(test, a)) return;
      if (notes === 'skip' && await p.noteOpen()) await p.pk(() => window.__pk.story.skip());
      await p.step(slice, fps);
    }
    throw new Error(`${label}: still waiting after ${most} s of game time${what ? ` for ${what}` : ''}: ${test}`);
  };
  // from the first screen to the mountain: Start or Continue, past any story note
  p.enter = async (id = save ? 'continue' : 'start') => {
    await p.step(1.2);
    await p.press(id);
    await p.step(2.2);
    for (let k = 0; k < 60; k++) {
      const open = await p.noteOpen();
      if (!open && ['dawn', 'result', 'over'].includes(await p.pk(() => window.__pk.game.phase))) break;
      if (open) await p.pk(() => window.__pk.story.skip());
      await p.step(0.25);
    }
    await p.step(1.5);
  };
  p.cellPoint = (name) => p.pk((c) => window.__pk.cellPoint(c), typeof name === 'number' ? name : cellIndex(name));
  p.fire = async (name) => {
    const pt = await p.cellPoint(name);
    if (touch) { await page.touchscreen.tap(pt.x, pt.y); await p.step(0.3); await page.touchscreen.tap(pt.x, pt.y); } else { await page.mouse.move(pt.x, pt.y); await p.step(0.3); await page.mouse.click(pt.x, pt.y); }
  };
  // what the game says about the moment a picture was taken at
  p.state = () => p.pk(() => {
    const pk = window.__pk;
    const g = pk.game;
    const S = g.S;
    const r4 = (x) => (typeof x === 'number' ? Math.round(x * 1e4) / 1e4 : x);
    const run = pk.runs[0];
    return {
      phase: g.phase, dawn: S ? S.dawn : null, tod: r4(g.tod), clock: r4(pk.now()), charges: S && S.shots ? S.shots.length : null,
      bank: S ? S.bank : null, runs: pk.runs.length, slideTime: run ? r4(run.time) : null, white: r4(pk.white()), watching: pk.watching(),
      storm: pk.storm && pk.storm.level ? r4(pk.storm.level()) : null, liftDown: Boolean(pk.world.lift && pk.world.lift.down), paused: pk.paused(), quality: pk.quality().level,
    };
  });
  p.close = () => context.close();
  return p;
}

// When the slide's front is on the apron and the powder is at its largest, a moment before the
// picture starts to whiten: main.js's stageSlide begins the white at tHit + 0.22 (a hit) or at
// top[last] + stopDur[last] * 0.42 (a near miss), in the slide's own time. (Runs in the page.)
export const slideMoments = (B) => {
  const pk = window.__pk;
  const run = pk.runs[0];
  const plan = run.plan;
  const col = (i) => i % B.COLS;
  const reaches = (c) => plan.top[B.START_CELLS + c] !== Infinity;
  const target = plan.log.lodge ? 'lodge' : (plan.log.tower || (reaches(col(B.TOWER)) && !B.towerWasDown)) ? 'tower' : reaches(col(B.LODGE)) ? 'lodge' : null;
  if (!target) return { target: null, tWhite: null, last: null, entry: null };
  const entry = B.START_CELLS + col(target === 'tower' ? B.TOWER : B.LODGE);
  const tongue = plan.tongues.find((t) => t.cells.includes(entry)) || plan.tongues[0];
  const hit = target === 'tower' ? plan.log.tower : plan.log.lodge;
  const last = tongue.last;
  const tWhite = hit ? plan.events.find((e) => e.type === target).t + 0.22 : plan.top[last] + plan.stopDur[last] * 0.42;
  return { target, hit: Boolean(hit), entry, last, tApron: plan.top[entry], tWhite, end: plan.end };
};

export const pad2 = (n) => String(n).padStart(2, '0');
// a folder as it is written into a report: from the repository where it is inside it, else its last three names
export const shown = (dir) => { const rel = relative(here, dir); return rel && !rel.startsWith('..') ? rel : `.../${dir.split(sep).slice(-3).join('/')}`; };
export const sizeOf = (s) => s.split('x').map(Number);
