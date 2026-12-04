// The model check: bots play many seasons with and without each season extra.
//   node test/model-check.js [--seeds 60] [--only base,cold,...] [--json out.json] [--place]
// An extra stays in the game only if it passes (see docs/PHASE2_RESULTS.md):
// the planner's lead over the greedy player grows with it, no single move
// dominates, and every lost lodge traces to a choice.
// `--place` also plays every exploder position with the planner (slow).

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { writeFileSync } from 'node:fs';
import { cellName, cloneState, firstLight, night, stormMap, fullDay, canHoldExploder, STEEP, COLS } from '../src/rules.js';
import { bots, enumerateDawn, bestDay } from '../src/solver.js';
import { FIRST_SEASON } from '../src/content.js';
import { generateSeason, DEFAULTS } from '../src/generator.js';
import * as Season from '../src/season.js';
import { playSeason } from './helpers/players.js';
import { phase1Season } from './helpers/phase1.js';

const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '-');
const OFF = { cold: false, thaw: false, dump: false, exploder: false, race: false };
export const CONFIGS = {
  'phase1-first': { spec: () => phase1Season(18), seeds: [18] },
  'phase1-seeds': { spec: (seed) => phase1Season(seed) },
  first: { spec: () => FIRST_SEASON, seeds: [0] },
  base: { spec: (seed) => generateSeason(seed, 0, OFF) },
  cold: { spec: (seed) => generateSeason(seed, 0, { ...OFF, cold: true }) },
  thaw: { spec: (seed) => generateSeason(seed, 0, { ...OFF, thaw: true }) },
  dump: { spec: (seed) => generateSeason(seed, 0, { ...OFF, dump: true }) },
  exploder: { spec: (seed) => generateSeason(seed, 0, { ...OFF, exploder: true }) },
  'exploder-auto': { spec: (seed) => generateSeason(seed, 0, { ...OFF, exploder: 'auto' }) },
  race: { spec: (seed) => generateSeason(seed, 0, { ...OFF, race: true }) },
  all: { spec: (seed) => generateSeason(seed, 0, DEFAULTS) },
  kept: { spec: (seed) => generateSeason(seed, 0, { ...OFF, dump: true, thaw: true, race: true }) },
  coldlate: { spec: (seed) => generateSeason(seed, 0, { ...OFF, cold: 'late' }) },
  coldlate2: { spec: (seed) => generateSeason(seed, 0, { ...OFF, cold: 'late2' }) },
  coldstorm: { spec: (seed) => generateSeason(seed, 0, { ...OFF, cold: 'storm' }) },
  cold2: { spec: (seed) => generateSeason(seed, 0, { ...OFF, cold: 2 }) },
  thawmid: { spec: (seed) => generateSeason(seed, 0, { ...OFF, thawMid: true }) },
  thaw2: { spec: (seed) => generateSeason(seed, 0, { ...OFF, thaw: true, thawMid: true }) },
  dumpeve: { spec: (seed) => generateSeason(seed, 0, { ...OFF, dump: 'eve' }) },
  dumpthaw: { spec: (seed) => generateSeason(seed, 0, { ...OFF, dump: 'eve', thaw: true }) },
};
export const PLAYERS = [
  ['planner2', 'Planner: solves the dawn and reads the forecast'],
  ['planner', 'Greedy: solves today for the most money, ignores the forecast'],
  ['greedy', 'Preview-follower: takes the best-looking preview, one shot at a time'],
  ['random', 'Careless: three charges wherever'],
  ['topdown', 'Habit: always the reddest, highest cell'],
  ['undercut', 'Habit: always undercut the lowest loaded cell'],
  ['idle', 'Fires nothing'],
];

