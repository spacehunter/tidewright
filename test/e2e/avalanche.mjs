// Plays the avalanche demo by taps in headless Chromium at three phone sizes
// (touch) and on a desktop (mouse): first screen, preview, three charges, Noon,
// result, Retry, the near miss and the hit, mute. Checks what is shown against
// the rules module, that nothing is off screen, zooms, scrolls or gets selected,
// that the console stays clean, that sound really comes out, and measures the
// frame rate over the whole noon sequence.
//   node test/e2e/avalanche.mjs [--out <dir>] [--file <standalone.html>] [--url <address>] [--software] [--only <profile>]
// Needs Playwright: set HARNESS_PLAYWRIGHT to its folder, or install `playwright`.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import {
  COLS, STEEP, N, MOUNTAIN, cellIndex, fireCharge, noonStarts, openResort,
} from '../../src/rules.js';
import { TEACHING, teachingState } from '../../src/content.js';
import { BLOCKS_PER_CELL } from '../../avalanche/src/slideplan.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.HARNESS_PLAYWRIGHT || 'playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const outDir = resolve(arg('--out') || join(root, 'dist/e2e-avalanche'));
mkdirSync(outDir, { recursive: true });
const software = args.includes('--software');

const PROFILES = [
  { name: 'phone-390x844', width: 390, height: 844, touch: true },
  { name: 'small-phone-360x640', width: 360, height: 640, touch: true },
  { name: 'large-phone-430x932', width: 430, height: 932, touch: true },
  { name: 'desktop-1280x720', width: 1280, height: 720, touch: false },
].filter((p) => !arg('--only') || p.name.includes(arg('--only')));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const TOWER = MOUNTAIN.feat.indexOf('W');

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

