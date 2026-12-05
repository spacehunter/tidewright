// Meets the built game the way the jam's review will: served as static files with nothing
// else behind it, in a desktop browser. Each part ends with a clean console.
//   offline   every request stays inside the build folder; the first frame draws with every other
//             host unreachable, and from the file itself with the network switched off
//   storage   where saving works a season survives a reload; in a sandboxed frame (where even
//             naming localStorage throws) and where writing is refused the game plays on in
//             memory and says so once
//   inputs    the three teaching dawns and the first night by mouse only, by keyboard only and
//             mixed; clicks beside the canvas never take the keyboard away; the right and middle
//             buttons and the wheel do nothing and trap nothing
//   sizes     the five window sizes the review uses, very small and very wide ones, and resizing
//             at every moment of a dawn
//   zoom      browser zoom from 80% to 150%
//   hidden    a tab hidden and shown again: sound stops and comes back, time does not jump
//   sound     nothing sounds before the first input; it starts with it
//   quality   every step of the quality ladder draws; when frames run long during the near miss
//             at the lift nothing that can be seen changes until the cut, and a quiet step changes
//             the picture less than the snow moving does
//   longframes  every noon slide still reaches its result when frames are a tenth or four tenths
//             of a second long
//   bot       a player who knows nothing (Enter, Space, arrows) is in a dawn and has fired a
//             charge within twenty seconds
//   node test/e2e/jam.mjs [--build dist/jam] [--browser chrome|chromium|webkit] [--only a,b] [--out <dir>]
// Needs Playwright: set HARNESS_PLAYWRIGHT to its folder, or install `playwright`.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { COLS, STEEP, MOUNTAIN } from '../../src/rules.js';
import { FIRST_SEASON } from '../../src/content.js';
import * as Season from '../../src/season.js';
import { winter } from '../../src/winters.js';
import { shotsFor } from '../helpers/players.js';
import { QUIET } from '../helpers/quiet.js';

const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.HARNESS_PLAYWRIGHT || 'playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const arg = (name, fallback = null) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const build = resolve(arg('--build', join(root, 'dist/jam')));
const browserName = arg('--browser', 'chrome');
const only = arg('--only');
const outDir = resolve(arg('--out', join(root, 'dist/e2e-jam')));
mkdirSync(outDir, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.txt': 'text/plain' };
const TOWER = MOUNTAIN.feat.indexOf('W');
const START = STEEP * COLS;
const REVIEW_SIZES = [[1920, 1080], [1366, 768], [2560, 1440], [3440, 1440], [1024, 640]]; // the jam's rules, "Window sizes"

// the build folder as a static host would serve it, plus one page of the test's own: the game
// inside a sandboxed frame, as a portal embeds it
const served = [];
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/__frame.html') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<!doctype html><meta charset="utf-8"><title>frame</title><link rel="icon" href="data:,"><style>html,body{margin:0;height:100%;overflow:hidden;background:#000}iframe{border:0;width:100%;height:100%;display:block}</style><iframe id="game" sandbox="allow-scripts" allow="autoplay" src="/index.html"></iframe>');
      return;
    }
    const path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    const file = resolve(build, path || 'index.html');
    if (!file.startsWith(build)) throw new Error('outside');
    const body = await readFile(file);
    served.push(`/${path || 'index.html'}`);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    served.push(`404 ${req.url}`);
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${server.address().port}`;

const gpu = [`--use-angle=${process.platform === 'darwin' ? 'metal' : 'gl'}`, '--enable-gpu', '--ignore-gpu-blocklist'];
const browser = browserName === 'webkit'
  ? await webkit.launch()
  : await chromium.launch({ ...(browserName === 'chrome' ? { channel: 'chrome' } : {}), args: ['--mute-audio', ...gpu] });

// ---- a page and what a test does to it -------------------------------------------------------------
async function open({ width = 1280, height = 720, dpr = 1, path = '/index.html', query = '', init = null, frame = false, url = null, offline = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  if (browserName === 'webkit') await context.addInitScript(QUIET); // it has no --mute-audio
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const problems = [];
  const requests = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  page.on('request', (r) => requests.push(r.url()));
  if (offline) await context.setOffline(true);
  await page.goto(url || `${origin}${frame ? '/__frame.html' : path}${query}`);
  // inside the sandboxed frame everything is asked of the frame, not of the page round it
  const view = frame ? page.frames().find((f) => f !== page.mainFrame()) : page;
  const pk = (fn, a) => view.evaluate(fn, a);
  await view.waitForFunction(() => window.__pk && window.__pk.fpsLog.firstFrameMs > 0, null, { timeout: 30000 });
  await page.waitForTimeout(450);
  const p = { page, context, view, pk, problems, requests };
  p.phase = () => pk(() => window.__pk.game.phase);
  p.waitPhase = (want, ms = 120000) => view.waitForFunction((w) => w.includes(window.__pk.game.phase), [].concat(want), { timeout: ms });
  p.settled = () => view.waitForFunction(() => window.__pk.settled(), null, { timeout: 30000 });
  p.cell = (i) => pk((c) => window.__pk.cellPoint(c), i);
  p.box = async (id) => (await view.locator(`#${id}`).boundingBox());
  p.click = async (id) => { const el = view.locator(`#${id}`); await el.waitFor({ state: 'visible', timeout: 15000 }); await el.click(); };
  p.text = (id) => pk((x) => document.getElementById(x).textContent, id);
  p.saved = () => pk(() => window.__pk.Season.serialize(window.__pk.game.S));
  p.shot = (name) => page.screenshot({ path: join(outDir, `${browserName}-${name}.png`) });
  p.close = async () => { await pk(() => window.__pk.audio.stop()).catch(() => {}); await context.close(); };
  return p;
}
// the game's face has arrived in both its weights and is the one drawn with
const lettering = (p) => p.pk(async () => {
  await document.fonts.ready;
  return document.fonts.check('600 20px "PK Sign"') && document.fonts.check('800 20px "PK Sign"') && [...document.fonts].filter((f) => f.status === 'loaded').length >= 2;
});
const clean = (p, what) => assert.deepEqual(p.problems, [], `${what}: the console is clean`);

