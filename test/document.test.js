// Replays the worked dawns of docs/powder_keg_deep_dive.html through the rules
// module and compares every board and every slide with the document's diagrams.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOUNTAIN, RULES, cellIndex, cellName, cloneState, newState, stateFromRows,
  fireCharge, previewSlide, previewNoon, openResort, night, stormMap,
} from '../src/rules.js';
import { enumerateDawn, bestDay } from '../src/solver.js';
import { TEACHING, RUN, runStartState } from '../src/content.js';
import { loadDiagrams, boardOf, overlayOf, overlayOfDiagram } from './helpers/diagrams.js';

const diagrams = loadDiagrams();
const cell = cellIndex;
const used = new Set();

function diagram(label) {
  const d = diagrams.get(label);
  assert.ok(d, `the document has no diagram labelled "${label}"`);
  used.add(label);
  return d;
}
// the board in the diagram is the state before the slide it draws
function sameBoard(label, s) {
  const d = diagram(label);
  assert.deepEqual(boardOf(s), { snow: d.snow, debris: d.debris, forest: d.forest }, `${label}: board`);
  return d;
}
function sameSlide(label, s, log, { shot = null, preview = false } = {}) {
  const d = sameBoard(label, s);
  assert.deepEqual(overlayOf(log, MOUNTAIN.feat), overlayOfDiagram(d), `${label}: slide`);
  assert.equal(d.shot === null ? null : cellName(d.shot), shot, `${label}: charge marker`);
  assert.equal(d.dashed, preview, `${label}: drawn as a preview`);
  return d;
}
function sameForecast(label, storm) {
  const steps = stormMap(storm);
  const marked = diagram(label).forecast.slice().sort((a, b) => a - b);
  assert.deepEqual(marked, steps.map((n, i) => (n ? i : -1)).filter((i) => i >= 0), `${label}: forecast cells`);
}
const pills = (open) => ({
  Green: open.includes('g') ? 'open' : 'closed',
  Blue: open.includes('b') ? 'open' : 'closed',
  Black: open.includes('k') ? 'open' : 'closed',
});
// fire a charge and check the diagram that shows it
function charge(label, s, name, buried = []) {
  const before = cloneState(s);
  const log = fireCharge(s, cell(name));
  sameSlide(label, before, log, { shot: name });
  for (const k of log.buried) if (!buried.includes(k)) buried.push(k);
  return log;
}

test('the bare mountain matches the rules diagram', () => {
  sameBoard('The mountain: twenty start cells above a three-row apron', newState());
});

test('Dawn 1 (the first 60 seconds) matches the document', () => {
  const s = stateFromRows(TEACHING[0].rows);
  // 0:10 the preview of D3 carries two cells onto the Blue run
  const hover = previewSlide(s, [cell('D3')]);
  sameSlide('Dawn 1: preview of a charge on D3 reaches the Blue run', s, hover, { shot: 'D3', preview: true });
  assert.equal(hover.mass, 2);
  assert.deepEqual(hover.buried, ['b']);
  // 0:40 D4 first: one cell, stops short, leaves debris; then D3 stops on that debris
  const d4 = fireCharge(s, cell('D4'));
  assert.deepEqual([d4.mass, d4.stops.map(cellName)], [1, ['D5']]);
  const d3 = previewSlide(s, [cell('D3')]);
  sameSlide('Dawn 1: after D4, the charge on D3 stops on the debris', s, d3, { shot: 'D3' });
  assert.deepEqual([d3.mass, d3.stops.map(cellName), d3.buried], [1, ['D5'], []]);
  fireCharge(s, cell('D3'));
  const e4 = fireCharge(s, cell('E4'));
  assert.deepEqual(e4.stops.map(cellName), ['E5']);
  const day = openResort(s);
  assert.equal(day.noonLog, null);
  assert.equal(day.income, 9);
});

