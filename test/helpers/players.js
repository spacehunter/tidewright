// The players that walk a season in the tests and the model check: the solver's
// bots, taught the two coached dawns of the first season (they follow the coach
// there, as a person would).

import { cellIndex } from '../../src/rules.js';
import { bots, legalShots } from '../../src/solver.js';
import * as Season from '../../src/season.js';
import { mulberry } from '../../src/generator.js';

export const COACHED = [['D4', 'D3', 'E4'], ['B3']];

// this dawn's charges for a named bot ('planner2', 'greedy', 'planner', 'undercut', 'topdown', 'idle', 'random')
export function shotsFor(name, S) {
  if (S.spec.id === 0 && S.dawn <= COACHED.length) return COACHED[S.dawn - 1].map(cellIndex);
  if (name === 'random') return null; // fires as it goes: see playSeason
  return bots[name](S.state, Season.context(S));
}

// Play a whole season. `watch({ S, kind, starts, before, log })` sees every slide.
export function playSeason(name, spec, watch = () => {}) {
  const S = Season.newSeason(spec);
  const rand = mulberry(977 + (spec ? spec.id : 0));
  while (S.phase !== 'over') {
    const shots = shotsFor(name, S);
    if (shots) {
      for (const i of shots) {
        if (S.phase !== 'dawn') break;
        const fired = Season.fire(S, i);
        if (fired) watch({ S, kind: 'charge', starts: [i], before: fired.before, log: fired.log });
      }
    } else {
      // the careless player: three charges wherever, one after another
      for (let k = 0; k < 3 && S.phase === 'dawn'; k++) {
        const legal = legalShots(S.state);
        if (!legal.length) break;
        const i = legal[Math.floor(rand() * legal.length)];
        const fired = Season.fire(S, i);
        if (fired) watch({ S, kind: 'charge', starts: [i], before: fired.before, log: fired.log });
      }
    }
    if (S.phase === 'dawn') {
      const noon = Season.pressNoon(S);
      if (noon.noonLog) watch({ S, kind: 'noon', starts: noon.starts, before: noon.before, log: noon.noonLog });
    }
    Season.next(S);
  }
  return S;
}
