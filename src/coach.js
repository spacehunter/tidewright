// The coaching of the three teaching dawns: what to look at next and why, and
// whether the dawn's goal was met. Pure: it reads the season and what the page
// is showing, and returns words. The mountain carries no cell names, so the
// coach points (`cell`: mark this cell; `button`: pulse this button).

import { FULL_DAY, cellIndex, cloneState, night, stormMap } from './rules.js';
import { bestDay } from './solver.js';
import { DAWNS, stormAfter, weatherAt, raceIn, carriesOver } from './season.js';

// how each way of playing says "look at this" and "fire"
const WORDS = {
  touch: { look: 'Tap', fire: 'Tap it again to fire.' },
  mouse: { look: 'Point at', fire: 'Click to fire.' },
  keys: { look: 'Move to', fire: 'Press Enter to fire.' },
};

// One or two lines under each dawn's number: what is new today, and what the forecast asks.
// Each idea of the season is said on the dawn it arrives: the forecast and the kept mountain,
// a storm from two sides, race day from its notice on, the dump, the thaw.
export function dawnGoal(S) {
  const dawn = S.dawn;
  const first = S.spec.id === 0;
  if (S.practice) return 'Practice: this dawn again, for nothing. Try the line you did not take.';
  if (first && dawn === 1) return 'Bring down all three loaded cells. Keep every run open.';
  if (first && dawn === 2) return 'Make the noon slide stop short of the lift.';
  if (first && dawn === 3) return 'Open every run, and leave nothing for tonight’s storm to turn red.';
  const storm = stormAfter(S);
  const race = raceIn(S);
  const lines = [];
  // today
  if (weatherAt(S) === 'thaw') lines.push('<b>The thaw.</b> At noon the amber snow lets go too: all you leave comes down. A pile two deep stops two cells.');
  else if (race === 0) lines.push('<b>Race day.</b> Black pays double today: $8k if it opens.');
  else if (first && dawn === 4) lines.push('From here the mountain carries over and Noon stands. Look at Tomorrow before you press it.');
  else if (dawn === 1) lines.push('The mountain carries over from the first dawn, and Noon stands. Look at Tomorrow before you press it.');
  // tonight and after
  if (storm === 'A') lines.push('<b>The dump tonight:</b> every cell goes up a step. Amber that touches turns into one red band.');
  else if (weatherAt(S, dawn + 1) === 'thaw' && carriesOver(S)) lines.push('<b>Tomorrow the thaw:</b> all that is left comes down at noon. Thin it out above the lift and the lodge today.');
  else if (race === 2) lines.push('<b>Race day in two dawns:</b> Black will pay double. Start clearing the Horn above it.');
  else if (race === 1) lines.push('<b>Race day tomorrow:</b> Black pays double. Leave nothing above it for tonight’s storm to turn red.');
  else if (storm.includes('+') && isFirstTwoFront(S)) lines.push('<b>Two storms at once tonight.</b> Where they overlap, a cell goes up two steps: settled straight to red.');
  if (weatherAt(S, dawn + 1) === 'thaw' && storm === 'A') lines[lines.length - 1] = '<b>The dump tonight</b>, and the thaw tomorrow: every cell goes up a step, then all of it comes down. Choose what to lose.';
  if (lines.length) return lines.slice(0, 2).join(' ');
  if (dawn === DAWNS) return 'The last dawn of the season. Open the runs. Keep the lodge.';
  return 'Three charges. Open the runs. Keep the lodge.';
}
function isFirstTwoFront(S) {
  for (let d = 1; d < S.dawn; d++) if (stormAfter(S, d).includes('+')) return false;
  return true;
}

