// The season: twelve dawns played one after another on top of the rules.
// Pure: no DOM, no timers, no randomness. The page, the tests and the bots all
// drive a season through these functions, so they cannot disagree.
//
// A season is described by a spec (see content.js and generator.js):
//   id        0 for the first, fixed season; the seed of a generated one
//   boards    fixed boards for the first dawns (rows of snow digits); the mountain
//             carries over from the last of them
//   retry     how many of the first dawns can be played again
//   storms    storms[d] lands on the night after Dawn d ('' for none)
//   weather   weather[d] is Dawn d's: 'sun', 'cold' (nothing lets go at noon) or 'thaw' (loaded snow goes too)
//   race      the dawn of race day (Black pays double), announced two dawns ahead; 0 for none
//   exploder  the dawn the gas exploder arrives and is bolted above a cell; 0 for none
//   best      the most any line of play can bank with the lodge standing (found by full search)

import {
  RULES, N, COLS, STEEP, MOUNTAIN, RUN_KEYS, WEATHERS,
  cloneState, newState, stateFromRows, fireCharge, noonStarts, openResort, night, stormMap, fullDay,
  placeExploder as boltExploder, firstLight,
} from './rules.js';
import { FIRST_SEASON } from './content.js';

export const DAWNS = 12;
export const SAVE_VERSION = 2;
export const RACE_NOTICE = 2; // race day is announced this many dawns ahead

const specOf = (S) => S.spec;
// Dawns with a board of their own that can be played again.
export const isTeaching = (S, dawn = S.dawn) => dawn <= specOf(S).retry;
// does tomorrow's dawn follow from what is left on the mountain today?
export const carriesOver = (S, dawn = S.dawn) => dawn >= specOf(S).boards.length && dawn < DAWNS;
// The storm forecast at a dawn: it lands tonight on the mountain as it is left.
export const stormAfter = (S, dawn = S.dawn) => (carriesOver(S, dawn) ? specOf(S).storms[dawn] || '' : '');
export const weatherAt = (S, dawn = S.dawn) => (dawn >= 1 && dawn <= DAWNS ? specOf(S).weather[dawn] || 'sun' : 'sun');
export const raceAt = (S, dawn = S.dawn) => specOf(S).race === dawn;
// dawns until race day while it is on the notice board (0 on the day), else -1
export function raceIn(S, dawn = S.dawn) {
  const gap = specOf(S).race - dawn;
  return specOf(S).race > 0 && gap >= 0 && gap <= RACE_NOTICE ? gap : -1;
}
// Every run open on every day: $9k a day, and Black twice over on race day.
export const possibleOf = (spec) => {
  let sum = 0;
  for (let d = 1; d <= DAWNS; d++) sum += fullDay(spec.race === d);
  return sum;
};
export const dayPossible = (S, dawn = S.dawn) => fullDay(raceAt(S, dawn));
// The exploder must be bolted down before anything else on the dawn it arrives.
export const mustPlaceExploder = (S) => S.phase === 'dawn' && specOf(S).exploder > 0 && S.dawn >= specOf(S).exploder && S.state.exploder < 0;

// what a bot is told at a dawn: today's weather and the forecast
export function context(S) {
  const dawn = S.dawn;
  const more = carriesOver(S, dawn);
  return {
    weather: weatherAt(S, dawn),
    race: raceAt(S, dawn),
    nextStorm: more ? stormMap(stormAfter(S, dawn)) : undefined,
    nextWeather: weatherAt(S, dawn + 1),
    nextRace: raceAt(S, dawn + 1),
    raceSoon: raceAt(S, dawn + 2) && carriesOver(S, dawn + 1),
    exploderAuto: Boolean(specOf(S).exploderAuto),
  };
}

const boardState = (rows) => stateFromRows(rows);

function open(S, dawn, state) {
  state.day = dawn;
  S.dawn = dawn;
  S.state = state;
  S.start = cloneState(state); // the board the day's decisions start from
  S.shots = [];
  S.buried = state.dawnBuried.slice(); // runs entered so far today
  S.day = null; // the day's result, once Noon is pressed
  S.phase = 'dawn'; // dawn | result | over
  if (state.lodgeHit) lodgeLost(S);
  return S;
}
function lodgeLost(S) {
  S.day = { income: 0, open: [], closed: RUN_KEYS.slice() };
  S.phase = 'result';
}

