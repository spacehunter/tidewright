// The polish pass's fixed shot list, taken from a built game on the real GPU. One command:
//   node tools/polish-shots.mjs [--root dist/jam] [--out dist/polish/stills]
//        [--sizes 1920x1080,390x844,360x640,3440x1440] [--only title,dawn,...] [--scenario 12:C4]
// (npm run build first; --root is any folder with the built index.html at its root. --only takes
// the parts to take: title, dawn, pause, dawn3, noon, slide, result, race, thaw, summary, thaw16.)
//
// Every file is named for the checklist line it serves, the window size, its place in the list
// and the moment: snow-1920x1080-05-noon-full-run.png. A still that serves two lines is written
// once, under the first, and listed under both in report.json and index.html.
//
// At 1920x1080 and 390x844 (the phone is drawn at 2 pixels to 1, so its files are 780x1688):
//   01 title                      interface
//   02 dawn-storm-forecast        terrain-light (desktop), weather-phone (phone), interface
//                                 Dawn 8 of the first season as the planner2 bot reaches it: a
//                                 cold front and a rising gale forecast for the night
//   03 noon-clear-before-slide    terrain-light   Dawn 2, 3.2 s after Noon is pressed
//   04 noon-release               snow   the biggest noon slide that is a near miss at the lift
//   05 noon-full-run              snow   (found by search, see polish-common.mjs): 0.6 s in; the
//   06 noon-stop-above-lift       snow   front on the apron before any white; after the cut
//   07 result-skiers              interface (desktop), models (phone)   Dawn 3 by the deep
//                                 dive's line (B4, D4, E2, Noon): every run opens; 9 s on
//   08 dusk                       terrain-light   the same day after Next, the light at dusk
//   09 night-storm                terrain-light (desktop), weather-phone (phone)   the west wind
//   10 race-day                   terrain-light   Dawn 10
//   11 race-day-result            terrain-light, models   its result with the racers out
//   12 thaw                       terrain-light   Dawn 12
//   13 summary-medal              interface   after the ceremony
//   14 pause-menu                 interface   on Dawn 8
//   15 dawn3-west-wind            weather-phone   (390x844 only) Dawn 3, a west wind forecast
//   30 thaw16-release ... 33 thaw16-after   snow   the season's largest slide (nothing fired on
//                                 Dawn 12: the thaw brings 16 cells into the lodge): release, the
//                                 full run, inside the powder at the cut, and after
// At 1920x1080 only, close-ups (models, and snow for the slide): 17 skiers, 18 patroller, 19 lift,
//   20 lodge, 21 trees (on the result of 07), 22 lodge at dawn (Dawn 8), 23 lodge at dusk,
//   24 the slide's front and 25 its cloud (at 05). Where the page has __pk.look(name) and it
//   returns true for the name (skiers, patroller, lift, lodge, trees, slide, cloud) the page's own
//   camera goes there and __pk.look(null) puts it back; where it has not (phase 4), the close-up
//   is a crop of the full picture enlarged to 1920x1080, and report.json says which.
// At any other size (360x640, 3440x1440): 01, 02, 07, 13 and 14, all for interface.
//
// report.json: the GL renderer, the quality level, the scenario and how it was found, every file
// with its lines, a caption and the game's state at that moment, what __pk.panels() said at each
// dawn (where the page has it), and the console. index.html: the pictures, grouped by line.
// Exits non-zero on any console error or warning, a request that leaves the folder, software
// drawing, a quality level below the top, or a missing picture. Needs Playwright and, for the
// cropped close-ups, ffmpeg.

import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { arg, here, serve, launch, open, savedAt, forecast, findScenario, scenarioLine, scenarioSave, slideMoments, BOARD, BOT, pad2, sizeOf, shown } from './polish-common.mjs';

const site = await serve(arg('--root', join(here, 'dist/jam')));
const outDir = resolve(arg('--out', join(here, 'dist/polish/stills')));
const sizes = arg('--sizes', '1920x1080,390x844,360x640,3440x1440').split(',');
const only = arg('--only', '').split(',').filter(Boolean);
const want = (group) => !only.length || only.includes(group);
mkdirSync(outDir, { recursive: true });
const started = Date.now();

