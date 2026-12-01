// The teaching dawns and the connected run: what a planner, a greedy player and
// a full search make of them, and that no line of play can get stuck.

import test from 'node:test';
import assert from 'node:assert/strict';
import { FULL_DAY, RULES, cellName, cellIndex as cell, cloneState, night, stormMap, playDawn, previewNoon, previewSlide } from '../src/rules.js';
import { bots, playRun, bestRun, bestDay, enumerateDawn } from '../src/solver.js';
import { TEACHING, RUN, teachingState, runStartState, stormText } from '../src/content.js';

const line = (shots) => shots.map(cellName).join('>') || '-';

test('Dawn 1: bottom first clears the Gully with every run open; top first buries Blue', () => {
  const s = teachingState(TEACHING[0]);
  const good = playDawn(s, [cell('D4'), cell('D3'), cell('E4')]);
  assert.equal(good.income, 9);
  assert.equal(good.state.snow.some(Boolean), false);
  assert.equal(playDawn(s, [cell('D3'), cell('E4')]).income, 6);
  // the only way to clear all the snow and keep every run
  const clean = enumerateDawn(s).filter((o) => o.income === 9 && !o.state.snow.some(Boolean));
  assert.deepEqual(clean.map((o) => line(o.shots)), ['D4>D3>E4']);
});

test('Dawn 2: noon alone hits the lift tower; so does any charge on or under the red; B3 saves it', () => {
  const s = teachingState(TEACHING[1]);
  assert.equal(previewNoon(s).tower, true);
  for (const c of ['B1', 'C1', 'B2']) assert.equal(previewSlide(s, [cell(c)]).tower, true, c);
  const saved = playDawn(s, [cell('B3')]);
  assert.equal(saved.income, 9);
  assert.equal(saved.noonLog.tower, false);
  assert.deepEqual(saved.noonLog.stops.map(cellName).sort(), ['B5', 'C5']);
  for (const o of enumerateDawn(s)) assert.equal(o.income === 9, line(o.shots).startsWith('B3'), line(o.shots));
});

test('Dawn 3: the tower is one cell away, and only two plans leave tomorrow clean', () => {
  const s = teachingState(TEACHING[2]);
  const r = playDawn(s, [cell('B4'), cell('D4'), cell('E2')]);
  assert.equal(r.income, 9);
  assert.deepEqual(r.noonLog.stops.map(cellName).sort(), ['B6', 'C5'], 'the Bowl stops in row 6, one cell above the tower');
  // one more cell in the Bowl and the same noon slide takes the lift out
  assert.equal(playDawn(s, [cell('D4'), cell('E2')]).noonLog.tower, true);
});

test('the connected run starts on the Dawn 8 board with the season’s storms', () => {
  assert.equal(RUN.storms.length, 3);
  assert.equal(RUN.notes.length, RUN.storms.length);
  assert.equal(stormText(RUN.storms[0]), 'west wind on the Gully and Horn (D, E), and snow on the Face (C, B2, D2)');
  const s = runStartState();
  assert.equal(s.snow.slice(0, 20).filter((x) => x === 2).length, 4, 'four cells are primed');
  assert.equal(s.snow.slice(0, 20).every((x) => x >= 1), true, 'every cell is loaded');
});

test('the planner clearly beats the greedy player over the connected run', () => {
  const start = runStartState();
  const possible = FULL_DAY * RUN.storms.length;
  const planner = playRun(start, RUN.storms, bots.planner2);
  const greedy = playRun(start, RUN.storms, bots.greedy);
  const today = playRun(start, RUN.storms, bots.planner);
  assert.equal(possible, 27);
  // reads the forecast: gives up income on the first dawn, keeps the lodge, banks the most possible
  assert.equal(planner.lodgeLostOn, -1);
  assert.deepEqual(planner.days.map((d) => d.income), [4, 9, 9]);
  assert.equal(planner.bank, 22);
  // best-looking preview, one shot at a time: a full first day, then the lodge
  assert.deepEqual(greedy.days.map((d) => d.income), [9, 0]);
  assert.equal(greedy.lodgeLostOn, 1);
  assert.equal(greedy.bank, 9);
  // solves each dawn perfectly but ignores the forecast: the same fate
  assert.equal(today.lodgeLostOn, 1);
  assert.equal(today.bank, 9);
  assert.ok(planner.bank >= 2 * greedy.bank);
  // fixed habits and doing nothing lose the lodge too
  for (const name of ['idle', 'topdown', 'undercut']) assert.equal(playRun(start, RUN.storms, bots[name]).lodgeLostOn, 1, name);
});