export function newSeason(spec = FIRST_SEASON) {
  return open({ v: SAVE_VERSION, spec, bank: 0, log: [] }, 1, boardState(spec.boards[0]));
}

// Bolt the exploder above cell i: once, for the rest of the season.
// It fires at once if there is snow under it. Returns false if it cannot go there, else
// { log, before }: the slide it set off (log is null when nothing went).
export function placeExploder(S, i) {
  if (!mustPlaceExploder(S)) return false;
  const before = cloneState(S.state);
  if (!boltExploder(S.state, i, Boolean(specOf(S).exploderAuto))) return false;
  const log = firstLight(S.state);
  S.start = cloneState(S.state);
  S.buried = S.state.dawnBuried.slice();
  if (S.state.lodgeHit) lodgeLost(S);
  return { log, before };
}

// Fire on cell i. Returns { log, before } or null if the shot is not legal.
// A charge that reaches the lodge ends the day, and the season, at once.
export function fire(S, i) {
  if (S.phase !== 'dawn' || mustPlaceExploder(S)) return null;
  const before = cloneState(S.state);
  const log = fireCharge(S.state, i);
  if (!log) return null;
  S.shots.push(i);
  for (const k of log.buried) if (!S.buried.includes(k)) S.buried.push(k);
  if (S.state.lodgeHit) lodgeLost(S);
  return { log, before };
}

// Noon: what the day's weather releases lets go, then the resort opens.
// Returns { before, starts, noonLog, day }.
export function pressNoon(S) {
  if (S.phase !== 'dawn' || mustPlaceExploder(S)) return null;
  const before = cloneState(S.state);
  const weather = weatherAt(S);
  const starts = noonStarts(before, weather);
  const day = openResort(S.state, weather, S.buried, raceAt(S));
  S.day = { income: day.income, open: day.open, closed: day.closed };
  S.phase = 'result';
  return { before, starts, noonLog: day.noonLog, day: S.day };
}

export const canRetry = (S) => isTeaching(S) && S.phase !== 'over';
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
    lodgeLost: state.lodgeHit, liftOut: state.towerDown > 0, start: packState(S.start),
  });
  if (state.lodgeHit || S.dawn >= DAWNS) {
    S.phase = 'over';
    return { over: true };
  }
  const from = cloneState(state);
  const dawn = S.dawn + 1;
  let to;
  let storm = '';
  if (dawn <= specOf(S).boards.length) {
    to = boardState(specOf(S).boards[dawn - 1]);
  } else {
    storm = stormAfter(S, S.dawn);
    to = cloneState(state);
    night(to, stormMap(storm));
  }
  // first light: the exploder fires before anything else
  const lit = cloneState(to);
  const log = firstLight(lit);
  open(S, dawn, lit);
  return { over: false, from, to, storm, firstLight: log };
}

// Tomorrow's dawn if Noon were pressed now: the noon release, the night, the storm.
// { lodge: true } when that noon reaches the lodge and there is no tomorrow.
export function tomorrow(S) {
  const t = cloneState(S.state);
  const day = openResort(t, weatherAt(S), S.buried, raceAt(S));
  if (t.lodgeHit) return { lodge: true, income: 0, noonLog: day.noonLog, state: null, lifted: [] };
  const snow = t.snow.slice();
  night(t, stormMap(stormAfter(S, S.dawn)));
  const lifted = [];
  for (let i = 0; i < STEEP * COLS; i++) if (t.snow[i] > snow[i]) lifted.push(i);
  // and what the exploder will make of it at first light
  const before = cloneState(t);
  const lightLog = firstLight(t);
  return { lodge: false, income: day.income, noonLog: day.noonLog, state: t, lifted, before, firstLight: lightLog };
}

export function summary(S) {
  const lost = S.log.find((d) => d.lodgeLost);
  return {
    bank: S.bank,
    possible: possibleOf(specOf(S)),
    best: specOf(S).best || 0,
    lodgeStands: !lost,
    lostAt: lost ? lost.dawn : 0,
    played: S.log.length,
    days: S.log,
  };
}

// A dawn of a finished season as a board of its own, to be played again for practice:
// one dawn of the same season, nothing banked, nothing after it.
export function replayDawn(S, dawn) {
  const entry = S.log.find((d) => d.dawn === dawn);
  const state = entry && unpackState(entry.start, dawn);
  if (!state) return null;
  const R = open({ v: SAVE_VERSION, spec: specOf(S), bank: 0, log: [], practice: dawn }, dawn, state);
  return R;
}

