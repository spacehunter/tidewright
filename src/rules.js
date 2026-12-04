// Powder Keg rules. Pure logic: no DOM, no timers, no randomness.
// A port of the bot-checked rules model behind docs/powder_keg_deep_dive.html.
// Cells are numbered row by row from the ridge: index = row * 5 + column.

export const COLS = 5;
export const ROWS = 7;
export const STEEP = 4; // rows 1-4 hold snow; rows 5-7 are the apron
export const N = COLS * ROWS;
export const LETTERS = 'ABCDE';
export const LANES = ['Nursery', 'Bowl', 'Face', 'Gully', 'Horn'];

export const RULES = Object.freeze({
  loaded: 1,
  primed: 2,
  cap: 2, // snow never goes above primed
  apronCost: 1, // each apron cell a slide enters costs it 1
  forestExtra: 1, // standing forest costs 1 more
  debrisCap: 2, // layers of debris a cell can hold
  forestBreak: 3, // a slide entering forest at this size or more flattens it
  towerDownDays: 2, // today and tomorrow
  chargesPerDawn: 3, // charges do not keep
  debrisSettle: 1, // layers lost per night off the pistes
  raceFactor: 2, // on race day the Black run pays this many times its income
});
export const RACE_RUN = 'k';
export const WEATHERS = Object.freeze(['sun', 'cold', 'thaw']);

export const RUNS = Object.freeze({
  g: Object.freeze({ name: 'Green', income: 2 }),
  b: Object.freeze({ name: 'Blue', income: 3 }),
  k: Object.freeze({ name: 'Black', income: 4 }),
});
export const RUN_KEYS = Object.freeze(['g', 'b', 'k']);
export const FULL_DAY = RUN_KEYS.reduce((sum, k) => sum + RUNS[k].income, 0);

// Where each start cell drains: | straight down, \ down-right, / down-left.
const FALL_ROWS = [
  '\\ | | | |', // row 1: A1 drains into B2
  '| | | | /', //  row 2: E2 drains into D3
  '| | | | |',
  '| | | | |',
  '| | | | |',
  '| | | | |',
  '| | | | |',
];
// . open ground, T forest, g/b/k ski runs, W lift tower, L lodge
const APRON_ROWS = [
  '. . T . .', // row 5
  'g . T b k', // row 6
  'g W L b k', // row 7
];
// Storm parts: the start cells each one hits.
const STORM_CELLS = {
  WW: ['D1', 'D2', 'D3', 'D4', 'E1', 'E2', 'E3', 'E4'], // west wind loads the east side
  EW: ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4'], // east wind loads the west side
  RG: ['A1', 'B1', 'C1', 'D1', 'E1', 'A2', 'B2', 'C2', 'D2', 'E2'], // ridge storm
  LO: ['A3', 'B3', 'C3', 'D3', 'E3', 'A4', 'B4', 'C4', 'D4', 'E4'], // low storm
  CF: ['C1', 'C2', 'C3', 'C4', 'B2', 'D2'], // the Face
};

export const idx = (row, col) => row * COLS + col;
export const rowOf = (i) => Math.floor(i / COLS);
export const colOf = (i) => i % COLS;
export const cellName = (i) => LETTERS[colOf(i)] + (rowOf(i) + 1);
export const cellIndex = (name) => idx(parseInt(name.slice(1), 10) - 1, LETTERS.indexOf(name[0]));

function buildMountain() {
  const fall = new Array(N).fill(-1);
  const feat = new Array(N).fill('.');
  const runs = {};
  for (let r = 0; r < ROWS; r++) {
    const arrows = FALL_ROWS[r].split(/\s+/);
    for (let c = 0; c < COLS; c++) {
      const d = arrows[c] === '|' ? 0 : arrows[c] === '/' ? -1 : 1;
      const nc = c + d;
      fall[idx(r, c)] = r + 1 >= ROWS ? -1 : nc < 0 || nc >= COLS ? idx(r + 1, c) : idx(r + 1, nc);
    }
    if (r >= STEEP) {
      const row = APRON_ROWS[r - STEEP].split(/\s+/);
      for (let c = 0; c < COLS; c++) {
        feat[idx(r, c)] = row[c];
        if (RUN_KEYS.includes(row[c])) (runs[row[c]] = runs[row[c]] || []).push(idx(r, c));
      }
    }
  }
  // start cells that share a side (red spreads along these)
  const neighbours = [];
  for (let i = 0; i < N; i++) {
    const r = rowOf(i);
    const c = colOf(i);
    const list = [];
    if (r < STEEP) {
      if (c > 0) list.push(idx(r, c - 1));
      if (c < COLS - 1) list.push(idx(r, c + 1));
      if (r > 0) list.push(idx(r - 1, c));
      if (r < STEEP - 1) list.push(idx(r + 1, c));
    }
    neighbours.push(list);
  }
  return { fall, feat, runs, neighbours };
}