// what the rules say a line of play does
function expected(shots, withNoon = true) {
  const s = teachingState(TEACHING[2]);
  const slides = [];
  const buried = [];
  for (const name of shots) {
    const log = fireCharge(s, cellIndex(name));
    slides.push({ kind: 'charge', log });
    for (const k of log.buried) if (!buried.includes(k)) buried.push(k);
  }
  if (!withNoon) return { state: s, slides };
  const starts = noonStarts(s);
  const day = openResort(s, 'sun', buried);
  if (day.noonLog) slides.push({ kind: 'noon', log: day.noonLog, starts });
  return { state: s, slides, day };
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

async function play(browser, address, profile, results) {
  const context = await browser.newContext({
    viewport: { width: profile.width, height: profile.height },
    deviceScaleFactor: profile.touch ? 3 : 1, // a phone's 3x screen; the page caps what it draws at 2x
    hasTouch: profile.touch,
    isMobile: profile.touch,
  });
  const page = await context.newPage();
  const problems = [];
  const requests = [];
  // On software GL, Chromium itself reads every WebGL canvas back to show it and logs
  // "GPU stall due to ReadPixels" for any page (a bare canvas that only clears does it too).
  // That one message is not the page's, so the software run leaves it out; nothing else is.
  const notOurs = (text) => software && /GL Driver Message .*GPU stall due to ReadPixels/.test(text);
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !notOurs(m.text())) problems.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  page.on('request', (r) => requests.push(r.url()));
  const shot = (name) => page.screenshot({ path: join(outDir, `${profile.name}-${name}.png`) });
  const pk = (fn, a) => page.evaluate(fn, a);
  const tapAt = (x, y) => (profile.touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  const tapCell = async (name) => { const p = await pk((i) => window.__pk.cellPoint(i), cellIndex(name)); await tapAt(p.x, p.y); };
  const press = (id) => (profile.touch ? page.locator(id).tap() : page.locator(id).click());
  const phase = () => pk(() => window.__pk.game.phase);
  const waitPhase = (want, ms = 60000) => page.waitForFunction((w) => window.__pk.game.phase === w, want, { timeout: ms });
  const statusText = () => pk(() => document.getElementById('status').textContent);
  const out = { profile: profile.name, checks: [] };
  const ok = (label) => out.checks.push(label);

  const t0 = Date.now();
  await page.goto(address);
  await page.waitForFunction(() => window.__pk && window.__pk.now() > 0.2, null, { timeout: 20000 });
  out.loadMs = Date.now() - t0;
  out.gl = await pk(() => window.__pk.fpsLog.gl);
  await page.waitForTimeout(500);

  // ---- first screen ---------------------------------------------------------------------
  const layout = async (label) => {
    const info = await pk(() => {
      const box = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
      const cells = [];
      for (let i = 0; i < 35; i++) cells.push(window.__pk.cellPoint(i));
      return {
        w: window.innerWidth, h: window.innerHeight,
        scroll: [window.scrollX, window.scrollY, document.documentElement.scrollWidth, document.documentElement.scrollHeight],
        scale: window.visualViewport ? window.visualViewport.scale : 1,
        selection: String(window.getSelection()),
        top: box('top'), bar: box('bar'), mute: box('mute'), noon: box('noon'), goal: box('goal'), status: box('status'), result: box('result'), retry: box('retry'),
        canvas: box('view'), cells,
        resultShown: document.getElementById('result').classList.contains('show'),
      };
    });
    const inside = (b, name) => assert.ok(b.l >= -0.5 && b.t >= -0.5 && b.r <= info.w + 0.5 && b.b <= info.h + 0.5, `${profile.name} ${label}: ${name} is on screen`);
    for (const name of ['top', 'mute', 'goal', 'status']) inside(info[name], name);
    if (info.resultShown) { inside(info.result, 'result'); inside(info.retry, 'retry'); } else { inside(info.bar, 'bar'); inside(info.noon, 'noon'); }
    assert.deepEqual(info.scroll, [0, 0, info.w, info.h], `${profile.name} ${label}: the page does not scroll`);
    assert.equal(info.scale, 1, `${profile.name} ${label}: no zoom`);
    assert.equal(info.selection, '', `${profile.name} ${label}: nothing selected`);
    assert.ok(Math.abs(info.canvas.w - info.w) < 1 && Math.abs(info.canvas.h - info.h) < 1, `${profile.name} ${label}: the canvas fills the window`);
    return info;
  };
  const first = await layout('first screen');
  // every start cell is on screen, clear of the text above and the bar below, and big enough for a finger
  for (let i = 0; i < STEEP * COLS; i++) {
    const p = first.cells[i];
    assert.ok(p.x > 8 && p.x < first.w - 8 && p.y > first.status.b - 4 && p.y < first.bar.t + 26, `${profile.name}: start cell ${i} is clear of the page (${Math.round(p.x)}, ${Math.round(p.y)})`);
    assert.equal(await pk(([x, y]) => window.__pk.cellAt(x, y), [p.x, p.y]), i, `${profile.name}: a tap on cell ${i} lands on it`);
  }
  out.cellWidthPx = +(first.cells[1].x - first.cells[0].x).toFixed(1);
  out.cellHeightPx = +(first.cells[5].y - first.cells[0].y).toFixed(1);
  assert.ok(out.cellWidthPx >= 44 && out.cellHeightPx >= 44, `${profile.name}: cells are at least 44 px (${out.cellWidthPx} x ${out.cellHeightPx})`);
  assert.ok(first.cells[TOWER].y < first.bar.t + 30, `${profile.name}: the lift tower is above the bar`);
  assert.ok(first.mute.w >= 44 && first.noon.h >= 44, `${profile.name}: buttons are finger sized`);
  ok(`first screen: everything on screen, 20 start cells tappable (${out.cellWidthPx} x ${out.cellHeightPx} px each)`);
  assert.equal(await pk(() => window.__pk.audio.ctx), null, `${profile.name}: no sound before the first tap`);
  await shot('1-first');

  // ---- preview ------------------------------------------------------------------------------
  if (!profile.touch) {
    const p = first.cells[cellIndex('B1')];
    await page.mouse.move(p.x, p.y);
    await page.waitForTimeout(250);
    assert.match(await statusText(), /hits the lift/, `${profile.name}: hovering the red previews noon`);
    await page.mouse.move(first.w - 30, first.h / 2);
    ok('mouse hover previews a slide');
  }
  await tapCell('B1');
  await page.waitForTimeout(350);
  assert.equal(await pk(() => window.__pk.game.selected), cellIndex('B1'));
  assert.match(await statusText(), /At noon 5 cells let go.*hits the lift.*Tap again/, `${profile.name}: the red's preview says it hits the lift`);
  assert.equal(await pk(() => window.__pk.audio.ctx && window.__pk.audio.ctx.state), 'running', `${profile.name}: sound starts with the first tap`);
  await shot('2-preview-noon');
  await tapCell('C3'); // settled snow: nothing to fire, and the preview goes
  await page.waitForTimeout(200);
  assert.equal(await pk(() => window.__pk.game.selected), -1);
  assert.match(await statusText(), /Settled snow/);
  // a quick double tap on empty snow must not zoom the page
  const empty = first.cells[cellIndex('A3')];
  await tapAt(empty.x, empty.y); await tapAt(empty.x, empty.y);
  await layout('after a double tap');
  ok('preview: the red shows the slide into the lift; settled snow and double taps do nothing');

  // ---- sound levels while it plays -------------------------------------------------------------
  const levels = {};
  const listen = async (ms) => { let best = -200; const end = Date.now() + ms; while (Date.now() < end) { const v = await pk(() => window.__pk.audio.level()); if (v !== null && v > best) best = v; await page.waitForTimeout(40); } return +best.toFixed(1); };
  levels.dawn = await listen(900);

  // what is drawn must be what the rules say: compare the page with the rules module
  const compare = async (want, label) => {
    const got = await pk(() => ({
      snow: window.__pk.game.state.snow, debris: window.__pk.game.state.debris, charges: window.__pk.game.state.charges, towerDown: window.__pk.game.state.towerDown,
      slides: window.__pk.game.slides.map((s) => ({ kind: s.kind, flow: s.log.flow, stops: s.log.stops, released: s.log.released, tower: s.log.tower, buried: s.log.buried })),
      slabs: window.__pk.world.slabs.map((s) => s.mesh.visible),
      resting: (() => { const n = new Array(35).fill(0); let off = 0; for (const b of window.__pk.fx.restingBlocks) { if (b.cell < 0) off += 1; else n[b.cell] += 1; } return { n, off, inCell: window.__pk.fx.restingBlocks.every((b) => b.cell < 0 || (Math.floor(b.v) === Math.floor(b.cell / 5) && Math.floor(b.u) === b.cell % 5)) }; })(),
      moving: window.__pk.runs.length,
      liftDown: window.__pk.world.lift.down,
    }));
    assert.deepEqual(got.snow, want.state.snow, `${profile.name} ${label}: snow`);
    assert.deepEqual(got.debris, want.state.debris, `${profile.name} ${label}: debris`);
    assert.equal(got.slides.length, want.slides.length, `${profile.name} ${label}: number of slides shown`);
    const entered = new Array(N).fill(0);
    let mass = 0;
    want.slides.forEach((w, k) => {
      const g = got.slides[k];
      assert.equal(g.kind, w.kind);
      assert.deepEqual(g.flow, w.log.flow, `${profile.name} ${label}: slide ${k + 1} size in every cell`);
      assert.deepEqual(g.stops, w.log.stops, `${profile.name} ${label}: slide ${k + 1} stops`);
      assert.deepEqual(g.released, w.log.released, `${profile.name} ${label}: slide ${k + 1} cells that let go`);
      for (let i = STEEP * COLS; i < N; i++) if (w.log.flow[i] > 0) entered[i] += 1;
      mass += w.log.mass;
    });
    // the slabs on the slope are the snow the rules hold; the debris lies where slides went, cell for cell
    got.slabs.forEach((visible, i) => assert.equal(visible, want.state.snow[i] > 0, `${profile.name} ${label}: slab on cell ${i}`));
    assert.equal(got.moving, 0, `${profile.name} ${label}: nothing still moving`);
    for (let i = STEEP * COLS; i < N; i++) assert.equal(got.resting.n[i] > 0, entered[i] > 0, `${profile.name} ${label}: debris drawn in cell ${i}`);
    assert.ok(got.resting.inCell, `${profile.name} ${label}: every block lies inside the cell it stopped in`);
    assert.equal(got.resting.n.reduce((a, b) => a + b, 0) + got.resting.off, mass * BLOCKS_PER_CELL, `${profile.name} ${label}: every block that let go has come to rest`);
    assert.equal(got.liftDown, want.state.towerDown > 0, `${profile.name} ${label}: the lift on screen`);
    return got;
  };

  // ---- the good line: three charges, then noon dies one cell above the tower ----------------------
  const good = ['B4', 'D4', 'E2'];
  for (let k = 0; k < good.length; k++) {
    await tapCell(good[k]);
    await page.waitForTimeout(250);
    assert.match(await statusText(), /Tap again to fire/);
    if (k === 0) await shot('3-preview-charge');
    await tapCell(good[k]);
    if (k === 0) { levels.charge = await listen(700); await shot('4-charge'); }
    await waitPhase('dawn');
    assert.equal(await pk(() => window.__pk.game.state.charges), 2 - k);
    await compare(expected(good.slice(0, k + 1), false), `after charge ${k + 1}`);
  }
  await tapCell('B1');
  await page.waitForTimeout(300);
  assert.match(await statusText(), /stops one cell above the lift/, `${profile.name}: the red's preview now stops short`);
  await shot('5-preview-noon-short');
  await layout('before noon');
  await press('#noon');
  await page.waitForFunction(() => window.__pk.runs.length > 0, null, { timeout: 20000 });
  const noonLevels = [];
  const liftBefore = await pk(() => window.__pk.world.lift.phase);
  let n = 0;
  while ((await phase()) !== 'result') {
    noonLevels.push(await pk(() => window.__pk.audio.level()));
    n += 1;
    await page.waitForTimeout(100);
    assert.ok(n < 600, 'noon ends');
  }
  levels.noonPeak = +Math.max(...noonLevels).toFixed(1);
  levels.noonQuietest = +Math.min(...noonLevels.slice(20)).toFixed(1);
  await page.waitForTimeout(900);
  const wantGood = expected(good);
  const gotGood = await compare(wantGood, 'good noon');
  assert.ok(wantGood.day.noonLog.stops.includes(TOWER - COLS) && !wantGood.day.noonLog.tower, 'the rules: noon dies one cell above the tower');
  assert.equal(gotGood.resting.n[TOWER], 0, `${profile.name}: no snow drawn in the tower's cell`);
  assert.equal(gotGood.resting.n[TOWER - COLS], BLOCKS_PER_CELL, `${profile.name}: one cell of snow lies in the cell above the tower`);
  assert.ok((await pk(() => window.__pk.world.lift.phase)) > liftBefore + 3, `${profile.name}: the lift kept turning through noon`);
  assert.equal(await pk(() => document.getElementById('headline').textContent), 'The lift is turning. Every run is open.');
  assert.match(await pk(() => document.getElementById('detail').textContent), /died one cell above the tower/);
  assert.match(await pk(() => document.getElementById('total').textContent), /\$9k of \$9k/);
  assert.equal(await pk(() => document.querySelectorAll('#runs li.shut').length), 0);
  out.nearMiss = fpsOf(await pk(() => window.__pk.fpsLog.frames));
  await page.waitForTimeout(700);
  {
    const info = await layout('near-miss result');
    const t = info.cells[TOWER];
    assert.ok(t.y < info.result.t - 4 || t.x < info.result.l - 4, `${profile.name}: the tower is clear of the result card`);
  }
  out.pixelRatio = await pk(() => window.__pk.pixelRatio());
  await layout('near-miss result');
  await shot('7-result-near-miss');
  ok('good line (B4, D4, E2, Noon): every slide matches the rules cell for cell; noon dies in B6; lift turning; $9k');

  // ---- mute -------------------------------------------------------------------------------------------
  levels.afterNoon = await listen(600);
  await press('#mute');
  await page.waitForTimeout(350);
  assert.equal(await pk(() => document.getElementById('mute').getAttribute('aria-pressed')), 'true');
  levels.muted = await listen(500);
  assert.ok(levels.muted < -100, `${profile.name}: mute silences everything (${levels.muted} dBFS)`);
  await shot('8-muted');
  await press('#mute');
  await page.waitForTimeout(350);
  levels.unmuted = await listen(600);
  assert.ok(levels.unmuted > -60, `${profile.name}: sound comes back (${levels.unmuted} dBFS)`);
  ok(`mute: ${levels.muted} dBFS muted, ${levels.unmuted} dBFS back on`);

  // ---- retry, then a careless dawn: straight to noon, into the lift ---------------------------------------
  await press('#retry');
  await waitPhase('dawn');
  await page.waitForTimeout(900); // the bar slides back in
  await compare({ state: teachingState(TEACHING[2]), slides: [] }, 'after retry');
  assert.equal(await pk(() => window.__pk.game.state.charges), 3);
  await layout('after retry');
  ok('retry: the dawn is back as it started');
  await press('#noon');
  await page.waitForFunction(() => window.__pk.runs.length > 0, null, { timeout: 20000 });
  const hitLevels = [];
  n = 0;
  while ((await phase()) !== 'result') {
    hitLevels.push(await pk(() => window.__pk.audio.level()));
    n += 1;
    await page.waitForTimeout(100);
    assert.ok(n < 600, 'noon ends');
  }
  levels.hitPeak = +Math.max(...hitLevels).toFixed(1);
  await page.waitForTimeout(900);
  const wantBad = expected([]);
  const gotBad = await compare(wantBad, 'careless noon');
  assert.ok(wantBad.day.noonLog.tower && wantBad.day.income === 0, 'the rules: a careless noon reaches the tower');
  assert.ok(gotBad.resting.n[TOWER] > 0 && gotBad.resting.off > 0, `${profile.name}: snow drawn on the tower and beyond it`);
  assert.equal(await pk(() => document.getElementById('headline').textContent), 'The lift is down.');
  assert.match(await pk(() => document.getElementById('total').textContent), /\$0k of \$9k/);
  assert.equal(await pk(() => document.querySelectorAll('#runs li.shut').length), 3);
  const stoppedAt = await pk(() => window.__pk.world.lift.phase);
  await page.waitForTimeout(500);
  assert.equal(await pk(() => window.__pk.world.lift.phase), stoppedAt, `${profile.name}: the lift has stopped`);
  out.hit = fpsOf(await pk(() => window.__pk.fpsLog.frames));
  await layout('hit result');
  await shot('10-result-hit');
  ok('careless dawn (Noon at once): the slide matches the rules, reaches the tower with 2; lift down and stopped; $0k');

  // ---- retry, then the wrong charge: firing the red brings it down on the lift at dawn ----------------------
  if (profile.name === PROFILES[0].name || !profile.touch) {
    await press('#retry');
    await waitPhase('dawn');
    await page.waitForTimeout(900); // the camera comes back down to the dawn view
    await tapCell('B1'); await page.waitForTimeout(250); await tapCell('B1');
    await waitPhase('result');
    await page.waitForTimeout(900);
    const wantShot = expected(['B1']);
    await compare(wantShot, 'charge on the red');
    assert.equal(await pk(() => document.getElementById('headline').textContent), 'The lift is down.');
    await shot('11-result-charge-on-red');
    ok('a charge on the red: same slide as the rules, lift down, the day ends there');
    // and a line that buries a run: E2 first carries three cells onto the Blue run
    await press('#retry');
    await waitPhase('dawn');
    await page.waitForTimeout(900); // the camera comes back down to the dawn view
    for (const c of ['E2', 'B3']) { await tapCell(c); await page.waitForTimeout(250); await tapCell(c); await waitPhase('dawn'); }
    await press('#noon');
    await waitPhase('result');
    await page.waitForTimeout(900);
    const wantBlue = expected(['E2', 'B3']);
    await compare(wantBlue, 'E2 first');
    assert.deepEqual(wantBlue.day.closed, ['b']);
    assert.match(await pk(() => document.getElementById('total').textContent), /\$6k of \$9k/);
    assert.match(await pk(() => document.getElementById('detail').textContent), /2 cells above the tower.*Blue is buried/);
    await shot('12-result-blue-buried');
    ok('E2 first, B3, Noon: Blue buried, noon dies two cells above the tower, $6k: all as the rules say');
  }

  // ---- a desktop window can be resized while it runs ------------------------------------------------------
  if (!profile.touch) {
    for (const [w, h] of [[900, 600], [640, 900], [1600, 700], [profile.width, profile.height]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(350);
      const info = await layout(`resized to ${w}x${h}`);
      for (let i = 0; i < 35; i++) assert.ok(info.cells[i].x > 0 && info.cells[i].x < w && info.cells[i].y > 0 && info.cells[i].y < h, `resized to ${w}x${h}: cell ${i} on screen`);
    }
    ok('live resize: 900x600, 640x900, 1600x700 and back, board stays on screen');
  }

  out.levels = levels;
  out.problems = problems;
  out.requests = requests.length;
  assert.deepEqual(problems, [], `${profile.name}: console is clean`);
  // no network: the single file asks for nothing but itself, the served page only for its own files
  const origin = new URL(address).origin;
  if (address.startsWith('file:') || arg('--url')) assert.equal(requests.length, 1, `${profile.name}: one request, the page itself`);
  else assert.ok(requests.every((r) => new URL(r).origin === origin), `${profile.name}: no request leaves the page's own folder`);
  // leave nothing running or sounding
  await pk(() => window.__pk.audio.stop());
  await context.close();
  results.push(out);
  console.log(`${profile.name}: ok  near miss ${out.nearMiss.avgFps} fps (1% low ${out.nearMiss.low1Fps}), hit ${out.hit.avgFps} fps (1% low ${out.hit.low1Fps}), ${out.gl}`);
}

const file = arg('--file');
const url = arg('--url');
const server = file || url ? null : await serve();
const address = url || (file ? pathToFileURL(resolve(file)).href : `http://127.0.0.1:${server.address().port}/avalanche/index.html`);
const browser = await chromium.launch({ args: ['--mute-audio', ...(software ? [] : ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'])] });
const results = [];
let failed = null;
try {
  for (const profile of PROFILES) await play(browser, address, profile, results);
} catch (err) {
  failed = err;
} finally {
  await browser.close();
  if (server) server.close();
}
writeFileSync(join(outDir, 'results.json'), JSON.stringify({ address: file ? 'single file' : url ? 'link' : 'served', software, results }, null, 1));
if (failed) { console.error(failed); process.exit(1); }
console.log(`all ${results.length} profiles passed; screenshots and results.json in ${outDir}`);
