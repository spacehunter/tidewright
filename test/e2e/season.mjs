// Plays whole seasons of Powder Keg through the real page in headless Chromium: the first
// season and two winters picked by their seed, each by taps at 390x844 and by mouse and by
// keyboard at 1280x720, from the first screen to the season summary. Along the way: a
// teaching dawn played again, a reload in mid-season, mute, a seed typed in, race day, the
// dump and the thaw as they are shown, the solver's best line (gold, a perfect season), a
// lost lodge (no medal), the replay of the dawn furthest from the best, Play again and
// Another winter. After every charge, Noon and night the page is compared with the season
// module run alongside it: the whole saved season, every slide's size in every cell, and
// what is drawn (slabs, debris, trees, lift, lodge, closed runs, race gates, thaw cracks).
// It also checks the layout at 360x640, 430x932, 1920x1080 and 3440x1440, a live resize in
// mid-slide, that the console stays clean, and it measures the frame rate through the
// biggest noon slide and the time to the first frame.
//   node test/e2e/season.mjs [--out <dir>] [--build <folder>] [--file <standalone.html>] [--url <address>] [--software]
//                            [--browser chromium|chrome|webkit]
//                            [--only first,winters,grades,menus,layout,resize,fps,one] [--sizes <names for fps>] [--speed <n>]
// (`one` is the first of the seasons: the planner by taps, with every side trip)
// `--build dist/jam` plays the built folder (tools/build.mjs) served as static files, which is
// what is uploaded; without it the source tree is served. `--browser chrome` is Google
// Chrome and `--browser webkit` Playwright's WebKit, the engine Safari uses; both headless.
// Needs Playwright: set HARNESS_PLAYWRIGHT to its folder, or install `playwright`.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COLS, STEEP, N, MOUNTAIN, RUN_KEYS, cellIndex, cellName, previewNoon } from '../../src/rules.js';
import { FIRST_SEASON } from '../../src/content.js';
import * as Season from '../../src/season.js';
import { grade, furthestDawn, dayBest } from '../../src/score.js';
import { winter, WINTER_COUNT, seedOfTheDay } from '../../src/winters.js';
import { dawnNote, eveningLines, ending, speaker } from '../../src/story.js';
import { TITLE, CAST } from '../../src/names.js';
import { shotsFor } from '../helpers/players.js';
import { QUIET } from '../helpers/quiet.js';

const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.HARNESS_PLAYWRIGHT || 'playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const outDir = resolve(arg('--out') || join(root, 'dist/e2e-season'));
mkdirSync(outDir, { recursive: true });
const software = args.includes('--software');
const browserName = arg('--browser') || 'chromium';
const built = arg('--build') ? resolve(arg('--build')) : null;
const serveRoot = built || root;
const only = arg('--only');
const SPEED = Number(arg('--speed') || 8);
const START = STEEP * COLS;
const TOWER = MOUNTAIN.feat.indexOf('W');
const LODGE = MOUNTAIN.feat.indexOf('L');
const FOREST = MOUNTAIN.feat.map((f, i) => (f === 'T' ? i : -1)).filter((i) => i >= 0);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.txt': 'text/plain' };
// the solver's best line of each season (tools/verify-winters.js): line[dawn - 1] is that dawn's shots
const FIXTURE = JSON.parse(readFileSync(join(root, 'test/fixtures/winters.json'), 'utf8'));
const bestLine = (spec) => (spec.id === 0 ? FIXTURE.first.line : FIXTURE.winters.find((w) => w.seed === spec.id).line);
const specFor = (id) => (id === 0 ? FIRST_SEASON : winter(id));
// this dawn's shots for a named player: a bot, or 'best' for the solver's line
const shotsOf = (bot, S) => (bot === 'best' ? bestLine(S.spec)[S.dawn - 1] : shotsFor(bot, S));
const money = (k) => `$${k}k`;
const SEEDS = [2, 13]; // the two winters played through the page
const SIZES = {
  'phone-390x844': { width: 390, height: 844, touch: true },
  'small-phone-360x640': { width: 360, height: 640, touch: true },
  'large-phone-430x932': { width: 430, height: 932, touch: true },
  'desktop-1280x720': { width: 1280, height: 720, touch: false },
  'desktop-1920x1080': { width: 1920, height: 1080, touch: false },
  // the other window sizes the jam's review loads the game at (with 1920x1080 and 3440x1440)
  'laptop-1366x768': { width: 1366, height: 768, touch: false },
  'desktop-2560x1440': { width: 2560, height: 1440, touch: false },
  'small-window-1024x640': { width: 1024, height: 640, touch: false },
  'ultrawide-3440x1440': { width: 3440, height: 1440, touch: false },
};