export const MOUNTAIN = buildMountain();

export function newState() {
  return {
    snow: new Array(N).fill(0), // 0 settled, 1 loaded, 2 primed (start cells only)
    debris: new Array(N).fill(0), // layers (apron cells only)
    forest: MOUNTAIN.feat.map((f) => (f === 'T' ? 1 : 0)), // 1 while the trees stand
    towerDown: 0, // days the lift stays out, today included
    lodgeHit: false,
    charges: RULES.chargesPerDawn,
    exploder: -1, // the start cell the gas exploder is bolted above, or -1
    exploderUsed: false, // it fires once each dawn
    exploderAuto: false, // true: it fires by itself at first light; false: when the player fires on its cell
    dawnBuried: [], // runs the exploder's slide entered at first light
    day: 1,
    bank: 0,
  };
}

export function cloneState(s) {
  return {
    snow: s.snow.slice(),
    debris: s.debris.slice(),
    forest: s.forest.slice(),
    towerDown: s.towerDown,
    lodgeHit: s.lodgeHit,
    charges: s.charges,
    exploder: s.exploder,
    exploderUsed: s.exploderUsed,
    exploderAuto: s.exploderAuto,
    dawnBuried: s.dawnBuried,
    day: s.day,
    bank: s.bank,
  };
}

// Everything that decides how the rest of a dawn can go.
export function stateKey(s) {
  // snow and debris as two base-3 numbers, the forest as bits: short, and quick to make
  let snow = 0;
  for (let i = 0; i < STEEP * COLS; i++) snow = snow * 3 + s.snow[i];
  let debris = 0;
  let forest = 0;
  for (let i = STEEP * COLS; i < N; i++) { debris = debris * 3 + s.debris[i]; forest = forest * 2 + s.forest[i]; }
  const key = `${snow}|${debris}|${forest}|${s.towerDown}|${s.charges}`;
  return s.exploder < 0 ? key : `${key}|x${s.exploder}${s.exploderAuto ? 'a' : ''}${s.exploderUsed ? 'u' : ''}${s.dawnBuried.join('')}`;
}

// Build a state from four strings of snow digits, ridge row first, e.g. ['02200', ...].
export function stateFromRows(rows, extra = {}) {
  const s = newState();
  rows.forEach((row, r) => [...row].forEach((ch, c) => { s.snow[idx(r, c)] = Number(ch); }));
  for (const [name, layers] of Object.entries(extra.debris || {})) s.debris[cellIndex(name)] = layers;
  for (const name of extra.forestLost || []) s.forest[cellIndex(name)] = 0;
  if (extra.towerDown) s.towerDown = extra.towerDown;
  return s;
}

export const canFire = (s, i) => rowOf(i) < STEEP && s.snow[i] >= RULES.loaded;

// The gas exploder: bolted above one start cell for good, it sets that cell off once each
// dawn without spending a charge. Two forms were model-checked: it fires when the player
// fires on its cell (a free shot), or by itself at first light (`auto`).
export const canHoldExploder = (i) => i >= 0 && rowOf(i) < STEEP;
export const exploderReady = (s, i = s.exploder) => i >= 0 && i === s.exploder && !s.exploderUsed;
export function placeExploder(s, i, auto = false) {
  if (s.exploder >= 0 || !canHoldExploder(i)) return false;
  s.exploder = i;
  s.exploderUsed = false;
  s.exploderAuto = auto;
  return true;
}
// First light: an exploder that fires by itself sets its cell off, if there is snow on it.
// Changes `s` and returns the slide's log, or null when nothing went.
export function firstLight(s) {
  if (!s.exploderAuto || s.exploder < 0 || s.exploderUsed) return null;
  s.exploderUsed = true;
  if (!canFire(s, s.exploder)) return null;
  const log = slide(s, [s.exploder]);
  s.dawnBuried = log.buried.slice();
  return log;
}
// is there anything left to fire with on cell i: a charge, or the exploder above it?
export const canShoot = (s, i) => canFire(s, i) && (s.charges > 0 || exploderReady(s, i));

