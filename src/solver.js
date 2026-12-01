// Search and bots on top of the rules, ported from the model that checked them.
// The page uses bestDay(); the tests use the bots to check the connected run.

import {
  N, COLS, STEEP, RULES, MOUNTAIN, rowOf,
  cloneState, stateKey, slide, fireCharge, openResort, night, stormMap, playDawn,
} from './rules.js';

export function legalShots(s) {
  const list = [];
  for (let i = 0; i < STEEP * COLS; i++) if (s.snow[i] >= RULES.loaded) list.push(i);
  return list;
}

// Every distinct way a dawn can end (shots in order, then noon), one entry per
// distinct board. Plans whose charge hits the lodge are left out: nobody picks them.
export function enumerateDawn(s0, weather = 'sun') {
  const found = new Map(); // key -> { shots, s (before noon), buried }
  const seen = new Map();
  const walk = (s, shots, buried) => {
    const key = `${stateKey(s)}|${[...buried].sort().join('')}`;
    if (seen.has(key) && seen.get(key) <= shots.length) return;
    seen.set(key, shots.length);
    found.set(key, { shots: shots.slice(), s, buried });
    if (s.charges <= 0) return;
    for (const i of legalShots(s)) {
      const t = cloneState(s);
      const log = fireCharge(t, i);
      if (t.lodgeHit) continue;
      const b = new Set(buried);
      for (const k of log.buried) b.add(k);
      shots.push(i);
      walk(t, shots, b);
      shots.pop();
    }
  };
  walk(cloneState(s0), [], new Set());
  const results = [];
  for (const v of found.values()) {
    const state = cloneState(v.s);
    const day = openResort(state, weather, [...v.buried]);
    results.push({
      shots: v.shots, state, income: day.income, open: day.open,
      lodgeLost: state.lodgeHit, towerHit: state.towerDown === RULES.towerDownDays, noonLog: day.noonLog,
    });
  }
  return results;
}

// The best income a dawn can still pay with the lodge standing, or null when
// every plan loses the lodge. Ties go to the plan with fewer charges.
export function bestDay(s, weather = 'sun') {
  let best = null;
  for (const o of enumerateDawn(s, weather)) {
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
  while (s.charges > 0) {
    const order = legalShots(s).map((i) => ({ i, v: score(i, s) })).sort((a, b) => b.v - a.v);
    let fired = false;
    for (const { i } of order) {
      const t = cloneState(s);
      t.charges -= 1;
      slide(t, [i]);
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

// Each bot takes (state, ctx) and returns this dawn's shots.
// ctx = { weather, nextStorm (steps per cell, or undefined), nextWeather }
export const bots = {
  // fires nothing
  idle: () => [],
  // habit: always the reddest, highest cell
  topdown: (s) => habit(s, (i, st) => st.snow[i] * 100 - rowOf(i)),
  // habit: always undercut the lowest loaded cell
  undercut: (s) => habit(s, (i, st) => rowOf(i) * 100 + st.snow[i]),
  // takes the best-looking preview, one shot at a time
  greedy: (s0, ctx) => {
    let s = cloneState(s0);
    const shots = [];
    const buried = new Set();
    const lookNow = (st, b) => {
      const t = cloneState(st);
      const day = openResort(t, ctx.weather, [...b]);
      return t.lodgeHit ? -1e6 : day.income * 10 - worry(t);
    };
    let current = lookNow(s, buried);
    while (s.charges > 0) {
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
    return shots;
  },
  // solves today perfectly, ignores the forecast
  planner: (s, ctx) => {
    let best = null;
    for (const o of enumerateDawn(s, ctx.weather)) {
      if (o.lodgeLost) continue;
      const v = o.income * 10 - worry(o.state) - (o.state.towerDown ? 60 : 0) + 0.5 * o.state.charges - 0.01 * o.shots.length;
      if (!best || v > best.v) best = { v, shots: o.shots };
    }
    return best ? best.shots : [];
  },
  // solves today and reads tonight's forecast: full search of tomorrow on the best of today's results
  planner2: (s, ctx) => {
    const value = (o) => o.income * 10 - worry(o.state) - (o.state.towerDown ? 60 : 0) + 0.5 * o.state.charges - 0.01 * o.shots.length;
    const outs = enumerateDawn(s, ctx.weather).filter((o) => !o.lodgeLost);
    if (!outs.length) return [];
    for (const o of outs) o.v1 = value(o);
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
        const key = stateKey(t);
        if (!memo.has(key)) {
          let b2 = -200; // no plan survives tomorrow
          for (const p of enumerateDawn(t, ctx.nextWeather)) {
            if (p.lodgeLost) continue;
            const v = value(p);
            if (v > b2) b2 = v;
          }
          memo.set(key, b2);
        }
        v2 = memo.get(key);
      }
      const v = o.income * 10 + v2 - (o.state.towerDown ? 30 : 0) - 0.01 * o.shots.length;
      if (!best || v > best.v) best = { v, shots: o.shots };
    }
    return best.shots;
  },
};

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