const scenario = findScenario();
console.log(scenarioLine(scenario));
console.log(`  ${scenario.how}`);
const PEOPLE = { dawn: 3, shots: ['B4', 'D4', 'E2'] }; // the deep dive's Dawn 3: every run opens, and a night follows
const people = savedAt(PEOPLE.dawn, { shots: PEOPLE.shots, noon: true });
const d8 = forecast(savedAt(8));
const d3 = forecast(savedAt(3));

// ---- the list ------------------------------------------------------------------------------------
function manifest(size) {
  const desk = size === '1920x1080';
  const phone = size === '390x844';
  const full = desk || phone;
  const list = [];
  const add = (n, moment, group, criteria, caption) => list.push({ n, moment, group, criteria, caption, size, file: `${criteria[0]}-${size}-${pad2(n)}-${moment}.png` });
  const sc = `Dawn ${scenario.dawn}, ${scenario.shots.join(', ') || 'no charge'} fired, Noon: ${scenario.mass} cells slide and stop one cell above the lift tower`;
  add(1, 'title', 'title', ['interface'], 'The title, 2.5 s after the page loads');
  add(2, 'dawn-storm-forecast', 'dawn', desk ? ['terrain-light', 'interface'] : phone ? ['weather-phone', 'interface'] : ['interface'], `Dawn 8 of the first season as ${BOT} reaches it; the forecast for the night is ${d8.storm}`);
  if (full) add(3, 'noon-clear-before-slide', 'noon', ['terrain-light'], 'Dawn 2, a clear day: 3.2 s after Noon is pressed, the sun at noon, nothing sliding yet');
  if (full) add(4, 'noon-release', 'slide', ['snow'], `The biggest noon near miss (${sc}): the release, 0.6 s into the slide`);
  if (full) add(5, 'noon-full-run', 'slide', ['snow'], `The biggest noon near miss (${sc}): the front on the apron seen from the valley, the cloud at its largest, before any white`);
  if (full) add(6, 'noon-stop-above-lift', 'slide', ['snow'], `The biggest noon near miss (${sc}): after the cut, the debris one cell above the lift, the tower standing`);
  add(7, 'result-skiers', 'result', desk ? ['interface', 'models'] : phone ? ['models', 'interface'] : ['interface'], `The result of Dawn ${PEOPLE.dawn} (${PEOPLE.shots.join(', ')}, Noon) 9 s on: skiers on the opened runs`);
  if (full) add(8, 'dusk', 'result', ['terrain-light'], `The same day after Next: the light at dusk`);
  if (full) add(9, 'night-storm', 'result', desk ? ['terrain-light', 'weather-phone'] : ['weather-phone'], `That night: the storm (${d3.storm}) at full strength, 1.2 s after it peaks`);
  if (full) add(10, 'race-day', 'race', ['terrain-light'], 'Dawn 10: race day');
  if (full) add(11, 'race-day-result', 'race', ['terrain-light', 'models'], `Race day's result as ${BOT} plays it, 7 s on: the racers out`);
  if (full) add(12, 'thaw', 'thaw', ['terrain-light'], 'Dawn 12: the thaw');
  add(13, 'summary-medal', 'summary', ['interface'], `The season summary with its medal, after the ceremony (${BOT}'s season)`);
  add(14, 'pause-menu', 'pause', ['interface'], 'The pause menu, on Dawn 8');
  if (phone) add(15, 'dawn3-west-wind', 'dawn3', ['weather-phone'], `Dawn 3: the forecast for the night is ${d3.storm}`);
  if (desk) {
    add(17, 'closeup-skiers', 'result', ['models'], 'Close-up: skiers on the opened runs');
    add(18, 'closeup-patroller', 'result', ['models'], 'Close-up: the patroller on the crest');
    add(19, 'closeup-lift', 'result', ['models'], 'Close-up: the lift tower and chairs');
    add(20, 'closeup-lodge', 'result', ['models'], 'Close-up: the lodge, by day');
    add(21, 'closeup-trees', 'result', ['models'], 'Close-up: the trees');
    add(22, 'closeup-lodge-dawn', 'dawn', ['models'], 'Close-up: the lodge at dawn (Dawn 8)');
    add(23, 'closeup-lodge-dusk', 'result', ['models'], 'Close-up: the lodge at dusk');
    add(24, 'closeup-slide-front', 'slide', ['snow'], "Close-up: the slide's front during the full run");
    add(25, 'closeup-slide-cloud', 'slide', ['snow'], "Close-up: the slide's powder cloud during the full run");
  }
  if (full) {
    const big = 'The largest slide of the season (Dawn 12, nothing fired: the thaw brings 16 cells into the lodge)';
    add(30, 'thaw16-release', 'thaw16', ['snow'], `${big}: the release, 0.6 s in`);
    add(31, 'thaw16-full-run', 'thaw16', ['snow'], `${big}: the full run, before any white`);
    add(32, 'thaw16-inside-powder', 'thaw16', ['snow'], `${big}: inside the powder, at the cut`);
    add(33, 'thaw16-after', 'thaw16', ['snow'], `${big}: after, the powder cleared`);
  }
  return list.filter((e) => want(e.group));
}

