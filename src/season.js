// The season: twelve dawns played one after another on top of the rules.
// Pure: no DOM, no timers, no randomness. The page, the tests and the bots all
// drive a season through these functions, so they cannot disagree.

import {
  RULES, FULL_DAY, N, COLS, STEEP, MOUNTAIN, RUN_KEYS,
  cloneState, newState, fireCharge, noonStarts, openResort, night, stormMap,
} from './rules.js';
import { TEACHING, SEASON, teachingState } from './content.js';

export const DAWNS = SEASON.dawns;
export const TEACHING_DAWNS = TEACHING.length;
export const POSSIBLE = FULL_DAY * DAWNS; // every run open on every day
export const SAVE_VERSION = 1;

// Dawn 1, 2 and 3 are fixed boards and can be played again; after that a pressed Noon stands.
export const isTeaching = (dawn) => dawn <= TEACHING_DAWNS;
// The storm forecast at a dawn: it lands tonight on the mountain as it is left.
// Dawn 1 and 2 have none (the next board is fixed), nor has the last dawn.
export const stormAfter = (dawn) => (dawn >= TEACHING_DAWNS && dawn < DAWNS ? SEASON.storms[dawn - TEACHING_DAWNS] : '');
// does tomorrow's dawn follow from what is left on the mountain today?
export const carriesOver = (dawn) => dawn >= TEACHING_DAWNS && dawn < DAWNS;