// one charge on a cell, by the named input
async function fire(p, input, i) {
  const { page } = p;
  if (input === 'mouse') {
    const at = await p.cell(i);
    await page.mouse.move(at.x, at.y, { steps: 4 });
    await page.mouse.down();
    await page.mouse.up();
  } else {
    // the keyboard's frame walks to the cell, then Enter
    for (let guard = 0; guard < 12; guard++) {
      const cur = await p.pk(() => window.__pk.game.cursor);
      if (cur === i) break;
      const dc = (i % COLS) - (cur % COLS);
      const dr = Math.floor(i / COLS) - Math.floor(cur / COLS);
      await page.keyboard.press(dc > 0 ? 'ArrowRight' : dc < 0 ? 'ArrowLeft' : dr > 0 ? 'ArrowDown' : 'ArrowUp');
    }
    assert.equal(await p.pk(() => window.__pk.game.cursor), i, 'the keyboard reached the cell');
    await page.keyboard.press('Enter');
  }
  await p.view.waitForFunction(() => window.__pk.game.phase !== 'busy' && window.__pk.runs.length === 0, null, { timeout: 60000 });
}
// a whole dawn of the planner's, checked against the season module run alongside
async function playDawn(p, M, inputFor, what) {
  const shots = shotsFor('planner2', M);
  let k = 0;
  for (const i of shots) {
    if (M.phase !== 'dawn') break;
    await fire(p, inputFor(k++), i);
    Season.fire(M, i);
    assert.equal(await p.saved(), Season.serialize(M), `${what}: after the charge on cell ${i} the page holds what the rules hold`);
  }
  const input = inputFor(k++);
  Season.pressNoon(M);
  if (input === 'mouse') await p.click('noon'); else await p.page.keyboard.press('n');
  await p.waitPhase('result', 180000);
  await p.view.waitForFunction(() => document.getElementById('result').classList.contains('show') && window.__pk.runs.length === 0, null, { timeout: 60000 });
  assert.equal(await p.saved(), Season.serialize(M), `${what}: after Noon the page holds what the rules hold`);
  await p.page.waitForTimeout(250);
  const next = inputFor(k++);
  Season.next(M);
  if (next === 'mouse') await p.click('next'); else await p.page.keyboard.press('Enter');
  await p.waitPhase(['dawn', 'over'], 120000);
  await p.settled();
  assert.equal(await p.saved(), Season.serialize(M), `${what}: the next dawn is the rules' next dawn`);
}

const results = [];
const part = async (name, run) => {
  if (only && !only.split(',').includes(name)) return;
  const out = { part: name, browser: browserName, checks: [] };
  const t0 = Date.now();
  await run(out);
  out.seconds = +((Date.now() - t0) / 1000).toFixed(1);
  results.push(out);
  console.log(`${name}: ok (${out.checks.length} checks, ${out.seconds} s)`);
  for (const c of out.checks) console.log(`  - ${c}`);
};