function serve() {
  const server = createServer(async (req, res) => {
    try {
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
      const file = resolve(serveRoot, path || 'index.html');
      if (!file.startsWith(serveRoot)) throw new Error('outside');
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

const fpsOf = (frames) => {
  const f = frames.filter((ms) => ms > 0).sort((a, b) => a - b);
  if (!f.length) return null;
  const sum = f.reduce((a, b) => a + b, 0);
  const worst = f.slice(Math.floor(f.length * 0.99));
  return {
    frames: f.length,
    seconds: +(sum / 1000).toFixed(1),
    avgFps: +((f.length * 1000) / sum).toFixed(1),
    low1Fps: +(1000 / (worst.reduce((a, b) => a + b, 0) / worst.length)).toFixed(1),
    worstMs: +f[f.length - 1].toFixed(1),
    over33ms: f.filter((ms) => ms > 33.4).length,
  };
};

// a season saved at the start of a dawn (or after its Noon), as a named bot would have reached it
function savedAt(dawn, bot, { noon = false, shots = [], spec = FIRST_SEASON } = {}) {
  const S = Season.newSeason(spec);
  while (S.dawn < dawn && S.phase !== 'over') {
    for (const i of shotsOf(bot, S)) if (S.phase === 'dawn') Season.fire(S, i);
    if (S.phase === 'dawn') Season.pressNoon(S);
    Season.next(S);
  }
  for (const name of shots) Season.fire(S, cellIndex(name));
  if (noon) { for (const i of shotsOf(bot, S)) if (S.phase === 'dawn') Season.fire(S, i); if (S.phase === 'dawn') Season.pressNoon(S); }
  return S;
}

// ---- one page, and everything a test does to it -----------------------------------------------------
async function openPage(browser, address, sizeName, { speed = 1, save = null } = {}) {
  const size = SIZES[sizeName];
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: size.touch ? 3 : 1, // a phone's 3x screen; the page caps what it draws at 2x
    hasTouch: size.touch,
    isMobile: size.touch,
  });
  if (browserName === 'webkit') await context.addInitScript(QUIET); // it has no --mute-audio
  if (save) await context.addInitScript((text) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('powder-keg-season', text); } }, Season.serialize(save));
  const page = await context.newPage();
  const problems = [];
  const requests = [];
  // On software GL, Chromium itself reads every WebGL canvas back to show it and logs
  // "GPU stall due to ReadPixels" for any page. That one message is not the page's.
  const notOurs = (text) => software && /GL Driver Message .*GPU stall due to ReadPixels/.test(text);
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !notOurs(m.text())) problems.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  page.on('request', (r) => requests.push(r.url()));
  const url = `${address}${speed !== 1 ? `?speed=${speed}` : ''}`;
  const pk = (fn, a) => page.evaluate(fn, a);
  const t0 = Date.now();
  await page.goto(url);
  await page.waitForFunction(() => window.__pk && window.__pk.fpsLog.firstFrameMs > 0, null, { timeout: 30000 });
  const loadMs = Date.now() - t0;
  const firstFrameMs = Math.round(await pk(() => window.__pk.fpsLog.firstFrameMs));
  await page.waitForTimeout(450); // the first card fades in

  const p = { page, context, problems, requests, size, sizeName, loadMs, firstFrameMs, pk, input: size.touch ? 'touch' : 'mouse' };
  p.shot = (name) => page.screenshot({ path: join(outDir, `${sizeName}-${name}.png`) });
  p.phase = () => pk(() => window.__pk.game.phase);
  // (when the wait runs out, say where the game stood: which phase, what was running, whether frames still came)
  p.waitPhase = async (want, ms = 120000) => {
    try {
      await page.waitForFunction((w) => w.includes(window.__pk.game.phase), [].concat(want), { timeout: ms });
    } catch (err) {
      const frames = () => pk(() => new Promise((done) => { let n = 0; const t0 = performance.now(); const tick = () => { n += 1; if (performance.now() - t0 < 500) requestAnimationFrame(tick); else done(n); }; requestAnimationFrame(tick); setTimeout(() => done(n), 1500); }));
      const at = await pk(() => ({ phase: window.__pk.game.phase, dawn: window.__pk.game.S.dawn, runs: window.__pk.runs.length, card: window.__pk.game.card || null, paused: Boolean(window.__pk.game.paused), clock: +window.__pk.now().toFixed(2), hidden: document.hidden, focus: document.hasFocus(), watching: window.__pk.watching(), quality: window.__pk.quality().level })).catch((e) => String(e));
      err.stack = err.message = `waiting for ${[].concat(want).join(' or ')}: the game stood at ${JSON.stringify(at)}, ${await frames().catch(() => '?')} frames in the next half second; problems ${JSON.stringify(problems.slice(-5))}\n${err.message}`;
      await page.screenshot({ path: join(outDir, `${sizeName}-stuck.png`) }).catch(() => {});
      throw err;
    }
  };
  p.text = (id) => pk((x) => document.getElementById(x).textContent, id);
  p.tapAt = (x, y) => (size.touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  p.cellPoint = (i) => pk((c) => window.__pk.cellPoint(c), i);
  p.press = async (id) => {
    const el = page.locator(`#${id}`);
    await el.waitFor({ state: 'visible', timeout: 15000 });
    if (size.touch) await el.tap(); else await el.click();
  };
  p.reload = async () => {
    await page.reload();
    await page.waitForFunction(() => window.__pk && window.__pk.fpsLog.firstFrameMs > 0, null, { timeout: 30000 });
    await page.waitForTimeout(450);
  };
  // the season summary's small ceremony has played out (nothing in the card is still moving)
  p.ceremony = () => page.waitForFunction(() => document.getElementById('summary').getAnimations({ subtree: true }).every((a) => a.playState === 'finished'), null, { timeout: 20000 });
  p.close = async () => {
    await pk(() => window.__pk.audio.stop()); // leave nothing sounding
    await context.close();
  };

  // everything the page shows must be inside the window, and nothing may scroll, zoom or get selected
  p.layout = async (label) => {
    const info = await pk(() => {
      // shown: laid out, and neither it nor anything round it is hidden or faded out
      const seen = (el) => { for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const st = getComputedStyle(e); if (e.hidden || st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.5) return false; } return true; };
      const box = (id) => { const el = document.getElementById(id); const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, shown: r.width > 0 && seen(el) }; };
      const ids = ['top', 'titlerow', 'daytag', 'goal', 'status', 'mute', 'menu', 'restart', 'bar', 'forecast', 'noonview', 'tomorrow', 'charges', 'retrydawn', 'noon', 'keys', 'result', 'retry', 'next', 'intro', 'lockup', 'introtitle', 'start', 'continue', 'seedrow', 'seed', 'playseed', 'openhelp', 'opensettings', 'opencredits', 'summary', 'medal', 'summedal', 'sumpage', 'again', 'another', 'sumcredits', 'replay', 'confirm', 'confirm-yes', 'confirm-no', 'pause', 'vol-sound', 'vol-music', 'set-mute', 'set-story', 'pseed', 'pplayseed', 'resume', 'quit', 'pausehelp', 'pausecredits', 'help', 'closehelp', 'credits', 'closecredits', 'banner', 'note', 'view'];
      const boxes = {};
      for (const id of ids) boxes[id] = box(id);
      const cells = [];
      for (let i = 0; i < 35; i++) cells.push(window.__pk.cellPoint(i));
      return {
        w: window.innerWidth, h: window.innerHeight, boxes, cells,
        scroll: [window.scrollX, window.scrollY, document.documentElement.scrollWidth, document.documentElement.scrollHeight],
        scale: window.visualViewport ? window.visualViewport.scale : 1,
        selection: String(window.getSelection()),
        phase: window.__pk.game.phase, wide: window.__pk.wide(),
        clipped: ['intro', 'summary', 'confirm', 'result', 'pause', 'help', 'credits'].filter((id) => { const el = document.getElementById(id); return el.classList.contains('show') && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1); }),
      };
    });
    const where = `${sizeName} ${label}`;
    for (const [id, b] of Object.entries(info.boxes)) {
      if (!b.shown || id === 'view') continue;
      assert.ok(b.l >= -0.5 && b.t >= -0.5 && b.r <= info.w + 0.5 && b.b <= info.h + 0.5, `${where}: #${id} is inside the window (${Math.round(b.l)}, ${Math.round(b.t)}, ${Math.round(b.r)}, ${Math.round(b.b)})`);
    }
    assert.deepEqual(info.clipped, [], `${where}: no card is cut off`);
    assert.deepEqual(info.scroll, [0, 0, info.w, info.h], `${where}: the page does not scroll`);
    assert.equal(info.scale, 1, `${where}: no zoom`);
    assert.equal(info.selection, '', `${where}: nothing selected`);
    assert.ok(Math.abs(info.boxes.view.w - info.w) < 1 && Math.abs(info.boxes.view.h - info.h) < 1, `${where}: the canvas fills the window`);
    // the day's tag sits clear of the buttons in the corner
    if (info.boxes.daytag.shown) for (const id of ['mute', 'menu']) { const a = info.boxes.daytag; const b = info.boxes[id]; if (b.shown) assert.ok(a.r <= b.l + 0.5 || a.l >= b.r - 0.5 || a.b <= b.t + 0.5 || a.t >= b.b - 0.5, `${where}: the day's tag is clear of #${id}`); }
    for (const id of ['mute', 'menu', 'restart', 'noon', 'noonview', 'tomorrow', 'retrydawn', 'retry', 'next', 'start', 'continue', 'seed', 'playseed', 'openhelp', 'opensettings', 'opencredits', 'again', 'another', 'sumcredits', 'replay', 'confirm-yes', 'confirm-no', 'vol-sound', 'vol-music', 'set-mute', 'set-story', 'pseed', 'pplayseed', 'resume', 'quit', 'pausehelp', 'pausecredits', 'closehelp', 'closecredits']) {
      const b = info.boxes[id];
      if (b.shown) assert.ok(b.w >= 44 && b.h >= 44, `${where}: #${id} is finger sized (${Math.round(b.w)} x ${Math.round(b.h)})`);
    }
    if (info.phase === 'dawn') {
      // the whole board is on screen; every start cell is clear of the text and the controls and takes a tap
      const B = info.boxes;
      for (let i = 0; i < 35; i++) assert.ok(info.cells[i].x > 4 && info.cells[i].x < info.w - 4 && info.cells[i].y > 4 && info.cells[i].y < info.h - 4, `${where}: cell ${cellName(i)} is on screen`);
      for (let i = 0; i < START; i++) {
        const c = info.cells[i];
        const inside = (b) => b.shown && c.x > b.l && c.x < b.r && c.y > b.t && c.y < b.b;
        if (info.wide) assert.ok(c.x > B.top.r * 0.92, `${where}: cell ${cellName(i)} is clear of the console`);
        else {
          const controls = Math.min(...['forecast', 'noonview', 'tomorrow', 'charges', 'noon'].filter((id) => B[id].shown).map((id) => B[id].t));
          assert.ok(!inside(B.goal) && !inside(B.status) && !inside(B.titlerow) && c.y < controls - 4, `${where}: cell ${cellName(i)} is clear of the text and the controls`);
        }
        assert.ok(!inside(B.mute) && !inside(B.menu) && !inside(B.noonview) && !inside(B.tomorrow), `${where}: cell ${cellName(i)} is clear of the buttons`);
        assert.ok(!inside(B.note), `${where}: cell ${cellName(i)} is clear of the notebook's page`);
      }
      const hits = await pk((pts) => pts.map((q) => window.__pk.cellAt(q.x, q.y)), info.cells.slice(0, START));
      hits.forEach((hit, i) => assert.equal(hit, i, `${where}: a tap on ${cellName(i)} lands on it`));
      info.cellW = +(info.cells[1].x - info.cells[0].x).toFixed(1);
      info.cellH = +(info.cells[5].y - info.cells[0].y).toFixed(1);
      assert.ok(info.cellW >= 44 && info.cellH >= 44, `${where}: cells are at least 44 px (${info.cellW} x ${info.cellH})`);
    }
    return info;
  };
  return p;
}

