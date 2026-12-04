// The rules one sentence at a time (section 2 of the deep dive), then a
// comparison with 250 random dawns played through the checked model.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  N, COLS, STEEP, MOUNTAIN, RULES, FULL_DAY, cellIndex as cell, cellName, cloneState, newState, stateFromRows,
  canFire, slide, fireCharge, previewSlide, noonStarts, openResort, night, stormMap, playDawn,
  stateKey, runIncome, fullDay, placeExploder, exploderReady, canShoot, firstLight,
} from '../src/rules.js';

const names = (list) => list.map(cellName);

test('the mountain: 20 start cells, a 3-row apron, two lanes that drain sideways', () => {
  assert.equal(N, 35);
  assert.equal(MOUNTAIN.fall[cell('A1')], cell('B2'));
  assert.equal(MOUNTAIN.fall[cell('E2')], cell('D3'));
  assert.equal(MOUNTAIN.fall[cell('C4')], cell('C5'));
  assert.equal(MOUNTAIN.fall[cell('C7')], -1);
  assert.deepEqual(names(MOUNTAIN.runs.g), ['A6', 'A7']);
  assert.deepEqual(names(MOUNTAIN.runs.b), ['D6', 'D7']);
  assert.deepEqual(names(MOUNTAIN.runs.k), ['E6', 'E7']);
  assert.equal(MOUNTAIN.feat[cell('B7')], 'W');
  assert.equal(MOUNTAIN.feat[cell('C7')], 'L');
  assert.equal(MOUNTAIN.feat[cell('C5')], 'T');
  assert.equal(MOUNTAIN.feat[cell('C6')], 'T');
  assert.equal(FULL_DAY, 9);
});

test('a charge sets off one loaded or primed cell; settled snow cannot be fired', () => {
  const s = stateFromRows(['00000', '00000', '01000', '00000']);
  assert.equal(canFire(s, cell('B3')), true);
  assert.equal(canFire(s, cell('B2')), false);
  assert.equal(canFire(s, cell('B5')), false);
  assert.equal(fireCharge(s, cell('B2')), null);
  assert.equal(s.charges, 3);
  assert.ok(fireCharge(s, cell('B3')));
  assert.equal(s.charges, 2);
  assert.equal(s.snow[cell('B3')], 0);
});

test('no more than three charges a dawn', () => {
  const s = stateFromRows(['11111', '00000', '00000', '00000']);
  for (const c of ['A1', 'B1', 'C1']) assert.ok(fireCharge(s, cell(c)));
  assert.equal(fireCharge(s, cell('D1')), null);
});

test('a slide picks up every loaded or primed cell in its path and crosses settled snow', () => {
  const s = stateFromRows(['00010', '00000', '00020', '00010']);
  const log = slide(s, [cell('D1')]);
  assert.deepEqual(names(log.released), ['D1', 'D3', 'D4']);
  assert.equal(log.mass, 3);
  assert.deepEqual([log.flow[cell('D1')], log.flow[cell('D2')], log.flow[cell('D3')], log.flow[cell('D4')]], [1, 1, 2, 3]);
});

test('red spreads along the band, in every direction, but not into amber', () => {
  const s = stateFromRows(['02210', '00200', '00000', '00000']);
  const log = slide(s, [cell('C2')]);
  assert.deepEqual(names(log.released), ['B1', 'C1', 'C2']);
  assert.equal(s.snow[cell('D1')], 1, 'the loaded neighbour stays');
});

test('a slide that picks up a cell wakes the red beside it', () => {
  const s = stateFromRows(['00000', '00100', '00120', '00000']);
  const log = slide(s, [cell('C2')]);
  assert.deepEqual(names(log.released), ['C2', 'C3', 'D3']);
});

test('on clean ground a slide of size 3 reaches the third apron row', () => {
  const s = stateFromRows(['00000', '00001', '00010', '00010']); // E2 drains into the Gully
  const log = slide(s, [cell('E2')]);
  assert.deepEqual(names(log.stops), ['D7']);
  assert.deepEqual([log.flow[cell('D5')], log.flow[cell('D6')], log.flow[cell('D7')]], [3, 2, 1]);
  assert.deepEqual(log.buried, ['b']);
});