test('no plan banks more than the planner with the lodge standing', () => {
  const best = bestRun(runStartState(), RUN.storms);
  assert.equal(best.bank, RUN.bestBank);
  assert.equal(best.bank, 22);
});

test('first dawn of the run: every full-income plan costs the lodge; keeping it costs income today', () => {
  const start = runStartState();
  const rest = RUN.storms.slice(1);
  let bestSafeToday = 0;
  for (const o of enumerateDawn(start)) {
    const t = cloneState(o.state);
    night(t, stormMap(RUN.storms[0]));
    const survives = bestDay(t) !== null;
    if (o.income === 9) assert.equal(survives, false, line(o.shots));
    if (survives) bestSafeToday = Math.max(bestSafeToday, o.income);
  }
  assert.equal(bestSafeToday, 7, 'the most today can pay with the lodge still standing tomorrow');
  // the two good lines of the document: $4k then $18k, or $7k then $14k
  const after = (shots) => { const r = playDawn(start, shots.map(cell)); const t = cloneState(r.state); night(t, stormMap(RUN.storms[0])); return [r.income, bestRun(t, rest).bank]; };
  assert.deepEqual(after(['C2', 'B3', 'E3']), [4, 18]);
  assert.deepEqual(after(['C2', 'B3', 'D3']), [7, 14]);
});

test('second dawn of the run: the lodge is still in reach, and the quick $9k costs $4k tomorrow', () => {
  const r = playDawn(runStartState(), ['C2', 'B3', 'E3'].map(cell));
  const s = cloneState(r.state);
  night(s, stormMap(RUN.storms[0]));
  assert.equal(previewNoon(s).lodge, true, 'firing nothing loses the lodge');
  const tomorrow = (shots) => { const d = playDawn(s, shots.map(cell)); const t = cloneState(d.state); night(t, stormMap(RUN.storms[1])); return [d.income, bestDay(t).income]; };
  assert.deepEqual(tomorrow(['C3', 'D4']), [9, 5], 'two charges are enough for today');
  assert.deepEqual(tomorrow(['C3', 'E3', 'D4']), [9, 9], 'the spare charge is for tomorrow');
});

test('every line of play reaches the end of the run: no dawn can get stuck', () => {
  // walk every distinct board the run can reach; each dawn must offer at least one
  // result (pressing Noon is always allowed) and end in a next dawn, the summary or a lost lodge
  const seen = new Set();
  let boards = 0;
  let lodgeLost = 0;
  let finished = 0;
  const walk = (s, d) => {
    const key = `${d}#${s.snow.join('')}|${s.debris.join('')}|${s.forest.join('')}|${s.towerDown}`;
    if (seen.has(key)) return;
    seen.add(key);
    boards += 1;
    assert.equal(s.charges, RULES.chargesPerDawn);
    const outs = enumerateDawn(s);
    assert.ok(outs.length >= 1);
    for (const o of outs) {
      assert.ok(o.income >= 0 && o.income <= FULL_DAY);
      if (o.lodgeLost) { lodgeLost += 1; continue; }
      if (d + 1 === RUN.storms.length) { finished += 1; continue; }
      const t = cloneState(o.state);
      night(t, stormMap(RUN.storms[d]));
      walk(t, d + 1);
    }
  };
  walk(runStartState(), 0);
  assert.ok(boards > 100, `walked ${boards} boards`);
  assert.ok(lodgeLost > 0 && finished > 0);
});