// ---- a bot playing a season on a page, with the season module run alongside -----------------------------
// `kept`: while M is a dawn played again for practice, the finished season that stays saved
function player(p, M, log, kept = null) {
  const { page, pk } = p;
  const ok = (label) => log.push(label);
  const where = () => `${p.sizeName} ${p.input} Dawn ${M.dawn}`;

  // the page's whole season equals the one run alongside it, and it is what is saved
  const same = async (label) => {
    // (a page that may not store anything, such as a sandboxed frame, keeps its season in memory only)
    const got = await pk(() => {
      const season = window.__pk.Season.serialize(window.__pk.game.S);
      if (!window.__pk.canSave()) return { season, saved: season, keys: ['powder-keg-season'] };
      return { season, saved: localStorage.getItem(window.__pk.saveKey), keys: Object.keys(localStorage).filter((k) => k !== window.__pk.settingsKey) };
    });
    assert.equal(got.season, Season.serialize(M), `${where()} ${label}: the page's season is the rules' season`);
    if (kept) { if (await pk(() => window.__pk.canSave())) assert.equal(got.saved, Season.serialize(kept), `${where()} ${label}: a practice dawn is not saved; the finished season is`); } else assert.equal(got.saved, got.season, `${where()} ${label}: saved as it stands`);
    assert.deepEqual(got.keys, ['powder-keg-season'], `${where()} ${label}: nothing else is stored but the sound settings`);
  };

  // what is drawn is what the rules hold. `slides`: today's slides so far, from the rules.
  const drawn = async (label, slides) => {
    const got = await pk(() => {
      const { world, fx, mass, game, runs } = window.__pk;
      const resting = new Array(35).fill(0);
      let inCell = true;
      for (const b of fx.restingBlocks) { if (b.cell < 0) continue; resting[b.cell] += 1; if (Math.floor(b.v) !== Math.floor(b.cell / 5) || Math.floor(b.u) !== b.cell % 5) inCell = false; }
      return {
        slabs: world.slabs.map((s) => s.mesh.visible), cracks: world.slabs.map((s) => s.crack.visible),
        liftDown: world.lift.down, lodgeWrecked: world.lodge.wrecked, treesDown: [22, 27].map((c) => world.treesDown(c)),
        crosses: Object.fromEntries(['g', 'b', 'k'].map((k) => [k, world.runs[k].cross.visible])),
        resting, inCell, lying: mass.lying(), moving: runs.length, skiing: world.resort.skiing(), riding: world.resort.riding(),
        slides: game.slides.map((s) => ({ kind: s.kind, starts: s.starts, flow: s.log.flow, stops: s.log.stops, released: s.log.released, tower: s.log.tower, lodge: s.log.lodge, buried: s.log.buried, forestLost: s.log.forestLost })),
      };
    });
    const s = M.state;
    const w = `${where()} ${label}`;
    assert.equal(got.moving, 0, `${w}: nothing still moving`);
    got.slabs.forEach((visible, i) => assert.equal(visible, s.snow[i] > 0, `${w}: slab on ${cellName(i)}`));
    const thaw = Season.weatherAt(M) === 'thaw';
    got.cracks.forEach((visible, i) => assert.equal(visible, s.snow[i] === 2 || (thaw && s.snow[i] === 1), `${w}: crack on ${cellName(i)}`));
    assert.equal(got.liftDown, s.towerDown > 0, `${w}: the lift on screen`);
    assert.equal(got.lodgeWrecked, s.lodgeHit, `${w}: the lodge on screen`);
    FOREST.forEach((cell, k) => assert.equal(got.treesDown[k], !s.forest[cell], `${w}: the trees of ${cellName(cell)}`));
    // nobody is out before the resort opens, and never on a run that did not open
    const out = M.phase === 'dawn' || s.lodgeHit || s.towerDown > 0 ? [] : M.day.open;
    for (const k of RUN_KEYS) if (!out.includes(k)) assert.equal(got.skiing[k], 0, `${w}: nobody on the ${k} run`);
    if (!out.length) assert.equal(got.riding, 0, `${w}: nobody on the lift`);
    const closed = M.phase === 'dawn' ? M.buried : M.state.lodgeHit ? [] : M.day.closed;
    if (!s.lodgeHit) for (const k of RUN_KEYS) assert.equal(got.crosses[k], closed.includes(k), `${w}: the ${k} run's closed sign`);
    {
      // every slide shown is the rules' slide, cell for cell
      assert.equal(got.slides.length, slides.length, `${w}: slides shown`);
      const entered = new Array(N).fill(false);
      slides.forEach((want, k) => {
        const g = got.slides[k];
        assert.equal(g.kind, want.kind, `${w}: slide ${k + 1}`);
        assert.deepEqual(g.starts, want.starts, `${w}: slide ${k + 1} starts`);
        assert.deepEqual(g.flow, want.log.flow, `${w}: slide ${k + 1} size in every cell`);
        assert.deepEqual(g.stops, want.log.stops, `${w}: slide ${k + 1} stops`);
        assert.deepEqual(g.released, want.log.released, `${w}: slide ${k + 1} cells that let go`);
        assert.deepEqual([g.tower, g.lodge, g.buried, g.forestLost], [want.log.tower, want.log.lodge, want.log.buried, want.log.forestLost], `${w}: slide ${k + 1} damage`);
        for (let i = START; i < N; i++) if (want.log.flow[i] > 0) entered[i] = true;
      });
      // snow has come to rest in every apron cell a slide entered today, and in no other
      for (let i = START; i < N; i++) assert.equal(got.resting[i] > 0, entered[i], `${w}: fresh debris in ${cellName(i)}`);
      assert.ok(got.inCell, `${w}: every clod lies inside the cell it stopped in`);
    }
    // a pile lies wherever the rules hold debris
    for (let i = START; i < N; i++) if (s.debris[i] > 0) assert.ok(got.lying[i] > 0.5, `${w}: a pile in ${cellName(i)}`);
    if (!slides.length) for (let i = START; i < N; i++) if (s.debris[i] === 0) assert.ok(got.lying[i] < 0.01, `${w}: no pile in ${cellName(i)}`);
  };

  const slides = []; // today's, from the rules
  const api = { slides };

  api.start = async (how = 'start') => {
    if (how === 'seed') {
      // type the winter's seed the way this input does it, then Play
      const typed = String(M.spec.id);
      if (p.input === 'keys') {
        await page.keyboard.press('s');
        assert.equal(await pk(() => document.activeElement.id), 'seed', 'S puts the cursor in the seed field');
        await page.keyboard.type(typed);
        await page.keyboard.press('Enter');
      } else {
        await p.press('seed');
        await page.keyboard.press('ControlOrMeta+A');
        await page.keyboard.type(typed); // a phone's own keyboard types into the field the same way
        assert.equal(await pk(() => document.getElementById('seed').value), typed);
        await p.press('playseed');
      }
    } else if (p.input === 'keys') await page.keyboard.press('Enter'); else await p.press(how);
    await p.waitPhase(['dawn', 'result', 'over']);
    await page.waitForFunction(() => window.__pk.settled(), null, { timeout: 15000 }); // the camera has come down from the title
    await page.waitForTimeout(450);
    slides.length = 0;
  };
  // the page of the notebook a dawn opens with, as the story module has it (null when there is none)
  api.note = async () => {
    const want = dawnNote(M);
    const got = await pk(() => ({ shown: document.getElementById('note').classList.contains('show'), who: document.getElementById('notewho').textContent, text: document.getElementById('notetext').textContent, on: window.__pk.settings.story }));
    if (want && got.on) {
      assert.ok(got.shown, `${where()}: the notebook's page is up`);
      assert.equal(got.text, want.text, `${where()}: the page says the dawn's line`);
      assert.equal(got.who, speaker(want.who).name);
    }
    return want && got.on ? got : null;
  };

  // what the season puts on the page today: the day's tag, the forecast, the thaw's snow, the race course
  api.marks = async () => {
    const got = await pk(() => ({
      tag: document.getElementById('daytag').hidden ? '' : document.getElementById('daytag').textContent,
      forecast: document.getElementById('forecast').textContent, goal: document.getElementById('goal').textContent,
      title: document.getElementById('dawnno').textContent, noon: document.querySelector('#noon span').textContent,
      thaw: window.__pk.world.thaw, race: window.__pk.world.race,
    }));
    const w = where();
    const thaw = Season.weatherAt(M) === 'thaw';
    const race = Season.raceIn(M);
    assert.equal(got.tag, thaw ? 'THAW' : race === 0 ? 'RACE DAY' : '', `${w}: the day's tag`);
    assert.equal(got.thaw, thaw, `${w}: the thaw on the mountain`);
    assert.equal(got.race, race === 0 ? 2 : race > 0 ? 1 : 0, `${w}: the race course on the Black run`);
    assert.equal(got.noon, thaw ? 'red and amber let go' : 'the red lets go', `${w}: what the Noon button says`);
    assert.ok(got.title.includes(`Dawn ${M.dawn}`) && got.title.includes(M.spec.id ? `seed ${M.spec.id}` : 'of 12'), `${w}: the title (${got.title})`);
    const storm = Season.stormAfter(M);
    if (storm === 'A') assert.match(got.forecast, /the dump/, `${w}: the dump is on the forecast`);
    if (storm) assert.match(got.forecast, /Tonight/, `${w}: tonight's storm is on the forecast`);
    if (Season.carriesOver(M) && Season.weatherAt(M, M.dawn + 1) === 'thaw') assert.match(got.forecast, /Tomorrow: the thaw/, `${w}: the thaw is forecast the day before`);
    if (race > 0) assert.match(got.forecast, race === 1 ? /Race day tomorrow/ : /Race day in 2 dawns/, `${w}: race day is on the notice board`);
    if (thaw) assert.match(got.goal, /The thaw\./, `${w}: the coach says what a thaw is`);
    if (race === 0) assert.match(got.goal, /Race day\./, `${w}: the coach says what race day is`);
    return got;
  };

  // preview a cell the way this input does it, check the preview, then fire
  api.fire = async (i) => {
    const before = Season.fire(M, i);
    assert.ok(before, `${where()}: ${cellName(i)} can be fired`);
    slides.push({ kind: 'charge', starts: [i], log: before.log });
    if (p.input === 'touch') {
      const pt = await p.cellPoint(i);
      await p.tapAt(pt.x, pt.y);
      await page.waitForFunction((c) => window.__pk.game.selected === c, i, { timeout: 5000 });
      assert.match(await p.text('status'), /would slide.*Tap again to fire/, `${where()}: a tap previews ${cellName(i)}`);
      await p.tapAt(pt.x, pt.y);
    } else if (p.input === 'mouse') {
      const pt = await p.cellPoint(i);
      await page.mouse.move(pt.x + 3, pt.y + 3);
      await page.mouse.move(pt.x, pt.y);
      await page.waitForFunction((c) => window.__pk.game.hover === c, i, { timeout: 5000 });
      assert.match(await p.text('status'), /would slide.*Click to fire/, `${where()}: pointing previews ${cellName(i)}`);
      await page.mouse.click(pt.x, pt.y);
    } else {
      const at = await pk(() => window.__pk.game.cursor);
      const dc = (i % COLS) - (at % COLS);
      const dr = Math.floor(i / COLS) - Math.floor(at / COLS);
      for (let k = 0; k < Math.abs(dc); k++) await page.keyboard.press(dc > 0 ? 'ArrowRight' : 'ArrowLeft');
      for (let k = 0; k < Math.abs(dr); k++) await page.keyboard.press(dr > 0 ? 'ArrowDown' : 'ArrowUp');
      if (!dc && !dr) { await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowRight'); if (i % COLS === 0) { await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft'); } }
      assert.equal(await pk(() => window.__pk.game.cursor), i, `${where()}: the cursor reaches ${cellName(i)}`);
      assert.match(await p.text('status'), /would slide.*Enter fires/, `${where()}: the cursor previews ${cellName(i)}`);
      await page.keyboard.press('Enter');
    }
    await page.waitForFunction((n) => window.__pk.game.S.shots.length === n && window.__pk.game.phase !== 'busy', M.shots.length, { timeout: 120000 });
    await same(`after the charge on ${cellName(i)}`);
    await drawn(`after the charge on ${cellName(i)}`, slides);
  };

  api.noon = async () => {
    const noon = Season.pressNoon(M);
    if (noon.noonLog) slides.push({ kind: 'noon', starts: noon.starts, log: noon.noonLog });
    if (p.input === 'keys') await page.keyboard.press('n'); else await p.press('noon');
    await p.waitPhase('result');
    await page.waitForFunction(() => document.getElementById('result').classList.contains('show') && window.__pk.runs.length === 0);
    await page.waitForTimeout(650); // the card slides in
    await same('after Noon');
    await drawn('after Noon', slides);
    const total = await p.text('total');
    assert.ok(total.includes(`$${M.day.income}k of $${Season.dayPossible(M)}k today`) && total.includes(M.practice ? 'Nothing is banked' : `Bank $${M.bank + M.day.income}k`), `${where()}: the result card says $${M.day.income}k (${total})`);
    if (Season.raceAt(M) && M.day.open.includes('k')) assert.match(await pk(() => document.querySelector('#runs li.k').textContent), /\$8k/, `${where()}: Black pays double on race day`);
    assert.equal(await pk(() => document.querySelectorAll('#runs li:not(.shut)').length), M.day.open.length, `${where()}: runs shown open`);
    // the result is on the mountain too: skiers come down every run that opened, and only those
    const out = M.state.lodgeHit || M.state.towerDown > 0 ? [] : M.day.open;
    if (out.length) {
      await page.waitForFunction((keys) => { const n = window.__pk.world.resort.skiing(); return keys.every((k) => n[k] > 0) && window.__pk.world.resort.riding() > 0; }, out, { timeout: 30000 });
      const people = await pk(() => window.__pk.world.resort.skiing());
      for (const k of RUN_KEYS) if (!out.includes(k)) assert.equal(people[k], 0, `${where()}: nobody skis the ${k} run, which did not open`);
      api.people = people;
    }
    return noon;
  };

  // on from the result: the night and its storm, or the season's end
  api.next = async ({ hurry = false } = {}) => {
    const dawn = M.dawn;
    const lines = eveningLines(M); // what the story says about the day
    const step = Season.next(M);
    slides.length = 0;
    // by keys: N goes on from any result; Enter presses the card's main button, which after the teaching dawns is the same
    if (p.input === 'keys') await page.keyboard.press(Season.isTeaching(M, dawn) ? 'n' : 'Enter'); else await p.press('next');
    if (step.over) {
      await p.waitPhase('over');
      await page.waitForTimeout(500);
      await same('at the end');
      return step;
    }
    // watch the night: it gets dark, snow falls on the cells the storm hits and they load
    let dark = 0;
    let snowing = 0;
    let cloud = 0;
    const heard = new Set();
    const storyOn = await pk(() => window.__pk.settings.story);
    if (hurry) {
      // a tap (or Enter) hurries the night and puts the evening's lines away
      await page.waitForFunction(() => window.__pk.game.phase === 'night' && window.__pk.story.open(), null, { timeout: 15000 });
      if (p.input === 'keys') await page.keyboard.press('Enter'); else await p.tapAt(p.size.width * 0.6, p.size.height * 0.5);
      await page.waitForTimeout(60);
      assert.equal(await pk(() => window.__pk.story.open()), false, `${where()}: a tap in the night skips the evening's lines`);
    }
    for (let k = 0; k < 4000; k++) {
      const v = await pk(() => ({ phase: window.__pk.game.phase, dark: window.__pk.world.dark, snowing: window.__pk.storm.level(), cloud: window.__pk.world.sky.shown(), said: document.getElementById('banner').classList.contains('show') ? document.getElementById('banner').textContent : '' }));
      if (v.phase === 'dawn') break;
      dark = Math.max(dark, v.dark);
      snowing = Math.max(snowing, v.snowing);
      cloud = Math.max(cloud, v.cloud);
      if (v.said) heard.add(v.said);
      await page.waitForTimeout(20);
    }
    await p.waitPhase('dawn');
    assert.ok(dark > 0.9, `${where()}: the night got dark (${dark.toFixed(2)})`);
    const loads = step.to.snow.some((v, i) => v > Math.min(step.from.snow[i], v));
    if (loads) assert.ok(snowing > 0.3, `${where()}: snow fell in the night (${snowing.toFixed(2)})`);
    if (loads && step.storm && !hurry) assert.ok(cloud > 0.5, `${where()}: the storm came over the rim (${cloud.toFixed(2)})`);
    // every line of the evening was said, each under its speaker's name
    if (storyOn && !hurry) for (const line of lines) assert.ok(heard.has(`${speaker(line.who).name}${line.text}`), `${where()}: ${speaker(line.who).name} says "${line.text}" (heard: ${[...heard].join(' | ')})`);
    api.nightSeen = { dark, snowing, lines: lines.length, heard: heard.size };
    await api.note();
    await page.waitForTimeout(700); // the controls slide back in
    await same('at first light');
    await drawn('at first light', []);
    assert.match(await p.text('dawnno'), new RegExp(`Dawn ${M.dawn} of 12`));
    assert.equal(await p.text('bank'), `$${M.bank}k`);
    return step;
  };

  api.retry = async (id) => {
    Season.retry(M);
    slides.length = 0;
    if (p.input === 'keys') await page.keyboard.press('r'); else await p.press(id);
    await page.waitForFunction(() => window.__pk.game.phase === 'dawn' && window.__pk.game.S.shots.length === 0);
    await page.waitForTimeout(500);
    await same('after Retry');
    await drawn('after Retry', []);
  };

  api.view = async (view) => {
    const id = view === 'noon' ? 'noonview' : 'tomorrow';
    if (p.input === 'keys') await page.keyboard.press(view === 'noon' ? 'v' : 't'); else await p.press(id);
    await page.waitForTimeout(250);
  };

  api.same = same;
  api.drawn = drawn;
  api.ok = ok;
  return api;
}