test('forest costs 1 more; debris costs 1 more per layer; two layers at most', () => {
  const s = stateFromRows(['00000', '00000', '00100', '00100']);
  const log = slide(s, [cell('C3')]); // size 2 into standing forest: cost 2
  assert.deepEqual(names(log.stops), ['C5']);
  assert.equal(s.debris[cell('C5')], 1);
  assert.equal(s.forest[cell('C5')], 1, 'size 2 does not flatten the trees');

  const d = stateFromRows(['00000', '01000', '01000', '01000'], { debris: { B5: 2 } });
  const log2 = slide(d, [cell('B2')]); // size 3 meets two layers: cost 3
  assert.deepEqual(names(log2.stops), ['B5']);
  assert.equal(d.debris[cell('B5')], 2, 'never more than two layers');
  assert.deepEqual(log2.deposits, []);
});

test('forest entered at size 3 or more is flattened for good, and still brakes that slide', () => {
  const s = stateFromRows(['00100', '00100', '00100', '00000']);
  const log = slide(s, [cell('C1')]);
  assert.deepEqual(names(log.forestLost), ['C5']);
  assert.equal(s.forest[cell('C5')], 0);
  assert.equal(log.flow[cell('C6')], 1, '3 - (1 + 1 for the trees it broke)');
  assert.equal(s.forest[cell('C6')], 1);
  assert.equal(log.lodge, false);
  night(s, stormMap(''));
  assert.equal(s.forest[cell('C5')], 0, 'trees do not grow back');
});

test('the lift tower: no income today or tomorrow', () => {
  const s = stateFromRows(['00000', '01000', '01000', '01000']);
  const r = playDawn(s, [cell('B2')]);
  assert.equal(r.logs[0].tower, true);
  assert.equal(r.income, 0);
  const t = cloneState(r.state);
  night(t, stormMap(''));
  assert.equal(t.towerDown, 1);
  assert.equal(openResort(t).income, 0, 'tomorrow is lost too');
  night(t, stormMap(''));
  assert.equal(t.towerDown, 0);
  assert.equal(openResort(t).income, 9);
});

test('the lodge: a slide that reaches it ends the season and pays nothing', () => {
  const s = stateFromRows(['00200', '00100', '00100', '00100'], { forestLost: ['C5'] });
  const r = playDawn(s, []);
  assert.equal(r.noonLog.lodge, true);
  assert.equal(r.lodgeLost, true);
  assert.equal(r.income, 0);
  assert.deepEqual(names(r.noonLog.forestLost), ['C6']);
});

test('noon: every primed cell lets go at once; loaded snow stays', () => {
  const s = stateFromRows(['20002', '00000', '00000', '10000']);
  assert.deepEqual(names(noonStarts(s)), ['A1', 'E1']);
  const day = openResort(s);
  assert.deepEqual(names(day.noonLog.released), ['A1', 'E1']);
  assert.equal(s.snow[cell('A4')], 1);
  assert.equal(day.income, 9);
});

test('a run a slide enters is closed today, whether a charge or noon sent it', () => {
  const s = stateFromRows(['00000', '20000', '10010', '00010']);
  const r = playDawn(s, [cell('D3')]); // size 2 reaches Blue; noon sends 2 down the Nursery onto Green
  assert.deepEqual(r.logs[0].buried, ['b']);
  assert.deepEqual(r.noonLog.buried, ['g']);
  assert.deepEqual(r.open, ['k']);
  assert.equal(r.income, 4);
});

test('night: pistes groomed clean, one layer sinks elsewhere, the storm lifts cells one step', () => {
  const s = stateFromRows(['00000', '00000', '00012', '00000'], { debris: { A6: 2, B5: 2, D5: 1, D6: 1 } });
  s.charges = 0;
  night(s, stormMap('WW'));
  assert.equal(s.debris[cell('A6')], 0);
  assert.equal(s.debris[cell('D6')], 0);
  assert.equal(s.debris[cell('B5')], 1);
  assert.equal(s.debris[cell('D5')], 0);
  assert.equal(s.snow[cell('D3')], 2, 'loaded becomes primed');
  assert.equal(s.snow[cell('E3')], 2, 'primed stays primed');
  assert.equal(s.snow[cell('D1')], 1, 'settled becomes loaded');
  assert.equal(s.snow[cell('C3')], 0);
  assert.equal(s.charges, RULES.chargesPerDawn, 'three fresh charges; none carry over');
});