// ---- saving: the season as a short string, and back ----------------------------------

function packState(s) {
  return {
    snow: s.snow.slice(0, STEEP * COLS).join(''),
    debris: s.debris.slice(STEEP * COLS).join(''),
    forest: s.forest.slice(STEEP * COLS).join(''),
    towerDown: s.towerDown,
    lodgeHit: s.lodgeHit,
    charges: s.charges,
    exploder: s.exploder,
    exploderUsed: s.exploderUsed,
    exploderAuto: s.exploderAuto,
    dawnBuried: s.dawnBuried.slice(),
  };
}

export function serialize(S) {
  return JSON.stringify({
    v: SAVE_VERSION, season: specOf(S).id, dawn: S.dawn, phase: S.phase, bank: S.bank, shots: S.shots, buried: S.buried,
    day: S.day, log: S.log, state: packState(S.state), start: packState(S.start),
  });
}

const isInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const digits = (text, length, max) => typeof text === 'string' && text.length === length && [...text].every((ch) => ch >= '0' && ch <= String(max));
const runList = (list) => Array.isArray(list) && list.length <= RUN_KEYS.length && list.every((k) => RUN_KEYS.includes(k));

function unpackState(p, dawn) {
  if (!p || !digits(p.snow, STEEP * COLS, RULES.cap) || !digits(p.debris, N - STEEP * COLS, RULES.debrisCap) || !digits(p.forest, N - STEEP * COLS, 1)) return null;
  if (!isInt(p.towerDown, 0, RULES.towerDownDays) || typeof p.lodgeHit !== 'boolean' || !isInt(p.charges, 0, RULES.chargesPerDawn)) return null;
  if (!isInt(p.exploder, -1, STEEP * COLS - 1) || typeof p.exploderUsed !== 'boolean' || !runList(p.dawnBuried)) return null;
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
  s.exploder = p.exploder;
  s.exploderUsed = p.exploderUsed;
  s.exploderAuto = p.exploderAuto === true;
  s.dawnBuried = p.dawnBuried.slice();
  s.day = dawn;
  return s;
}

// Returns the season a string holds, or null if it is not one this version wrote.
// `specFor(id)` gives the season's description for the id that was saved (null if unknown).
export function deserialize(text, specFor = (id) => (id === FIRST_SEASON.id ? FIRST_SEASON : null)) {
  let p;
  try { p = JSON.parse(text); } catch { return null; }
  if (!p || p.v !== SAVE_VERSION || !isInt(p.dawn, 1, DAWNS) || !['dawn', 'result', 'over'].includes(p.phase)) return null;
  const spec = Number.isInteger(p.season) ? specFor(p.season) : null;
  if (!spec) return null;
  const most = possibleOf(spec);
  const maxShots = RULES.chargesPerDawn + 1; // three charges and the exploder
  const shotList = (list) => Array.isArray(list) && list.length <= maxShots && list.every((i) => isInt(i, 0, STEEP * COLS - 1));
  if (!isInt(p.bank, 0, most) || !shotList(p.shots)) return null;
  if (!runList(p.buried) || !Array.isArray(p.log) || p.log.length > DAWNS) return null;
  const state = unpackState(p.state, p.dawn);
  const start = unpackState(p.start, p.dawn);
  if (!state || !start) return null;
  const top = fullDay(true);
  let day = null;
  if (p.phase !== 'dawn') {
    if (!p.day || !isInt(p.day.income, 0, top) || !runList(p.day.open) || !runList(p.day.closed)) return null;
    day = { income: p.day.income, open: p.day.open.slice(), closed: p.day.closed.slice() };
  }
  const log = [];
  for (const d of p.log) {
    if (!d || !isInt(d.dawn, 1, DAWNS) || !isInt(d.income, 0, top) || !shotList(d.shots) || !runList(d.open) || !unpackState(d.start, d.dawn)) return null;
    log.push({ dawn: d.dawn, shots: d.shots.slice(), income: d.income, open: d.open.slice(), lodgeLost: d.lodgeLost === true, liftOut: d.liftOut === true, start: packState(unpackState(d.start, d.dawn)) });
  }
  return { v: SAVE_VERSION, spec, dawn: p.dawn, phase: p.phase, bank: p.bank, shots: p.shots.slice(), buried: p.buried.slice(), day, log, state, start };
}

export { WEATHERS };
