// Scoring a dawn and a season against what the solver knows could be had.

import { cloneState, stateKey, night, stormMap } from './rules.js';
import { enumerateDawn, bestDay } from './solver.js';
import * as Season from './season.js';

// The most a dawn can pay on a line that still leaves a way to keep the lodge tomorrow
// (on the last dawn, or a board that is not kept: the most it can pay with the lodge standing).
// `S` is a season at that dawn; the search starts from its board at first light.
// Returns { income, shots, doomed } (doomed: no line of this dawn keeps the lodge through
// tomorrow, so `income` is just the most today pays), or null when no plan keeps it today.
export function dayBest(S) {
  const weather = Season.weatherAt(S);
  const race = Season.raceAt(S);
  const outs = enumerateDawn(S.start, weather, race).filter((o) => !o.lodgeLost);
  if (!outs.length) return null;
  outs.sort((a, b) => b.income - a.income || a.shots.length - b.shots.length);
  if (!Season.carriesOver(S)) return { income: outs[0].income, shots: outs[0].shots, doomed: false };
  const storm = stormMap(Season.stormAfter(S));
  const nextWeather = Season.weatherAt(S, S.dawn + 1);
  const nextRace = Season.raceAt(S, S.dawn + 1);
  for (const o of outs) {
    const t = cloneState(o.state);
    night(t, storm);
    if (bestDay(t, nextWeather, nextRace)) return { income: o.income, shots: o.shots, doomed: false };
  }
  return { income: outs[0].income, shots: outs[0].shots, doomed: true };
}

// The medal for a finished season: its bank as a share of the most any line of play
// can bank with the lodge standing. A lost lodge earns none.
export const MEDALS = Object.freeze([['gold', 0.9], ['silver', 0.7], ['bronze', 0.5]]);
export function grade(sum) {
  const share = sum.best > 0 ? sum.bank / sum.best : 0;
  let medal = 'none';
  if (sum.lodgeStands) for (const [name, from] of MEDALS) if (share >= from) { medal = name; break; }
  return { medal, share, perfect: sum.lodgeStands && sum.best > 0 && sum.bank >= sum.best };
}

// What a dawn is worth over two days (the solver can rank two days; nobody can see the
// third): today's income plus the most tomorrow can then pay. `R` is a season at that dawn.
// Lines after which tomorrow has no way to keep the lodge count for nothing. On the last dawn,
// or a board that is not kept, it is today's income alone.
export function twoDayBest(R) {
  const weather = Season.weatherAt(R);
  const race = Season.raceAt(R);
  const outs = enumerateDawn(R.start, weather, race).filter((o) => !o.lodgeLost);
  if (!outs.length) return null;
  outs.sort((a, b) => b.income - a.income);
  if (!Season.carriesOver(R)) return { worth: outs[0].income, today: outs[0].income, tomorrow: 0 };
  const storm = stormMap(Season.stormAfter(R));
  const nextWeather = Season.weatherAt(R, R.dawn + 1);
  const nextRace = Season.raceAt(R, R.dawn + 1);
  const most = Season.dayPossible(R, R.dawn + 1);
  const seen = new Map();
  let best = null;
  for (const o of outs) {
    if (best && o.income + most <= best.worth) break; // sorted: nothing further down can beat it
    const t = cloneState(o.state);
    night(t, storm);
    const key = stateKey(t);
    if (!seen.has(key)) { const day = bestDay(t, nextWeather, nextRace); seen.set(key, day ? day.income : -1); }
    const tomorrow = seen.get(key);
    if (tomorrow < 0) continue;
    if (!best || o.income + tomorrow > best.worth) best = { worth: o.income + tomorrow, today: o.income, tomorrow };
  }
  return best || { worth: outs[0].income, today: outs[0].income, tomorrow: 0 };
}

// The dawn of a finished season where the player's line and the solver's best were furthest
// apart over two days (the earliest of equals), or null when no dawn left anything on the table.
// { dawn, income (banked that day), worth (that day plus the best the next could then pay),
//   best (the best two-day worth), bestToday, gap, lodgeLost }
export function furthestDawn(S) {
  let worst = null;
  S.log.forEach((day, k) => {
    const R = Season.replayDawn(S, day.dawn);
    const best = R && twoDayBest(R);
    if (!best) return;
    let worth = day.income;
    const next = S.log[k + 1];
    if (!day.lodgeLost && Season.carriesOver(R)) {
      // what the mountain left behind could still pay the next day
      const N = next ? Season.replayDawn(S, next.dawn) : null;
      const then = N ? bestDay(N.start, Season.weatherAt(N), Season.raceAt(N)) : null;
      worth += then ? then.income : 0;
    }
    const gap = best.worth - worth;
    if (gap > 0 && (!worst || gap > worst.gap)) worst = { dawn: day.dawn, income: day.income, worth, best: best.worth, bestToday: best.today, gap, lodgeLost: day.lodgeLost };
  });
  return worst;
}