let failed = null;
try {
  // ---- nothing but its own folder ---------------------------------------------------------------------
  await part('offline', async (out) => {
    const files = [];
    (function walk(dir) { for (const name of readdirSync(dir)) { const f = join(dir, name); if (statSync(f).isDirectory()) walk(f); else files.push(`/${relative(build, f).split('\\').join('/')}`); } })(build);
    served.length = 0;
    let p = await open();
    // every other host is out of reach
    await p.context.route((url) => url.origin !== origin, (route) => route.abort());
    await p.page.reload();
    await p.view.waitForFunction(() => window.__pk && window.__pk.fpsLog.firstFrameMs > 0, null, { timeout: 30000 });
    await p.page.keyboard.press('Enter');
    await p.waitPhase('dawn');
    await p.settled();
    await p.page.waitForTimeout(1200); // the lettering has come
    const outside = p.requests.filter((r) => new URL(r).origin !== origin);
    assert.deepEqual(outside, [], 'no request leaves the build folder');
    const asked = [...new Set(served)].sort();
    assert.deepEqual(asked.filter((s) => s.startsWith('404')), [], 'nothing asked for is missing');
    assert.deepEqual(asked.filter((s) => !files.includes(s)), [], 'everything asked for is a file of the build');
    assert.deepEqual(files.filter((f) => !asked.includes(f) && f !== '/LICENSES.txt').sort(), [], 'every file of the build but the licences is used');
    out.checks.push(`served as static files with every other host unreachable: first frame, a season started; the page asked for ${asked.length} files, all in the build (${asked.join(', ')}), and nothing else`);
    clean(p, 'served');
    await p.close();
    // the file itself, with the network switched off: no server at all
    if (browserName !== 'webkit') {
      p = await open({ url: pathToFileURL(join(build, 'index.html')).href, offline: true });
      assert.ok(p.requests.every((r) => r.startsWith('file:')), 'opened as a file, it asks for files only');
      await p.page.keyboard.press('Enter');
      await p.waitPhase('dawn');
      await p.settled();
      await fire(p, 'keys', shotsFor('planner2', Season.newSeason(FIRST_SEASON))[0]);
      // a page opened from a file may not read font files beside it: the build carries them inside its styles
      assert.ok(await lettering(p), 'from the file: the game\'s own lettering is in use');
      clean(p, 'from the file');
      out.checks.push('opened from the file with the network off (no server at all): first frame, a season started, a charge fired, the game\'s own lettering in use, a clean console');
      await p.shot('offline-file');
      await p.close();
    }
  });

  // ---- saving, wherever it is hosted ----------------------------------------------------------------------
  await part('storage', async (out) => {
    // where storage works: a charge, a reload, and the season is there
    let p = await open({ query: '?speed=8' });
    assert.equal(await p.pk(() => window.__pk.canSave()), true);
    assert.equal(await p.pk(() => document.getElementById('saved').hidden), true, 'nothing to say about saving on a fresh first screen');
    await p.page.keyboard.press('Enter');
    await p.waitPhase('dawn');
    await p.settled();
    const M = Season.newSeason(FIRST_SEASON);
    const first = shotsFor('planner2', M)[0];
    await fire(p, 'keys', first);
    Season.fire(M, first);
    await p.page.reload();
    await p.view.waitForFunction(() => window.__pk && window.__pk.fpsLog.firstFrameMs > 0, null, { timeout: 30000 });
    assert.equal(await p.saved(), Season.serialize(M), 'the season with its one charge came back after a reload');
    assert.match(await p.text('saved'), /^Saved: the first season, Dawn 1 of 12/);
    assert.equal(await p.pk(() => document.getElementById('continue').hidden), false);
    out.checks.push('outside a frame: storage works, a charge survives a reload and the first screen offers Continue');
    clean(p, 'storage outside a frame');
    await p.close();

    // inside a sandboxed frame: even naming localStorage throws
    p = await open({ frame: true, query: '' });
    assert.equal(await p.pk(() => { try { return typeof window.localStorage; } catch (e) { return e.name; } }), 'SecurityError', 'the frame really is refused its storage');
    assert.equal(await p.pk(() => window.__pk.canSave()), false);
    const note = await p.text('saved');
    assert.equal(await p.pk(() => document.getElementById('saved').hidden), false);
    assert.match(note, /cannot save here/);
    await p.shot('storage-sandboxed-first-screen');
    // play a whole teaching dawn in it, by mouse and keys
    await p.click('start');
    await p.waitPhase('dawn');
    await p.settled();
    const F = Season.newSeason(FIRST_SEASON);
    const shots = shotsFor('planner2', F);
    await fire(p, 'mouse', shots[0]);
    Season.fire(F, shots[0]);
    await fire(p, 'keys', shots[1]);
    Season.fire(F, shots[1]);
    assert.equal(await p.saved(), Season.serialize(F), 'the season is kept in memory and matches the rules');
    // settings change without storage too
    await p.page.keyboard.press('m');
    assert.equal(await p.pk(() => window.__pk.settings.muted), true);
    await p.page.keyboard.press('m');
    // back to the first screen: the season is still in play, and the note is not said again
    await p.page.keyboard.press('Escape');
    await p.page.waitForTimeout(400);
    await p.click('quit');
    await p.waitPhase('intro');
    const again = await p.text('saved');
    assert.match(again, /^In play: the first season, Dawn 1 of 12/);
    assert.doesNotMatch(again, /cannot save/, 'the note about saving is said once');
    await p.click('continue');
    await p.waitPhase('dawn');
    assert.equal(await p.saved(), Season.serialize(F), 'Continue picks the season up from memory');
    // a winter by its seed, typed in the frame: with Enter in the field, then with the Play button
    // (a frame sandboxed without "allow-forms" is never told a form was submitted)
    for (const [seed, how] of [[5, 'Enter'], [13, 'Play']]) {
      await p.page.keyboard.press('p'); // the pause menu (Escape would put the notebook's page away first)
      await p.page.waitForTimeout(400);
      await p.click('quit');
      await p.waitPhase('intro');
      await p.view.locator('#seed').fill(String(seed));
      if (how === 'Enter') await p.page.keyboard.press('Enter'); else await p.click('playseed');
      await p.waitPhase('dawn');
      assert.equal(JSON.parse(await p.saved()).season, seed, `seed ${seed} played with ${how} in the sandboxed frame`);
      await p.settled();
    }
    out.checks.push(`inside a sandboxed frame (sandbox="allow-scripts": localStorage throws SecurityError): no error, the first screen says "${note}" once, two charges and the settings are kept in memory, the title screen and Continue work; a winter is played by its seed with Enter in the field and with the Play button`);
    assert.ok(await lettering(p), 'in the sandboxed frame: the game\'s own lettering is in use');
    clean(p, 'storage in a sandboxed frame');
    await p.close();

    // storage that can be read but not written (full, or a private window of an old browser)
    p = await open({ init: () => { Storage.prototype.setItem = function () { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; } });
    assert.equal(await p.pk(() => window.__pk.canSave()), false);
    assert.match(await p.text('saved'), /cannot save here/);
    await p.page.keyboard.press('Enter');
    await p.waitPhase('dawn');
    await p.settled();
    await fire(p, 'keys', first);
    out.checks.push('storage that refuses every write: found out at the start, said on the first screen, the game plays on');
    clean(p, 'storage that refuses writes');
    await p.close();
  });

  // ---- mouse only, keyboard only, mixed ----------------------------------------------------------------------
  await part('inputs', async (out) => {
    for (const mode of ['mouse', 'keys', 'mixed']) {
      const p = await open({ query: '?speed=8' });
      const { page } = p;
      // mixed: every other action by the other input
      const inputFor = (k) => (mode === 'mixed' ? (k % 2 ? 'mouse' : 'keys') : mode);
      if (inputFor(1) === 'mouse') await p.click('start'); else await page.keyboard.press('Enter');
      await p.waitPhase('dawn');
      await p.settled();
      const M = Season.newSeason(FIRST_SEASON);
      for (let d = 1; d <= 3; d++) {
        if (mode === 'mixed' && d === 2) {
          // clicks beside the canvas: the text at the top, the bar at the bottom, the forecast line.
          // The keyboard still plays after each.
          for (const id of ['top', 'status', 'forecast', 'charges', 'keys']) {
            const b = await p.box(id);
            if (!b) continue;
            await page.mouse.click(b.x + Math.min(b.width - 2, 6), b.y + Math.min(b.height - 2, 6));
            const before = await p.pk(() => window.__pk.game.cursor);
            await page.keyboard.press(before % COLS === COLS - 1 ? 'ArrowLeft' : 'ArrowRight');
            assert.notEqual(await p.pk(() => window.__pk.game.cursor), before, `after a click on #${id} the arrow keys still move the frame`);
            assert.equal(await p.pk(() => document.activeElement === document.body), true, `after a click on #${id} nothing has taken the focus`);
          }
          // the pause menu by Escape, its seed field by a click, typed in and left with Escape; Resume by a click
          await page.keyboard.press('Escape');
          await page.waitForTimeout(350);
          assert.equal(await p.pk(() => window.__pk.paused()), true);
          await p.click('pseed');
          await page.keyboard.type('n5v');
          assert.equal(await p.pk(() => document.getElementById('pseed').value), 'n5v', 'letters typed in the seed field go to the field');
          assert.equal(await p.phase(), 'dawn', 'and do not press Noon');
          await page.keyboard.press('Escape');
          await page.waitForTimeout(350);
          assert.equal(await p.pk(() => window.__pk.paused()), false, 'Escape leaves the field and the menu');
          assert.equal(await p.pk(() => document.activeElement === document.body), true);
          // the buttons of the mouse that are not the left one, and the wheel
          const shots = M.shots.length;
          const cell = await p.cell(shotsFor('planner2', M)[0]);
          await page.mouse.move(cell.x, cell.y, { steps: 3 });
          await page.mouse.click(cell.x, cell.y, { button: 'right' });
          await page.mouse.click(cell.x, cell.y, { button: 'middle' });
          await page.mouse.wheel(0, 600);
          await page.mouse.wheel(0, -600);
          await page.waitForTimeout(300);
          assert.equal(await p.pk(() => window.__pk.game.S.shots.length), shots, 'the right and middle buttons fire nothing');
          assert.deepEqual(await p.pk(() => [window.scrollX, window.scrollY, document.documentElement.scrollTop, document.body.scrollTop]), [0, 0, 0, 0], 'the wheel scrolls nothing');
          assert.equal(await p.phase(), 'dawn');
        }
        await playDawn(p, M, inputFor, `${mode}, Dawn ${d}`);
      }
      assert.equal(M.dawn, 4);
      assert.equal(await p.pk(() => window.__pk.game.S.dawn), 4);
      out.checks.push(`${mode === 'mouse' ? 'mouse only' : mode === 'keys' ? 'keyboard only' : 'mixed, alternating'}: the three teaching dawns, their Noons and the first night, to Dawn 4 with $${M.bank}k banked; the page's season equals the rules' after every charge, Noon and night`);
      if (mode === 'mixed') out.checks.push('mixed: after a click on the text at the top, the status line, the forecast, the charges and the key hints the arrow keys still move the frame and nothing holds the focus; letters typed in the seed field stay in it and Escape leaves it; the right button, the middle button and the wheel fire nothing and scroll nothing');
      clean(p, `inputs, ${mode}`);
      await p.close();
    }
    // the right button does not open a menu over the game, and does not stop the left one after it
    const p = await open({ query: '?speed=8' });
    await p.page.keyboard.press('Enter');
    await p.waitPhase('dawn');
    await p.settled();
    const M = Season.newSeason(FIRST_SEASON);
    const i = shotsFor('planner2', M)[0];
    const at = await p.cell(i);
    const prevented = p.pk(() => new Promise((done) => document.addEventListener('contextmenu', (e) => setTimeout(() => done(e.defaultPrevented), 0), { once: true })));
    await p.page.mouse.click(at.x, at.y, { button: 'right' });
    assert.equal(await prevented, true, 'no browser menu comes up over the mountain');
    assert.equal(await p.pk(() => window.__pk.game.S.shots.length), 0);
    await fire(p, 'mouse', i);
    assert.equal(await p.pk(() => window.__pk.game.S.shots.length), 1, 'the left button plays on after a right click');
    out.checks.push('a right click on the mountain opens no menu and fires nothing; the next left click fires');
    clean(p, 'the right button');
    await p.close();
  });

  // ---- every window size, and resizing at every moment ------------------------------------------------------------
  const fills = async (p, what) => {
    const v = await p.pk(() => { const c = document.getElementById('view'); const r = c.getBoundingClientRect(); return { iw: window.innerWidth, ih: window.innerHeight, w: r.width, h: r.height, l: r.left, t: r.top, bw: c.width, bh: c.height, ratio: window.__pk.pixelRatio(), scroll: [window.scrollX, window.scrollY, document.documentElement.scrollWidth, document.documentElement.scrollHeight] }; });
    assert.ok(Math.abs(v.w - v.iw) < 1 && Math.abs(v.h - v.ih) < 1 && Math.abs(v.l) < 1 && Math.abs(v.t) < 1, `${what}: the picture fills the window (${v.w}x${v.h} in ${v.iw}x${v.ih})`);
    assert.ok(Math.abs(v.bw - v.iw * v.ratio) <= 2 && Math.abs(v.bh - v.ih * v.ratio) <= 2, `${what}: it is drawn at the window's size (${v.bw}x${v.bh} for ${v.iw}x${v.ih} at ${v.ratio}x)`);
    assert.deepEqual(v.scroll, [0, 0, v.iw, v.ih], `${what}: nothing scrolls`);
    return v;
  };
  // what has to be reachable is inside the window and on top
  const reachable = async (p, ids, what) => {
    const bad = await p.pk((list) => list.filter((id) => {
      const el = document.getElementById(id);
      const r = el.getBoundingClientRect();
      if (el.hidden || r.width === 0) return false; // not offered now
      const inside = r.left >= -0.5 && r.top >= -0.5 && r.right <= window.innerWidth + 0.5 && r.bottom <= window.innerHeight + 0.5;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !(inside && top && (top === el || el.contains(top)));
    }), ids);
    assert.deepEqual(bad, [], `${what}: every control is inside the window and can be pressed`);
  };
  const cellsFree = async (p, what) => {
    const bad = await p.pk((n) => { const out = []; for (let i = 0; i < n; i++) { const at = window.__pk.cellPoint(i); const el = document.elementFromPoint(at.x, at.y); if (!(el && el.id === 'view') || window.__pk.cellAt(at.x, at.y) !== i) out.push(i); } return out; }, START);
    assert.deepEqual(bad, [], `${what}: every start cell is in the window and takes a click`);
  };
  await part('sizes', async (out) => {
    for (const [w, h] of [...REVIEW_SIZES, [800, 600], [640, 480]]) {
      const p = await open({ width: w, height: h, query: '?speed=8' });
      const what = `${w}x${h}`;
      await fills(p, `${what}, first screen`);
      await reachable(p, ['start', 'seed', 'playseed', 'openhelp', 'opensettings', 'opencredits', 'mute', 'menu'], `${what}, first screen`);
      await p.shot(`size-${what}-title`);
      await p.page.keyboard.press('Enter');
      await p.waitPhase('dawn');
      await p.settled();
      await p.page.keyboard.press('Escape'); // the notebook's page
      await p.page.waitForTimeout(500);
      await fills(p, `${what}, Dawn 1`);
      await reachable(p, ['noon', 'mute', 'menu'], `${what}, Dawn 1`);
      await cellsFree(p, `${what}, Dawn 1`);
      await p.shot(`size-${what}-dawn`);
      clean(p, `size ${what}`);
      await p.close();
    }
    out.checks.push(`loaded at ${[...REVIEW_SIZES, [800, 600], [640, 480]].map((s) => s.join('x')).join(', ')}: the picture fills the window and is drawn at its size, nothing scrolls, Start and the menus on the first screen and Noon and all 20 start cells at Dawn 1 are inside the window and take a click`);

    // one page resized at every moment of a dawn, to sizes from very small to very wide
    const p = await open({ width: 1920, height: 1080 });
    const { page } = p;
    const SIZES = [[1366, 768], [3440, 1440], [320, 240], [3840, 480], [480, 1600], [200, 200], [1024, 640], [2560, 1440], [1920, 1080]];
    let n = 0;
    const sweep = async (when, { controls = [], cells = false } = {}) => {
      for (const [w, h] of SIZES) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(140);
        await fills(p, `resized to ${w}x${h} ${when}`);
        n += 1;
      }
      // and back at a size the review uses, everything is where it should be
      await page.waitForTimeout(250);
      if (controls.length) await reachable(p, controls, `after the resizes ${when}`);
      if (cells) await cellsFree(p, `after the resizes ${when}`);
    };
    await sweep('on the first screen', { controls: ['start', 'playseed', 'opensettings'] });
    // the idle player's Dawn 7: twelve cells at noon, into the lift (the camera goes down to the valley)
    let M = Season.newSeason(FIRST_SEASON);
    while (M.dawn < 7) { for (const i of shotsFor('idle', M)) if (M.phase === 'dawn') Season.fire(M, i); if (M.phase === 'dawn') Season.pressNoon(M); Season.next(M); }
    assert.equal(await p.pk((text) => window.__pk.load(text), Season.serialize(M)), true);
    await page.waitForTimeout(600);
    await sweep('at dawn', { controls: ['noon', 'menu'], cells: true });
    // a charge's slide
    const dawn7 = Season.serialize(M);
    const shot = M.state.snow.findIndex((v, i) => i < START && v > 0);
    const at = await p.cell(shot);
    await page.mouse.move(at.x, at.y, { steps: 3 });
    await page.mouse.down(); await page.mouse.up();
    Season.fire(M, shot);
    await sweep('while a charge slides');
    await p.view.waitForFunction(() => window.__pk.game.phase === 'dawn' && window.__pk.runs.length === 0, null, { timeout: 60000 });
    assert.equal(await p.saved(), Season.serialize(M), 'after the resized charge the page holds what the rules hold');
    // the same dawn again with no charge fired: its noon slide goes to the lift
    M = Season.deserialize(dawn7);
    assert.equal(await p.pk((text) => window.__pk.load(text), dawn7), true);
    await page.waitForTimeout(600);
    const noon = Season.pressNoon(M);
    await p.click('noon');
    await p.view.waitForFunction(() => window.__pk.runs.length > 0 && window.__pk.watching(), null, { timeout: 30000 });
    await sweep(`while ${noon.noonLog.mass} cells come down at noon, watched from the valley`);
    await p.waitPhase('result', 180000);
    await p.view.waitForFunction(() => document.getElementById('result').classList.contains('show') && window.__pk.runs.length === 0, null, { timeout: 60000 });
    assert.equal(await p.saved(), Season.serialize(M), 'after the resized noon the page holds what the rules hold');
    await sweep('on the result', { controls: ['next'] });
    Season.next(M);
    await p.click('next');
    await page.waitForTimeout(1500);
    await sweep('in the night');
    await p.waitPhase('dawn', 120000);
    await p.settled();
    assert.equal(await p.saved(), Season.serialize(M), 'after the resized night the page holds what the rules hold');
    await sweep('at the next dawn', { controls: ['noon', 'menu'], cells: true });
    out.checks.push(`one page resized ${n} times (${SIZES.map((s) => s.join('x')).join(', ')}) on the first screen, at dawn, while a charge slides, in mid-slide at noon watched from the valley, on the result, in the night and at the next dawn: the picture follows the window every time, and the slide, the night and the season end as the rules say`);
    clean(p, 'live resizes');
    await p.close();
  });

  // ---- browser zoom ----------------------------------------------------------------------------------------------------
  await part('zoom', async (out) => {
    // a 1920x1080 window zoomed to z has 1920/z x 1080/z CSS pixels, each z device pixels wide
    const zooms = [0.8, 0.9, 1, 1.1, 1.25, 1.5];
    for (const z of zooms) {
      const p = await open({ width: Math.round(1920 / z), height: Math.round(1080 / z), dpr: z, query: '?speed=8' });
      const what = `zoom ${Math.round(z * 100)}%`;
      await fills(p, `${what}, first screen`);
      await reachable(p, ['start', 'seed', 'playseed', 'openhelp', 'opensettings', 'opencredits', 'mute', 'menu'], `${what}, first screen`);
      await p.page.keyboard.press('Enter');
      await p.waitPhase('dawn');
      await p.settled();
      await p.page.keyboard.press('Escape');
      await p.page.waitForTimeout(500);
      const v = await fills(p, `${what}, Dawn 1`);
      assert.ok(Math.abs(v.bw - 1920) <= 3 && Math.abs(v.bh - 1080) <= 3, `${what}: drawn at the screen's own 1920x1080 pixels (${v.bw}x${v.bh})`);
      await reachable(p, ['noon', 'mute', 'menu'], `${what}, Dawn 1`);
      await cellsFree(p, `${what}, Dawn 1`);
      await p.shot(`zoom-${Math.round(z * 100)}`);
      clean(p, what);
      await p.close();
    }
    out.checks.push(`a 1920x1080 window at ${zooms.map((z) => `${Math.round(z * 100)}%`).join(', ')}: the picture fills the window and is drawn at the screen's own pixels, every control and start cell is inside it`);
  });

  // ---- a tab hidden and shown again ------------------------------------------------------------------------------------
  await part('hidden', async (out) => {
    const p = await open();
    const { page } = p;
    await page.keyboard.press('Enter');
    await p.waitPhase('dawn');
    await p.settled();
    await page.waitForTimeout(600);
    assert.equal(await p.pk(() => window.__pk.audio.ctx.state), 'running');
    // the page is told it is hidden, as when the tab is switched away from, and its frames stop
    const hide = (hidden) => p.pk((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    const clock0 = await p.pk(() => window.__pk.now());
    await hide(true);
    await page.waitForTimeout(300);
    assert.equal(await p.pk(() => window.__pk.audio.ctx.state), 'suspended', 'hidden: the sound engine is suspended');
    // a browser stops a hidden tab's frames; here the page is held up for three seconds instead
    await p.pk(() => { const until = performance.now() + 3000; while (performance.now() < until) { /* away */ } });
    await hide(false);
    await page.waitForTimeout(400);
    const clock1 = await p.pk(() => window.__pk.now());
    assert.equal(await p.pk(() => window.__pk.audio.ctx.state), 'running', 'shown again: the sound engine runs');
    assert.ok(clock1 - clock0 < 1.2, `the game's clock moved ${(clock1 - clock0).toFixed(2)} s over 3.7 s away: it does not jump`);
    assert.deepEqual(await p.pk(() => window.__pk.quality().moves), [], 'and the gap is not taken for a slow machine');
    assert.equal(await p.phase(), 'dawn');
    out.checks.push(`hidden and shown again (visibilitychange; the page held up 3 s meanwhile): the sound engine goes to "suspended" and back to "running", the game's clock moved ${(clock1 - clock0).toFixed(2)} s, the picture's quality did not change`);
    clean(p, 'hidden and shown');
    await p.close();
  });

  // ---- sound only after the first input ------------------------------------------------------------------------------------
  await part('sound', async (out) => {
    for (const input of ['a key', 'the mouse']) {
      const p = await open();
      const { page } = p;
      await page.waitForTimeout(1500);
      assert.equal(await p.pk(() => window.__pk.audio.ctx), null, 'before any input there is no sound engine at all');
      assert.equal(await p.pk(() => window.__pk.audio.unlocked), false);
      await page.mouse.move(640, 300, { steps: 5 }); // moving the mouse is not an input that may start sound
      assert.equal(await p.pk(() => window.__pk.audio.ctx), null);
      if (input === 'a key') await page.keyboard.press('Enter');
      else { await page.mouse.move(640, 60); await page.mouse.down(); assert.equal(await p.pk(() => window.__pk.audio.unlocked), true, 'the sound engine starts as the button goes down'); await page.mouse.up(); }
      await page.waitForTimeout(900);
      assert.equal(await p.pk(() => window.__pk.audio.ctx.state), 'running', `after ${input}: the sound engine is running`);
      if (input === 'the mouse') { await p.click('start'); }
      await p.waitPhase('dawn');
      await page.waitForTimeout(1500);
      const level = await p.pk(() => window.__pk.audio.level());
      assert.ok(level > -70, `it is sounding (${level.toFixed(0)} dBFS)`);
      await page.keyboard.press('m');
      await page.waitForTimeout(500);
      const muted = await p.pk(() => window.__pk.audio.level());
      assert.ok(muted < -100, `M mutes it (${muted.toFixed(0)} dBFS)`);
      out.checks.push(`nothing before the first input (no sound engine exists, and moving the mouse does not make one); it starts with ${input} and sounds at ${level.toFixed(0)} dBFS; M mutes it (${muted.toFixed(0)} dBFS)`);
      clean(p, `sound after ${input}`);
      await p.close();
    }
  });

  // ---- the quality ladder ------------------------------------------------------------------------------------------------
  await part('quality', async (out) => {
    // a dawn whose noon slide dies one cell above the lift: the near miss
    const near = (() => {
      for (const bot of ['planner2', 'greedy', 'undercut', 'idle']) {
        const S = Season.newSeason(FIRST_SEASON);
        while (S.phase !== 'over') {
          for (const i of shotsFor(bot, S)) if (S.phase === 'dawn') Season.fire(S, i);
          if (S.phase !== 'dawn') break;
          const before = Season.serialize(S);
          const noon = Season.pressNoon(S);
          if (noon.noonLog && !noon.noonLog.tower && !noon.noonLog.lodge && noon.before.towerDown === 0 && noon.noonLog.stops.includes(TOWER - COLS)) return { text: before, bot, dawn: S.dawn, mass: noon.noonLog.mass };
          Season.next(S);
        }
      }
      return null;
    })();
    assert.ok(near, 'the first season has a noon slide that dies one cell above the lift');

    // every step draws, and the picture of each is kept
    let p = await open({ width: 1920, height: 1080 });
    const steps = await p.pk(() => window.__pk.steps);
    await p.pk((text) => window.__pk.load(text), near.text);
    await p.page.waitForTimeout(800);
    for (let k = 0; k < steps.length; k++) {
      await p.pk((level) => window.__pk.setQuality(level), k);
      await p.page.waitForTimeout(250);
      const q = await p.pk(() => window.__pk.quality());
      assert.equal(q.level, k);
      const v = await fills(p, `quality step ${k}`);
      assert.ok(Math.abs(v.ratio - steps[k].ratio) < 1e-6);
      if (k === 0 || k === steps.length - 1 || steps[k].loud) await p.shot(`quality-step-${String(k).padStart(2, '0')}`);
    }
    out.checks.push(`all ${steps.length} steps of the ladder draw at 1920x1080: from ${steps[0].ratio}x with shadows every frame to ${steps[steps.length - 1].ratio}x with none`);
    clean(p, 'every quality step');
    await p.close();

    // frames run long during the near miss: only quiet steps until the cut
    p = await open({ width: 1920, height: 1080 });
    await p.page.keyboard.press('m'); // the first input
    await p.pk((text) => window.__pk.load(text), near.text);
    await p.page.waitForTimeout(900);
    await p.click('noon');
    await p.view.waitForFunction(() => window.__pk.watching(), null, { timeout: 30000 });
    // from here every frame "took" 45 ms
    await p.pk(() => {
      const pk = window.__pk;
      const log = [];
      pk.pretend(45);
      const tick = () => { log.push({ watching: pk.watching(), white: pk.white(), level: pk.quality().level, phase: pk.game.phase }); if (pk.game.phase === 'noon' || pk.watching()) requestAnimationFrame(tick); else { pk.pretend(0); window.__watchLog = log; } };
      requestAnimationFrame(tick);
    });
    await p.view.waitForFunction(() => window.__watchLog, null, { timeout: 120000 });
    const log = await p.pk(() => window.__watchLog);
    let quiet = 0;
    let atCut = 0;
    let loudSeen = 0;
    for (let k = 1; k < log.length; k++) {
      const a = log[k - 1];
      const b = log[k];
      if (b.level === a.level) continue;
      for (let s = a.level + 1; s <= b.level; s++) {
        if (!steps[s].loud) { quiet += 1; continue; }
        // a step that can be seen: only under the white of the cut, or once the camera is back above
        const hidden = !b.watching || Math.max(a.white, b.white) > 0.9;
        assert.ok(hidden, `step ${s} (${JSON.stringify(steps[s])}) was taken in view: watching ${b.watching}, white ${b.white}`);
        if (b.watching) atCut += 1; else loudSeen += 1;
      }
    }
    const end = log[log.length - 1].level;
    assert.ok(end > 0, 'the governor did step down');
    assert.ok(quiet > 0, 'quiet steps were taken while the slide was watched');
    out.checks.push(`the near miss at the lift (Dawn ${near.dawn} of the ${near.bot} player: ${near.mass} cells die one cell above it) with every frame reported as 45 ms: ${quiet} quiet steps were taken while it was watched, ${atCut} that can be seen were taken under the white of the cut and ${loudSeen} after the camera was back above; none in view. It ended on step ${end} of ${steps.length - 1}.`);
    clean(p, 'the near miss with long frames');
    await p.close();

    // how much a step changes the picture, measured: the same moment of the near miss drawn at each step
    p = await open({ width: 1920, height: 1080, query: '?capture=1' });
    await p.pk((text) => window.__pk.load(text), near.text);
    await p.click('noon');
    // the clock is the test's: step to the middle of the slow stretch above the lift
    // (a breath between steps: what the game waits for carries on between them)
    await p.pk(async () => { const pk = window.__pk; for (let k = 0; k < 3000 && !(pk.watching() && pk.runs.length && pk.runs[0].time > 4.2); k++) { pk.step(1 / 60); await new Promise((r) => setTimeout(r, 0)); } });
    assert.equal(await p.pk(() => window.__pk.watching()), true);
    const diffs = await p.pk(() => {
      const pk = window.__pk;
      const view = document.getElementById('view');
      const c = document.createElement('canvas');
      c.width = 960; c.height = 540;
      const g = c.getContext('2d', { willReadFrequently: true });
      const grab = (level) => { pk.setQuality(level); pk.step(0); pk.step(0); g.drawImage(view, 0, 0, 960, 540); return g.getImageData(0, 0, 960, 540).data; };
      const diff = (a, b) => { let sum = 0; let big = 0; for (let k = 0; k < a.length; k += 4) { const d = (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2])) / 3; sum += d; if (d > 24) big += 1; } return { mean: +(sum / (a.length / 4)).toFixed(3), changed: +((100 * big) / (a.length / 4)).toFixed(2) }; };
      const out = [];
      let prev = grab(0);
      for (let k = 1; k < pk.steps.length; k++) { const cur = grab(k); out.push({ step: k, loud: pk.steps[k].loud, ...diff(prev, cur) }); prev = cur; }
      // for scale: the same step drawn a tenth of a second of slide later
      pk.setQuality(0); pk.step(0);
      const a = grab(0);
      for (let k = 0; k < 6; k++) pk.step(1 / 60);
      const b = grab(0);
      return { steps: out, motion: diff(a, b) };
    });
    const quietMax = Math.max(...diffs.steps.filter((d) => !d.loud).map((d) => d.mean));
    for (const d of diffs.steps.filter((x) => !x.loud)) assert.ok(d.mean < Math.max(1.5, diffs.motion.mean), `quiet step ${d.step} changes the picture by ${d.mean} of 255 on average, less than a tenth of a second of the slide itself (${diffs.motion.mean})`);
    out.diffs = diffs;
    out.checks.push(`the same moment of the near miss drawn at each step and compared (mean difference of 255 per pixel, at 960x540): quiet steps change the picture by at most ${quietMax}; a tenth of a second of the slide's own motion changes it by ${diffs.motion.mean}; the steps that can be seen change it by ${diffs.steps.filter((d) => d.loud).map((d) => d.mean).join(', ')} and are never taken in view`);
    clean(p, 'the picture at each step');
    await p.close();
  });

  // ---- very long frames ------------------------------------------------------------------------------------------------------
  // A machine that manages a few frames a second, or a page held up in mid-slide: every noon slide
  // must still reach its result. (A slide that ended during a long frame once left the noon
  // waiting for a moment of it that had passed, for good.)
  await part('longframes', async (out) => {
    const cases = [];
    for (const [name, spec, bot] of [['the first season', FIRST_SEASON, 'planner2'], ['the first season', FIRST_SEASON, 'idle'], ['seed 2', winter(2), 'planner2'], ['seed 13', winter(13), 'planner2']]) {
      const S = Season.newSeason(spec);
      while (S.phase !== 'over') {
        for (const i of shotsFor(bot, S)) if (S.phase === 'dawn') Season.fire(S, i);
        if (S.phase !== 'dawn') break;
        const text = Season.serialize(S);
        const noon = Season.pressNoon(S);
        if (noon.noonLog) cases.push({ name: `${name}, ${bot}, Dawn ${S.dawn}`, text, after: Season.serialize(S) });
        if (S.phase === 'over') break;
        Season.next(S);
      }
    }
    const p = await open({ width: 1280, height: 720, query: '?capture=1' });
    let played = 0;
    for (const dt of [0.1, 0.4]) {
      for (const c of cases) {
        assert.equal(await p.pk((t) => window.__pk.load(t), c.text), true);
        await p.pk(() => { window.__pk.step(0.5); window.__pk.step(0.5); });
        await p.click('noon');
        // the test's own clock, in steps of a tenth and of four tenths of a second
        const end = await p.pk(async (step) => { const pk = window.__pk; let k = 0; for (; k < 3000 && pk.game.phase === 'noon'; k++) { pk.step(step); await new Promise((r) => setTimeout(r, 0)); } return pk.game.phase; }, dt);
        assert.notEqual(end, 'noon', `${c.name}, frames of ${dt} s: the noon slide reaches its result`);
        assert.equal(await p.saved(), c.after, `${c.name}, frames of ${dt} s: the page holds what the rules hold`);
        played += 1;
      }
    }
    out.checks.push(`${cases.length} noon slides of the first season and of seeds 2 and 13, each stepped in frames of 0.1 s and of 0.4 s: all ${played} reach their result with the season the rules give`);
    clean(p, 'very long frames');
    await p.close();
  });

  // ---- a player who knows nothing ------------------------------------------------------------------------------------------
  await part('bot', async (out) => {
    const p = await open({ width: 1920, height: 1080 });
    const { page } = p;
    const t0 = Date.now();
    const keys = ['Enter', 'ArrowLeft', 'Enter', 'ArrowRight', ' ', 'ArrowUp', 'Enter', 'ArrowDown', ' ', 'ArrowRight', 'Enter'];
    let k = 0;
    let dawnAt = 0;
    let firedAt = 0;
    while (Date.now() - t0 < 20000 && !firedAt) {
      await page.keyboard.press(keys[k++ % keys.length]);
      await page.waitForTimeout(350);
      const s = await p.pk(() => ({ phase: window.__pk.game.phase, shots: window.__pk.game.S.shots.length }));
      if (!dawnAt && s.phase === 'dawn') dawnAt = Date.now() - t0;
      if (s.shots > 0) firedAt = Date.now() - t0;
    }
    assert.ok(dawnAt > 0 && dawnAt < 10000, `in a dawn ${dawnAt} ms after the first key`);
    assert.ok(firedAt > 0, 'a charge was fired by pressing only Enter, Space and the arrows');
    out.checks.push(`pressing only Enter, Space and the arrow keys from the first screen: in Dawn 1 after ${(dawnAt / 1000).toFixed(1)} s, a charge fired after ${(firedAt / 1000).toFixed(1)} s`);
    clean(p, 'a player who knows nothing');
    await p.close();
  });
} catch (err) {
  failed = err;
} finally {
  await browser.close();
  server.close();
}
writeFileSync(join(outDir, `results-${browserName}${only ? `-${only.replace(/,/g, '-')}` : ''}.json`), JSON.stringify({ build: relative(root, build), browser: browserName, results }, null, 1));
if (failed) { console.error(failed); process.exit(1); }
console.log(`all ${results.length} parts passed in ${browserName}; results and screenshots in ${relative(root, outDir)}`);
