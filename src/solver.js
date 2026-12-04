// Search and bots on top of the rules, ported from the model that checked them.
// The page uses bestDay(); the tests use the bots to check the connected run.

import {
  N, COLS, STEEP, RULES, MOUNTAIN, rowOf,
  RUN_KEYS, cloneState, stateKey, stateFromRows, canShoot, canHoldExploder, runIncome,
  fireCharge, firstLight, placeExploder, openResort, night, stormMap, playDawn,
} from './rules.js';

// the cells that can be fired on now: with a charge, or by the exploder above one of them
export function legalShots(s) {
  const list = [];
  if (s.charges > 0) {
    for (let i = 0; i < STEEP * COLS; i++) if (s.snow[i] >= RULES.loaded) list.push(i);
  } else if (canShoot(s, s.exploder)) {
    list.push(s.exploder);
  }
  return list;
}

// Every distinct way a dawn can end (shots in order, then noon), one entry per
// distinct board. Plans whose charge hits the lodge are left out: nobody picks them.
export function enumerateDawn(s0, weather = 'sun', race = false) {
  const found = new Map(); // key -> { shots, s (before noon), buried }
  const seen = new Map();
  const bit = { g: 1, b: 2, k: 4 };
  const walk = (s, shots, buried) => {
    const key = `${stateKey(s)}|${buried}`;
    const known = seen.get(key);
    if (known !== undefined && known <= shots.length) return;
    seen.set(key, shots.length);
    found.set(key, { shots: shots.slice(), s, buried });
    for (const i of legalShots(s)) {
      const t = cloneState(s);
      const log = fireCharge(t, i);
      if (t.lodgeHit) continue;
      let b = buried;
      for (const k of log.buried) b |= bit[k];
      shots.push(i);
      walk(t, shots, b);
      shots.pop();
    }
  };
  walk(cloneState(s0), [], 0);
  const results = [];
  for (const v of found.values()) {
    const state = v.s; // each board was reached once and is not walked again
    const day = openResort(state, weather, RUN_KEYS.filter((k) => v.buried & bit[k]), race);
    results.push({
      shots: v.shots, state, income: day.income, open: day.open,
      lodgeLost: state.lodgeHit, towerHit: state.towerDown === RULES.towerDownDays, noonLog: day.noonLog,
    });
  }
  return results;
}

// The best income a dawn can still pay with the lodge standing, or null when
// every plan loses the lodge. Ties go to the plan with fewer charges.
export function bestDay(s, weather = 'sun', race = false) {
  let best = null;
  for (const o of enumerateDawn(s, weather, race)) {
    if (o.lodgeLost) continue;
    if (!best || o.income > best.income || (o.income === best.income && o.shots.length < best.shots.length)) best = o;
  }
  return best;
}

// How much trouble a board holds (lower is better): snow by state, forest lost.
export function worry(s) {
  let w = 0;
  for (let i = 0; i < STEEP * COLS; i++) w += s.snow[i] >= RULES.primed ? 3 : s.snow[i] >= RULES.loaded ? 1.2 : s.snow[i] * 0.3;
  for (let i = STEEP * COLS; i < N; i++) if (MOUNTAIN.feat[i] === 'T' && !s.forest[i]) w += 4;
  return w;
}

// Fire by a fixed habit: the best-scoring legal cell whose slide misses the lodge, until charges run out.
function habit(s0, score) {
  const s = cloneState(s0);
  const shots = [];
  for (;;) {
    const order = legalShots(s).map((i) => ({ i, v: score(i, s) })).sort((a, b) => b.v - a.v);
    let fired = false;
    for (const { i } of order) {
      const t = cloneState(s);
      fireCharge(t, i);
      if (t.lodgeHit) continue;
      shots.push(i);
      Object.assign(s, t);
      fired = true;
      break;
    }
    if (!fired) break;
  }
  return shots;
}

