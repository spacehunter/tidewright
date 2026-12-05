// The timing of the noon slide and its near miss at the lift, frame by frame, so that a build can
// be shown to play the moment exactly as phase 4 did. One command:
//   node tools/polish-timing.mjs [--root dist/jam] [--out dist/polish/timing.json]
//        [--compare tools/polish-timing-phase4.json] [--scenario 12:C4] [--label <what build this is>]
// The scenario is the biggest noon near miss at the lift of the first season, found by search
// (polish-common.mjs; the same one polish-shots and polish-video show). The page runs with
// ?capture=1 and is stepped exactly 1/60 s at a time from the press of Noon. Written down, in
// seconds of the game's clock (__pk.now()) after the press, rounded to 0.0001:
//   noon          when game.tod reaches 1
//   slideStart    the first frame with a slide (runs.length > 0)
//   slide.time, slide.scale   runs[0].time and runs[0].scale on every frame of the slide
//   watching      when the valley camera takes over and when it lets go (__pk.watching())
//   white         __pk.white() on every frame from the first that is not 0 to the last
//   cut           the frame white peaks at 1: the cut inside the powder
//   liftDown      when world.lift.down turns true (never, in a near miss)
//   result        when game.phase becomes 'result'
//   plan          runs[0].plan.events as [type, cell, t], and plan.end
// and the same for a charge whose own slide takes the lift tower, which the page stages from the
// valley in the same way (`charge`: on the scenario's morning if a single charge does it there,
// else on the first morning of the season where one does; null when none does).
// --compare prints "identical" or every key that differs with both values, and exits non-zero
// on a difference. tools/polish-timing-phase4.json is phase 4's build, measured by this tool.
// Needs Playwright.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { arg, here, serve, launch, open, savedAt, findScenario, scenarioLine, scenarioSave, towerCharge, shown } from './polish-common.mjs';

const site = await serve(arg('--root', join(here, 'dist/jam')));
const outFile = resolve(arg('--out', join(here, 'dist/polish/timing.json')));
const compare = arg('--compare', '');
const scenario = findScenario();
console.log(scenarioLine(scenario));

// Steps the page 1/60 s at a time from now until `done` holds, and writes down what the slide does. (Runs in the page.)
const watch = async ({ until, most }) => {
  const pk = window.__pk;
  const r4 = (x) => Math.round(x * 1e4) / 1e4;
  const t0 = pk.now();
  const out = { noon: null, slideStart: null, slideEnd: null, slide: { time: [], scale: [] }, watching: { from: null, to: null }, whiteFrom: null, white: [], cut: null, liftDown: null, result: null, back: null, frames: 0, plan: null };
  if (pk.game.tod >= 1) out.noon = 0;
  let run = null;
  let wasWatching = false;
  let zeros = [];
  for (let k = 0; k < most * 60; k++) {
    window.__polishStep(1 / 60);
    await window.__polishTurn();
    const t = r4(pk.now() - t0);
    out.frames = k + 1;
    if (out.noon === null && pk.game.tod >= 1) out.noon = t;
    if (!run && pk.runs.length > 0) {
      run = pk.runs[0];
      out.slideStart = t;
      out.plan = { events: run.plan.events.map((e) => [e.type, e.cell, r4(e.t)]), end: r4(run.plan.end) };
    }
    if (run && out.slideEnd === null) {
      if (pk.runs.includes(run)) { out.slide.time.push(r4(run.time)); out.slide.scale.push(r4(run.scale === undefined ? 1 : run.scale)); } else out.slideEnd = t;
    }
    const w = pk.watching();
    if (w && !wasWatching && out.watching.from === null) out.watching.from = t;
    if (!w && wasWatching) out.watching.to = t;
    wasWatching = w;
    const white = r4(pk.white());
    if (white > 0) {
      if (out.whiteFrom === null) out.whiteFrom = t;
      out.white.push(...zeros, white);
      zeros = [];
      if (white >= 1 && out.cut === null) out.cut = t;
    } else if (out.whiteFrom !== null) zeros.push(0);
    if (out.liftDown === null && pk.world.lift.down) out.liftDown = t;
    if (out.result === null && pk.game.phase === 'result') out.result = t;
    if (until === 'result' ? out.result !== null : (run && pk.runs.length === 0 && pk.game.phase !== 'busy' && !w)) { out.back = t; break; }
  }
  return out;
};

