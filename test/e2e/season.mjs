// Plays whole seasons of Powder Keg through the real page in headless Chromium:
// a planning bot and a greedy bot, by taps at 390x844 and by mouse and by
// keyboard at 1280x720, from the first screen to the season summary, with a
// teaching dawn played again, a reload in mid-season, mute, a lost lodge and
// Play again. After every charge, Noon and night the page is compared with the
// season module run alongside it: the whole saved season, every slide's size in
// every cell, and what is drawn (slabs, debris, trees, lift, lodge, closed runs).
// It also checks the layout at 360x640, 430x932, 1920x1080 and 3440x1440, a
// live resize in mid-slide, that the console stays clean, and it measures the
// frame rate through the biggest noon slide and the time to the first frame.
//   node test/e2e/season.mjs [--out <dir>] [--file <standalone.html>] [--url <address>] [--software]
//                            [--only seasons,one,lodge,layout,resize,fps] [--sizes <names for fps>] [--speed <n>]
// (`one` is the first of the seasons: the planner by taps, with every side trip)
// Needs Playwright: set HARNESS_PLAYWRIGHT to its folder, or install `playwright`.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { COLS, STEEP, N, MOUNTAIN, RUN_KEYS, cellIndex, cellName } from '../../src/rules.js';
import * as Season from '../../src/season.js';
import { shotsFor } from '../helpers/players.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.HARNESS_PLAYWRIGHT || 'playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const outDir = resolve(arg('--out') || join(root, 'dist/e2e-season'));
mkdirSync(outDir, { recursive: true });
const software = args.includes('--software');
const only = arg('--only');
const SPEED = Number(arg('--speed') || 8);
const START = STEEP * COLS;
const TOWER = MOUNTAIN.feat.indexOf('W');
const LODGE = MOUNTAIN.feat.indexOf('L');
const FOREST = MOUNTAIN.feat.map((f, i) => (f === 'T' ? i : -1)).filter((i) => i >= 0);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const SIZES = {
  'phone-390x844': { width: 390, height: 844, touch: true },
  'small-phone-360x640': { width: 360, height: 640, touch: true },
  'large-phone-430x932': { width: 430, height: 932, touch: true },
  'desktop-1280x720': { width: 1280, height: 720, touch: false },
  'desktop-1920x1080': { width: 1920, height: 1080, touch: false },
  'ultrawide-3440x1440': { width: 3440, height: 1440, touch: false },
};