// was a lost lodge still preventable on the dawn it fell, or the dawn before?
function traceLoss(S) {
  const lostAt = S.log[S.log.length - 1].dawn;
  const at = (dawn) => { const R = Season.replayDawn(S, dawn); return R; };
  const today = at(lostAt);
  if (bestDay(today.state, Season.weatherAt(today), Season.raceAt(today))) return 'same dawn';
  if (lostAt <= S.spec.boards.length) return 'earlier';
  const prev = at(lostAt - 1);
  for (const o of enumerateDawn(prev.state, Season.weatherAt(prev), Season.raceAt(prev))) {
    if (o.lodgeLost) continue;
    const t = cloneState(o.state);
    night(t, stormMap(Season.stormAfter(prev)));
    firstLight(t);
    if (bestDay(t, Season.weatherAt(today), Season.raceAt(today))) return 'dawn before';
  }
  return 'earlier';
}

function runTask({ config, seed, place }) {
  const spec = CONFIGS[config].spec(seed);
  const out = { config, seed, possible: Season.possibleOf(spec), spec: { race: spec.race, exploder: spec.exploder, cold: spec.weather.indexOf('cold'), thaw: spec.weather.indexOf('thaw'), dump: spec.storms.indexOf('A') + 1 }, players: {} };
  for (const [name] of PLAYERS) {
    const S = playSeason(name, spec);
    const sum = Season.summary(S);
    out.players[name] = {
      bank: sum.bank, lostAt: sum.lostAt, incomes: S.log.map((d) => d.income), first: S.log.map((d) => (d.shots.length ? d.shots[0] : -1)),
      held: S.log.map((d) => d.shots.length), exploder: S.state.exploder, trace: sum.lostAt ? traceLoss(S) : '',
    };
    if (name === 'planner2') {
      // on the boards the planner met: what the day could pay at most, and what the two players
      // that look at today only would have taken from the same board
      out.within = S.log.map((d) => {
        const R = Season.replayDawn(S, d.dawn);
        const ctx = { ...Season.context(R), nextStorm: undefined };
        const weather = Season.weatherAt(R);
        const race = Season.raceAt(R);
        const pay = (shots) => { const T = Season.replayDawn(S, d.dawn); for (const i of shots) Season.fire(T, i); return T.phase === 'dawn' ? Season.pressNoon(T).day.income : 0; };
        const best = bestDay(R.state, weather, race);
        return { dawn: d.dawn, weather, race, best: best ? best.income : 0, preview: pay(bots.greedy(R.state, ctx)), solved: pay(bots.planner(R.state, ctx)), planner: d.income };
      });
    }
  }
  if (place && spec.exploder) {
    out.place = [];
    for (let i = 0; i < STEEP * COLS; i++) {
      if (!canHoldExploder(i)) continue;
      const S = playSeason('planner2', spec, undefined, i);
      out.place.push({ cell: i, bank: S.bank, lost: Season.summary(S).lostAt });
    }
  }
  return out;
}

export function runAll(tasks, threads = Math.max(1, Math.min(tasks.length, availableParallelism() - 2))) {
  return new Promise((done, fail) => {
    const results = [];
    let next = 0;
    let live = threads;
    for (let k = 0; k < threads; k++) {
      const w = new Worker(new URL(import.meta.url));
      const feed = () => { if (next < tasks.length) w.postMessage(tasks[next++]); else { w.terminate(); if (--live === 0) done(results); } };
      w.on('message', (r) => { results.push(r); feed(); });
      w.on('error', fail);
      feed();
    }
  });
}