// press a button the way this input does it: a finger, the mouse, or focus and Enter
async function act(p, id) {
  if (p.input !== 'keys') return p.press(id);
  await p.page.locator(`#${id}`).waitFor({ state: 'visible', timeout: 15000 });
  await p.page.focus(`#${id}`);
  await p.page.keyboard.press('Enter');
}
const cardUp = (p, id) => p.pk((x) => document.getElementById(x).classList.contains('show'), id);
// the credits name everything that ships
async function readCredits(p, label) {
  const text = await p.text('creditlist');
  for (const word of [TITLE, 'three.js', 'MIT', 'Barlow Condensed', 'Caveat', 'SIL Open Font License', 'Synthesised in the browser', CAST.patroller]) assert.ok(text.includes(word), `${label}: the credits name ${word}`);
  await p.layout(`${label}: credits`);
}
// Pause and settings in the middle of a dawn: the clock stands, the two levels move and are kept,
// the story notes switch, How to play and Credits open and come back, Resume goes on.
async function settingsTrip(p, play, shots) {
  const { page, pk } = p;
  if (p.input === 'keys') await page.keyboard.press('Escape'); else await p.press('menu');
  await page.waitForTimeout(450);
  assert.ok(await cardUp(p, 'pause'), 'the pause menu is up');
  assert.equal(await p.text('pausetitle'), 'Paused');
  assert.equal(await pk(() => window.__pk.paused()), true);
  const t0 = await pk(() => window.__pk.now());
  await page.waitForTimeout(300);
  assert.equal(await pk(() => window.__pk.now()), t0, 'the clock stands while paused');
  await p.layout('pause menu');
  if (shots) await p.shot(`${shots}-pause`);
  // the music level: all the way down, then back up to where it was
  const level = (k) => pk((key) => ({ set: window.__pk.settings[key], heard: window.__pk.audio.levels[key], kept: window.__pk.canSave() ? JSON.parse(localStorage.getItem(window.__pk.settingsKey) || '{}')[key] : undefined, shown: document.getElementById(`vol-${key}-out`).textContent }), k);
  const canKeep = await pk(() => window.__pk.canSave());
  const before = await level('music');
  const slide = async (k, to) => {
    const box = await page.locator(`#vol-${k}`).boundingBox();
    if (p.input === 'keys') {
      await page.focus(`#vol-${k}`);
      const now = Math.round((await level(k)).set * 20);
      for (let n = 0; n < Math.abs(Math.round(to * 20) - now); n++) await page.keyboard.press(to * 20 > now ? 'ArrowRight' : 'ArrowLeft');
    } else await p.tapAt(box.x + 12 + to * (box.width - 24), box.y + box.height / 2);
    await page.waitForTimeout(120);
    const got = await level(k);
    assert.ok(Math.abs(got.set - to) < 0.026 && Math.abs(got.heard - got.set) < 1e-6, `the ${k} level goes to ${to} (${got.set}, heard at ${got.heard})`);
    assert.equal(got.shown, String(Math.round(got.set * 100)));
    if (canKeep) assert.equal(got.kept, got.set, `the ${k} level is kept`);
  };
  await slide('music', 0);
  await slide('music', before.set);
  await slide('sound', 0.4);
  await slide('sound', 0.8);
  // the story notes, off and on again
  await act(p, 'set-story');
  assert.equal(await pk(() => window.__pk.settings.story), false);
  await act(p, 'set-story');
  assert.equal(await pk(() => window.__pk.settings.story), true);
  // how to play, and back; credits, and back
  await act(p, 'pausehelp');
  await page.waitForTimeout(450);
  assert.ok(await cardUp(p, 'help') && !(await cardUp(p, 'pause')));
  assert.match(await p.text('help'), /Loaded.*Primed.*Enter or Space/s);
  await p.layout('how to play');
  if (shots) await p.shot(`${shots}-how-to-play`);
  if (p.input === 'keys') await page.keyboard.press('Escape'); else await act(p, 'closehelp');
  await page.waitForTimeout(450);
  assert.ok(await cardUp(p, 'pause'), 'back from How to play to the pause menu');
  await act(p, 'pausecredits');
  await page.waitForTimeout(450);
  assert.ok(await cardUp(p, 'credits'));
  await readCredits(p, 'from the pause menu');
  if (shots) await p.shot(`${shots}-credits`);
  await act(p, 'closecredits');
  await page.waitForTimeout(450);
  assert.ok(await cardUp(p, 'pause'));
  if (p.input === 'keys') await page.keyboard.press('Escape'); else await act(p, 'resume');
  await page.waitForTimeout(450);
  assert.equal(await pk(() => window.__pk.paused()), false);
  assert.ok(!(await cardUp(p, 'pause')));
  const t1 = await pk(() => window.__pk.now());
  await page.waitForTimeout(200);
  assert.ok((await pk(() => window.__pk.now())) > t1, 'the clock runs again');
  await play.same('after the pause menu');
  play.ok('pause and settings: the clock stands; music and sound levels move, are heard and are kept; story notes switch; How to play and Credits open and come back; Resume');
}