let failed = '';
const result = { tool: 'tools/polish-timing.mjs', step: '1/60 s', scenario: { dawn: scenario.dawn, shots: scenario.shots, mass: scenario.mass, stops: scenario.stops }, noon: null, charge: null };
const about = { build: arg('--label', shown(site.root)), made: new Date().toISOString() };
const { browser, engine } = await launch();
try {
  const problems = [];
  const p = await open(browser, site, 1280, 720, { save: scenarioSave(scenario), problems });
  about.browser = engine;
  about.gl = p.info.gl;
  about.quality = p.info.quality.level;
  console.log(`GL: ${p.info.gl}; quality level ${p.info.quality.level} of ${p.info.quality.of}`);
  await p.enter();
  await p.press('noon');
  result.noon = await p.pk(watch, { until: 'result', most: 90 });
  await p.close();
  if (result.noon.result === null) failed = 'the result never came up';
  if (result.noon.liftDown !== null) failed = 'the lift tower fell: not a near miss';

  const charge = towerCharge(scenario);
  if (charge) {
    const q = await open(browser, site, 1280, 720, { save: savedAt(charge.dawn), problems });
    await q.enter();
    const pt = await q.cellPoint(charge.cell);
    await q.page.mouse.move(pt.x, pt.y);
    await q.step(0.3);
    await q.page.mouse.click(pt.x, pt.y);
    result.charge = { ...charge, ...(await q.pk(watch, { until: 'back', most: 90 })) };
    if (result.charge.slideStart === null) failed = `the charge at ${charge.cell} on Dawn ${charge.dawn} was not fired`;
    await q.close();
  }
  if (problems.length) { failed = `console: ${problems.join(' | ')}`; }
} finally {
  await browser.close();
  await site.close();
}

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify({ ...result, about }, null, 1));
const n = result.noon;
console.log(`noon: the sun at noon ${n.noon} s after the press, the slide from ${n.slideStart} to ${n.slideEnd} (${n.slide.time.length} frames, its own clock to ${n.slide.time[n.slide.time.length - 1]}), watched from the valley ${n.watching.from} to ${n.watching.to}, white from ${n.whiteFrom}, the cut at ${n.cut}, lift down ${n.liftDown}, result at ${n.result}; plan: ${n.plan ? n.plan.events.length : 0} events, end ${n.plan ? n.plan.end : '?'}`);
const c = result.charge;
console.log(c ? `charge ${c.cell} on Dawn ${c.dawn} (takes the tower): the slide from ${c.slideStart} to ${c.slideEnd}, watched ${c.watching.from} to ${c.watching.to}, the cut at ${c.cut}, lift down ${c.liftDown}, back at ${c.back}` : 'charge: no single charge takes the lift tower on any morning of the season (skipped)');
console.log(outFile);
if (failed) { console.log(`FAILED: ${failed}`); process.exitCode = 1; }

if (compare) {
  const other = JSON.parse(readFileSync(resolve(compare), 'utf8'));
  const diffs = [];
  const walk = (a, b, key) => {
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) diffs.push(`${key}.length: ${b.length} there, ${a.length} here`);
      let shown = 0;
      for (let k = 0; k < Math.min(a.length, b.length); k++) {
        if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) { if (shown++ < 5) diffs.push(`${key}[${k}]: ${JSON.stringify(b[k])} there, ${JSON.stringify(a[k])} here`); }
      }
      if (shown > 5) diffs.push(`${key}: ${shown - 5} more entries differ`);
    } else if (a && b && typeof a === 'object' && typeof b === 'object') {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], key ? `${key}.${k}` : k);
    } else if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push(`${key}: ${JSON.stringify(b)} there, ${JSON.stringify(a)} here`);
  };
  for (const k of ['step', 'scenario', 'noon', 'charge']) walk(result[k], other[k], k);
  console.log(diffs.length ? `timing DIFFERS from ${compare} ("there"):\n  ${diffs.join('\n  ')}` : `timing identical to ${compare}`);
  if (diffs.length) process.exitCode = 1;
}
