// The season: twelve dawns on the checked model's season 18. What each kind of
// player makes of it, that planning beats greed by a wide margin, that every
// slide along the way can be drawn as the rules decided it, and that a season
// saves and loads without changing.

import test from 'node:test';
import assert from 'node:assert/strict';
import { FULL_DAY, RULES, cellIndex as cell, cellName, cloneState, stateKey } from '../src/rules.js';
import { FIRST_SEASON, TEACHING, RUN, teachingState, runStartState, stormShort, stormWords } from '../src/content.js';
import { modelStorms, phase1Season } from './helpers/phase1.js';
import * as Season from '../src/season.js';
import { playSeason, shotsFor } from './helpers/players.js';
import { checkPlan } from './helpers/plan-check.js';

const incomes = (S) => S.log.map((d) => d.income);

test('the storms are the ones the checked model drew for season 18', () => {
  const S = Season.newSeason();
  assert.deepEqual(FIRST_SEASON.storms, ['', '', '', ...modelStorms(18), '']);
  assert.deepEqual(phase1Season(18).storms, FIRST_SEASON.storms);
  assert.equal(Season.DAWNS, 12);
  assert.equal(Season.possibleOf(FIRST_SEASON), 108);
  assert.equal(Season.stormAfter(S, 1), '');
  assert.equal(Season.stormAfter(S, 3), 'WW');
  assert.equal(Season.stormAfter(S, 8), 'WW+CF');
  assert.equal(Season.stormAfter(S, 12), '');
  assert.deepEqual([1, 2, 3, 4].map((d) => Season.isTeaching(S, d)), [true, true, true, false]);
  assert.deepEqual([1, 2, 3, 11, 12].map((d) => Season.carriesOver(S, d)), [false, false, true, true, false]);
  for (const kind of FIRST_SEASON.storms.filter(Boolean)) { assert.ok(stormShort(kind).length > 3); assert.ok(stormWords(kind).length > 8); }
});

test('the planner banks $101k of $108k and keeps the lodge; the greedy player banks $65k', () => {
  const planner = playSeason('planner2');
  const greedy = playSeason('greedy');
  assert.deepEqual(incomes(planner), [9, 9, 9, 9, 9, 9, 9, 4, 9, 9, 7, 9]);
  assert.equal(planner.bank, 101);
  assert.equal(Season.summary(planner).lodgeStands, true);
  assert.deepEqual(incomes(greedy), [9, 9, 9, 9, 9, 0, 0, 9, 2, 9, 0, 0]);
  assert.equal(greedy.bank, 65);
  // over the nine dawns after the fixed ones, where the two can differ: $74k against $38k
  const free = (S) => S.log.filter((d) => d.dawn > 3).reduce((sum, d) => sum + d.income, 0);
  assert.equal(free(planner), 74);
  assert.equal(free(greedy), 38);
  assert.ok(free(planner) >= 1.9 * free(greedy), 'planning beats greed by a wide margin');
});

test('the model\'s own figures: $83k and $47k over the ten dawns from Dawn 3', () => {
  const from3 = (S) => S.log.filter((d) => d.dawn >= 3).reduce((sum, d) => sum + d.income, 0);
  assert.equal(from3(playSeason('planner2')), 83);
  assert.equal(from3(playSeason('greedy')), 47);
});

test('careless players lose the lodge: solving only today at Dawn 9, firing nothing at Dawn 8', () => {
  const today = Season.summary(playSeason('planner'));
  assert.deepEqual([today.lodgeStands, today.lostAt, today.bank], [false, 9, 65]);
  const idle = Season.summary(playSeason('idle'));
  assert.deepEqual([idle.lodgeStands, idle.lostAt, idle.bank], [false, 8, 24]);
  const top = Season.summary(playSeason('topdown'));
  assert.deepEqual([top.lodgeStands, top.lostAt], [false, 9]);
  assert.equal(Season.summary(playSeason('undercut')).bank, 42);
  assert.equal(idle.played, 8);
  assert.equal(idle.days[7].lodgeLost, true);
});

test('careful play reaches the document\'s Dawn 8 board', () => {
  const S = Season.newSeason();
  while (S.dawn < 8) {
    for (const i of shotsFor('planner2', S)) Season.fire(S, i);
    Season.pressNoon(S);
    Season.next(S);
  }
  const doc = runStartState();
  assert.deepEqual(S.state.snow, doc.snow);
  assert.deepEqual(S.state.debris, doc.debris);
  assert.deepEqual(S.state.forest, doc.forest);
  assert.equal(Season.stormAfter(S, 8), RUN.storms[0]);
  assert.equal(Season.stormAfter(S, 9), RUN.storms[1]);
});

