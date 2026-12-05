// The players that walk a season in the tests: the solver's bots, taught the
// two coached dawns (they follow the coach there, as a person would).

import { cellIndex, stormMap } from '../../src/rules.js';
import { bots } from '../../src/solver.js';
import * as Season from '../../src/season.js';

export const COACHED = [['D4', 'D3', 'E4'], ['B3']];

// this dawn's charges for a named bot ('planner2', 'greedy', 'planner', 'undercut', 'topdown', 'idle')
export function shotsFor(name, S) {
  if (S.dawn <= COACHED.length) return COACHED[S.dawn - 1].map(cellIndex);
  const storm = Season.stormAfter(S.dawn);
  return bots[name](S.state, { weather: 'sun', nextStorm: Season.carriesOver(S.dawn) ? stormMap(storm) : undefined, nextWeather: 'sun' });
}

// Play a whole season. `watch({ S, kind, starts, before, log })` sees every slide.
export function playSeason(name, watch = () => {}) {
  const S = Season.newSeason();
  while (S.phase !== 'over') {
    for (const i of shotsFor(name, S)) {
      if (S.phase !== 'dawn') break;
      const fired = Season.fire(S, i);
      if (fired) watch({ S, kind: 'charge', starts: [i], before: fired.before, log: fired.log });
    }
    if (S.phase === 'dawn') {
      const noon = Season.pressNoon(S);
      if (noon.noonLog) watch({ S, kind: 'noon', starts: noon.starts, before: noon.before, log: noon.noonLog });
    }
    Season.next(S);
  }
  return S;
}