// `ui`: { input: 'touch' | 'mouse' | 'keys', shown: the cell whose preview is up (or -1),
//         view: 'board' | 'noon' | 'tomorrow', sawTomorrow: has the Tomorrow view been opened this dawn }
// Returns { text, cell?, button? } or null when there is nothing to say.
export function coach(S, ui) {
  if (S.phase !== 'dawn' || S.dawn > 3 || S.spec.id !== 0 || S.practice) return null;
  const w = WORDS[ui.input] || WORDS.touch;
  const s = S.state;
  const sel = ui.shown;
  if (S.dawn === 1) {
    const [D3, D4, E4] = ['D3', 'D4', 'E4'].map(cellIndex);
    const has = (i) => s.snow[i] > 0;
    if (S.buried.includes('b')) return { text: 'That slide ran onto the Blue run: Blue is closed today, $3k gone. <b>Retry</b> the dawn and start lower.', button: 'retrydawn' };
    if (has(D3) && has(D4)) {
      if (sel === D3) return { text: `Read the numbers: this slide picks up the cell below, grows to 2 and runs onto the Blue run. Blue would close. Don’t fire it. <b>${w.look} the cell below.</b>`, cell: D4 };
      if (sel === D4) return { text: `One cell. It dies at the foot of the slope, short of the run. <b>${w.fire}</b>`, cell: D4 };
      return { text: `Amber snow is loaded. A charge brings it down as a slide. <b>${w.look} the marked cell</b> to see what a charge there would do.`, cell: D3 };
    }
    if (has(D3)) {
      if (sel === D3) return { text: `Now it is one cell, and the debris stops it. <b>${w.fire}</b>`, cell: D3 };
      return { text: `That slide left debris where it stopped. Debris brakes the next slide. <b>Now ${w.look.toLowerCase()} the cell above.</b>`, cell: D3 };
    }
    if (has(E4)) {
      if (sel === E4) return { text: `<b>${w.fire}</b>`, cell: E4 };
      return { text: `Bottom first: the first rule of the mountain. One cell left. <b>${w.look} it.</b>`, cell: E4 };
    }
    return { text: 'The slope is clear and no run was touched. <b>Press Noon</b> to open the resort.', button: 'noon' };
  }
  if (S.dawn === 2) {
    const [B1, C1, B2, B3] = ['B1', 'C1', 'B2', 'B3'].map(cellIndex);
    if (s.towerDown) return { text: 'That slide ran into the lift: two days with no income. <b>Retry</b> the dawn.', button: 'retrydawn' };
    if (s.snow[B3] > 0) {
      if (sel === B3) return { text: `One cell. It dies at the foot of the slope and leaves debris there. <b>${w.fire}</b>`, cell: B3 };
      if (sel === B1 || sel === C1 || sel === B2) return { text: `Touch the red, or the cell right under it, and all of it comes down now, into the lift. Not this one. <b>${w.look} the lowest amber cell.</b>`, cell: B3 };
      if (ui.view === 'noon') return { text: `Left alone, the red picks up the two cells under it and reaches the lift: two days with no income. Make it smaller. <b>${w.look} the lowest amber cell.</b>`, cell: B3 };
      return { text: 'Red is PRIMED: at noon it comes down by itself, with any red beside it. <b>Open Noon view</b> to see where it will go.', button: 'noonview' };
    }
    if (ui.view === 'noon') return { text: 'Now the Bowl brings 2, not 3, and they die on the debris, two cells above the lift. <b>Press Noon</b> and watch.', button: 'noon' };
    return { text: 'You never fired at the red. You took away what it would pick up. <b>Press Noon</b> and watch it stop short of the lift.', button: 'noon' };
  }
  // Dawn 3: the forecast, and the first mountain that is kept
  if (!ui.sawTomorrow && S.shots.length === 0) {
    return { text: 'Snowflakes mark tonight’s storm: each cell it hits goes up a step, amber to red. <b>Open Tomorrow</b> to see the dawn you would wake up to.', button: 'tomorrow' };
  }
  if (ui.view === 'tomorrow') return { text: 'Red cells that touch can’t be taken apart: they go together. So take the Gully apart today, while it is amber. Bottom first.' };
  if (S.shots.length === 0) return { text: 'Three charges. One low in the Bowl, so the noon slide stops short of the lift. Two for the Gully, bottom first, so tonight’s snow finds it empty.' };
  return null;
}

// After Noon on a teaching dawn: was the dawn's goal met, and if not, a hint.
export function teachingResult(S) {
  if (S.dawn > 3 || !S.day || S.spec.id !== 0 || S.practice) return null;
  const s = S.state;
  const income = S.day.income;
  if (S.dawn === 1) {
    const met = income === FULL_DAY && !s.snow.some(Boolean);
    return { met, hint: 'Bottom first: the lowest cell stops short and leaves debris, then the one above stops on it.' };
  }
  if (S.dawn === 2) {
    return { met: income === FULL_DAY, hint: 'Don’t shoot the red or the cell under it. Take the lowest amber cell away, then let noon work.' };
  }
  const t = cloneState(s);
  night(t, stormMap(stormAfter(S)));
  const best = bestDay(t);
  const clean = Boolean(best) && best.income === FULL_DAY && best.shots.length === 0;
  const met = income === FULL_DAY && clean;
  let tomorrow;
  if (!best) tomorrow = 'Tomorrow no plan saves the lodge.';
  else if (clean) tomorrow = 'Tomorrow every run opens with no charge needed.';
  else tomorrow = `Tomorrow pays at best $${best.income}k${best.shots.length ? `, with ${best.shots.length} charge${best.shots.length > 1 ? 's' : ''}` : ''}.`;
  return { met, tomorrow, hint: 'One charge low in the Bowl for the lift, two on the Gully, bottom first.' };
}