test('storms hit the cells the forecast names', () => {
  const hit = (kind) => stormMap(kind).map((n, i) => (n ? cellName(i) + (n > 1 ? 'x' + n : '') : '')).filter(Boolean).join(' ');
  assert.equal(hit(''), '');
  assert.equal(hit('WW'), 'D1 E1 D2 E2 D3 E3 D4 E4');
  assert.equal(hit('LO'), 'A3 B3 C3 D3 E3 A4 B4 C4 D4 E4');
  assert.equal(hit('WW+CF'), 'C1 D1 E1 B2 C2 D2x2 E2 C3 D3 E3 C4 D4 E4');
  assert.equal(hit('EW+LO'), 'A1 B1 A2 B2 A3x2 B3x2 C3 D3 E3 A4x2 B4x2 C4 D4 E4');
  assert.throws(() => stormMap('XX'));
  assert.equal(stormMap('A').slice(STEEP * COLS).some(Boolean), false, 'snow never lands on the apron');
});

test('order matters: the same charges in another order give another board', () => {
  const s = stateFromRows(['00000', '00000', '00010', '00010']);
  const bottomFirst = playDawn(s, [cell('D4'), cell('D3')]);
  const topFirst = playDawn(s, [cell('D3'), cell('D4')]);
  assert.equal(bottomFirst.income, 9);
  assert.equal(topFirst.income, 6);
});

test('previews change nothing', () => {
  const s = stateFromRows(['02200', '01001', '01010', '01010']);
  const before = JSON.stringify(s);
  previewSlide(s, [cell('B1')]);
  assert.equal(JSON.stringify(s), before);
});

// ---- the checked model ------------------------------------------------------

const fixtures = JSON.parse(readFileSync(new URL('./fixtures/model-dawns.json', import.meta.url), 'utf8'));

function decode(text) {
  const [snow, debris, forest, towerDown, lodgeHit] = text.split('|');
  const s = newState();
  [...snow].forEach((ch, i) => { s.snow[i] = Number(ch); });
  [...debris].forEach((ch, i) => { s.debris[STEEP * COLS + i] = Number(ch); });
  [...forest].forEach((ch, i) => { s.forest[STEEP * COLS + i] = Number(ch); });
  s.towerDown = Number(towerDown);
  s.lodgeHit = lodgeHit === '1';
  return s;
}
const encode = (s) => [
  s.snow.slice(0, STEEP * COLS).join(''), s.debris.slice(STEEP * COLS).join(''), s.forest.slice(STEEP * COLS).join(''),
  s.towerDown, s.lodgeHit ? 1 : 0,
].join('|');
const encodeLog = (l) => l && {
  rel: l.released, flow: l.flow.join(','), stops: l.stops, buried: l.buried.join(''),
  tower: l.tower ? 1 : 0, lodge: l.lodge ? 1 : 0, lost: l.forestLost, dep: l.deposits, mass: l.mass, off: l.offBottom,
};

test(`${fixtures.cases.length} random dawns give the same slides, boards and income as the checked model`, () => {
  let slides = 0;
  fixtures.cases.forEach((c, n) => {
    const s = decode(c.start);
    assert.equal(encode(s), c.start);
    const buried = [];
    c.shots.forEach((shot, k) => {
      const log = fireCharge(s, shot);
      assert.deepEqual(encodeLog(log), c.logs[k], `case ${n}, charge ${k + 1}`);
      assert.equal(encode(s), c.after[k], `case ${n}, board after charge ${k + 1}`);
      for (const key of log.buried) if (!buried.includes(key)) buried.push(key);
      slides += 1;
    });
    if (c.afterNoon === undefined) {
      assert.equal(s.lodgeHit, true, `case ${n}: a charge hit the lodge`);
      return;
    }
    const day = openResort(s, 'sun', buried);
    assert.deepEqual(encodeLog(day.noonLog), c.noon, `case ${n}, noon`);
    assert.equal(day.income, c.income, `case ${n}, income`);
    assert.equal(day.open.join(''), c.open, `case ${n}, open runs`);
    assert.equal(encode(s), c.afterNoon, `case ${n}, board after noon`);
    if (day.noonLog) slides += 1;
    if (c.afterNight !== undefined) {
      night(s, stormMap(c.storm));
      assert.equal(encode(s), c.afterNight, `case ${n}, board after the night (${c.storm})`);
    }
    assert.equal(s.lodgeHit ? 1 : 0, c.dead, `case ${n}, lodge`);
  });
  assert.ok(slides > 400, `compared ${slides} slides`);
});

// ---- the season extras: weather, race day, the exploder -----------------------------------