test('Dawn 3 matches the document, move by move', () => {
  const dawn = TEACHING[2];
  const s = stateFromRows(dawn.rows);
  sameBoard("Dawn 3 board with tonight's forecast", s);
  sameForecast("Dawn 3 board with tonight's forecast", dawn.storm);

  // Wrong: a charge on B1 takes C1, B2, B3, B4 and enters the lift tower with 2 left
  const b1 = previewSlide(s, [cell('B1')]);
  sameSlide('Dawn 3: preview of a charge on B1', s, b1, { shot: 'B1', preview: true });
  assert.equal(b1.tower, true);
  assert.equal(b1.flow[cell('B7')], 2);
  // doing nothing gives the same slide at noon
  assert.deepEqual(previewNoon(s), b1);

  // Charge 1: B4, one cell, stops in row 5
  const buried = [];
  const c1 = charge('Dawn 3: charge 1 on B4', s, 'B4', buried);
  assert.deepEqual([c1.mass, c1.stops.map(cellName)], [1, ['B5']]);

  // Noon view: three cells come down the Bowl and die in row 6, one cell above the tower
  const noonView = previewNoon(s);
  sameSlide('Dawn 3: noon preview after charge 1', s, noonView, { preview: true });
  assert.equal(noonView.tower, false);
  assert.equal(noonView.flow[cell('B5')], 3);
  assert.equal(noonView.flow[cell('B6')], 1);
  assert.ok(noonView.stops.includes(cell('B6')));

  // Charge 2: D4, one cell, stops in row 5
  const c2 = charge('Dawn 3: charge 2 on D4', s, 'D4', buried);
  assert.deepEqual([c2.mass, c2.stops.map(cellName)], [1, ['D5']]);
  // fired first, E2 would have carried three cells onto the Blue run
  const e2First = previewSlide(stateFromRows(dawn.rows), [cell('E2')]);
  assert.deepEqual([e2First.mass, e2First.buried], [3, ['b']]);
  // Charge 3: E2 drains into the Gully, picks up D3, arrives as 2 and stops on the debris
  const c3 = charge('Dawn 3: charge 3 on E2', s, 'E2', buried);
  assert.deepEqual([c3.mass, c3.released.map(cellName), c3.stops.map(cellName)], [2, ['E2', 'D3'], ['D5']]);

  // Noon: every run opens, $9k
  const beforeNoon = cloneState(s);
  const day = openResort(s, 'sun', buried);
  const d = sameSlide("Dawn 3: noon release and the day's result", beforeNoon, day.noonLog);
  assert.deepEqual(d.pills, pills(day.open));
  assert.equal(day.income, 9);
  assert.equal(day.noonLog.tower, false);

  // tonight's storm finds the Gully empty: tomorrow needs no charge at all
  night(s, stormMap(dawn.storm));
  assert.deepEqual([bestDay(s).income, bestDay(s).shots.length], [9, 0]);
});

test('Dawn 3: the solver tally in the document', () => {
  const dawn = TEACHING[2];
  const outs = enumerateDawn(stateFromRows(dawn.rows));
  assert.equal(outs.length, 38);
  assert.equal(outs.filter((o) => o.towerHit).length, 15);
  assert.equal(outs.filter((o) => !o.towerHit && o.income < 9).length, 10);
  const full = outs.filter((o) => !o.towerHit && o.income === 9);
  assert.equal(full.length, 13);
  // only two of those leave tomorrow needing no charge: B4>D4>E2 and its twin from B3
  const clean = full.filter((o) => {
    const t = cloneState(o.state);
    night(t, stormMap(dawn.storm));
    const best = bestDay(t);
    return best.income === 9 && best.shots.length === 0;
  });
  assert.deepEqual(clean.map((o) => o.shots.map(cellName).join('>')).sort(), ['B3>D4>E2', 'B4>D4>E2']);
});