// Each plan takes (state, ctx) and returns { shots, v }: this dawn's shots and how good the
// player thinks the dawn then looks.
// ctx = { weather, race (is today race day), nextStorm (steps per cell, or undefined: no tomorrow),
//         nextWeather, nextRace, raceSoon (race day is the day after tomorrow) }
const dayValue = (o) => o.income * 10 - worry(o.state) - (o.state.towerDown ? 60 : 0) + 0.5 * o.state.charges - 0.01 * o.shots.length;

export const plans = {
  // fires nothing
  idle: () => ({ shots: [], v: 0 }),
  // habit: always the reddest, highest cell
  topdown: (s) => ({ shots: habit(s, (i, st) => st.snow[i] * 100 - rowOf(i)), v: 0 }),
  // habit: always undercut the lowest loaded cell
  undercut: (s) => ({ shots: habit(s, (i, st) => rowOf(i) * 100 + st.snow[i]), v: 0 }),
  // takes the best-looking preview, one shot at a time
  greedy: (s0, ctx) => {
    let s = cloneState(s0);
    const shots = [];
    const buried = new Set();
    const lookNow = (st, b) => {
      const t = cloneState(st);
      const day = openResort(t, ctx.weather, [...b], ctx.race);
      return t.lodgeHit ? -1e6 : day.income * 10 - worry(t);
    };
    let current = lookNow(s, buried);
    for (;;) {
      let best = null;
      for (const i of legalShots(s)) {
        const t = cloneState(s);
        const log = fireCharge(t, i);
        if (t.lodgeHit) continue;
        const b = new Set(buried);
        for (const k of log.buried) b.add(k);
        const v = lookNow(t, b);
        if (!best || v > best.v) best = { v, i, t, b };
      }
      if (!best || best.v <= current) break;
      s = best.t;
      shots.push(best.i);
      current = best.v;
      for (const k of best.b) buried.add(k);
    }
    return { shots, v: current };
  },
  // solves today perfectly, ignores the forecast
  planner: (s, ctx) => {
    let best = null;
    for (const o of enumerateDawn(s, ctx.weather, ctx.race)) {
      if (o.lodgeLost) continue;
      const v = dayValue(o);
      if (!best || v > best.v) best = { v, shots: o.shots };
    }
    return best || { shots: [], v: -1e6 };
  },
  // solves today and reads tonight's forecast: full search of tomorrow on the best of today's results
  planner2: (s, ctx) => {
    const outs = enumerateDawn(s, ctx.weather, ctx.race).filter((o) => !o.lodgeLost);
    if (!outs.length) return { shots: [], v: -1e6 };
    for (const o of outs) o.v1 = dayValue(o);
    outs.sort((a, b) => b.v1 - a.v1);
    const keep = new Set(outs.slice(0, ctx.K || 40));
    const byIncome = {};
    for (const o of outs) (byIncome[o.income] = byIncome[o.income] || []).push(o);
    for (const list of Object.values(byIncome)) list.slice(0, 12).forEach((o) => keep.add(o));
    [...outs].sort((a, b) => worry(a.state) - worry(b.state)).slice(0, 12).forEach((o) => keep.add(o));
    const memo = new Map();
    let best = null;
    for (const o of keep) {
      let v2 = 0;
      if (ctx.nextStorm !== undefined) {
        const t = cloneState(o.state);
        night(t, ctx.nextStorm);
        firstLight(t);
        const key = stateKey(t);
        if (!memo.has(key)) {
          let b2 = -200; // no plan survives tomorrow
          for (const p of enumerateDawn(t, ctx.nextWeather, ctx.nextRace)) {
            if (p.lodgeLost) continue;
            const v = dayValue(p);
            if (v > b2) b2 = v;
          }
          memo.set(key, b2);
        }
        v2 = memo.get(key);
      }
      const v = o.income * 10 + v2 - (o.state.towerDown ? 30 : 0) - 0.01 * o.shots.length;
      if (!best || v > best.v) best = { v, shots: o.shots };
    }
    return best;
  },
};