// The storms of a model season, as the model drew them (its inspect.js): a west
// wind after Dawn 3, then eight draws from the pool with the seed's generator.
const POOL = ['WW', 'EW', 'RG', 'LO', 'WW+CF', 'EW+CF', 'RG', 'LO', 'A', 'CF+RG', 'CF+LO', 'WW+RG', 'EW+LO'];
function mulberry(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function seasonStorms(seed) {
  const rand = mulberry(seed * 104729);
  const storms = ['WW'];
  for (let k = 0; k < 8; k++) storms.push(POOL[Math.floor(rand() * POOL.length)]);
  return storms;
}

function open(S, dawn, state) {
  state.day = dawn;
  state.charges = RULES.chargesPerDawn;
  S.dawn = dawn;
  S.state = state;
  S.start = cloneState(state); // the board at first light
  S.shots = [];
  S.buried = []; // runs this dawn's charges have entered
  S.day = null; // the day's result, once Noon is pressed
  S.phase = 'dawn'; // dawn | result | over
  return S;
}

export function newSeason() {
  return open({ v: SAVE_VERSION, bank: 0, log: [] }, 1, teachingState(TEACHING[0]));
}

// Fire a charge on cell i. Returns { log, before } or null if the shot is not legal.
// A charge that reaches the lodge ends the day, and the season, at once.
export function fire(S, i) {
  if (S.phase !== 'dawn') return null;
  const before = cloneState(S.state);
  const log = fireCharge(S.state, i);
  if (!log) return null;
  S.shots.push(i);
  for (const k of log.buried) if (!S.buried.includes(k)) S.buried.push(k);
  if (S.state.lodgeHit) {
    S.day = { income: 0, open: [], closed: RUN_KEYS.slice() };
    S.phase = 'result';
  }
  return { log, before };
}

// Noon: every primed cell lets go, then the resort opens.
// Returns { before, starts, noonLog, day }.
export function pressNoon(S) {
  if (S.phase !== 'dawn') return null;
  const before = cloneState(S.state);
  const starts = noonStarts(before);
  const day = openResort(S.state, 'sun', S.buried);
  S.day = { income: day.income, open: day.open, closed: day.closed };
  S.phase = 'result';
  return { before, starts, noonLog: day.noonLog, day: S.day };
}

export const canRetry = (S) => isTeaching(S.dawn) && S.phase !== 'over';
export function retry(S) {
  if (!canRetry(S)) return false;
  open(S, S.dawn, cloneState(S.start));
  return true;
}

// From the day's result: bank it and go on. Returns { over: true } at the season's
// end (Dawn 12 played, or the lodge lost), else { over: false, from, to, storm }:
// the mountain as night falls, the mountain at the next dawn, and the storm between.
export function next(S) {
  if (S.phase !== 'result') return null;
  const { state, day } = S;
  S.bank += day.income;
  S.log.push({
    dawn: S.dawn, shots: S.shots.slice(), income: day.income, open: day.open.slice(),
    lodgeLost: state.lodgeHit, liftOut: state.towerDown > 0,
  });
  if (state.lodgeHit || S.dawn >= DAWNS) {
    S.phase = 'over';
    return { over: true };
  }
  const from = cloneState(state);
  const dawn = S.dawn + 1;
  let to;
  let storm = '';
  if (isTeaching(dawn)) {
    to = teachingState(TEACHING[dawn - 1]);
  } else {
    storm = stormAfter(S.dawn);
    to = cloneState(state);
    night(to, stormMap(storm));
  }
  open(S, dawn, to);
  return { over: false, from, to: cloneState(to), storm };
}

// Tomorrow's dawn if Noon were pressed now: the noon release, the night, the storm.
// { lodge: true } when that noon reaches the lodge and there is no tomorrow.
export function tomorrow(S) {
  const t = cloneState(S.state);
  const day = openResort(t, 'sun', S.buried);
  if (t.lodgeHit) return { lodge: true, income: 0, noonLog: day.noonLog, state: null, lifted: [] };
  const snow = t.snow.slice();
  night(t, stormMap(stormAfter(S.dawn)));
  const lifted = [];
  for (let i = 0; i < STEEP * COLS; i++) if (t.snow[i] > snow[i]) lifted.push(i);
  return { lodge: false, income: day.income, noonLog: day.noonLog, state: t, lifted };
}

export function summary(S) {
  const lost = S.log.find((d) => d.lodgeLost);
  return {
    bank: S.bank,
    possible: POSSIBLE,
    lodgeStands: !lost,
    lostAt: lost ? lost.dawn : 0,
    played: S.log.length,
    days: S.log,
  };
}

// ---- saving: the season as a short string, and back ----------------------------------

const packState = (s) => ({
  snow: s.snow.slice(0, STEEP * COLS).join(''),
  debris: s.debris.slice(STEEP * COLS).join(''),
  forest: s.forest.slice(STEEP * COLS).join(''),
  towerDown: s.towerDown,
  lodgeHit: s.lodgeHit,
  charges: s.charges,
});

export function serialize(S) {
  return JSON.stringify({
    v: SAVE_VERSION, dawn: S.dawn, phase: S.phase, bank: S.bank, shots: S.shots, buried: S.buried,
    day: S.day, log: S.log, state: packState(S.state), start: packState(S.start),
  });
}

const isInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const digits = (text, length, max) => typeof text === 'string' && text.length === length && [...text].every((ch) => ch >= '0' && ch <= String(max));
const runList = (list) => Array.isArray(list) && list.length <= RUN_KEYS.length && list.every((k) => RUN_KEYS.includes(k));

function unpackState(p, dawn) {
  if (!p || !digits(p.snow, STEEP * COLS, RULES.cap) || !digits(p.debris, N - STEEP * COLS, RULES.debrisCap) || !digits(p.forest, N - STEEP * COLS, 1)) return null;
  if (!isInt(p.towerDown, 0, RULES.towerDownDays) || typeof p.lodgeHit !== 'boolean' || !isInt(p.charges, 0, RULES.chargesPerDawn)) return null;
  const s = newState();
  [...p.snow].forEach((ch, i) => { s.snow[i] = Number(ch); });
  [...p.debris].forEach((ch, k) => { s.debris[STEEP * COLS + k] = Number(ch); });
  for (let k = 0; k < p.forest.length; k++) {
    const i = STEEP * COLS + k;
    if (p.forest[k] === '1' && MOUNTAIN.feat[i] !== 'T') return null;
    s.forest[i] = Number(p.forest[k]);
  }
  s.towerDown = p.towerDown;
  s.lodgeHit = p.lodgeHit;
  s.charges = p.charges;
  s.day = dawn;
  return s;
}

// Returns the season a string holds, or null if it is not one this version wrote.
export function deserialize(text) {
  let p;
  try { p = JSON.parse(text); } catch { return null; }
  if (!p || p.v !== SAVE_VERSION || !isInt(p.dawn, 1, DAWNS) || !['dawn', 'result', 'over'].includes(p.phase)) return null;
  if (!isInt(p.bank, 0, POSSIBLE) || !Array.isArray(p.shots) || p.shots.length > RULES.chargesPerDawn || !p.shots.every((i) => isInt(i, 0, STEEP * COLS - 1))) return null;
  if (!runList(p.buried) || !Array.isArray(p.log) || p.log.length > DAWNS) return null;
  const state = unpackState(p.state, p.dawn);
  const start = unpackState(p.start, p.dawn);
  if (!state || !start) return null;
  let day = null;
  if (p.phase !== 'dawn') {
    if (!p.day || !isInt(p.day.income, 0, FULL_DAY) || !runList(p.day.open) || !runList(p.day.closed)) return null;
    day = { income: p.day.income, open: p.day.open.slice(), closed: p.day.closed.slice() };
  }
  const log = [];
  for (const d of p.log) {
    if (!d || !isInt(d.dawn, 1, DAWNS) || !isInt(d.income, 0, FULL_DAY) || !Array.isArray(d.shots) || !d.shots.every((i) => isInt(i, 0, STEEP * COLS - 1)) || !runList(d.open)) return null;
    log.push({ dawn: d.dawn, shots: d.shots.slice(), income: d.income, open: d.open.slice(), lodgeLost: d.lodgeLost === true, liftOut: d.liftOut === true });
  }
  return { v: SAVE_VERSION, dawn: p.dawn, phase: p.phase, bank: p.bank, shots: p.shots.slice(), buried: p.buried.slice(), day, log, state, start };
}