function serve() {
  const server = createServer(async (req, res) => {
    try {
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
      const file = resolve(root, path || 'index.html');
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
function savedAt(dawn, bot, { noon = false, shots = [] } = {}) {
  const S = Season.newSeason();
  while (S.dawn < dawn && S.phase !== 'over') {
    for (const i of shotsFor(bot, S)) if (S.phase === 'dawn') Season.fire(S, i);
    if (S.phase === 'dawn') Season.pressNoon(S);
    Season.next(S);
  }
  for (const name of shots) Season.fire(S, cellIndex(name));
  if (noon) { for (const i of shotsFor(bot, S)) if (S.phase === 'dawn') Season.fire(S, i); if (S.phase === 'dawn') Season.pressNoon(S); }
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
  p.waitPhase = (want, ms = 120000) => page.waitForFunction((w) => w.includes(window.__pk.game.phase), [].concat(want), { timeout: ms });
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
      const ids = ['top', 'titlerow', 'goal', 'status', 'mute', 'restart', 'bar', 'forecast', 'noonview', 'tomorrow', 'charges', 'retrydawn', 'noon', 'keys', 'result', 'retry', 'next', 'intro', 'start', 'continue', 'summary', 'again', 'confirm', 'confirm-yes', 'confirm-no', 'banner', 'view'];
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
        clipped: ['intro', 'summary', 'confirm', 'result'].filter((id) => { const el = document.getElementById(id); return el.classList.contains('show') && el.scrollHeight > el.clientHeight + 1; }),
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
    for (const id of ['mute', 'restart', 'noon', 'noonview', 'tomorrow', 'retrydawn', 'retry', 'next', 'start', 'continue', 'again', 'confirm-yes', 'confirm-no']) {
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
        assert.ok(!inside(B.mute) && !inside(B.restart) && !inside(B.noonview) && !inside(B.tomorrow), `${where}: cell ${cellName(i)} is clear of the buttons`);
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
function player(p, M, log) {
  const { page, pk } = p;
  const ok = (label) => log.push(label);
  const where = () => `${p.sizeName} ${p.input} Dawn ${M.dawn}`;

  // the page's whole season equals the one run alongside it, and it is what is saved
  const same = async (label) => {
    // (a page that may not store anything, such as a sandboxed frame, keeps its season in memory only)
    const got = await pk(() => {
      const season = window.__pk.Season.serialize(window.__pk.game.S);
      if (!window.__pk.canSave()) return { season, saved: season, keys: ['powder-keg-season'] };
      return { season, saved: localStorage.getItem(window.__pk.saveKey), keys: Object.keys(localStorage) };
    });
    assert.equal(got.season, Season.serialize(M), `${where()} ${label}: the page's season is the rules' season`);
    assert.equal(got.saved, got.season, `${where()} ${label}: saved as it stands`);
    assert.deepEqual(got.keys, ['powder-keg-season'], `${where()} ${label}: nothing else is stored`);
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
        resting, inCell, lying: mass.lying(), moving: runs.length,
        slides: game.slides.map((s) => ({ kind: s.kind, starts: s.starts, flow: s.log.flow, stops: s.log.stops, released: s.log.released, tower: s.log.tower, lodge: s.log.lodge, buried: s.log.buried, forestLost: s.log.forestLost })),
      };
    });
    const s = M.state;
    const w = `${where()} ${label}`;
    assert.equal(got.moving, 0, `${w}: nothing still moving`);
    got.slabs.forEach((visible, i) => assert.equal(visible, s.snow[i] > 0, `${w}: slab on ${cellName(i)}`));
    got.cracks.forEach((visible, i) => assert.equal(visible, s.snow[i] === 2, `${w}: crack on ${cellName(i)}`));
    assert.equal(got.liftDown, s.towerDown > 0, `${w}: the lift on screen`);
    assert.equal(got.lodgeWrecked, s.lodgeHit, `${w}: the lodge on screen`);
    FOREST.forEach((cell, k) => assert.equal(got.treesDown[k], !s.forest[cell], `${w}: the trees of ${cellName(cell)}`));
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
    if (p.input === 'keys') await page.keyboard.press('Enter'); else await p.press(how);
    await p.waitPhase(['dawn', 'result']);
    await page.waitForTimeout(450);
    slides.length = 0;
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
    assert.ok(total.includes(`$${M.day.income}k of $9k today`) && total.includes(`Bank $${M.bank + M.day.income}k`), `${where()}: the result card says $${M.day.income}k (${total})`);
    assert.equal(await pk(() => document.querySelectorAll('#runs li:not(.shut)').length), M.day.open.length, `${where()}: runs shown open`);
    return noon;
  };

  // on from the result: the night and its storm, or the season's end
  api.next = async () => {
    const dawn = M.dawn;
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
    for (let k = 0; k < 4000; k++) {
      const v = await pk(() => ({ phase: window.__pk.game.phase, dark: window.__pk.world.dark, snowing: window.__pk.storm.level() }));
      if (v.phase === 'dawn') break;
      dark = Math.max(dark, v.dark);
      snowing = Math.max(snowing, v.snowing);
      await page.waitForTimeout(25);
    }
    await p.waitPhase('dawn');
    assert.ok(dark > 0.9, `${where()}: the night got dark (${dark.toFixed(2)})`);
    const loads = step.to.snow.some((v, i) => v > Math.min(step.from.snow[i], v));
    if (loads) assert.ok(snowing > 0.3, `${where()}: snow fell in the night (${snowing.toFixed(2)})`);
    api.nightSeen = { dark, snowing };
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

// A whole season by one bot through one input. `extras` adds the side trips.
async function playSeason(browser, address, { sizeName, input, bot, extras = {} }, results) {
  const out = { part: `${bot} by ${input} at ${sizeName}`, checks: [] };
  const p = await openPage(browser, address, sizeName, { speed: SPEED });
  p.input = input;
  const { page, pk } = p;
  const M = Season.newSeason();
  const play = player(p, M, out.checks);
  const tag = `${bot}-${input}`;

  // ---- the first screen ---------------------------------------------------------------------------------
  assert.equal(await p.phase(), 'intro');
  const canSave = await pk(() => window.__pk.canSave());
  if (!canSave) {
    // nothing can be kept here: the first screen says so, and the reloads are left out
    assert.match(await p.text('saved'), /cannot save here/);
    extras = { ...extras, reloadAt: 0, reloadResultAt: 0 };
    play.ok('this page may not store anything (a sandboxed frame): the first screen says so; the season is kept in memory and the reloads are left out');
  }
  assert.equal(await pk(() => window.__pk.audio.ctx), null, 'no sound before the first input');
  await p.layout('first screen');
  if (extras.shots) await p.shot(`${tag}-01-first-screen`);
  await play.start();
  assert.equal(await pk(() => window.__pk.audio.ctx && window.__pk.audio.ctx.state), 'running', 'sound starts with the first input');
  const first = await p.layout('Dawn 1');
  out.cell = `${first.cellW} x ${first.cellH}`;
  await play.same('at the start');
  await play.drawn('at the start', []);
  play.ok(`first screen and Dawn 1: everything inside the window, 20 start cells ${out.cell} px, sound only after the first input`);

  // ---- a teaching dawn played wrong and again ----------------------------------------------------------------
  if (extras.retry) {
    await play.fire(cellIndex('D3')); // top first: two cells onto the Blue run
    assert.match(await p.text('goal'), /Blue is closed today.*Retry/);
    assert.equal(await pk(() => window.__pk.world.runs.b.cross.visible), true);
    if (extras.shots) await p.shot(`${tag}-02-dawn1-wrong`);
    await p.layout('Dawn 1 gone wrong');
    await play.retry('retrydawn');
    play.ok('Dawn 1: top first buries Blue, the coach says Retry, Retry gives the dawn back');
  }

  const saw = { tomorrow: false, noonView: false, mute: false, reload: false, confirm: false, liftOut: false, lodge: false };
  while (M.phase !== 'over') {
    const dawn = M.dawn;
    // Dawn 2 once the careless way: straight to Noon, into the lift, then Retry from the result
    if (dawn === 2 && extras.retry && !saw.dawn2) {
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
    if (dawn === 1 && extras.shots) {
      const pt = await p.cellPoint(cellIndex('D3'));
      if (input === 'touch') await p.tapAt(pt.x, pt.y); else if (input === 'mouse') await page.mouse.move(pt.x, pt.y); else await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(350);
      await p.shot(`${tag}-04-dawn1-preview`);
      if (input === 'touch') await p.tapAt(p.size.width * 0.5, (await p.cellPoint(TOWER)).y); // tap off the slope: the preview goes
    }
    // the views: what noon does as the board stands, and the dawn that would follow
    if (dawn === 2 && !saw.noonView) {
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
    if (Season.carriesOver(M, dawn) && (dawn === 3 || dawn === 8)) {
      const tm = Season.tomorrow(M);
      await play.view('tomorrow');
      assert.equal(await pk(() => window.__pk.game.view), 'tomorrow');
      if (!tm.lodge) {
        const shown = await pk(() => ({ slabs: window.__pk.world.slabs.map((s) => s.state), text: document.getElementById('status').textContent }));
        assert.deepEqual(shown.slabs, tm.state.snow.slice(0, START), `Dawn ${dawn}: the Tomorrow view shows tomorrow's snow`);
        assert.ok(shown.text.includes(`today pays $${tm.income}k`), shown.text);
      } else {
        assert.match(await p.text('status'), /no tomorrow/i);
      }
      await p.layout('Tomorrow view');
      if (extras.shots) await p.shot(`${tag}-06-dawn${dawn}-tomorrow`);
      await play.view('tomorrow');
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
      if (input === 'keys') await page.keyboard.press('r'); else await p.press('restart');
      await page.waitForTimeout(450);
      assert.ok(await pk(() => document.getElementById('confirm').classList.contains('show')), 'restart asks first');
      await p.layout('restart question');
      if (extras.shots) await p.shot(`${tag}-07-restart-question`);
      if (input === 'keys') await page.keyboard.press('Escape'); else await p.press('confirm-no');
      await page.waitForTimeout(450);
      await play.same('after Keep playing');
      play.ok('restart asks first; Keep playing changes nothing');
    }

    const shots = shotsFor(bot, M);
    for (let k = 0; k < shots.length; k++) {
      if (M.phase !== 'dawn') break;
      await play.fire(shots[k]);
      // a reload in the middle of a dawn: Continue brings back the same mountain
      if (dawn === extras.reloadAt && k === 0 && !saw.reload) {
        saw.reload = true;
        await p.reload();
        assert.equal(await p.phase(), 'intro');
        assert.match(await p.text('saved'), new RegExp(`Dawn ${dawn} of 12, \\$${M.bank}k banked`));
        await p.layout('first screen with a saved season');
        if (extras.shots) await p.shot(`${tag}-08-continue`);
        await play.start('continue');
        play.slides.length = 0;
        // the mountain is drawn again from the saved season: the piles are the rules' piles now
        await play.same('after reload and Continue');
        await play.drawn('after reload and Continue', []);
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
    await p.layout(`Dawn ${dawn} result`);
    if (extras.shots && (dawn === 3 || dawn === 8 || M.state.lodgeHit)) await p.shot(`${tag}-09-dawn${dawn}-result`);
    // a reload on the result card: the day stands
    if (dawn === extras.reloadResultAt) {
      await p.reload();
      await play.start('continue');
      assert.equal(await p.phase(), 'result');
      await play.same('after reload on the result');
      assert.ok((await p.text('total')).includes(`$${M.day.income}k of $9k today`));
      play.ok(`reload on Dawn ${dawn}'s result card: Continue shows the same result`);
    }
    const step = await play.next();
    if (!step.over && extras.shots && (dawn === 3 || dawn === 7)) await p.shot(`${tag}-10-dawn${M.dawn}-first-light`);
  }

  // ---- the season's end -------------------------------------------------------------------------------------
  const sum = Season.summary(M);
  assert.equal(await p.phase(), 'over');
  assert.match(await p.text('sumbank'), new RegExp(`Banked \\$${sum.bank}k of \\$108k possible`));
  assert.match(await p.text('sumtitle'), sum.lodgeStands ? /The lodge stands/ : new RegExp(`lost at Dawn ${sum.lostAt}`));
  assert.equal(await pk(() => document.querySelectorAll('#sumdays li').length), 12);
  assert.equal(await pk(() => document.querySelectorAll('#sumdays li.unplayed').length), 12 - sum.played);
  await p.layout('season summary');
  await p.shot(`${tag}-11-summary`);
  out.bank = sum.bank;
  out.lodge = sum.lodgeStands ? 'stands' : `lost at Dawn ${sum.lostAt}`;
  out.days = sum.days.map((d) => (d.lodgeLost ? 'L' : d.income)).join(' ');
  play.ok(`season played to the summary: banked $${sum.bank}k of $108k, lodge ${out.lodge} (${out.days})`);
  if (extras.expect) assert.deepEqual([sum.bank, sum.lodgeStands], extras.expect, `${out.part}: the season's result`);
  assert.equal(saw.tomorrow, true);

  // ---- Play again --------------------------------------------------------------------------------------------
  if (extras.again) {
    const fresh = Season.newSeason();
    if (input === 'keys') await page.keyboard.press('Enter'); else await p.press('again');
    await p.waitPhase('dawn');
    await page.waitForTimeout(500);
    const again = player(p, fresh, out.checks);
    await again.same('after Play again');
    await again.drawn('after Play again', []);
    await p.layout('Dawn 1 after Play again');
    assert.equal(await p.text('bank'), '$0k');
    // and the restart button, this time for real: a charge, then start again
    await again.fire(cellIndex('E4'));
    if (input === 'keys') {
      // on a teaching dawn R is Retry
      await again.retry();
    } else {
      await p.press('restart');
      await page.waitForTimeout(450);
      await p.press('confirm-yes');
      await p.waitPhase('dawn');
      await page.waitForTimeout(500);
      await player(p, Season.newSeason(), out.checks).same('after Start again');
    }
    play.ok('Play again starts a new season at Dawn 1; Start again does too');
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
  console.log(`${out.part}: ok  $${out.bank}k, lodge ${out.lodge}  [${out.days}]`);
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
  await play.start();
  const first = await p.layout('Dawn 1');
  await p.shot('02-dawn1');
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
  M = savedAt(12, 'planner2', { noon: true });
  p = await openPage(browser, address, sizeName, { speed: SPEED, save: M });
  play = player(p, M, out.checks);
  await play.start('continue');
  assert.equal(await p.phase(), 'result');
  await p.page.waitForTimeout(700);
  await p.layout('Dawn 12 result');
  await p.shot('07-dawn12-result');
  await play.next();
  await p.layout('season summary');
  await p.shot('08-summary');
  out.problems.push(...p.problems);
  await p.close();
  out.cell = `${first.cellW} x ${first.cellH}`;
  assert.deepEqual(out.problems, [], `${out.part}: the console is clean`);
  out.checks.push(`first screen, Dawn 1, result, night, Dawn 8 with both views, last result and summary: all inside the window; start cells ${out.cell} px`);
  results.push(out);
  console.log(`${out.part}: ok  cells ${out.cell} px`);
}

async function resizeMidSlide(browser, address, results) {
  const out = { part: 'live resize in mid-slide at 1280x720', checks: [] };
  const M = savedAt(6, 'idle'); // the idle player's Dawn 6: 14 cells at noon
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
  out.checks.push(`resized to ${sizes.map((s) => s.join('x')).join(', ')} while 14 cells came down: the picture follows the window, the slide ends as the rules say`);
  await p.close();
  results.push(out);
  console.log(`${out.part}: ok`);
}

// ---- frame rate through the biggest noon slide of the season, at real speed ----------------------------------------
async function frameRate(browser, address, sizeName, results) {
  const M = savedAt(6, 'idle'); // 14 cells let go at noon and take the lift out: the most snow any of the bots' seasons moves
  const p = await openPage(browser, address, sizeName, { save: M });
  const play = player(p, M, []);
  await play.start('continue');
  const noon = Season.pressNoon(M);
  assert.equal(noon.noonLog.mass, 14);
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
const address = url || (file ? pathToFileURL(resolve(file)).href : `http://127.0.0.1:${server.address().port}/avalanche/index.html`);
const browser = await chromium.launch({ args: ['--mute-audio', ...(software ? [] : ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'])] });
const results = [];
const PARTS = [
  ['seasons one', () => playSeason(browser, address, { sizeName: 'phone-390x844', input: 'touch', bot: 'planner2', extras: { shots: true, retry: true, mute: true, confirm: true, reloadAt: 6, again: true, expect: [101, true] } }, results)],
  ['seasons', () => playSeason(browser, address, { sizeName: 'phone-390x844', input: 'touch', bot: 'greedy', extras: { expect: [65, true] } }, results)],
  ['seasons', () => playSeason(browser, address, { sizeName: 'desktop-1280x720', input: 'mouse', bot: 'planner2', extras: { shots: true, retry: true, mute: true, confirm: true, reloadResultAt: 5, again: true, expect: [101, true] } }, results)],
  ['seasons', () => playSeason(browser, address, { sizeName: 'desktop-1280x720', input: 'mouse', bot: 'greedy', extras: { expect: [65, true] } }, results)],
  ['seasons', () => playSeason(browser, address, { sizeName: 'desktop-1280x720', input: 'keys', bot: 'planner2', extras: { shots: true, retry: true, mute: true, confirm: true, reloadAt: 9, again: true, expect: [101, true] } }, results)],
  ['seasons', () => playSeason(browser, address, { sizeName: 'desktop-1280x720', input: 'keys', bot: 'greedy', extras: { expect: [65, true] } }, results)],
  // the players that lose the lodge: solving only today (by taps), firing nothing (by keys), always the top (by mouse)
  ['lodge', () => playSeason(browser, address, { sizeName: 'phone-390x844', input: 'touch', bot: 'planner', extras: { shots: true, again: true, expect: [65, false] } }, results)],
  ['lodge', () => playSeason(browser, address, { sizeName: 'desktop-1280x720', input: 'keys', bot: 'idle', extras: { shots: true, expect: [24, false] } }, results)],
  ['lodge', () => playSeason(browser, address, { sizeName: 'desktop-1280x720', input: 'mouse', bot: 'topdown', extras: { expect: [27, false] } }, results)],
  ['layout', () => layoutAt(browser, address, 'small-phone-360x640', results)],
  ['layout', () => layoutAt(browser, address, 'large-phone-430x932', results)],
  ['layout', () => layoutAt(browser, address, 'desktop-1920x1080', results)],
  ['layout', () => layoutAt(browser, address, 'ultrawide-3440x1440', results)],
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
writeFileSync(join(outDir, `results${only ? `-${only.replace(/,/g, '-')}` : ''}${file ? '-file' : url ? '-link' : ''}${software ? '-software' : ''}.json`), JSON.stringify({ address: file ? 'single file' : url ? 'link' : 'served', software, speed: SPEED, results }, null, 1));
if (failed) { console.error(failed); process.exit(1); }
console.log(`all ${results.length} parts passed; screenshots and results in ${outDir}`);