// A whole season by one player through one input. `spec` is the season (the first one, or a
// winter, whose seed is then typed in on the first screen); `extras` adds the side trips.
async function playSeason(browser, address, { sizeName, input, bot, spec = FIRST_SEASON, extras = {} }, results) {
  const name = spec.id ? `seed ${spec.id}` : 'the first season';
  const out = { part: `${name}: ${bot} by ${input} at ${sizeName}`, checks: [] };
  const p = await openPage(browser, address, sizeName, { speed: SPEED });
  p.input = input;
  const { page, pk } = p;
  const M = Season.newSeason(spec);
  const play = player(p, M, out.checks);
  const tag = `${spec.id ? `seed${spec.id}` : 'first'}-${bot}-${input}`;
  const first1 = spec.id === 0; // the coached season

  // ---- the first screen ---------------------------------------------------------------------------------
  assert.equal(await p.phase(), 'intro');
  assert.equal(await p.text('introtitle'), TITLE, 'the title');
  assert.equal(await pk(() => document.title), TITLE);
  const canSave = await pk(() => window.__pk.canSave());
  if (!canSave) {
    // nothing can be kept here: the first screen says so, and the reloads are left out
    assert.match(await p.text('saved'), /cannot save here/);
    extras = { ...extras, reloadAt: 0, reloadResultAt: 0 };
    play.ok('this page may not store anything (a sandboxed frame): the first screen says so; the season is kept in memory and the reloads are left out');
  }
  assert.equal(await pk(() => window.__pk.audio.ctx), null, 'no sound before the first input');
  assert.match(await p.text('seednote'), new RegExp(`Seeds 1 to ${WINTER_COUNT}`));
  assert.equal(await pk(() => document.getElementById('seed').placeholder), String(seedOfTheDay()), 'the field offers the seed of the day');
  await p.layout('first screen');
  if (extras.shots) await p.shot(`${tag}-01-first-screen`);
  await play.start(spec.id ? 'seed' : 'start');
  assert.equal(await pk(() => window.__pk.audio.ctx && window.__pk.audio.ctx.state), 'running', 'sound starts with the first input');
  // the season opens with a page of the notebook, which is in nobody's way
  const page1 = await play.note();
  if (page1) {
    if (first1) assert.match(page1.text, /Never the top first/);
    if (extras.shots) await p.shot(`${tag}-01b-notebook`);
    play.ok(`the notebook opens the season: "${page1.text}"`);
  }
  const first = await p.layout('Dawn 1');
  out.cell = `${first.cellW} x ${first.cellH}`;
  await play.same('at the start');
  await play.drawn('at the start', []);
  if (spec.id) {
    assert.equal(await pk(() => document.getElementById('retrydawn').hidden), true, 'a winter has no dawn to play again');
    play.ok(`seed ${spec.id} typed on the first screen by ${input}: Dawn 1 of that winter, the seed in the title, no coaching`);
  }
  play.ok(`first screen and Dawn 1: everything inside the window, 20 start cells ${out.cell} px, sound only after the first input`);

  // ---- a teaching dawn played wrong and again ----------------------------------------------------------------
  if (extras.retry) {
    await play.fire(cellIndex('D3')); // top first: two cells onto the Blue run
    assert.equal(await cardUp(p, 'note'), false, 'the first charge puts the notebook away');
    assert.match(await p.text('goal'), /Blue is closed today.*Retry/);
    assert.equal(await pk(() => window.__pk.world.runs.b.cross.visible), true);
    if (extras.shots) await p.shot(`${tag}-02-dawn1-wrong`);
    await p.layout('Dawn 1 gone wrong');
    await play.retry('retrydawn');
    play.ok('Dawn 1: top first buries Blue, the coach says Retry, Retry gives the dawn back');
  }

  const saw = { tomorrow: false, noonView: false, mute: false, reload: false, confirm: false, liftOut: false, lodge: false, race: false, dump: false, thaw: false, par: 0 };
  while (M.phase !== 'over') {
    const dawn = M.dawn;
    const thaw = Season.weatherAt(M) === 'thaw';
    const race = Season.raceIn(M);
    await play.marks();
    if (race === 0) saw.race = true;
    if (thaw) saw.thaw = true;
    if (Season.stormAfter(M) === 'A') saw.dump = true;
    if (extras.shots && (race === 2 || race === 0 || Season.stormAfter(M) === 'A' || thaw)) await p.shot(`${tag}-dawn${dawn}-${thaw ? 'thaw' : race === 0 ? 'race-day' : race === 2 ? 'race-notice' : 'dump-forecast'}`);
    // Dawn 2 once the careless way: straight to Noon, into the lift, then Retry from the result
    if (first1 && dawn === 2 && extras.retry && !saw.dawn2) {
      saw.dawn2 = true;
      await play.noon();
      assert.equal(await p.text('headline'), 'The lift is down.');
      assert.match(await p.text('lesson'), /Goal missed/);
      assert.ok(await pk(() => document.getElementById('retry').classList.contains('primary')), 'a missed goal makes Retry the main button');
      await p.layout('Dawn 2 result, lift down');
      if (extras.shots) await p.shot(`${tag}-03-dawn2-lift-down`);
      await play.retry('retry');
      assert.equal(await pk(() => window.__pk.world.lift.down), false, 'the lift stands again');
      play.ok('Dawn 2: Noon untouched takes the lift out, Retry on the result card gives the dawn back');
    }
    if (first1 && dawn === 1 && extras.shots) {
      const pt = await p.cellPoint(cellIndex('D3'));
      if (input === 'touch') await p.tapAt(pt.x, pt.y); else if (input === 'mouse') await page.mouse.move(pt.x, pt.y); else await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(350);
      await p.shot(`${tag}-04-dawn1-preview`);
      if (input === 'touch') await p.tapAt(p.size.width * 0.5, (await p.cellPoint(TOWER)).y); // tap off the slope: the preview goes
    }
    // the views: what noon does as the board stands, and the dawn that would follow
    if (first1 && dawn === 2 && !saw.noonView) {
      saw.noonView = true;
      await play.view('noon');
      assert.match(await p.text('status'), /At noon 4 cells let go: it hits the lift\. Today would pay \$0k/);
      assert.match(await p.text('forecast'), /NOON VIEW/);
      await p.layout('Noon view');
      if (extras.shots) await p.shot(`${tag}-05-dawn2-noon-view`);
      await play.view('noon');
      assert.equal(await pk(() => window.__pk.game.view), 'board');
      await play.same('after the Noon view');
    }
    if (thaw) {
      // in a thaw the Noon view shows the loaded snow coming down with the red
      const log = previewNoon(M.state, 'thaw');
      await play.view('noon');
      const text = await p.text('status');
      if (log) assert.ok(text.includes(`At noon, in the thaw, ${log.mass} cell${log.mass === 1 ? '' : 's'} let`), `${p.sizeName} Dawn ${dawn}: the Noon view counts the thaw's release (${text})`);
      await p.layout('Noon view in the thaw');
      if (extras.shots) await p.shot(`${tag}-dawn${dawn}-thaw-noon-view`);
      await play.view('noon');
    }
    const thawNext = Season.carriesOver(M, dawn) && Season.weatherAt(M, dawn + 1) === 'thaw';
    if (Season.carriesOver(M, dawn) && (dawn === 3 || dawn === 8 || thawNext)) {
      const tm = Season.tomorrow(M);
      await play.view('tomorrow');
      assert.equal(await pk(() => window.__pk.game.view), 'tomorrow');
      if (!tm.lodge) {
        const shown = await pk(() => ({ slabs: window.__pk.world.slabs.map((s) => s.state), cracks: window.__pk.world.slabs.map((s) => s.crack.visible), text: document.getElementById('status').textContent, thaw: window.__pk.world.thaw }));
        assert.deepEqual(shown.slabs, tm.state.snow.slice(0, START), `Dawn ${dawn}: the Tomorrow view shows tomorrow's snow`);
        assert.ok(shown.text.includes(`today pays $${tm.income}k`), shown.text);
        assert.equal(shown.thaw, thawNext, `Dawn ${dawn}: the Tomorrow view shows tomorrow's weather`);
        if (thawNext) {
          assert.match(shown.text, /in the thaw|for the thaw/, `Dawn ${dawn}: the Tomorrow view says tomorrow is a thaw`);
          shown.cracks.forEach((c, i) => assert.equal(c, tm.state.snow[i] > 0, `Dawn ${dawn}: in tomorrow's thaw every slab is cracked (${cellName(i)})`));
        }
      } else {
        assert.match(await p.text('status'), /no tomorrow/i);
      }
      await p.layout('Tomorrow view');
      if (extras.shots) await p.shot(`${tag}-06-dawn${dawn}-tomorrow`);
      await play.view('tomorrow');
      assert.equal(await pk(() => window.__pk.world.thaw), thaw, 'back to today\'s weather');
      await play.same('after the Tomorrow view'); // looking ahead changed nothing
      await play.drawn('after the Tomorrow view', []);
      saw.tomorrow = true;
    }
    if (dawn === 4 && extras.mute && !saw.mute) {
      saw.mute = true;
      const listen = async (ms) => { let best = -200; const end = Date.now() + ms; while (Date.now() < end) { const v = await pk(() => window.__pk.audio.level()); if (v !== null && v > best) best = v; await page.waitForTimeout(40); } return +best.toFixed(1); };
      const on = await listen(700);
      if (input === 'keys') await page.keyboard.press('m'); else await p.press('mute');
      await page.waitForTimeout(350);
      assert.equal(await pk(() => document.getElementById('mute').getAttribute('aria-pressed')), 'true');
      const muted = await listen(500);
      assert.ok(muted < -100, `mute silences everything (${muted} dBFS)`);
      if (input === 'keys') await page.keyboard.press('m'); else await p.press('mute');
      await page.waitForTimeout(350);
      const back = await listen(700);
      assert.ok(on > -70 && back > -70, `sound is on before and after (${on}, ${back} dBFS)`);
      out.sound = { on, muted, back };
      play.ok(`mute: ${on} dBFS playing, ${muted} dBFS muted, ${back} dBFS back on`);
    }
    if (dawn === 5 && extras.confirm && !saw.confirm) {
      saw.confirm = true;
      if (input === 'keys') await page.keyboard.press('r'); else { await p.press('menu'); await page.waitForTimeout(450); await p.press('restart'); }
      await page.waitForTimeout(450);
      assert.ok(await pk(() => document.getElementById('confirm').classList.contains('show')), 'restart asks first');
      assert.equal(await pk(() => window.__pk.paused()), true, 'the clock stands while it asks');
      await p.layout('restart question');
      if (extras.shots) await p.shot(`${tag}-07-restart-question`);
      if (input === 'keys') await page.keyboard.press('Escape'); else await p.press('confirm-no');
      await page.waitForTimeout(450);
      await play.same('after Keep playing');
      play.ok('restart asks first; Keep playing changes nothing');
    }
    if (dawn === 5 && extras.settings && !saw.settings) {
      saw.settings = true;
      await settingsTrip(p, play, extras.shots ? `${tag}-07b` : '');
    }
    // out to the title in mid-season, and back in
    if (dawn === extras.quitAt && !saw.quit) {
      saw.quit = true;
      if (input === 'keys') await page.keyboard.press('Escape'); else await p.press('menu');
      await page.waitForTimeout(450);
      await act(p, 'quit');
      await p.waitPhase('intro');
      await page.waitForTimeout(500);
      assert.match(await p.text('saved'), new RegExp(`Dawn ${dawn} of 12, \\$${M.bank}k banked`));
      await p.layout('title screen in mid-season');
      await play.start('continue');
      play.slides.length = 0;
      await play.same('after the title screen and Continue');
      await play.drawn('after the title screen and Continue', []);
      play.ok(`Title screen from the pause menu at Dawn ${dawn}, then Continue: the same season`);
    }

    const shots = shotsOf(bot, M);
    for (let k = 0; k < shots.length; k++) {
      if (M.phase !== 'dawn') break;
      await play.fire(shots[k]);
      // a reload in the middle of a dawn: Continue brings back the same mountain
      if (dawn === extras.reloadAt && k === 0 && !saw.reload) {
        saw.reload = true;
        await p.reload();
        assert.equal(await p.phase(), 'intro');
        assert.match(await p.text('saved'), new RegExp(`${spec.id ? `seed ${spec.id}` : 'the first season'}, Dawn ${dawn} of 12, \\$${M.bank}k banked`));
        await p.layout('first screen with a saved season');
        if (extras.shots) await p.shot(`${tag}-08-continue`);
        await play.start('continue');
        play.slides.length = 0;
        // the mountain is drawn again from the saved season: the piles are the rules' piles now
        await play.same('after reload and Continue');
        await play.drawn('after reload and Continue', []);
        await play.marks();
        assert.equal(await pk(() => window.__pk.game.S.shots.length), 1);
        play.ok(`reload after the first charge of Dawn ${dawn}: Continue brings back the same season and mountain`);
      }
    }
    if (M.phase === 'dawn') {
      await p.layout(`Dawn ${dawn} before Noon`);
      const noon = await play.noon();
      if (noon.noonLog && noon.noonLog.lodge) saw.lodge = true;
    } else {
      // a charge reached the lodge
      await p.waitPhase('result');
      saw.lodge = true;
    }
    if (M.state.towerDown > 0) saw.liftOut = true;
    // the card scores the day against the most the dawn could pay with the lodge safe tomorrow
    if (!(first1 && dawn <= 3) && !M.state.lodgeHit) {
      const best = dayBest(M);
      const lesson = await p.text('lesson');
      if (best && !best.doomed && M.day.income < best.income) { assert.ok(lesson.includes(`could pay ${money(best.income)}`), `${p.sizeName} Dawn ${dawn}: the card names the dawn's best (${lesson})`); saw.par += 1; }
      else if (best && !best.doomed && M.day.income === best.income && best.income < Season.dayPossible(M)) assert.ok(lesson.includes(`${money(best.income)} is the most this dawn could pay`), `${p.sizeName} Dawn ${dawn}: the card says the day was the dawn's best (${lesson})`);
    }
    await p.layout(`Dawn ${dawn} result`);
    if (extras.shots && (dawn === 3 || dawn === 8 || race === 0 || thaw || M.state.lodgeHit)) await p.shot(`${tag}-09-dawn${dawn}-result`);
    // a reload on the result card: the day stands
    if (dawn === extras.reloadResultAt) {
      await p.reload();
      await play.start('continue');
      assert.equal(await p.phase(), 'result');
      await play.same('after reload on the result');
      assert.ok((await p.text('total')).includes(`$${M.day.income}k of $${Season.dayPossible(M)}k today`));
      play.ok(`reload on Dawn ${dawn}'s result card: Continue shows the same result`);
    }
    const hurried = dawn === extras.hurryAt;
    const step = await play.next({ hurry: hurried });
    if (hurried) play.ok(`the night after Dawn ${dawn} hurried with a ${input === 'keys' ? 'key' : 'tap'}: the evening's lines are put away and the dawn comes up`);
    else if (!step.over && play.nightSeen.lines && !saw.evening) { saw.evening = true; play.ok(`the evening's lines are said in the night (${play.nightSeen.lines} after Dawn ${dawn})`); }
    if (!step.over && extras.shots && (dawn === 3 || dawn === 7 || Season.stormAfter(M, dawn) === 'A')) await p.shot(`${tag}-10-dawn${M.dawn}-first-light`);
  }

  // ---- the season's end: the bank against the solver's best, the medal ---------------------------------------
  const sum = Season.summary(M);
  const mark = grade(sum);
  assert.equal(await p.phase(), 'over');
  assert.match(await p.text('sumbank'), new RegExp(`Banked \\$${sum.bank}k of the \\$${spec.best}k the best line banks`));
  assert.match(await p.text('sumtitle'), sum.lodgeStands ? /The lodge stands/ : new RegExp(`lost at Dawn ${sum.lostAt}`));
  const medalWords = { gold: 'Gold medal', silver: 'Silver medal', bronze: 'Bronze medal', none: 'No medal' };
  assert.equal(await p.text('summedal'), mark.perfect ? 'Gold medal · a perfect season' : medalWords[mark.medal], `${out.part}: the medal`);
  assert.equal(await pk(() => document.getElementById('summedal').className), mark.medal);
  // how it ends: the last page signed, or the page the notebook stops on
  const end = ending(sum, mark.medal);
  assert.equal(await pk(() => document.getElementById('medal').className), mark.medal, `${out.part}: the medal shown`);
  assert.equal(await p.text('sumpagetext'), end.lines[0].text, `${out.part}: the ending's line`);
  assert.equal(await p.text('sign'), end.sign, `${out.part}: ${end.kept ? 'the last page is signed' : 'nobody signs'}`);
  assert.ok((await p.text('sumowner')).includes(end.lines[1].text), `${out.part}: the owner's last word`);
  assert.equal(end.kept, sum.lodgeStands);
  if (spec.id) assert.match(await p.text('sumnote'), new RegExp(`seed ${spec.id}\\.`), 'the summary shows the seed');
  assert.equal(await pk(() => document.querySelectorAll('#sumdays li').length), 12);
  assert.equal(await pk(() => document.querySelectorAll('#sumdays li.unplayed').length), 12 - sum.played);
  assert.equal(await pk(() => document.querySelectorAll('#sumdays li.race').length), 1, 'race day is marked among the days');
  // the dawn furthest from the solver's best, found a moment after the card is up
  await page.waitForFunction(() => window.__pk.game.worst !== undefined, null, { timeout: 30000 });
  const worst = furthestDawn(M);
  assert.equal(await pk(() => (window.__pk.game.worst ? window.__pk.game.worst.dawn : 0)), worst ? worst.dawn : 0, `${out.part}: the dawn furthest from the best`);
  assert.equal(await pk(() => document.getElementById('sumworst').hidden), !worst);
  if (worst) assert.match(await p.text('sumworst'), new RegExp(`Dawn ${worst.dawn}.*Replay Dawn ${worst.dawn}`));
  await p.ceremony(); // the medal lands, the days are stamped, the page is signed
  await p.layout('season summary');
  await p.shot(`${tag}-11-summary`);
  await play.same('at the summary');
  if (extras.credits) {
    await act(p, 'sumcredits');
    await page.waitForTimeout(450);
    assert.ok(await cardUp(p, 'credits'));
    await readCredits(p, 'from the summary');
    if (extras.shots) await p.shot(`${tag}-11b-credits`);
    await act(p, 'closecredits');
    await page.waitForTimeout(450);
    assert.ok(!(await cardUp(p, 'credits')) && await cardUp(p, 'summary'));
    play.ok('Credits from the season summary, and back');
  }
  out.bank = sum.bank;
  out.best = spec.best;
  out.medal = mark.perfect ? 'gold, perfect' : mark.medal;
  out.lodge = sum.lodgeStands ? 'stands' : `lost at Dawn ${sum.lostAt}`;
  out.days = sum.days.map((d) => (d.lodgeLost ? 'L' : d.income)).join(' ');
  play.ok(`season played to the summary: banked $${sum.bank}k of the best $${spec.best}k, ${out.medal === 'none' ? 'no medal' : out.medal}, lodge ${out.lodge} (${out.days}); race day, the dump${saw.thaw ? ' and the thaw' : ''} shown on their dawns${saw.par ? `; ${saw.par} result cards named a better day` : ''}; the ending: ${end.kept ? `the last page signed ${end.sign}` : `"${end.lines[0].text}"`}`);
  if (extras.expect) assert.deepEqual([sum.bank, sum.lodgeStands, out.medal], extras.expect, `${out.part}: the season's result`);
  if (sum.lodgeStands) assert.deepEqual([saw.tomorrow, saw.race, saw.dump, saw.thaw], [true, true, true, true], `${out.part}: every idea of the season came up`);

  // ---- the dawn furthest from the best, played again for practice ---------------------------------------------
  if (extras.practice && worst) {
    if (input === 'keys') await page.keyboard.press('p'); else await p.press('replay');
    await p.waitPhase('dawn');
    await page.waitForTimeout(500);
    const R = Season.replayDawn(M, worst.dawn);
    const again = player(p, R, out.checks, M);
    await again.same('at the practice dawn');
    await again.drawn('at the practice dawn', []);
    assert.equal(await p.text('daytag'), 'PRACTICE');
    assert.equal(await p.text('bank'), 'practice');
    assert.match(await p.text('goal'), /Practice/);
    await p.layout('practice dawn');
    if (extras.shots) await p.shot(`${tag}-12-practice-dawn${worst.dawn}`);
    // play it the planner's way this time, and once more to try Retry
    const line = shotsFor('planner2', R);
    if (line.length) { await again.fire(line[0]); await again.retry(input === 'keys' ? undefined : 'retrydawn'); }
    for (const i of shotsFor('planner2', R)) if (R.phase === 'dawn') await again.fire(i);
    if (R.phase === 'dawn') await again.noon(); else await p.waitPhase('result');
    assert.match(await p.text('lesson'), new RegExp(`Practice: \\$${R.day.income}k (this time|today).*In the season: \\$${worst.income}k`));
    assert.equal(await p.text('next'), 'Back to the season');
    await p.layout('practice result');
    if (extras.shots) await p.shot(`${tag}-13-practice-result`);
    if (input === 'keys') await page.keyboard.press('Enter'); else await p.press('next');
    await p.waitPhase('over');
    await page.waitForTimeout(500);
    await play.same('back at the summary');
    assert.match(await p.text('sumbank'), new RegExp(`Banked \\$${sum.bank}k`), 'the practice banked nothing');
    out.practice = { dawn: worst.dawn, was: worst.income, now: R.day.income };
    play.ok(`Replay Dawn ${worst.dawn}: the dawn again for practice ($${worst.income}k in the season, $${R.day.income}k this time), Retry works, nothing banked or saved, back to the summary`);
    await page.waitForFunction(() => window.__pk.game.worst !== undefined, null, { timeout: 30000 });
  }

  // ---- Another winter: the first screen again with a seed in the field ---------------------------------------
  if (extras.another) {
    if (input === 'keys') await page.keyboard.press('w'); else await p.press('another');
    await p.waitPhase('intro');
    await page.waitForTimeout(450);
    const offered = Number(await pk(() => document.getElementById('seed').value));
    assert.ok(offered >= 1 && offered <= WINTER_COUNT && offered !== spec.id, `Another winter offers a seed that is not this one (${offered})`);
    assert.match(await p.text('saved'), new RegExp(`your last: \\$${sum.bank}k banked`));
    await p.layout('first screen after a season');
    if (extras.shots) await p.shot(`${tag}-14-another-winter`);
    const next = Season.newSeason(winter(offered));
    const other = player(p, next, out.checks);
    if (input === 'keys') { await page.keyboard.press('s'); await page.keyboard.press('Enter'); } else await p.press('playseed');
    await p.waitPhase('dawn');
    await page.waitForTimeout(500);
    await other.same('after Another winter');
    await other.drawn('after Another winter', []);
    await other.marks();
    await p.layout('Dawn 1 of another winter');
    play.ok(`Another winter: the first screen again with seed ${offered} in the field; Play starts that winter at Dawn 1`);
  } else if (extras.again) {
    // ---- Play again: the same season from Dawn 1 ------------------------------------------------------------
    const fresh = Season.newSeason(spec);
    if (input === 'keys') await page.keyboard.press('Enter'); else await p.press('again');
    await p.waitPhase('dawn');
    await page.waitForTimeout(500);
    const again = player(p, fresh, out.checks);
    await again.same('after Play again');
    await again.drawn('after Play again', []);
    await p.layout('Dawn 1 after Play again');
    assert.equal(await p.text('bank'), '$0k');
    // and the restart button, this time for real: a charge, then start again
    await again.fire(shotsFor('planner2', fresh)[0]);
    if (input === 'keys' && first1) {
      // on a teaching dawn R is Retry
      await again.retry();
    } else {
      // by keys: R asks, and Y says yes (Enter would press Keep playing, which has the focus)
      if (input === 'keys') { await page.keyboard.press('r'); await page.waitForTimeout(450); await page.keyboard.press('y'); } else { await p.press('menu'); await page.waitForTimeout(450); await p.press('restart'); await page.waitForTimeout(450); await p.press('confirm-yes'); }
      await p.waitPhase('dawn');
      await page.waitForTimeout(500);
      await player(p, Season.newSeason(spec), out.checks).same('after Start again');
    }
    play.ok(`Play again starts ${name} again at Dawn 1; Start again does too`);
  }

  out.loadMs = p.loadMs;
  out.firstFrameMs = p.firstFrameMs;
  out.gl = await pk(() => window.__pk.fpsLog.gl);
  out.problems = p.problems;
  out.requests = p.requests.length;
  assert.deepEqual(p.problems, [], `${out.part}: the console is clean`);
  const origin = new URL(address).origin;
  if (address.startsWith('file:') || arg('--url')) assert.ok(p.requests.every((r) => r.split('?')[0] === address.split('?')[0]), `${out.part}: the page asks for nothing but itself`);
  else assert.ok(p.requests.every((r) => new URL(r).origin === origin), `${out.part}: no request leaves the page's own folder`);
  await p.close();
  results.push(out);
  console.log(`${out.part}: ok  $${out.bank}k of $${out.best}k, ${out.medal}, lodge ${out.lodge}  [${out.days}]`);
}