test('every slide of every player\'s season can be drawn as the rules decided it', () => {
  let slides = 0;
  let biggest = 0;
  for (const name of ['planner2', 'greedy', 'planner', 'undercut', 'topdown', 'idle']) {
    playSeason(name, undefined, ({ S, kind, starts, before, log }) => {
      checkPlan(before, log, starts, `${name} Dawn ${S.dawn} ${kind} [${starts.map(cellName)}]`);
      slides += 1;
      if (kind === 'noon') biggest = Math.max(biggest, log.mass);
    });
  }
  assert.ok(slides > 150, `${slides} slides`);
  assert.equal(biggest, 14, 'the biggest noon slide of these seasons: 14 cells, on the idle player\'s Dawn 6');
});

test('the fixed dawns start from their boards whatever was left; from Dawn 3 the mountain carries over', () => {
  const S = Season.newSeason();
  assert.deepEqual(S.state.snow, teachingState(TEACHING[0]).snow);
  Season.fire(S, cell('D3')); // the wrong one: two cells onto the Blue run
  assert.deepEqual(S.buried, ['b']);
  Season.pressNoon(S);
  assert.equal(S.day.income, 6);
  const step = Season.next(S);
  assert.equal(step.over, false);
  assert.equal(step.storm, '');
  assert.equal(S.dawn, 2);
  assert.deepEqual(S.state.snow, teachingState(TEACHING[1]).snow);
  assert.equal(S.state.debris.some(Boolean), false);
  assert.equal(S.bank, 6);
  Season.pressNoon(S); // noon alone: into the lift
  assert.equal(S.state.towerDown, RULES.towerDownDays);
  Season.next(S);
  assert.equal(S.dawn, 3);
  assert.equal(S.state.towerDown, 0, 'Dawn 3 is a board of its own');
  for (const c of ['B4', 'D4', 'E2']) Season.fire(S, cell(c));
  Season.pressNoon(S);
  const left = cloneState(S.state);
  const night = Season.next(S);
  assert.equal(night.storm, 'WW');
  assert.equal(S.dawn, 4);
  assert.equal(S.state.charges, RULES.chargesPerDawn);
  // the west wind loaded every cell of D and E on the mountain as it was left
  for (const name of ['D1', 'D2', 'D3', 'D4', 'E1', 'E2', 'E3', 'E4']) assert.equal(S.state.snow[cell(name)], left.snow[cell(name)] + 1, name);
  assert.deepEqual([left.debris[cell('B5')], S.state.debris[cell('B5')]], [2, 1], 'a layer of debris has sunk away');
});

test('teaching dawns can be played again; after them a fired charge and a pressed Noon stand', () => {
  const S = Season.newSeason();
  Season.fire(S, cell('D3'));
  assert.equal(Season.canRetry(S), true);
  assert.equal(Season.retry(S), true);
  assert.deepEqual(S.state.snow, teachingState(TEACHING[0]).snow);
  assert.deepEqual([S.shots.length, S.buried.length, S.state.charges, S.phase], [0, 0, 3, 'dawn']);
  Season.pressNoon(S);
  assert.equal(Season.retry(S), true, 'also after Noon');
  assert.equal(S.phase, 'dawn');
  assert.equal(S.bank, 0, 'a day played again was never banked');
  for (const i of shotsFor('planner2', S)) Season.fire(S, i);
  Season.pressNoon(S); Season.next(S);
  for (const i of shotsFor('planner2', S)) Season.fire(S, i);
  Season.pressNoon(S); Season.next(S);
  assert.equal(Season.canRetry(S), true, 'Dawn 3 is the last that can be played again');
  Season.pressNoon(S); Season.next(S);
  assert.equal(S.dawn, 4);
  assert.equal(Season.canRetry(S), false);
  assert.equal(Season.retry(S), false);
  const before = stateKey(S.state);
  assert.equal(Season.fire(S, cell('A1')), null, 'settled snow: no charge is spent');
  assert.equal(stateKey(S.state), before);
  assert.ok(Season.fire(S, cell('D4')));
  assert.equal(S.state.charges, 2);
  assert.equal(Season.next(S), null, 'no next dawn before Noon');
  Season.pressNoon(S);
  assert.equal(Season.pressNoon(S), null, 'Noon is pressed once');
  assert.equal(Season.fire(S, cell('E4')), null, 'no charge after Noon');
});

