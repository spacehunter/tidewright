// Turns one slide from the rules (a log from src/rules.js) into a timed plan for
// drawing it: when each cell lets go, when the front reaches each cell, and for
// every snow block the path it takes and the apron cell it comes to rest in.
// Pure: no three.js, no DOM. The rules decide where the slide goes and where it
// stops; this only decides how long it takes to get there.

import { COLS, ROWS, STEEP, N, MOUNTAIN, RULES } from '../../src/rules.js';

export const BLOCKS_PER_CELL = 34;
export const TEMPO = 1.55; // every duration below is multiplied by this

const SPREAD = 0.15; // red spreads to the next primed cell after this long
const DUR_ORIGIN = 0.62; // a cell that lets go: from rest to its lower edge
const durStart = (run) => [0.5, 0.44, 0.36, 0.31][Math.min(run, 3)] ?? 0.29; // crossing a start cell, faster the further it has run
const durApron = (m, cost) => 0.24 + 0.42 / Math.max(1, m) + 0.08 * (cost - 1); // crossing an apron cell, slower as it dies
const LAG_SPAN = 0.6; // how far the tail of one cell's snow trails its front, seconds

const rowOf = (i) => Math.floor(i / COLS);
const colOf = (i) => i % COLS;

// repeatable per-block randoms
function hash(a, b, c = 0) {
  let h = (a * 374761393 + b * 668265263 + c * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// A smooth, never-backwards curve through (t, v) knots, at rest at both ends.
export function monotoneCurve(ts, vs) {
  const n = ts.length;
  const d = [];
  for (let k = 0; k < n - 1; k++) d.push((vs[k + 1] - vs[k]) / Math.max(1e-6, ts[k + 1] - ts[k]));
  const m = new Array(n).fill(0);
  for (let k = 1; k < n - 1; k++) m[k] = d[k - 1] * d[k] <= 0 ? 0 : (2 * d[k - 1] * d[k]) / (d[k - 1] + d[k]);
  return (t, out) => {
    if (t <= ts[0]) { out.v = vs[0]; out.speed = 0; out.seg = 0; out.f = 0; return out; }
    if (t >= ts[n - 1]) { out.v = vs[n - 1]; out.speed = 0; out.seg = n - 2; out.f = 1; return out; }
    let k = 0;
    while (t > ts[k + 1]) k++;
    const h = ts[k + 1] - ts[k];
    const s = (t - ts[k]) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    out.v = (2 * s3 - 3 * s2 + 1) * vs[k] + (s3 - 2 * s2 + s) * h * m[k] + (-2 * s3 + 3 * s2) * vs[k + 1] + (s3 - s2) * h * m[k + 1];
    out.speed = ((6 * s2 - 6 * s) * vs[k] + (3 * s2 - 4 * s + 1) * h * m[k] + (-6 * s2 + 6 * s) * vs[k + 1] + (3 * s2 - 2 * s) * h * m[k + 1]) / h;
    out.seg = k;
    out.f = s;
    return out;
  };
}

// `before` is the state the slide starts from, `log` what the rules say it did,
// `starts` the cells that set it off, `resting[i]` how many blocks already lie in cell i.
export function planSlide(before, log, starts, resting = []) {
  const { fall, feat, neighbours } = MOUNTAIN;
  const T = TEMPO;
  const rel = new Array(N).fill(Infinity); // when a cell lets go
  const top = new Array(N).fill(Infinity); // when the front reaches a cell's upper edge
  const cross = new Array(N).fill(0); // how long the front takes to cross it
  const from = new Array(N).fill(-1); // the cell the front came from
  const cost = new Array(N).fill(0);
  const stopSet = new Set(log.stops);
  const events = [];
  let offBottomAt = Infinity;

  // walk the slide in time order
  const queue = starts.map((i) => ({ t: 0, i, kind: 'release', spread: false }));
  const push = (e) => { queue.push(e); };
  while (queue.length) {
    let best = 0;
    for (let k = 1; k < queue.length; k++) if (queue[k].t < queue[best].t) best = k;
    const e = queue.splice(best, 1)[0];
    const i = e.i;
    if (e.kind === 'release') {
      if (rel[i] !== Infinity || before.snow[i] < RULES.loaded) continue;
      rel[i] = e.t;
      events.push({ t: e.t, type: 'release', cell: i, spread: e.spread, pickup: !!e.pickup, state: before.snow[i] });
      for (const n of neighbours[i]) if (before.snow[n] >= RULES.primed && rel[n] === Infinity) push({ t: e.t + SPREAD * T, i: n, kind: 'release', spread: true });
      push({ t: e.t + DUR_ORIGIN * T, i: fall[i], kind: 'front', run: 1, from: i });
      continue;
    }
    // the front arrives at the upper edge of cell i
    if (i < 0) { offBottomAt = Math.min(offBottomAt, e.t); continue; }
    if (top[i] <= e.t) continue;
    top[i] = e.t;
    from[i] = e.from;
    if (rowOf(i) < STEEP) {
      cross[i] = durStart(e.run) * T;
      if (before.snow[i] >= RULES.loaded && rel[i] === Infinity) push({ t: e.t, i, kind: 'release', spread: false, pickup: true });
      push({ t: e.t + cross[i], i: fall[i], kind: 'front', run: e.run + 1, from: i });
      continue;
    }
    const m = log.flow[i];
    if (m <= 0) continue; // the rules say nothing reaches here
    cost[i] = RULES.apronCost + before.debris[i] + (before.forest[i] ? RULES.forestExtra : 0);
    cross[i] = durApron(m, cost[i]) * T;
    events.push({ t: e.t, type: 'enter', cell: i, size: m });
    if (feat[i] === 'W') events.push({ t: e.t + 0.12 * T, type: 'tower', cell: i, size: m });
    if (feat[i] === 'L') events.push({ t: e.t + 0.12 * T, type: 'lodge', cell: i, size: m });
    if (before.forest[i]) events.push({ t: e.t + 0.1 * T, type: 'trees', cell: i, size: m, flatten: log.forestLost.includes(i) });
    if ('gbk'.includes(feat[i])) events.push({ t: e.t + 0.1 * T, type: 'bury', cell: i, run: feat[i], size: m });
    if (!stopSet.has(i)) push({ t: e.t + cross[i], i: fall[i], kind: 'front', run: e.run + 1, from: i });
  }

  // how far into its last cell each tongue gets, and how long that takes
  const stopFrac = new Array(N).fill(0);
  const stopDur = new Array(N).fill(0);
  for (const i of log.stops) {
    const m = log.flow[i];
    stopFrac[i] = feat[i] === 'L' ? 0.42 : 0.3 + 0.58 * Math.min(1, m / Math.max(1, cost[i]));
    stopDur[i] = (0.75 + 0.5 * stopFrac[i]) * T;
    events.push({ t: top[i] + stopDur[i] * 0.7, type: 'stop', cell: i, size: m });
  }

  // ---- the blocks ---------------------------------------------------------------
  const blocks = [];
  const pool = Array.from({ length: N }, () => []);
  const offBottom = [];
  for (let i = 0; i < STEEP * COLS; i++) {
    if (rel[i] !== Infinity) {
      const side = Math.ceil(Math.sqrt(BLOCKS_PER_CELL));
      for (let j = 0; j < BLOCKS_PER_CELL; j++) {
        const gu = ((j % side) + 0.5) / side;
        const gv = (Math.floor(j / side) + 0.5) / Math.ceil(BLOCKS_PER_CELL / side);
        const b = {
          id: blocks.length,
          origin: i,
          j,
          u0: colOf(i) + 0.08 + 0.84 * gu + (hash(i, j, 1) - 0.5) * 0.06,
          v0: rowOf(i) + 0.08 + 0.84 * gv + (hash(i, j, 2) - 0.5) * 0.06,
          // the lower blocks of a slab lead; the upper ones trail
          lag: Math.min(0.999, Math.max(0, (1 - gv) * 0.75 + hash(i, j, 3) * 0.25)),
          size: 0.3 + 0.5 * hash(i, j, 4) * hash(i, j, 5),
          seed: hash(i, j, 6),
          state: before.snow[i],
          path: [i],
          rest: null,
        };
        blocks.push(b);
        pool[i].push(b);
      }
    }
    if (pool[i].length && fall[i] >= 0) {
      for (const b of pool[i]) { b.path.push(fall[i]); pool[fall[i]].push(b); }
    }
  }
  const restCount = new Array(N).fill(0);
  let offCount = 0;
  for (let i = STEEP * COLS; i < N; i++) {
    const P = pool[i];
    if (!P.length) continue;
    const m = log.flow[i];
    const stops = stopSet.has(i);
    const exitM = stops ? 0 : fall[i] >= 0 ? log.flow[fall[i]] : m - cost[i];
    const nStay = stops ? P.length : Math.min(P.length, Math.max(1, Math.round((P.length * (m - exitM)) / m)));
    // the tail of the slide drops out first; the front runs on
    P.sort((a, b) => (b.lag * 0.55 + hash(b.origin, b.j, 7) * 0.45) - (a.lag * 0.55 + hash(a.origin, a.j, 7) * 0.45));
    const stay = P.slice(0, nStay);
    const go = P.slice(nStay);
    // those that arrive first come to rest furthest down
    const arrive = (b) => rel[b.origin] + b.lag;
    stay.sort((a, b) => arrive(a) - arrive(b));
    const reach = stops ? stopFrac[i] : 0.97;
    const already = resting[i] || 0;
    stay.forEach((b, k) => {
      const depth = 1 - (k + hash(b.origin, b.j, 8) * 0.9) / stay.length; // 1 at the toe
      const fv = 0.05 + (reach - 0.05) * Math.pow(Math.max(0, depth), 0.8);
      const width = 0.4 - 0.12 * (stops ? depth : 0);
      const lat = (hash(b.origin, b.j, 9) - 0.5) * 2 * width;
      const layer = Math.floor((already + k) / 12);
      const mound = Math.max(0.15, 1 - Math.abs(lat) / 0.5);
      b.rest = { cell: i, v: rowOf(i) + fv, u: colOf(i) + 0.5 + lat, lift: b.size * 0.42 + 0.2 * layer * mound, off: false };
    });
    restCount[i] = stay.length;
    for (const b of go) {
      if (fall[i] >= 0) { b.path.push(fall[i]); pool[fall[i]].push(b); } else {
        // off the bottom of the board, into the valley
        b.path.push(-1);
        b.rest = { cell: -1, v: ROWS + 0.35 + hash(b.origin, b.j, 10) * 1.3, u: colOf(i) + 0.5 + (hash(b.origin, b.j, 9) - 0.5) * 1.1, lift: b.size * 0.42, off: true };
        offBottom.push(b);
        offCount += 1;
      }
    }
  }

  // each block's own timetable down its path
  let end = 0;
  for (const b of blocks) {
    const lag = b.lag * LAG_SPAN * T;
    const ts = [rel[b.origin] + lag * 0.45 + b.seed * 0.08];
    const vs = [b.v0];
    const us = [b.u0];
    let t = rel[b.origin] + DUR_ORIGIN * T + lag;
    const lane = (hash(b.origin, b.j, 11) - 0.5) * 2; // where across the tongue it rides
    for (let k = 1; k < b.path.length; k++) {
      const cell = b.path[k];
      if (cell < 0 || cell === b.rest.cell) break;
      const width = Math.min(0.4, 0.2 + 0.05 * log.flow[cell]);
      ts.push(t); vs.push(rowOf(cell)); us.push(colOf(cell) + 0.5 + lane * width);
      t += cross[cell];
    }
    const last = b.rest;
    const lastTop = last.off ? ROWS : rowOf(last.cell);
    if (last.off || b.path.length > 1) {
      ts.push(t); vs.push(lastTop); us.push((last.off ? us[us.length - 1] : colOf(last.cell) + 0.5 + lane * 0.3));
    }
    const stay = (0.3 + (last.v - lastTop) * (last.off ? 0.5 : 0.95)) * T;
    ts.push(t + stay); vs.push(last.v); us.push(last.u);
    // times must strictly increase
    for (let k = 1; k < ts.length; k++) if (ts[k] <= ts[k - 1]) ts[k] = ts[k - 1] + 0.02;
    b.ts = ts; b.vs = vs; b.us = us;
    b.curve = monotoneCurve(ts, vs);
    b.t0 = ts[0];
    b.t1 = ts[ts.length - 1];
    end = Math.max(end, b.t1);
  }

  // the front of each tongue, for the camera, the powder and the sound
  const tongues = [];
  const ends = log.stops.slice();
  for (let c = 0; c < COLS; c++) { const i = (ROWS - 1) * COLS + c; if (log.flow[i] > 0 && !stopSet.has(i)) ends.push(i); }
  for (const last of ends) {
    const cells = [];
    for (let i = last; i >= 0; i = from[i]) cells.unshift(i);
    const head = cells[0];
    const ts = [rel[head]];
    const vs = [rowOf(head) + 0.5];
    const us = [colOf(head) + 0.5];
    for (let k = 1; k < cells.length; k++) { ts.push(top[cells[k]]); vs.push(rowOf(cells[k])); us.push(colOf(cells[k]) + 0.5); }
    if (stopSet.has(last)) { ts.push(top[last] + stopDur[last]); vs.push(rowOf(last) + stopFrac[last]); } else { ts.push(top[last] + cross[last]); vs.push(ROWS); ts.push(top[last] + cross[last] + 0.6 * T); vs.push(ROWS + 1.2); us.push(colOf(last) + 0.5); }
    us.push(colOf(last) + 0.5);
    tongues.push({ cells, last, stops: stopSet.has(last), size: Math.max(...cells.map((i) => log.flow[i])), ts, vs, us, curve: monotoneCurve(ts, vs), tStop: ts[ts.length - 1] });
  }

  events.sort((a, b) => a.t - b.t);
  return {
    log, starts, rel, top, cross, cost, from, stopFrac, stopDur, events, blocks, tongues,
    restCount, offCount, offBottomAt, end,
    released: rel.map((t, i) => (t !== Infinity ? i : -1)).filter((i) => i >= 0),
  };
}
