// Stills of the game's key moments, for looking at the picture critically: the first screen,
// the first dawn, a full mountain, a noon near miss frame by frame, the result, the night and
// its storm, race day, the thaw and the season's end.
//   node tools/shots.mjs [--root <folder with avalanche/>] [--out dist/shots] [--sizes 390x844,1280x720]
//                        [--only title,dawn1,dawn8,noon,night,race,thaw,summary,lost]
// The page runs with ?capture=1 and is stepped frame by frame, so the same moment gives the
// same picture every time. `--root` points at another checkout (an earlier phase) to compare.
// Needs Playwright.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cellIndex } from '../src/rules.js';
import { FIRST_SEASON } from '../src/content.js';
import * as Season from '../src/season.js';
import { shotsFor } from '../test/helpers/players.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.HARNESS_PLAYWRIGHT || 'playwright');
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const root = resolve(arg('--root', here));
const outDir = resolve(arg('--out', join(here, 'dist/shots')));
const sizes = arg('--sizes', '390x844,1280x720').split(',').map((s) => s.split('x').map(Number));
const only = arg('--only', '');
const want = (name) => !only || only.split(',').includes(name);
const software = args.includes('--software');
mkdirSync(outDir, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
    const file = resolve(root, path);
    if (!file.startsWith(root)) throw new Error('outside');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const address = `http://127.0.0.1:${server.address().port}/avalanche/index.html?capture=1`;

function savedAt(dawn, bot, { noon = false, shots = [] } = {}) {
  const S = Season.newSeason(FIRST_SEASON);
  while (S.dawn < dawn && S.phase !== 'over') {
    for (const i of shotsFor(bot, S)) if (S.phase === 'dawn') Season.fire(S, i);
    if (S.phase === 'dawn') Season.pressNoon(S);
    Season.next(S);
  }
  for (const name of shots) Season.fire(S, cellIndex(name));
  if (noon) { for (const i of shotsFor(bot, S)) if (S.phase === 'dawn') Season.fire(S, i); if (S.phase === 'dawn') Season.pressNoon(S); }
  return S;
}

const browser = await chromium.launch({ args: ['--mute-audio', ...(software ? [] : ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'])] });
const problems = [];

async function open(w, h, save) {
  const touch = w < 700;
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch });
  if (save) await context.addInitScript((text) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('powder-keg-season', text); } }, Season.serialize(save));
  const page = await context.newPage();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${w}x${h} [${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`${w}x${h} [pageerror] ${e.message}`));
  await page.goto(address);
  await page.waitForFunction(() => window.__pk && window.__pk.capture);
  const p = { page, context, touch };
  p.step = (seconds, fps = 30) => page.evaluate(([s, f]) => { for (let k = 0; k < Math.round(s * f); k++) window.__pk.step(1 / f); }, [seconds, fps]);
  p.shot = async (name, settle = 500) => { await page.waitForTimeout(settle); await page.screenshot({ path: join(outDir, `${w}x${h}-${name}.png`) }); };
  p.press = async (id) => { const el = page.locator(`#${id}`); if (!(await el.isVisible())) return false; if (touch) await el.tap(); else await el.click(); return true; };
  p.phase = () => page.evaluate(() => window.__pk.game.phase);
  // get past whatever stands between the first screen and the mountain (a title, a story line)
  p.enter = async (id) => {
    await p.step(1.2);
    await p.press(id);
    await p.step(2.2);
    if (await page.evaluate(() => Boolean(window.__pk.story && window.__pk.story.open()))) await p.shot(`00-note-${id}`);
    for (let k = 0; k < 40; k++) {
      if (['dawn', 'result', 'over'].includes(await p.phase()) && !(await page.evaluate(() => Boolean(window.__pk.story && window.__pk.story.open())))) break;
      if (await page.evaluate(() => Boolean(window.__pk.story && window.__pk.story.open()))) await page.evaluate(() => window.__pk.story.skip());
      await p.step(0.25);
    }
    await p.step(1.5);
  };
  p.tapCell = async (name) => {
    const pt = await page.evaluate((c) => window.__pk.cellPoint(c), cellIndex(name));
    if (touch) await page.touchscreen.tap(pt.x, pt.y); else await page.mouse.move(pt.x, pt.y);
  };
  p.until = async (test, most = 120) => { for (let k = 0; k < most * 10; k++) { if (await page.evaluate(test)) return true; await p.step(0.1); } return false; };
  return p;
}

for (const [w, h] of sizes) {
  if (want('title') || want('dawn1')) {
    const p = await open(w, h);
    await p.step(2.5);
    if (want('title')) await p.shot('01-title');
    if (want('dawn1')) {
      await p.enter('start');
      await p.shot('02-dawn1');
      await p.tapCell('D3');
      await p.step(0.5);
      await p.shot('03-dawn1-preview');
    }
    await p.context.close();
  }
  if (want('dawn8')) {
    const p = await open(w, h, savedAt(8, 'planner2'));
    await p.enter('continue');
    await p.shot('04-dawn8');
    await p.tapCell('C2');
    await p.step(0.5);
    await p.shot('05-dawn8-preview');
    await p.context.close();
  }
  if (want('charge')) {
    // a charge going off, frame by frame
    const p = await open(w, h, savedAt(8, 'planner2'));
    await p.enter('continue');
    await p.tapCell('B3');
    await p.step(0.3);
    if (p.touch) await p.tapCell('B3'); else { const pt = await p.page.evaluate((c) => window.__pk.cellPoint(c), cellIndex('B3')); await p.page.mouse.click(pt.x, pt.y); }
    for (let k = 0; k < 16; k++) { await p.step(k < 6 ? 0.1 : 0.4); await p.shot(`05b-charge-${String(k).padStart(2, '0')}`, 60); }
    await p.context.close();
  }
  if (want('noon') || want('night')) {
    // Dawn 3 by the deep dive's line: three cells come down the Bowl and stop one cell above the lift
    const p = await open(w, h, savedAt(3, 'planner2', { shots: ['B4', 'D4', 'E2'] }));
    await p.enter('continue');
    await p.shot('06-dawn3-before-noon');
    await p.press('noon');
    let k = 0;
    for (let t = 0; t < 40; t += 0.5) {
      await p.step(0.5);
      if (want('noon')) await p.shot(`07-noon-${String(k++).padStart(2, '0')}`, 60);
      if (await p.phase() === 'result') break;
    }
    await p.step(1.5);
    await p.shot('08-result');
    if (want('night')) {
      await p.press('next');
      k = 0;
      for (let t = 0; t < 30; t += 0.5) {
        await p.step(0.5);
        if (await p.page.evaluate(() => Boolean(window.__pk.story && window.__pk.story.open()))) { await p.shot(`09-night-story-${k}`); await p.page.evaluate(() => window.__pk.story.skip()); }
        await p.shot(`09-night-${String(k++).padStart(2, '0')}`, 60);
        if (await p.phase() === 'dawn') break;
      }
      await p.step(1.5);
      await p.shot('10-dawn4');
    }
    await p.context.close();
  }
  if (want('race')) {
    const p = await open(w, h, savedAt(10, 'planner2'));
    await p.enter('continue');
    await p.shot('11-race-day');
    await p.context.close();
    // and the race itself: the day's result, with the racers out
    const q = await open(w, h, savedAt(10, 'planner2', { noon: true }));
    await q.enter('continue');
    await q.step(7);
    await q.shot('11b-race-result');
    await q.context.close();
  }
  if (want('thaw')) {
    const p = await open(w, h, savedAt(12, 'planner2'));
    await p.enter('continue');
    await p.shot('12-thaw');
    await p.context.close();
  }
  if (want('summary')) {
    const p = await open(w, h, savedAt(12, 'planner2', { noon: true }));
    await p.enter('continue');
    await p.step(1);
    await p.shot('13-last-result');
    await p.press('next');
    for (let k = 0; k < 12; k++) { await p.step(0.5); if (await p.page.evaluate(() => Boolean(window.__pk.story && window.__pk.story.open()))) { await p.shot(`14-ending-${k}`); await p.page.evaluate(() => window.__pk.story.skip()); } }
    await p.until(() => window.__pk.game.phase === 'over' && window.__pk.game.worst !== undefined, 30);
    await p.step(4);
    await p.shot('15-summary', 5000);
    await p.context.close();
  }
  if (want('lost')) {
    // the idle player's Dawn 9: noon reaches the lodge
    const p = await open(w, h, savedAt(9, 'idle'));
    await p.enter('continue');
    await p.shot('16-dawn9-idle');
    await p.press('noon');
    let k = 0;
    for (let t = 0; t < 45; t += 1) {
      await p.step(1);
      await p.shot(`17-lodge-${String(k++).padStart(2, '0')}`, 60);
      if (await p.phase() === 'result') break;
    }
    await p.step(2);
    await p.shot('18-lodge-result');
    await p.press('next');
    for (let j = 0; j < 12; j++) { await p.step(0.5); if (await p.page.evaluate(() => Boolean(window.__pk.story && window.__pk.story.open()))) { await p.shot(`19-ending-lost-${j}`); await p.page.evaluate(() => window.__pk.story.skip()); } }
    await p.until(() => window.__pk.game.phase === 'over' && window.__pk.game.worst !== undefined, 30);
    await p.step(4);
    await p.shot('20-summary-lost');
    await p.context.close();
  }
  console.log(`${w}x${h}: done`);
}
await browser.close();
server.close();
console.log(problems.length ? `console:\n${problems.join('\n')}` : 'console clean');
console.log(outDir);