test('Tomorrow shows the dawn that Noon would lead to, without changing today', () => {
  const S = Season.newSeason();
  while (S.dawn < 8) { for (const i of shotsFor('planner2', S)) Season.fire(S, i); Season.pressNoon(S); Season.next(S); }
  const key = stateKey(S.state);
  // the tempting plan: full income today, no tomorrow after it
  for (const c of ['A4', 'B4', 'D4']) Season.fire(S, cell(c));
  const tm = Season.tomorrow(S);
  assert.equal(tm.lodge, false);
  assert.equal(tm.income, FULL_DAY);
  assert.ok(tm.lifted.length >= 10, 'the storm lifts the east side and the Face');
  const copy = Season.deserialize(Season.serialize(S));
  Season.pressNoon(copy);
  Season.next(copy);
  assert.deepEqual(copy.state.snow, tm.state.snow, 'what Tomorrow showed is the dawn that comes');
  assert.deepEqual(copy.state.debris, tm.state.debris);
  assert.equal(Season.tomorrow(copy).lodge, true, 'and on that dawn, noon as it stands reaches the lodge');
  assert.notEqual(stateKey(S.state), key);
  assert.equal(S.phase, 'dawn', 'looking ahead pressed nothing');
});

test('a charge that reaches the lodge ends the season at once', () => {
  const S = Season.newSeason();
  while (S.dawn < 8) { for (const i of shotsFor('planner2', S)) Season.fire(S, i); Season.pressNoon(S); Season.next(S); }
  const fired = Season.fire(S, cell('C1')); // wakes the red in the Bowl: the whole west side comes down
  assert.equal(fired.log.lodge, true);
  assert.equal(S.phase, 'result');
  assert.equal(S.day.income, 0);
  assert.deepEqual(Season.next(S), { over: true });
  const sum = Season.summary(S);
  assert.deepEqual([sum.lodgeStands, sum.lostAt, sum.played], [false, 8, 8]);
});

test('a season saves and loads at every step without changing', () => {
  for (const name of ['planner2', 'idle']) {
    let S = Season.newSeason();
    const reload = () => {
      const text = Season.serialize(S);
      const back = Season.deserialize(text);
      assert.ok(back, `${name}: loads at Dawn ${S.dawn} (${S.phase})`);
      assert.equal(Season.serialize(back), text);
      assert.equal(stateKey(back.state), stateKey(S.state));
      S = back;
    };
    reload();
    while (S.phase !== 'over') {
      for (const i of shotsFor(name, S)) { if (S.phase === 'dawn') Season.fire(S, i); reload(); }
      if (S.phase === 'dawn') Season.pressNoon(S);
      reload();
      Season.next(S);
      reload();
    }
    assert.equal(S.bank, name === 'planner2' ? 101 : 24);
  }
});

test('what is not a saved season is refused', () => {
  const good = JSON.parse(Season.serialize(Season.newSeason()));
  const bad = (change) => { const p = structuredClone(good); change(p); return Season.deserialize(JSON.stringify(p)); };
  assert.equal(Season.deserialize(null), null);
  assert.equal(Season.deserialize(''), null);
  assert.equal(Season.deserialize('{'), null);
  assert.equal(Season.deserialize('[]'), null);
  assert.equal(bad((p) => { p.v = 99; }), null);
  assert.equal(bad((p) => { p.dawn = 13; }), null);
  assert.equal(bad((p) => { p.phase = 'night'; }), null);
  assert.equal(bad((p) => { p.state.snow = '3'.repeat(20); }), null);
  assert.equal(bad((p) => { p.state.snow = '0'.repeat(19); }), null);
  assert.equal(bad((p) => { p.state.forest = '1'.repeat(15); }), null);
  assert.equal(bad((p) => { p.state.charges = 4; }), null);
  assert.equal(bad((p) => { p.season = 7; }), null, 'a season this page does not know');
  assert.equal(bad((p) => { p.state.exploder = 20; }), null);
  assert.equal(bad((p) => { p.shots = [20]; }), null);
  assert.equal(bad((p) => { p.buried = ['x']; }), null);
  assert.equal(bad((p) => { p.bank = -1; }), null);
  assert.equal(bad((p) => { p.phase = 'result'; }), null, 'a result needs its day');
  assert.ok(bad((p) => { p.extra = 1; }));
});