test('a cold snap holds everything at noon; a thaw brings loaded snow down as well', () => {
  const s = stateFromRows(['02000', '01000', '00010', '00010']);
  assert.deepEqual(names(noonStarts(s, 'sun')), ['B1']);
  assert.deepEqual(names(noonStarts(s, 'cold')), []);
  assert.deepEqual(names(noonStarts(s, 'thaw')), ['B1', 'B2', 'D3', 'D4']);
  const cold = playDawn(s, [], 'cold');
  assert.equal(cold.noonLog, null);
  assert.equal(cold.income, 9);
  assert.deepEqual(cold.state.snow, s.snow, 'the red waits');
  const thaw = playDawn(s, [], 'thaw');
  assert.equal(thaw.noonLog.mass, 4);
  assert.equal(thaw.state.snow.some(Boolean), false, 'everything left comes down');
  assert.deepEqual(thaw.closed, ['b'], 'two cells down the Gully reach the Blue run');
  // in a thaw one undercut is not enough: the pile has to be two layers deep
  assert.equal(playDawn(s, [cell('D4')], 'thaw').income, 9, 'one cell left in the Gully dies on the pile');
  const full = stateFromRows(['00010', '00010', '00010', '00010']);
  assert.equal(playDawn(full, [cell('D4')], 'thaw').income, 6, 'three cells arrive on one layer and reach the run');
  assert.equal(playDawn(full, [cell('D4'), cell('D3')], 'thaw').income, 9, 'two charges, bottom first: two cells die on two layers');
});

test('race day: the Black run pays double', () => {
  assert.equal(RULES.raceFactor, 2);
  assert.equal(runIncome('k', true), 8);
  assert.equal(runIncome('k', false), 4);
  assert.equal(runIncome('b', true), 3);
  assert.equal(fullDay(false), 9);
  assert.equal(fullDay(true), 13);
  const s = stateFromRows(['00000', '00000', '00011', '00011']);
  assert.equal(playDawn(s, [cell('E3')], 'sun', true).income, 5, 'Black buried on race day: $8k gone');
  assert.equal(playDawn(s, [cell('D3')], 'sun', true).income, 10, 'Blue buried instead');
  assert.equal(playDawn(s, [cell('E3')], 'sun', false).income, 5);
  assert.equal(openResort(stateFromRows(['00000', '00000', '00000', '00000']), 'sun', [], true).income, 13);
});

test('the exploder as a free shot: its cell fires once a dawn without a charge', () => {
  const s = stateFromRows(['00000', '01000', '01000', '01001']);
  assert.equal(placeExploder(s, cell('B5')), false, 'only above a start cell');
  assert.equal(placeExploder(s, cell('B4')), true);
  assert.equal(placeExploder(s, cell('B3')), false, 'it is bolted once');
  assert.equal(exploderReady(s), true);
  assert.ok(fireCharge(s, cell('B4')));
  assert.equal(s.charges, 3, 'no charge spent');
  assert.equal(exploderReady(s), false);
  for (const c of ['B3', 'B2', 'E4']) assert.ok(fireCharge(s, cell(c)));
  assert.equal(s.charges, 0);
  night(s, stormMap('LO'));
  assert.equal(exploderReady(s), true, 'ready again each dawn');
  s.charges = 0;
  assert.equal(canShoot(s, cell('B4')), true, 'with no charges left the exploder still fires');
  assert.equal(canShoot(s, cell('B3')), false);
  assert.ok(fireCharge(s, cell('B4')));
  assert.equal(fireCharge(s, cell('B3')), null);
  assert.equal(firstLight(s), null, 'this form never fires by itself');
});

test('the exploder that fires by itself: at first light, before any charge', () => {
  const s = stateFromRows(['00000', '00000', '00010', '00010']);
  placeExploder(s, cell('D3'), true);
  const log = firstLight(s);
  assert.equal(log.mass, 2);
  assert.deepEqual(log.buried, ['b'], 'two cells onto the Blue run');
  assert.deepEqual(s.dawnBuried, ['b']);
  assert.equal(s.charges, 3);
  assert.equal(openResort(s).income, 6, 'what it buried at first light is closed today');
  assert.equal(firstLight(s), null, 'once a dawn');
  night(s, stormMap(''));
  assert.deepEqual(s.dawnBuried, []);
  assert.equal(firstLight(s), null, 'nothing on its cell: nothing goes');
  assert.equal(canShoot(s, cell('D3')), false);
  night(s, stormMap('LO'));
  const t = cloneState(s);
  assert.notEqual(stateKey(t), stateKey(stateFromRows(['00000', '00000', '11111', '11111'])), 'the exploder is part of the board');
  assert.equal(firstLight(t).mass, 2);
});