export function tally(rows) {
  const t = { seasons: rows.length, possible: rows.reduce((s, r) => s + r.possible, 0), players: {} };
  for (const [name] of PLAYERS) {
    const p = rows.map((r) => r.players[name]);
    t.players[name] = {
      bank: p.reduce((s, x) => s + x.bank, 0),
      lost: p.filter((x) => x.lostAt).length,
      traces: p.filter((x) => x.lostAt).reduce((m, x) => { m[x.trace] = (m[x.trace] || 0) + 1; return m; }, {}),
    };
  }
  return t;
}
export function report(config, rows) {
  if (!rows.length) return '';
  const t = tally(rows);
  const lines = [`\n== ${config}: ${t.seasons} season${t.seasons > 1 ? 's' : ''}, $${t.possible}k possible ==`];
  for (const [name, what] of PLAYERS) {
    const p = t.players[name];
    const tr = Object.entries(p.traces).map(([k, v]) => `${v} ${k}`).join(', ');
    lines.push(`${what.padEnd(70)} ${pct(p.bank, t.possible).padStart(4)}  $${(p.bank / t.seasons).toFixed(1)}k  lodge lost ${p.lost}/${t.seasons}${tr ? ` (${tr})` : ''}`);
  }
  const lead = (a, b) => ((100 * (t.players[a].bank - t.players[b].bank)) / t.possible).toFixed(1);
  lines.push(`planner's lead over greedy: ${lead('planner2', 'planner')} points; over the preview-follower: ${lead('planner2', 'greedy')} points`);
  // the planner's first charge: is there one move it always makes?
  const first = {};
  let dawns = 0;
  let noCharge = 0;
  for (const r of rows) for (const c of r.players.planner2.first) { dawns += 1; if (c < 0) noCharge += 1; else first[c] = (first[c] || 0) + 1; }
  const top = Object.entries(first).sort((a, b) => b[1] - a[1]);
  if (top.length) lines.push(`planner's first charge: ${Object.keys(first).length} different cells; commonest ${cellName(Number(top[0][0]))} on ${pct(top[0][1], dawns)} of dawns; none fired on ${pct(noCharge, dawns)}`);
  // within one dawn, on the planner's boards
  const w = rows.flatMap((r) => r.within || []);
  const sum = (list, key) => list.reduce((s, x) => s + x[key], 0);
  const kinds = [['all dawns', w], ['sun', w.filter((x) => x.weather === 'sun' && !x.race)], ['cold snap', w.filter((x) => x.weather === 'cold')], ['thaw', w.filter((x) => x.weather === 'thaw')], ['race day', w.filter((x) => x.race)]];
  for (const [label, list] of kinds) {
    if (!list.length) continue;
    lines.push(`within a dawn (${label}, ${list.length} boards): preview-follower takes ${pct(sum(list, 'preview'), sum(list, 'best'))} of what the dawn can pay, short on ${pct(list.filter((x) => x.preview < x.best).length, list.length)} of boards`);
  }
  const places = rows.filter((r) => r.place);
  if (places.length) {
    const wins = {};
    let spread = 0;
    let worstLost = 0;
    for (const r of places) {
      const top2 = Math.max(...r.place.map((p) => p.bank));
      const banks = r.place.map((p) => p.bank).sort((a, b) => a - b);
      spread += top2 - banks[Math.floor(banks.length / 2)];
      worstLost += r.place.filter((p) => p.lost).length;
      const bestCells = r.place.filter((p) => p.bank === top2);
      for (const p of bestCells) wins[p.cell] = (wins[p.cell] || 0) + 1 / bestCells.length;
    }
    const order = Object.entries(wins).sort((a, b) => b[1] - a[1]);
    lines.push(`exploder position (planner, every cell tried, ${places.length} seasons): best cell is ${order.slice(0, 6).map(([c, n]) => `${cellName(Number(c))} ${pct(n, places.length)}`).join(', ')}; best beats the median cell by $${(spread / places.length).toFixed(1)}k a season; ${worstLost} of ${places.length * places[0].place.length} placements lose the lodge`);
  }
  return lines.join('\n');
}

if (!isMainThread) {
  parentPort.on('message', (task) => parentPort.postMessage(runTask(task)));
} else if (process.argv[1] && process.argv[1].endsWith('model-check.js')) {
  const args = process.argv.slice(2);
  const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
  const seeds = Number(arg('--seeds', 60));
  const from = Number(arg('--from', 1));
  const only = arg('--only', Object.keys(CONFIGS).join(',')).split(',');
  const place = args.includes('--place');
  const tasks = [];
  for (const config of only) for (const seed of CONFIGS[config].seeds || Array.from({ length: seeds }, (_, k) => k + from)) tasks.push({ config, seed, place: place && config.startsWith('exploder') });
  const results = await runAll(tasks);
  if (arg('--json')) writeFileSync(arg('--json'), JSON.stringify(results));
  for (const config of only) console.log(report(config, results.filter((r) => r.config === config)));
}