// ---- taking them ---------------------------------------------------------------------------------
const problems = [];
const files = [];
const failures = [];
let first = null;
const { browser, engine } = await launch();

// where a close-up is cut from the full picture when the page cannot move its camera there (runs in the page)
const cropBox = ({ name, B, last, entry }) => {
  const P = (i) => window.__pk.cellPoint(i);
  const W = window.innerWidth;
  const H = window.innerHeight;
  const mean = (...ids) => { const pts = ids.map(P); return { x: pts.reduce((s, q) => s + q.x, 0) / pts.length, y: pts.reduce((s, q) => s + q.y, 0) / pts.length }; };
  const cw = Math.abs(P(B.LODGE).x - P(B.TOWER).x); // a cell's width on the screen, at the foot
  let c;
  let wide;
  if (name === 'skiers') { c = mean(28, 29, 33, 34); wide = cw * 3.2; }
  else if (name === 'patroller') {
    // the patroller stands on the crest, off the board: where the picture's camera puts him (three.js hands the camera to scene.onBeforeRender)
    wide = Math.abs(P(2).x - P(1).x) * 3;
    try {
      const pk = window.__pk;
      const who = pk.world.resort.patroller;
      let scene = pk.world.sun;
      while (scene.parent) scene = scene.parent;
      const was = scene.onBeforeRender;
      let cam = null;
      scene.onBeforeRender = function seen(r, s, camera) { cam = camera; return was.apply(this, arguments); };
      pk.step(0);
      scene.onBeforeRender = was;
      const v = who.getWorldPosition(new who.position.constructor()).project(cam);
      c = { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H - wide * 0.08 };
    } catch { c = { x: W * 0.52, y: H * 0.07 }; }
  }
  else if (name === 'lift') { c = P(B.TOWER); c.y -= cw * 0.5; wide = cw * 3; }
  else if (name === 'lodge') { c = P(B.LODGE); c.y -= cw * 0.3; wide = cw * 2.6; }
  else if (name === 'trees') { c = mean(22, 27); wide = cw * 3; }
  else if (name === 'slide') { c = P(last); wide = W * 0.45; }
  else { c = P(entry); c.y -= H * 0.12; wide = W * 0.45; } // the cloud, above the front
  let width = Math.min(W, Math.max(260, wide));
  let height = (width * 9) / 16;
  if (height > H) { height = H; width = (H * 16) / 9; }
  const x = Math.max(0, Math.min(W - width, c.x - width / 2));
  const y = Math.max(0, Math.min(H - height, c.y - height / 2));
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
};