// One slide: a charge on one cell, or the noon release of many.
// Changes `s` and returns what happened.
const RELEASED = new Uint8Array(N); // scratch, reused by every slide
const INC = new Int16Array(N);
export function slide(s, starts) {
  const { fall, feat, neighbours } = MOUNTAIN;
  const released = RELEASED.fill(0);
  const stack = [];
  const release = (i) => {
    if (!released[i] && s.snow[i] >= RULES.loaded) {
      released[i] = 1;
      stack.push(i);
    }
  };
  // red spreads: a cell that lets go takes every primed neighbour with it
  const spread = () => {
    while (stack.length) {
      const i = stack.pop();
      for (const n of neighbours[i]) if (s.snow[n] >= RULES.primed) release(n);
    }
  };
  for (const i of starts) release(i);
  spread();
  // every loaded or primed cell the slide flows into joins it (repeat until nothing new)
  const inc = INC;
  let changed = true;
  while (changed) {
    changed = false;
    inc.fill(0);
    for (let i = 0; i < STEEP * COLS; i++) {
      let out = inc[i];
      if (inc[i] > 0 && !released[i] && s.snow[i] >= RULES.loaded) {
        release(i);
        spread();
        changed = true;
      }
      if (released[i]) out += 1;
      if (out > 0 && fall[i] >= 0) inc[fall[i]] += out;
    }
  }
  // run it down the mountain
  const log = {
    released: [], // cells that let go
    flow: new Array(N).fill(0), // slide size in each cell it passed (apron: size on entry)
    stops: [], // apron cells where a tongue died
    buried: [], // runs it entered
    tower: false,
    lodge: false,
    forestLost: [],
    deposits: [], // apron cells that gained a layer of debris
    mass: 0, // number of cells that let go
    offBottom: 0,
  };
  inc.fill(0);
  for (let i = 0; i < N; i++) {
    if (rowOf(i) < STEEP) {
      let out = inc[i];
      if (released[i]) {
        out += 1;
        log.mass += 1;
        log.released.push(i);
        s.snow[i] = 0;
      }
      log.flow[i] = out;
      if (out > 0) inc[fall[i]] += out;
      continue;
    }
    let m = inc[i];
    if (m <= 0) continue;
    log.flow[i] = m;
    const f = feat[i];
    if (f === 'L') {
      log.lodge = true;
      s.lodgeHit = true;
      log.stops.push(i);
      continue;
    }
    if (f === 'W') {
      log.tower = true;
      s.towerDown = RULES.towerDownDays;
    }
    if (RUN_KEYS.includes(f) && !log.buried.includes(f)) log.buried.push(f);
    let cost = RULES.apronCost + s.debris[i];
    if (s.forest[i]) {
      cost += RULES.forestExtra;
      if (m >= RULES.forestBreak) {
        s.forest[i] = 0;
        log.forestLost.push(i);
      }
    }
    if (s.debris[i] < RULES.debrisCap) {
      s.debris[i] += 1;
      log.deposits.push(i);
    }
    m -= cost;
    if (m > 0) {
      if (fall[i] >= 0) inc[fall[i]] += m;
      else log.offBottom += m;
    } else {
      log.stops.push(i);
    }
  }
  return log;
}

// The same slide on a copy: what the preview shows.
export function previewSlide(s, starts) {
  return slide(cloneState(s), starts);
}

// Fire on one cell. Returns the slide's log, or null if the shot is not legal.
// The cell under the exploder is fired by the exploder while it is ready, and costs no charge.
export function fireCharge(s, i) {
  if (!canShoot(s, i)) return null;
  if (exploderReady(s, i)) s.exploderUsed = true;
  else s.charges -= 1;
  return slide(s, [i]);
}