// Each bot takes (state, ctx) and returns this dawn's shots.
export const bots = Object.fromEntries(Object.entries(plans).map(([name, plan]) => [name, (s, ctx) => plan(s, ctx).shots]));

// Where each kind of player bolts the exploder on the dawn it arrives: the thinking
// players try every cell and keep the one their own plan likes best; the habits follow the habit.
export function chooseExploder(name, s, ctx) {
  const cells = [];
  for (let i = 0; i < STEEP * COLS; i++) if (canHoldExploder(i)) cells.push(i);
  const byScore = (score) => cells.reduce((best, i) => (score(i) > score(best) ? i : best), cells[0]);
  if (name === 'topdown') return byScore((i) => s.snow[i] * 100 - rowOf(i));
  if (name === 'undercut') return byScore((i) => (s.snow[i] ? 1000 : 0) + rowOf(i) * 100 + s.snow[i]);
  if (!plans[name] || name === 'idle') return cells[Math.floor(cells.length / 2)];
  let best = null;
  for (const i of cells) {
    const t = cloneState(s);
    placeExploder(t, i, ctx.exploderAuto);
    firstLight(t);
    const v = t.lodgeHit ? -1e6 : plans[name](t, ctx).v;
    if (!best || v > best.v) best = { v, i };
  }
  return best.i;
}

// Play a run of connected dawns with one bot. `storms[d]` falls on the night after dawn d;
// the storm after the last dawn is forecast but never lands.
export function playRun(start, storms, bot, weather = 'sun') {
  let s = cloneState(start);
  let bank = 0;
  const days = [];
  for (let d = 0; d < storms.length; d++) {
    const ctx = { weather, nextStorm: stormMap(storms[d]), nextWeather: weather };
    const shots = bot(s, ctx);
    const r = playDawn(s, shots, weather);
    bank += r.income;
    days.push({ shots, income: r.income, open: r.open, lodgeLost: r.lodgeLost, towerHit: r.state.towerDown === RULES.towerDownDays, before: s, after: r.state });
    if (r.lodgeLost) return { bank, lodgeLostOn: d, days };
    s = cloneState(r.state);
    if (d + 1 < storms.length) night(s, stormMap(storms[d]));
  }
  return { bank, lodgeLostOn: -1, days };
}

// The most a run can bank with the lodge standing at the end (full search, memoised).
// Returns null if no line keeps the lodge.
export function bestRun(start, storms, weather = 'sun') {
  const memo = new Map();
  const solve = (s, d) => {
    const key = `${d}#${stateKey(s)}`;
    if (memo.has(key)) return memo.get(key);
    let best = null;
    for (const o of enumerateDawn(s, weather)) {
      if (o.lodgeLost) continue;
      let bank = o.income;
      let line = [o.shots];
      if (d + 1 < storms.length) {
        const t = cloneState(o.state);
        night(t, stormMap(storms[d]));
        const rest = solve(t, d + 1);
        if (!rest) continue;
        bank += rest.bank;
        line = line.concat(rest.line);
      }
      if (!best || bank > best.bank) best = { bank, line };
    }
    memo.set(key, best);
    return best;
  };
  return solve(cloneState(start), 0);
}