// ---- the layout at the other sizes, a live resize in mid-slide ------------------------------------------------
async function layoutAt(browser, address, sizeName, results) {
  const out = { part: `layout at ${sizeName}`, checks: [] };
  // the first screen, Dawn 1 by the coach's line, its result, the night, Dawn 2
  let p = await openPage(browser, address, sizeName, { speed: SPEED });
  let M = Season.newSeason();
  let play = player(p, M, out.checks);
  await p.layout('first screen');
  await p.shot('01-first-screen');
  await p.press('opencredits');
  await p.page.waitForTimeout(450);
  await readCredits(p, 'from the first screen');
  await p.shot('01b-credits');
  await p.press('closecredits');
  await p.press('openhelp');
  await p.page.waitForTimeout(450);
  await p.layout('how to play, from the first screen');
  await p.shot('01c-how-to-play');
  await p.press('closehelp');
  await p.press('opensettings');
  await p.page.waitForTimeout(450);
  assert.equal(await p.text('pausetitle'), 'Settings');
  await p.layout('settings, from the first screen');
  await p.shot('01d-settings');
  await p.press('resume');
  await p.page.waitForTimeout(450);
  await play.start();
  await play.note();
  const first = await p.layout('Dawn 1 with the notebook');
  await p.shot('02-dawn1');
  await p.press('menu');
  await p.page.waitForTimeout(450);
  await p.layout('pause menu');
  await p.shot('02b-pause');
  await p.press('resume');
  await p.page.waitForTimeout(450);
  for (const i of shotsFor('planner2', M)) await play.fire(i);
  await play.noon();
  await p.layout('Dawn 1 result');
  await p.shot('03-dawn1-result');
  await play.next();
  await p.layout('Dawn 2');
  out.problems = p.problems.slice();
  out.firstFrameMs = p.firstFrameMs;
  out.gl = await p.pk(() => window.__pk.fpsLog.gl);
  await p.close();
  // late in the season: a full mountain, the views, the last result and the summary
  M = savedAt(8, 'planner2');
  p = await openPage(browser, address, sizeName, { speed: SPEED, save: M });
  play = player(p, M, out.checks);
  await p.layout('first screen with a saved season');
  await play.start('continue');
  await p.layout('Dawn 8');
  await p.shot('04-dawn8');
  await play.view('tomorrow');
  await p.layout('Dawn 8 Tomorrow view');
  await p.shot('05-dawn8-tomorrow');
  await play.view('noon');
  await p.layout('Dawn 8 Noon view');
  await p.shot('06-dawn8-noon-view');
  await play.view('noon');
  out.problems.push(...p.problems);
  await p.close();
  // race day with the dump on the forecast, then the thaw: the day's tag, the gates, the cracked amber
  for (const [dawn, label, shot] of [[10, 'race day', '07-dawn10-race-day'], [12, 'the thaw', '08-dawn12-thaw']]) {
    M = savedAt(dawn, 'planner2');
    p = await openPage(browser, address, sizeName, { speed: SPEED, save: M });
    play = player(p, M, out.checks);
    await play.start('continue');
    await play.marks();
    await p.layout(`Dawn ${dawn}, ${label}`);
    await p.shot(shot);
    if (dawn === 12) { await play.view('noon'); await p.layout('Noon view in the thaw'); await p.shot('09-dawn12-thaw-noon-view'); await play.view('noon'); }
    out.problems.push(...p.problems);
    await p.close();
  }
  M = savedAt(12, 'planner2', { noon: true });
  p = await openPage(browser, address, sizeName, { speed: SPEED, save: M });
  play = player(p, M, out.checks);
  await play.start('continue');
  assert.equal(await p.phase(), 'result');
  await p.page.waitForTimeout(700);
  await p.layout('Dawn 12 result');
  await p.shot('10-dawn12-result');
  await play.next();
  await p.page.waitForFunction(() => window.__pk.game.worst !== undefined, null, { timeout: 30000 });
  await p.ceremony();
  await p.layout('season summary');
  await p.shot('11-summary');
  out.problems.push(...p.problems);
  await p.close();
  // a winter by its seed: its last result, its summary with the replay line, the first screen after it
  M = savedAt(12, 'greedy', { noon: true, spec: winter(SEEDS[0]) });
  p = await openPage(browser, address, sizeName, { speed: SPEED, save: M });
  play = player(p, M, out.checks);
  await play.start('continue');
  await p.page.waitForTimeout(700);
  await p.layout('the last result of a winter');
  await play.next();
  await p.page.waitForFunction(() => window.__pk.game.worst !== undefined, null, { timeout: 30000 });
  await p.ceremony();
  await p.layout('the summary of a winter');
  await p.shot('12-winter-summary');
  await p.press('another');
  await p.waitPhase('intro');
  await p.page.waitForTimeout(450);
  await p.layout('first screen after a winter');
  await p.shot('13-first-screen-after-a-winter');
  out.problems.push(...p.problems);
  await p.close();
  out.cell = `${first.cellW} x ${first.cellH}`;
  assert.deepEqual(out.problems, [], `${out.part}: the console is clean`);
  out.checks.push(`first screen with the seed field, Dawn 1, result, night, Dawn 8 with both views, race day, the thaw and its Noon view, last result, summary with the medal, the summary of a winter and Another winter: all inside the window; start cells ${out.cell} px`);
  results.push(out);
  console.log(`${out.part}: ok  cells ${out.cell} px`);
}

