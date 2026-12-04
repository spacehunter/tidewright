// The coaching of the three teaching dawns: following it tap by tap meets each
// dawn's goal, and it says the right thing when the player goes wrong.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cellIndex as cell, canFire } from '../src/rules.js';
import * as Season from '../src/season.js';
import { coach, dawnGoal, teachingResult } from '../src/coach.js';

const ui = (over = {}) => ({ input: 'touch', shown: -1, view: 'board', sawTomorrow: false, ...over });

// do what the coach points at until it asks for Noon; returns the cells fired
function follow(S, input) {
  const fired = [];
  let shown = -1;
  let view = 'board';
  for (let guard = 0; guard < 40; guard++) {
    const tip = coach(S, ui({ input, shown, view }));
    assert.ok(tip, `Dawn ${S.dawn}: the coach has something to say`);
    if (tip.button === 'noon') return fired;
    if (tip.button === 'noonview') { view = 'noon'; continue; }
    assert.notEqual(tip.cell, undefined, tip.text);
    assert.ok(canFire(S.state, tip.cell), 'the coach marks a cell that can be fired');
    if (shown === tip.cell && /fire/i.test(tip.text)) { Season.fire(S, tip.cell); fired.push(tip.cell); shown = -1; view = 'board'; } else { shown = tip.cell; view = 'board'; }
  }
  throw new Error('the coach never asked for Noon');
}

for (const input of ['touch', 'mouse', 'keys']) {
  test(`following the coach by ${input} meets the goals of Dawn 1 and Dawn 2`, () => {
    const S = Season.newSeason();
    assert.deepEqual(follow(S, input), ['D4', 'D3', 'E4'].map(cell));
    Season.pressNoon(S);
    assert.equal(teachingResult(S).met, true);
    Season.next(S);
    assert.deepEqual(follow(S, input), [cell('B3')]);
    Season.pressNoon(S);
    assert.equal(S.day.income, 9);
    assert.equal(teachingResult(S).met, true);
  });
}

test('the coach speaks the language of the input in use', () => {
  const S = Season.newSeason();
  assert.match(coach(S, ui({ input: 'touch' })).text, /Tap the marked cell/);
  assert.match(coach(S, ui({ input: 'mouse' })).text, /Point at the marked cell/);
  assert.match(coach(S, ui({ input: 'keys' })).text, /Move to the marked cell/);
  assert.match(coach(S, ui({ input: 'mouse', shown: cell('D4') })).text, /Click to fire/);
  assert.match(coach(S, ui({ input: 'keys', shown: cell('D4') })).text, /Press Enter to fire/);
});

test('Dawn 1: top first buries Blue, and the coach sends the player back', () => {
  const S = Season.newSeason();
  assert.match(coach(S, ui({ shown: cell('D3') })).text, /Blue would close/);
  Season.fire(S, cell('D3'));
  const tip = coach(S, ui());
  assert.match(tip.text, /Blue is closed today/);
  assert.equal(tip.button, 'retrydawn');
  Season.pressNoon(S);
  const result = teachingResult(S);
  assert.equal(result.met, false);
  assert.match(result.hint, /Bottom first/);
  assert.equal(coach(S, ui()), null, 'nothing to coach once Noon is pressed');
});

test('Dawn 2: the red and the cell under it bring it all down; noon alone misses the goal', () => {
  const S = Season.newSeason();
  Season.pressNoon(S); Season.next(S);
  assert.equal(coach(S, ui()).button, 'noonview');
  assert.match(coach(S, ui({ view: 'noon' })).text, /reaches the lift/);
  for (const c of ['B1', 'C1', 'B2']) assert.match(coach(S, ui({ shown: cell(c) })).text, /Not this one/);
  Season.fire(S, cell('B2'));
  assert.equal(coach(S, ui()).button, 'retrydawn');
  Season.retry(S);
  Season.pressNoon(S);
  assert.equal(teachingResult(S).met, false);
});

test('Dawn 3: the coach opens Tomorrow first; the goal needs a clean tomorrow as well as today', () => {
  const S = Season.newSeason();
  Season.pressNoon(S); Season.next(S); Season.pressNoon(S); Season.next(S);
  assert.equal(S.dawn, 3);
  assert.equal(coach(S, ui()).button, 'tomorrow');
  assert.match(coach(S, ui({ view: 'tomorrow', sawTomorrow: true })).text, /can’t be taken apart/);
  assert.match(coach(S, ui({ sawTomorrow: true })).text, /Bowl/);
  // the document's line: every run today and a tomorrow that needs no charge
  for (const c of ['B4', 'D4', 'E2']) Season.fire(S, cell(c));
  assert.equal(coach(S, ui({ sawTomorrow: true })), null);
  Season.pressNoon(S);
  const good = teachingResult(S);
  assert.equal(good.met, true);
  assert.match(good.tomorrow, /no charge needed/);
  // the lift saved but the Gully left whole: today pays, tomorrow does not come free
  Season.retry(S);
  Season.fire(S, cell('B4'));
  Season.pressNoon(S);
  assert.equal(S.day.income, 9);
  const half = teachingResult(S);
  assert.equal(half.met, false);
  assert.match(half.tomorrow, /Tomorrow pays at best/);
  Season.next(S);
  assert.equal(teachingResult(S), null, 'no goals after the teaching dawns');
  assert.equal(coach(S, ui()), null);
});

test('every dawn has a line that says what it asks, and each idea is said on the dawn it arrives', () => {
  const first = Season.newSeason();
  for (let d = 1; d <= Season.DAWNS; d++) assert.ok(dawnGoal({ ...first, dawn: d }).length > 10);
  assert.match(dawnGoal({ ...first, dawn: 1 }), /all three loaded cells/);
  assert.match(dawnGoal({ ...first, dawn: 4 }), /Noon stands/);
  const spec = {
    id: 7, boards: [['00000', '00000', '00011', '00011']], retry: 0,
    storms: ['', 'WW', 'RG', 'LO', 'WW+CF', 'EW+LO', 'CF', 'WW', 'RG', 'LO', 'A', 'WW', ''],
    weather: ['', ...new Array(11).fill('sun'), 'thaw'], race: 8, best: 0,
  };
  const S = Season.newSeason(spec);
  const at = (d) => dawnGoal({ ...S, dawn: d });
  assert.match(at(1), /carries over from the first dawn/);
  assert.match(at(2), /Three charges/);
  assert.match(at(4), /Two storms at once tonight/);
  assert.doesNotMatch(at(5), /Two storms/, 'said once');
  assert.match(at(6), /Race day in two dawns/);
  assert.match(at(7), /Race day tomorrow/);
  assert.match(at(8), /Race day\./);
  assert.match(at(10), /The dump tonight/);
  assert.match(at(11), /Tomorrow the thaw/);
  assert.match(at(12), /The thaw\./);
  assert.match(dawnGoal({ ...S, dawn: 5, practice: 5 }), /Practice/);
  // the dump on the eve of the thaw is said in one line
  const eve = Season.newSeason({ ...spec, storms: spec.storms.map((k, d) => (d === 11 ? 'A' : d === 10 ? 'LO' : k)) });
  assert.match(dawnGoal({ ...eve, dawn: 11 }), /The dump tonight<\/b>, and the thaw tomorrow/);
  for (let d = 1; d <= 12; d++) assert.ok(at(d).replace(/<[^>]+>/g, '').length <= 230, `Dawn ${d}: short enough to read at a glance`);
});