try {
for (const size of sizes) {
  const [w, h] = sizeOf(size);
  const list = manifest(size);
  const has = (moment) => list.find((e) => e.moment === moment);
  const groups = new Set(list.map((e) => e.group));
  const t0 = Date.now();

  const start = async (save) => {
    const p = await open(browser, site, w, h, { save, problems, label: size });
    if (!first) { first = p.info; console.log(`GL: ${p.info.gl}; quality level ${p.info.quality.level} of ${p.info.quality.of}; __pk.look ${p.info.look ? 'yes' : 'no'}, __pk.panels ${p.info.panels ? 'yes' : 'no'}`); }
    return p;
  };
  // the picture as it stands: nothing of the page's own may move while it is taken
  const freeze = (p) => p.pk(() => { for (const a of document.getAnimations()) if (a.playState === 'running') a.pause(); });
  const record = async (p, e, extra = {}) => {
    const state = await p.state();
    if (state.quality > 0) throw new Error(`${e.file}: drawn at quality level ${state.quality}, not the top`);
    files.push({ file: e.file, size, order: e.n, moment: e.moment, criteria: e.criteria, caption: e.caption, state, ...extra });
  };
  const shot = async (p, moment, { dawn = false } = {}) => {
    const e = has(moment);
    if (!e) return;
    await freeze(p);
    await p.page.waitForTimeout(150);
    await p.page.screenshot({ path: join(outDir, e.file) });
    const extra = {};
    if (dawn) extra.forecast = forecast(savedAt(await p.pk(() => window.__pk.game.S.dawn)));
    if (dawn && p.info.panels) {
      extra.panels = await p.pk(() => window.__pk.panels());
      console.log(`  ${e.file}: panels() covered ${JSON.stringify((extra.panels && extra.panels.covered) || [])}`);
    }
    await record(p, e, extra);
  };
  const closeup = async (p, moment, name, more = {}) => {
    const e = has(moment);
    if (!e) return;
    await freeze(p);
    if (p.info.look && await p.pk((n) => window.__pk.look(n) === true, name)) {
      await p.redraw();
      await p.redraw();
      await p.page.waitForTimeout(150);
      await p.page.screenshot({ path: join(outDir, e.file) });
      await record(p, e, { closeup: `the page's own camera: __pk.look('${name}')` });
      await p.pk(() => window.__pk.look(null));
      await p.redraw();
      return;
    }
    const box = await p.pk(cropBox, { name, B: BOARD, ...more });
    const tmp = join(outDir, `.crop-${e.n}.png`);
    await p.page.waitForTimeout(150);
    await p.page.screenshot({ path: tmp, clip: box });
    const made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-vf', `scale=${w}:${h}:flags=lanczos`, join(outDir, e.file)], { stdio: 'inherit' });
    rmSync(tmp, { force: true });
    if (made.status !== 0) throw new Error(`${e.file}: ffmpeg could not enlarge the crop`);
    await record(p, e, { closeup: `a crop of the full picture (${box.width}x${box.height} at ${box.x},${box.y}) enlarged to ${w}x${h}: this build has no __pk.look('${name}')` });
  };
  const sequence = async (group, save, body) => {
    if (!groups.has(group)) return;
    let p = null;
    try {
      p = await start(save);
      await body(p);
    } catch (err) {
      failures.push(`${size} ${group}: ${err.message.split('\n')[0]}`);
      console.log(`  FAILED ${size} ${group}: ${err.message.split('\n')[0]}`);
    } finally { if (p) await p.close(); }
  };
  const FINE = { fps: 60, slice: 1 / 60 };
  // a noon slide from the press of Noon: the release, the full run, (the cut,) and after
  const slide = async (p, names, closeups) => {
    const towerWasDown = await p.pk(() => Boolean(window.__pk.world.lift.down));
    await p.press('noon');
    await p.until(() => window.__pk.runs.length > 0, null, { ...FINE, most: 20, what: 'the slide to start' });
    await p.until(() => window.__pk.runs[0].time >= 0.6, null, { ...FINE, most: 10 });
    await shot(p, names.release);
    const m = await p.pk(slideMoments, { ...BOARD, towerWasDown });
    if (!m.target) throw new Error('this slide is not watched from the valley');
    await p.until((t) => window.__pk.runs[0].time >= t || window.__pk.white() > 0, m.tWhite - 0.3, { ...FINE, most: 60, what: 'the full run' });
    if (await p.pk(() => window.__pk.white() > 0 || !window.__pk.watching())) throw new Error('the full run could not be caught before the white');
    await shot(p, names.full);
    if (closeups) {
      await closeup(p, 'closeup-slide-front', 'slide', m);
      await closeup(p, 'closeup-slide-cloud', 'cloud', m);
    }
    await p.until(() => window.__pk.white() >= 0.999, null, { ...FINE, most: 60, what: 'the cut inside the powder' });
    await shot(p, names.inside);
    await p.until(() => window.__pk.white() < 0.05, null, { ...FINE, most: 30, what: 'the powder to clear' });
    await p.step(1, 60);
    await shot(p, names.after);
    return m;
  };

  await sequence('title', null, async (p) => {
    await p.step(2.5);
    await shot(p, 'title');
  });
  if (groups.has('dawn') || groups.has('pause')) {
    await sequence(groups.has('dawn') ? 'dawn' : 'pause', savedAt(8), async (p) => {
      await p.enter();
      await shot(p, 'dawn-storm-forecast', { dawn: true });
      await closeup(p, 'closeup-lodge-dawn', 'lodge');
      if (!groups.has('pause')) return;
      await p.press('menu');
      await p.step(0.9);
      if (!(await p.pk(() => window.__pk.paused()))) throw new Error('the pause menu did not open');
      await shot(p, 'pause-menu');
    });
  }
  await sequence('dawn3', savedAt(3), async (p) => {
    await p.enter();
    await shot(p, 'dawn3-west-wind', { dawn: true });
  });
  await sequence('noon', savedAt(2), async (p) => {
    await p.enter();
    await p.press('noon');
    const pressed = await p.pk(() => window.__pk.now());
    await p.until((t) => window.__pk.now() - t >= 3.2 - 1e-6, pressed, { ...FINE, most: 5 });
    const s = await p.state();
    if (s.tod < 0.999 || s.tod > 1.001 || s.runs !== 0) throw new Error(`3.2 s after Noon the day is not at noon with nothing sliding (tod ${s.tod}, ${s.runs} slides)`);
    await shot(p, 'noon-clear-before-slide');
  });
  await sequence('slide', scenarioSave(scenario), async (p) => {
    await p.enter();
    await slide(p, { release: 'noon-release', full: 'noon-full-run', inside: null, after: 'noon-stop-above-lift' }, true);
    if (await p.pk(() => Boolean(window.__pk.world.lift.down))) throw new Error('the lift tower fell: not a near miss');
  });
  await sequence('result', people, async (p) => {
    await p.enter();
    if (await p.pk(() => window.__pk.game.phase) !== 'result') throw new Error('the saved result did not come up');
    await p.step(7.5);
    await shot(p, 'result-skiers');
    for (const name of ['skiers', 'patroller', 'lift', 'lodge', 'trees']) await closeup(p, `closeup-${name}`, name);
    if (!has('dusk') && !has('night-storm')) return;
    await p.press('next');
    await p.until(() => window.__pk.game.tod >= 1.5, null, { slice: 1 / 30, most: 20, what: 'dusk' });
    await shot(p, 'dusk');
    await closeup(p, 'closeup-lodge-dusk', 'lodge');
    await p.until(() => window.__pk.storm.level() > 0.9, null, { slice: 1 / 30, most: 60, what: 'the storm' });
    await p.step(1.2);
    await shot(p, 'night-storm');
  });
  await sequence('race', savedAt(10), async (p) => {
    await p.enter();
    await shot(p, 'race-day', { dawn: true });
  });
  await sequence('race', savedAt(10, { botShots: true, noon: true }), async (p) => {
    await p.enter();
    await p.step(7);
    await shot(p, 'race-day-result');
  });
  await sequence('thaw', savedAt(12), async (p) => {
    await p.enter();
    await shot(p, 'thaw', { dawn: true });
  });
  await sequence('summary', savedAt(12, { botShots: true, noon: true }), async (p) => {
    await p.enter();
    await p.step(1);
    await p.press('next');
    await p.until(() => window.__pk.game.phase === 'over' && window.__pk.game.worst !== undefined, null, { most: 40, what: 'the summary' });
    await p.step(9);
    await shot(p, 'summary-medal');
  });
  await sequence('thaw16', savedAt(12), async (p) => {
    await p.enter();
    await slide(p, { release: 'thaw16-release', full: 'thaw16-full-run', inside: 'thaw16-inside-powder', after: 'thaw16-after' }, false);
  });
  console.log(`${size}: ${files.filter((f) => f.size === size).length} of ${list.length} pictures, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
} finally {
  // nothing is left running: the browser and the server stop here whatever happened
  await browser.close();
  await site.close();
}

// ---- the report ----------------------------------------------------------------------------------
const expected = sizes.flatMap((size) => manifest(size));
const missing = expected.filter((e) => !files.find((f) => f.file === e.file) || !existsSync(join(outDir, e.file))).map((e) => e.file);
const report = {
  tool: 'tools/polish-shots.mjs', root: shown(site.root), made: new Date().toISOString(), browser: engine,
  gl: first ? first.gl : null, quality: first ? first.quality : null, canvas: first ? first.canvas : null,
  hooks: first ? { look: first.look, panels: first.panels } : null,
  scenario: { ...scenario, line: scenarioLine(scenario) },
  resultAndNight: { dawn: PEOPLE.dawn, shots: PEOPLE.shots, why: `the biggest near miss (Dawn ${scenario.dawn}) opens ${scenario.open || 'no run'} and Dawn 12 has no night: the result with skiers, the people close-ups, dusk and the night storm come from Dawn 3 by the deep dive's line` },
  sizes, only, files, panels: files.filter((f) => f.panels).map((f) => ({ file: f.file, ...f.panels })), problems, failures, missing,
};
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 1));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LINES = { snow: 'snow: the slide and its powder cloud', 'terrain-light': 'terrain-light: the snow surface, shadows, haze, the time of day', models: 'models: skiers, patroller, lift, lodge, trees', 'weather-phone': 'weather-phone: the storm seen coming on a phone, the night storm', interface: 'interface: type, panels, icons at every size' };
const figure = (f) => `<figure class="${sizeOf(f.size)[0] < 700 ? 'tall' : 'wide'}"><a href="${esc(f.file)}"><img loading="lazy" src="${esc(f.file)}" alt="${esc(f.caption)}"></a><figcaption><b>${esc(f.file)}</b><br>${esc(f.caption)}${f.closeup ? `<br><i>${esc(f.closeup)}</i>` : ''}${f.panels ? `<br><i>panels(): covered ${esc(JSON.stringify(f.panels.covered || []))}</i>` : ''}</figcaption></figure>`;
const sections = Object.keys(LINES).map((c) => {
  const mine = files.filter((f) => f.criteria.includes(c)).sort((a, b) => sizes.indexOf(a.size) - sizes.indexOf(b.size) || a.order - b.order);
  return mine.length ? `<h2 id="${c}">${esc(LINES[c])} <small>(${mine.length})</small></h2><div class="grid">${mine.map(figure).join('\n')}</div>` : '';
}).join('\n');
writeFileSync(join(outDir, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Powder Keg: the shot list</title>
<style>body{margin:0;padding:24px;background:#12162c;color:#e8ecf8;font:15px/1.45 system-ui,sans-serif}h1{font-size:22px;margin:0 0 6px}h2{font-size:18px;margin:34px 0 12px;border-top:1px solid #39406a;padding-top:16px}small{opacity:.6;font-weight:400}p{margin:4px 0;max-width:110ch;opacity:.85}.grid{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}figure{margin:0;background:#1b2040;border-radius:8px;overflow:hidden}figure.wide{width:min(100%,620px)}figure.tall{width:230px}img{display:block;width:100%;height:auto;background:#000}figcaption{padding:8px 10px;font-size:12.5px}figcaption b{font-size:12px;word-break:break-all}nav a{color:#9fc0ff;margin-right:14px}.bad{color:#ff9a8a}</style>
<h1>Powder Keg: the shot list</h1>
<p>Taken from the built game at <code>${esc(shown(site.root))}</code> by <code>tools/polish-shots.mjs</code> in ${esc(engine)}; GL renderer: ${esc(report.gl)}; quality level ${report.quality ? report.quality.level : '?'} of ${report.quality ? report.quality.of : '?'}. Nothing is retouched; each close-up says whether it is the page's own camera or an enlarged crop.</p>
<p>${esc(scenarioLine(scenario))}. ${esc(scenario.how)}.</p>
<p>${esc(report.resultAndNight.why)}.</p>
<p class="${problems.length || missing.length ? 'bad' : ''}">Console: ${problems.length ? esc(problems.join(' | ')) : 'clean'}. Missing pictures: ${missing.length ? esc(missing.join(', ')) : 'none'}.</p>
<nav>${Object.keys(LINES).map((c) => `<a href="#${c}">${c}</a>`).join('')}</nav>
${sections}
</html>`);

console.log(`${files.length} pictures in ${outDir} (report.json, index.html), ${((Date.now() - started) / 1000).toFixed(0)} s`);
console.log(problems.length ? `console:\n  ${[...new Set(problems)].join('\n  ')}` : 'console clean');
if (failures.length) console.log(`failed:\n  ${failures.join('\n  ')}`);
if (missing.length) console.log(`missing:\n  ${missing.join('\n  ')}`);
process.exitCode = problems.length || failures.length || missing.length ? 1 : 0;