// The first screen and the menus by one input: credits, how to play and settings from the
// title; the notebook's page put away; a winter by its seed from the pause menu in mid-season.
async function menus(browser, address, sizeName, input, results) {
  const out = { part: `title and menus by ${input} at ${sizeName}`, checks: [] };
  const p = await openPage(browser, address, sizeName, { speed: SPEED });
  p.input = input;
  const { page, pk } = p;
  let M = Season.newSeason();
  let play = player(p, M, out.checks);
  assert.equal(await p.text('introtitle'), TITLE);
  // credits, how to play and settings from the first screen
  await act(p, 'opencredits');
  await page.waitForTimeout(450);
  assert.ok(await cardUp(p, 'credits'));
  await readCredits(p, 'from the first screen');
  if (input === 'keys') await page.keyboard.press('Escape'); else await act(p, 'closecredits');
  await page.waitForTimeout(450);
  assert.ok(!(await cardUp(p, 'credits')));
  await act(p, 'openhelp');
  await page.waitForTimeout(450);
  assert.ok(await cardUp(p, 'help'));
  // a tap beside a card puts it away
  if (input === 'keys') await page.keyboard.press('Escape'); else await p.tapAt(p.size.width - 8, p.size.height - 8);
  await page.waitForTimeout(450);
  assert.ok(!(await cardUp(p, 'help')), 'the card is put away');
  await act(p, 'opensettings');
  await page.waitForTimeout(450);
  assert.equal(await p.text('pausetitle'), 'Settings');
  assert.equal(await pk(() => window.__pk.paused()), false, 'nothing to pause on the first screen');
  for (const id of ['restart', 'quit', 'pseed']) assert.equal(await page.locator(`#${id}`).isVisible(), false, `no #${id} on the first screen`);
  await act(p, 'set-mute');
  assert.equal(await pk(() => window.__pk.audio.muted), true);
  await act(p, 'set-mute');
  assert.equal(await pk(() => window.__pk.audio.muted), false);
  await act(p, 'resume');
  await page.waitForTimeout(450);
  assert.equal(await p.phase(), 'intro');
  out.checks.push('first screen: credits, how to play (put away with a tap beside it or Escape) and settings open and close');
  // into the season: the notebook's page is up and is put away without firing
  await play.start();
  const page1 = await play.note();
  assert.ok(page1, 'the notebook opens the season');
  await p.layout('Dawn 1 with the notebook');
  if (input === 'keys') await page.keyboard.press('Escape');
  else { const low = await p.cellPoint(TOWER); await p.tapAt(low.x, low.y); }
  await page.waitForTimeout(200);
  assert.equal(await cardUp(p, 'note'), false, 'the notebook is put away');
  assert.equal(await pk(() => window.__pk.paused()), false);
  await play.same('after putting the notebook away');
  out.checks.push(`the notebook's page ("${page1.text}") is put away with ${input === 'keys' ? 'Escape' : 'a tap off the slope'}; nothing else changes`);
  await play.fire(shotsFor('planner2', M)[0]);
  await settingsTrip(p, play, '');
  // a winter by its seed from the pause menu: it asks first
  const seed = 5;
  if (input === 'keys') await page.keyboard.press('p'); else await p.press('menu');
  await page.waitForTimeout(450);
  await page.focus('#pseed');
  await page.keyboard.type(String(seed));
  if (input === 'keys') await page.keyboard.press('Enter'); else await p.press('pplayseed');
  await page.waitForTimeout(450);
  assert.ok(await cardUp(p, 'confirm'));
  assert.match(await p.text('confirmtitle'), new RegExp(`Play seed ${seed}`));
  await p.layout('leave this season?');
  if (input === 'keys') await page.keyboard.press('Escape'); else await p.press('confirm-no');
  await page.waitForTimeout(450);
  await play.same('after Keep playing');
  if (input === 'keys') await page.keyboard.press('p'); else await p.press('menu');
  await page.waitForTimeout(450);
  await page.focus('#pseed');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(String(seed));
  if (input === 'keys') { await page.keyboard.press('Enter'); await page.waitForTimeout(450); await page.keyboard.press('y'); } else { await p.press('pplayseed'); await page.waitForTimeout(450); await p.press('confirm-yes'); }
  await p.waitPhase('dawn');
  await page.waitForFunction(() => window.__pk.settled());
  await page.waitForTimeout(500);
  M = Season.newSeason(winter(seed));
  play = player(p, M, out.checks);
  await play.same('after a seed from the pause menu');
  await play.drawn('after a seed from the pause menu', []);
  await play.marks();
  out.checks.push(`a winter by its seed from the pause menu: it asks first, Keep playing changes nothing, then seed ${seed} begins at Dawn 1`);
  out.problems = p.problems;
  assert.deepEqual(p.problems, [], `${out.part}: the console is clean`);
  await p.close();
  results.push(out);
  console.log(`${out.part}: ok`);
}