test('Dawn 8 matches the document, move by move', () => {
  const start = runStartState();
  const tonight = RUN.storms[0];
  sameBoard("Dawn 8 board with tonight's forecast", start);
  sameForecast("Dawn 8 board with tonight's forecast", tonight);

  // if you fire nothing: eleven cells, the lift tower hit, Green and Blue buried
  const nothing = previewNoon(start);
  sameSlide('Dawn 8: what noon does if you fire nothing', start, nothing, { preview: true });
  assert.equal(nothing.mass, 11);
  assert.equal(nothing.tower, true);
  assert.deepEqual(nothing.buried.slice().sort(), ['b', 'g']);

  // the tempting plan A4, B4, D4: every run open, $9k ...
  {
    const s = cloneState(start);
    const buried = [];
    for (const name of ['A4', 'B4', 'D4']) for (const k of fireCharge(s, cell(name)).buried) buried.push(k);
    const beforeNoon = cloneState(s);
    const day = openResort(s, 'sun', buried);
    const d = sameSlide('Dawn 8: the tempting plan at noon, every run open', beforeNoon, day.noonLog);
    assert.deepEqual(d.pills, pills(day.open));
    assert.equal(day.income, 9);
    // ... and the next morning the Face is one red band that reaches the lodge
    night(s, stormMap(tonight));
    const face = previewNoon(s);
    sameSlide('Dawn 9 after the tempting plan: the Face is primed and reaches the lodge', s, face, { preview: true });
    assert.equal(face.lodge, true);
    assert.deepEqual(face.forestLost.map(cellName), ['C6']);
    assert.equal(bestDay(s), null, 'no plan survives that board');
  }

  // the careful plan
  const s = cloneState(start);
  const buried = [];
  // Charge 1: C2, three cells, enters the last forest with 2 and stops; the trees hold
  const c1 = charge('Dawn 8: charge 1 on C2', s, 'C2', buried);
  assert.equal(c1.mass, 3);
  assert.equal(c1.flow[cell('C6')], 2);
  assert.deepEqual(c1.forestLost, []);
  assert.equal(s.forest[cell('C6')], 1);
  // C1 was left alone: firing it would wake the Bowl and send the west side into the lodge
  assert.equal(previewSlide(start, [cell('C1')]).lodge, true);
  // Charge 2: B3, two cells stop on the old debris in row 5 and thicken it
  const c2 = charge('Dawn 8: charge 2 on B3', s, 'B3', buried);
  assert.deepEqual([c2.mass, c2.stops.map(cellName)], [2, ['B5']]);
  assert.equal(s.debris[cell('B5')], 2);
  // Charge 3: E3 wakes the red at E2 and E1, six cells go and the Gully buries Blue
  const fork = cloneState(s);
  const c3 = charge('Dawn 8: charge 3 on E3', s, 'E3', buried);
  assert.equal(c3.mass, 6);
  assert.deepEqual(c3.buried, ['b']);
  // Noon: three cells bury Green, two stop on the pile above the tower; the day pays $4k
  const beforeNoon = cloneState(s);
  const day = openResort(s, 'sun', buried);
  const d = sameSlide("Dawn 8: noon and the day's result", beforeNoon, day.noonLog);
  assert.deepEqual(d.pills, pills(day.open));
  assert.equal(day.income, 4);
  assert.equal(day.noonLog.tower, false);
  assert.deepEqual(day.noonLog.buried, ['g']);
  assert.ok(day.noonLog.stops.includes(cell('B5')));
  // Dawn 9: three primed cells at the ridge; three small charges and all three runs open
  night(s, stormMap(tonight));
  sameBoard('Dawn 9 after the careful plan', s);
  sameForecast('Dawn 9 after the careful plan', RUN.storms[1]);
  assert.equal(bestDay(s).income, 9);

  // the argument: D3 as the third charge keeps Blue, $7k today and $5k tomorrow
  const alt = cloneState(fork);
  const altBuried = buried.filter((k) => k !== 'b');
  for (const k of fireCharge(alt, cell('D3')).buried) altBuried.push(k);
  assert.equal(openResort(alt, 'sun', altBuried).income, 7);
  night(alt, stormMap(tonight));
  assert.equal(bestDay(alt).income, 5);
});

test('Dawn 8: the solver tally in the document', () => {
  const outs = enumerateDawn(runStartState());
  assert.equal(outs.length, 604);
  assert.equal(outs.filter((o) => o.towerHit).length, 407);
  const full = outs.filter((o) => !o.towerHit && o.income === 9);
  assert.equal(full.length, 4);
  for (const o of full) {
    const t = cloneState(o.state);
    night(t, stormMap(RUN.storms[0]));
    assert.equal(bestDay(t), null, 'every full-income plan loses the lodge the next day');
  }
});

test('every board diagram in the document was checked', () => {
  assert.deepEqual([...diagrams.keys()].filter((label) => !used.has(label)), []);
  assert.equal(diagrams.size, 19);
  assert.equal(RULES.forestBreak, 3);
});