// What lets go by itself at noon: every primed cell on a sun day, nothing in a
// cold snap, loaded snow as well in a thaw.
export function noonStarts(s, weather = 'sun') {
  const threshold = weather === 'cold' ? 99 : weather === 'thaw' ? RULES.loaded : RULES.primed;
  const list = [];
  for (let i = 0; i < STEEP * COLS; i++) if (s.snow[i] >= threshold) list.push(i);
  return list;
}

export function previewNoon(s, weather = 'sun') {
  const starts = noonStarts(s, weather);
  return starts.length ? previewSlide(s, starts) : null;
}

// What a run pays today: on race day the Black run pays double.
export const runIncome = (k, race = false) => RUNS[k].income * (race && k === RACE_RUN ? RULES.raceFactor : 1);
export const fullDay = (race = false) => RUN_KEYS.reduce((sum, k) => sum + runIncome(k, race), 0);

// Noon, then the resort opens. `dawnBuried` lists the runs this dawn's charges already entered.
// Changes `s` (the noon slide) and returns the day's result. Does not touch s.bank.
export function openResort(s, weather = 'sun', dawnBuried = [], race = false) {
  const starts = noonStarts(s, weather);
  const noonLog = starts.length ? slide(s, starts) : null;
  const closed = new Set(dawnBuried);
  for (const k of s.dawnBuried) closed.add(k);
  if (noonLog) for (const k of noonLog.buried) closed.add(k);
  let income = 0;
  const open = [];
  if (!s.lodgeHit && s.towerDown === 0) {
    for (const k of RUN_KEYS) {
      if (!closed.has(k)) {
        income += runIncome(k, race);
        open.push(k);
      }
    }
  }
  return { income, open, closed: RUN_KEYS.filter((k) => closed.has(k)), noonLog };
}

// Night: pistes are groomed clean, a layer of debris sinks elsewhere, the lift
// is one day nearer repair, the storm lands, and three fresh charges arrive.
export function night(s, storm) {
  const { feat } = MOUNTAIN;
  for (let i = STEEP * COLS; i < N; i++) {
    if (RUN_KEYS.includes(feat[i])) s.debris[i] = 0;
    else s.debris[i] = Math.max(0, s.debris[i] - RULES.debrisSettle);
  }
  if (s.towerDown > 0) s.towerDown -= 1;
  if (storm) for (let i = 0; i < STEEP * COLS; i++) s.snow[i] = Math.min(RULES.cap, s.snow[i] + storm[i]);
  s.day += 1;
  s.charges = RULES.chargesPerDawn;
  s.exploderUsed = false;
  s.dawnBuried = [];
}

// A storm as steps of snow per cell. `kind` is parts joined by '+':
// WW, EW, RG, LO, CF (see STORM_CELLS) or A for every start cell. '' or '0' is a clear night.
export function stormMap(kind) {
  const steps = new Array(N).fill(0);
  if (!kind || kind === '0') return steps;
  for (const part of kind.split('+')) {
    if (part !== 'A' && !STORM_CELLS[part]) throw new Error(`unknown storm part: ${part}`);
    for (let i = 0; i < STEEP * COLS; i++) {
      if (part === 'A' || STORM_CELLS[part].includes(cellName(i))) steps[i] += 1;
    }
  }
  return steps;
}

// Play a whole dawn in one call: the shots in order, then noon. Works on a copy.
// A shot that is not legal when its turn comes is skipped, as in the model.
export function playDawn(s0, shots, weather = 'sun', race = false) {
  const s = cloneState(s0);
  const buried = [];
  const logs = [];
  for (const i of shots) {
    const log = fireCharge(s, i);
    if (!log) continue;
    logs.push(log);
    for (const k of log.buried) if (!buried.includes(k)) buried.push(k);
    if (s.lodgeHit) return { state: s, income: 0, open: [], closed: buried, logs, noonLog: null, lodgeLost: true };
  }
  const day = openResort(s, weather, buried, race);
  return { state: s, income: day.income, open: day.open, closed: day.closed, logs, noonLog: day.noonLog, lodgeLost: s.lodgeHit };
}