async function resizeMidSlide(browser, address, results) {
  const out = { part: 'live resize in mid-slide at 1280x720', checks: [] };
  const M = savedAt(7, 'idle'); // the idle player's Dawn 7: 12 cells at noon, into the lift
  const p = await openPage(browser, address, 'desktop-1280x720', { save: M });
  const play = player(p, M, out.checks);
  await play.start('continue');
  const noon = Season.pressNoon(M);
  await p.press('noon');
  await p.page.waitForFunction(() => window.__pk.runs.length > 0 && window.__pk.runs[0].time > 1.5, null, { timeout: 30000 });
  const sizes = [[900, 600], [640, 900], [1600, 700], [400, 800], [1280, 720]];
  for (const [w, h] of sizes) {
    await p.page.setViewportSize({ width: w, height: h });
    await p.page.waitForTimeout(700);
    const v = await p.pk(() => ({ cw: document.getElementById('view').width, ch: document.getElementById('view').height, iw: window.innerWidth, ih: window.innerHeight, ratio: window.__pk.pixelRatio(), moving: window.__pk.runs.length }));
    assert.ok(Math.abs(v.cw - v.iw * v.ratio) <= 2 && Math.abs(v.ch - v.ih * v.ratio) <= 2, `resized to ${w}x${h} in mid-slide: the picture follows the window`);
    await p.shot(`resize-${w}x${h}`);
  }
  await p.waitPhase('result');
  await p.page.waitForFunction(() => document.getElementById('result').classList.contains('show') && window.__pk.runs.length === 0);
  await p.page.waitForTimeout(900);
  await play.same('after the resized noon');
  await play.drawn('after the resized noon', [{ kind: 'noon', starts: noon.starts, log: noon.noonLog }]);
  await p.layout('result after the resizes');
  assert.deepEqual(p.problems, [], 'live resize: the console is clean');
  out.checks.push(`resized to ${sizes.map((s) => s.join('x')).join(', ')} while ${noon.noonLog.mass} cells came down: the picture follows the window, the slide ends as the rules say`);
  await p.close();
  results.push(out);
  console.log(`${out.part}: ok`);
}

// ---- frame rate through the biggest noon slide of the season, at real speed ----------------------------------------
async function frameRate(browser, address, sizeName, results) {
  // The planner's last dawn with no charge fired: the thaw brings down all 16 cells left on the
  // mountain, through the forest and into the lodge. No slide of the season moves more snow.
  const M = savedAt(12, 'planner2');
  const p = await openPage(browser, address, sizeName, { save: M });
  const play = player(p, M, []);
  await play.start('continue');
  const noon = Season.pressNoon(M);
  assert.equal(noon.noonLog.mass, 16);
  await p.press('noon');
  await p.waitPhase('result', 180000);
  const fps = fpsOf(await p.pk(() => window.__pk.fpsLog.frames));
  const out = { part: `frame rate at ${sizeName}`, checks: [], fps, gl: await p.pk(() => window.__pk.fpsLog.gl), pixelRatio: await p.pk(() => window.__pk.pixelRatio()), firstFrameMs: p.firstFrameMs, loadMs: p.loadMs, problems: p.problems };
  assert.deepEqual(p.problems, [], `${out.part}: the console is clean`);
  await p.close();
  results.push(out);
  console.log(`${out.part}: ${fps.avgFps} fps avg, 1% low ${fps.low1Fps}, worst frame ${fps.worstMs} ms over ${fps.seconds} s, drawn at ${out.pixelRatio}x, first frame ${out.firstFrameMs} ms  (${out.gl})`);
}

// ---- run -------------------------------------------------------------------------------------------------------------
const file = arg('--file');
const url = arg('--url');
const server = file || url ? null : await serve();
const address = url || (file ? pathToFileURL(resolve(file)).href : `http://127.0.0.1:${server.address().port}${built ? '/index.html' : '/avalanche/index.html'}`);
// the graphics card through the system's own layer (Metal on a Mac), or software GL
const gpu = software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [`--use-angle=${process.platform === 'darwin' ? 'metal' : 'gl'}`, '--enable-gpu', '--ignore-gpu-blocklist'];
const browser = browserName === 'webkit'
  ? await webkit.launch()
  : await chromium.launch({ ...(browserName === 'chrome' ? { channel: 'chrome' } : {}), args: ['--mute-audio', ...gpu] });
const results = [];
const PLAYS = [['phone-390x844', 'touch'], ['desktop-1280x720', 'mouse'], ['desktop-1280x720', 'keys']];
const season = (names, sizeName, input, bot, spec, extras) => [names, () => playSeason(browser, address, { sizeName, input, bot, spec, extras }, results)];
const PARTS = [
  // the first season by the planner, through each way to play, with every side trip
  season('first one', 'phone-390x844', 'touch', 'planner2', FIRST_SEASON, { shots: true, retry: true, mute: true, confirm: true, settings: true, hurryAt: 7, credits: true, reloadAt: 6, again: true, expect: [105, true, 'gold'] }),
  season('first', 'desktop-1280x720', 'mouse', 'planner2', FIRST_SEASON, { shots: true, retry: true, mute: true, confirm: true, settings: true, quitAt: 9, credits: true, reloadResultAt: 10, again: true, expect: [105, true, 'gold'] }),
  season('first', 'desktop-1280x720', 'keys', 'planner2', FIRST_SEASON, { shots: true, retry: true, mute: true, confirm: true, settings: true, hurryAt: 8, quitAt: 4, credits: true, reloadAt: 11, again: true, expect: [105, true, 'gold'] }),
  // two winters by their seed, typed in, through each way to play
  ...SEEDS.flatMap((seed, k) => PLAYS.map(([sizeName, input], j) => season('winters', sizeName, input, 'planner2', winter(seed), { shots: j === 0, mute: k === 0 && j === 0, reloadAt: [5, 0, 9][j], reloadResultAt: j === 1 ? 12 : 0, practice: true, again: (k + j) % 2 === 0, another: (k + j) % 2 === 1 }))),
  // the grades: the solver's best line (gold, a perfect season), the player who looks at today
  // only (bronze, and a dawn to replay), and the players who lose the lodge (no medal)
  season('grades', 'desktop-1280x720', 'mouse', 'best', FIRST_SEASON, { shots: true, expect: [FIRST_SEASON.best, true, 'gold, perfect'], another: true }),
  season('grades', 'phone-390x844', 'touch', 'best', winter(SEEDS[1]), { shots: true, expect: [winter(SEEDS[1]).best, true, 'gold, perfect'], again: true }),
  season('grades', 'phone-390x844', 'touch', 'greedy', FIRST_SEASON, { shots: true, practice: true, another: true, expect: [68, true, 'bronze'] }),
  season('grades', 'desktop-1280x720', 'keys', 'idle', FIRST_SEASON, { shots: true, practice: true, again: true, expect: [29, false, 'none'] }),
  season('grades', 'desktop-1280x720', 'mouse', 'undercut', FIRST_SEASON, { practice: true, expect: [48, false, 'none'] }),
  season('grades', 'phone-390x844', 'touch', 'idle', winter(SEEDS[0]), { shots: true, practice: true }),
  ['menus', () => menus(browser, address, 'phone-390x844', 'touch', results)],
  ['menus', () => menus(browser, address, 'desktop-1280x720', 'mouse', results)],
  ['menus', () => menus(browser, address, 'desktop-1280x720', 'keys', results)],
  ['layout', () => layoutAt(browser, address, 'small-phone-360x640', results)],
  ['layout', () => layoutAt(browser, address, 'large-phone-430x932', results)],
  ['layout', () => layoutAt(browser, address, 'desktop-1920x1080', results)],
  ['layout', () => layoutAt(browser, address, 'ultrawide-3440x1440', results)],
  ['layout', () => layoutAt(browser, address, 'laptop-1366x768', results)],
  ['layout', () => layoutAt(browser, address, 'desktop-2560x1440', results)],
  ['layout', () => layoutAt(browser, address, 'small-window-1024x640', results)],
  ['resize', () => resizeMidSlide(browser, address, results)],
  ...Object.keys(SIZES).filter((name) => !arg('--sizes') || arg('--sizes').split(',').includes(name)).map((name) => ['fps', () => frameRate(browser, address, name, results)]),
];
let failed = null;
try {
  for (const [names, run] of PARTS) if (!only || names.split(' ').some((name) => only.split(',').includes(name))) await run();
} catch (err) {
  failed = err;
} finally {
  await browser.close();
  if (server) server.close();
}
writeFileSync(join(outDir, `results${only ? `-${only.replace(/,/g, '-')}` : ''}${file ? '-file' : url ? '-link' : built ? '-build' : ''}${software ? '-software' : ''}${browserName !== 'chromium' ? `-${browserName}` : ''}.json`), JSON.stringify({ address: file ? 'single file' : url ? 'link' : built ? 'the built folder, served' : 'served', browser: browserName, software, speed: SPEED, results }, null, 1));
if (failed) { console.error(failed); process.exit(1); }
console.log(`all ${results.length} parts passed; screenshots and results in ${outDir}`);