// ---- a whole season, solved ---------------------------------------------------------------
// The most a season can bank with the lodge standing at the end, and a line of play that
// banks it: full search with a bound (a branch is dropped once even full days from there on
// could not reach the target), the target lowered a step at a time from "every run open on
// every day" until a line is found. Returns { best, line } with line[dawn - 1] = { exploder, shots },
// null if no line keeps the lodge, or { gaveUp: true } after `maxNodes` boards.
export function bestSeason(spec, { maxNodes = Infinity, floor = 0 } = {}) {
  const DAWNS = spec.weather.length - 1;
  const race = (d) => spec.race === d;
  const full = (d) => RUN_KEYS.reduce((sum, k) => sum + runIncome(k, race(d)), 0);
  const rest = new Array(DAWNS + 2).fill(0); // rest[d]: the most dawns d..last could pay
  for (let d = DAWNS; d >= 1; d--) rest[d] = rest[d + 1] + full(d);
  const first = spec.boards.length; // the mountain is kept from this dawn on
  const line = [];
  let fixed = 0;
  for (let d = 1; d < first; d++) {
    const day = bestDay(stateFromRows(spec.boards[d - 1]), spec.weather[d], race(d));
    if (!day) return null;
    fixed += day.income;
    line.push({ exploder: -1, shots: day.shots });
  }
  const memo = new Map(); // key -> { val, exploder, shots, next } when solved, { below } when known to be under a target
  let nodes = 0;
  const GAVE_UP = Symbol('gave up');
  // the best total from dawn d on if it is at least `need`, else -1
  const solve = (s, d, need) => {
    if (need > rest[d]) return -1;
    const key = `${d}#${stateKey(s)}`;
    const known = memo.get(key);
    if (known) {
      if (known.val !== undefined) return known.val >= need ? known.val : -1;
      if (known.below <= need) return -1;
    }
    if (++nodes > maxNodes) throw GAVE_UP;
    let found = null;
    let target = need;
    const placements = spec.exploder > 0 && d >= spec.exploder && s.exploder < 0;
    const starts = [];
    if (placements) {
      for (let i = 0; i < STEEP * COLS; i++) if (canHoldExploder(i)) { const t = cloneState(s); placeExploder(t, i, Boolean(spec.exploderAuto)); firstLight(t); if (!t.lodgeHit) starts.push(t); }
    } else starts.push(s);
    for (const s1 of starts) {
      // one entry per board the night leaves behind: the plan that pays most for it
      const children = new Map();
      for (const o of enumerateDawn(s1, spec.weather[d], race(d))) {
        if (o.lodgeLost) continue;
        const t = o.state;
        if (d < DAWNS) { night(t, stormMap(spec.storms[d])); firstLight(t); if (t.lodgeHit) continue; }
        const k = d < DAWNS ? stateKey(t) : '';
        const c = children.get(k);
        if (!c || o.income > c.income) children.set(k, { income: o.income, t, shots: o.shots, key: k });
      }
      const list = [...children.values()].sort((a, b) => b.income - a.income || worry(a.t) - worry(b.t));
      for (const c of list) {
        if (c.income + rest[d + 1] < target) break; // sorted: no later child can reach it either
        let total = c.income;
        if (d < DAWNS) {
          const r = solve(c.t, d + 1, target - c.income);
          if (r < 0) continue;
          total += r;
        }
        if (total >= target) {
          found = { val: total, exploder: placements ? s1.exploder : -1, shots: c.shots, next: d < DAWNS ? `${d + 1}#${c.key}` : null };
          target = total + 1;
        }
      }
    }
    if (found) { memo.set(key, found); return found.val; }
    memo.set(key, { below: Math.min(need, known && known.below !== undefined ? known.below : Infinity) });
    return -1;
  };
  const start = stateFromRows(spec.boards[first - 1]);
  start.day = first;
  const startKey = `${first}#${stateKey(start)}`;
  try {
    for (let need = rest[first]; need >= Math.max(0, floor - fixed); need--) {
      if (solve(start, first, need) >= 0) break;
    }
  } catch (err) {
    if (err === GAVE_UP) return { gaveUp: true, nodes };
    throw err;
  }
  const top = memo.get(startKey);
  if (!top || top.val === undefined) return null;
  for (let key = startKey; key; key = memo.get(key).next) line.push({ exploder: memo.get(key).exploder, shots: memo.get(key).shots });
  return { best: fixed + top.val, line, nodes };
}
