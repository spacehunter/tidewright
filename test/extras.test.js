// Seasons described by their storms, weather and events: the generator, race
// day, the thaw and the exploder as a season plays them, and the whole-season search.

import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES, cellIndex as cell, stateFromRows, stateKey, stormMap } from '../src/rules.js';
import { bestSeason, bestRun, chooseExploder } from '../src/solver.js';
import { TEACHING } from '../src/content.js';
import { generateSeason, DEFAULTS } from '../src/generator.js';
import * as Season from '../src/season.js';
import { playSeason } from './helpers/players.js';

const OFF = { cold: false, thaw: false, dump: false, exploder: false, race: false };
const quiet = (extra = {}) => ({
  id: 5, boards: [['00000', '00000', '00011', '00011']], retry: 0,
  storms: new Array(13).fill(''), weather: ['', ...new Array(12).fill('sun')], race: 0, exploder: 0, best: 0, ...extra,
});
const playOn = (S, dawn) => { while (S.dawn < dawn) { Season.pressNoon(S); Season.next(S); } };

test('a seed always gives the same season, and every season has the same shape', () => {
  const parts = new Set(['WW', 'EW', 'RG', 'LO', 'CF', 'A']);
  for (let seed = 1; seed <= 200; seed++) {
    const spec = generateSeason(seed, 0, { ...DEFAULTS, cold: true, exploder: true });
    assert.deepEqual(generateSeason(seed, 0, { ...DEFAULTS, cold: true, exploder: true }), spec);
    assert.equal(spec.id, seed);
    assert.equal(spec.boards.length, 1, 'the mountain is kept from Dawn 1');
    assert.equal(spec.retry, 0);
    assert.equal(spec.storms.length, 13);
    assert.equal(spec.weather.length, 13);
    for (let d = 1; d <= 11; d++) for (const part of spec.storms[d].split('+')) assert.ok(parts.has(part), `seed ${seed} night ${d}: ${spec.storms[d]}`);
    assert.equal(spec.storms[12], '', 'no storm after the last dawn');
    assert.equal(spec.weather[12], 'thaw', 'the thaw comes on the last morning');
    assert.equal(spec.weather.filter((w) => w === 'cold').length, 1);
    const dump = spec.storms.indexOf('A') + 1;
    const events = [spec.weather.indexOf('cold'), spec.exploder, spec.race, dump, 12];
    assert.equal(new Set(events).size, 5, `seed ${seed}: each idea has a dawn of its own (${events})`);
    assert.ok(spec.race >= 8 && spec.race <= 11 && dump >= 9 && dump <= 11);
    const snow = spec.boards[0].join('');
    assert.ok(snow.includes('2') && /^[012]{20}$/.test(snow));
  }
  assert.notDeepEqual(generateSeason(1).storms, generateSeason(2).storms);
  assert.notDeepEqual(generateSeason(1, 1).storms, generateSeason(1, 0).storms, 'another attempt draws another winter');
  const bare = generateSeason(9, 0, OFF);
  assert.deepEqual([bare.race, bare.exploder, bare.storms.includes('A'), bare.weather.includes('cold'), bare.weather.includes('thaw')], [0, 0, false, false, false]);
});

test('race day pays Black double, and is on the notice board two dawns ahead', () => {
  const spec = quiet({ race: 4 });
  assert.equal(Season.possibleOf(spec), 112);
  const S = Season.newSeason(spec);
  assert.deepEqual([1, 2, 3, 4, 5].map((d) => Season.raceIn(S, d)), [-1, 2, 1, 0, -1]);
  playOn(S, 3);
  assert.equal(Season.context(S).nextRace, true);
  assert.equal(Season.dayPossible(S), 9);
  Season.pressNoon(S); Season.next(S);
  assert.equal(Season.raceAt(S), true);
  assert.equal(Season.dayPossible(S), 13);
  assert.equal(Season.tomorrow(S).income, 13);
  Season.fire(S, cell('E3')); // two cells onto the Black run
  assert.equal(Season.pressNoon(S).day.income, 5);
  const back = Season.deserialize(Season.serialize(S), () => spec);
  assert.equal(back.day.income, 5);
});

test('a thaw on its dawn brings down what is loaded; Tomorrow says so the day before', () => {
  const weather = ['', ...new Array(12).fill('sun')];
  weather[2] = 'thaw';
  const S = Season.newSeason(quiet({ weather }));
  assert.equal(Season.context(S).nextWeather, 'thaw');
  Season.pressNoon(S);
  assert.equal(S.day.income, 9, 'a sun day: loaded snow stays where it is');
  Season.next(S);
  assert.equal(Season.weatherAt(S), 'thaw');
  const noon = Season.pressNoon(S);
  assert.equal(noon.noonLog.mass, 4);
  assert.deepEqual(noon.starts.length, 4);
  assert.equal(S.day.income, 2, 'two cells down the Gully and two down the Horn: Blue and Black shut');
  assert.equal(S.state.snow.some(Boolean), false);
});

test('the exploder in a season: bolted first on the dawn it arrives, then a free shot each dawn', () => {
  const S = Season.newSeason(quiet({ exploder: 2 }));
  assert.equal(Season.mustPlaceExploder(S), false);
  Season.pressNoon(S); Season.next(S);
  assert.equal(Season.mustPlaceExploder(S), true);
  assert.equal(Season.fire(S, cell('D4')), null, 'nothing else before it is bolted');
  assert.equal(Season.pressNoon(S), null);
  assert.ok(Season.placeExploder(S, cell('D4')));
  assert.equal(Season.placeExploder(S, cell('E4')), false);
  assert.ok(Season.fire(S, cell('D4')));
  assert.equal(S.state.charges, RULES.chargesPerDawn, 'its cell cost no charge');
  for (const c of ['D3', 'E4', 'E3']) assert.ok(Season.fire(S, cell(c)));
  assert.equal(S.shots.length, 4);
  const back = Season.deserialize(Season.serialize(S), () => S.spec);
  assert.equal(stateKey(back.state), stateKey(S.state));
  assert.equal(back.state.exploder, cell('D4'));
});

test('the exploder that fires by itself goes at first light, and Tomorrow shows what it will do', () => {
  const storms = new Array(13).fill('');
  storms[2] = 'LO';
  const S = Season.newSeason(quiet({ exploder: 2, exploderAuto: true, storms }));
  Season.pressNoon(S); Season.next(S);
  const placed = Season.placeExploder(S, cell('D3'));
  assert.equal(placed.log.mass, 2, 'it fires as it is bolted');
  assert.deepEqual(S.buried, ['b']);
  const tm = Season.tomorrow(S);
  assert.equal(tm.firstLight.mass, 4, 'tonight\'s low storm reloads the Gully and turns the Horn red: the exploder wakes all of it');
  Season.pressNoon(S);
  assert.equal(S.day.income, 6);
  const night = Season.next(S);
  assert.equal(night.firstLight.mass, 4);
  assert.deepEqual(S.state.snow, tm.state.snow);
  assert.deepEqual(S.buried, ['b', 'k'], 'Blue and Black are shut before the first charge');
});

test('every kind of player bolts the exploder on a start cell', () => {
  const s = stateFromRows(TEACHING[2].rows);
  for (const name of ['planner2', 'planner', 'greedy', 'topdown', 'undercut', 'idle', 'random']) {
    const i = chooseExploder(name, s, { weather: 'sun', nextStorm: stormMap('WW'), nextWeather: 'sun' });
    assert.ok(i >= 0 && i < 20, name);
  }
});

test('the whole-season search finds what walking every line of play finds', () => {
  const storms = ['', 'WW', 'RG', 'LO', ''];
  for (const rows of [TEACHING[2].rows, ['02101', '01110', '00100', '00101']]) {
    const spec = { id: 1, boards: [rows], retry: 0, storms, weather: ['', 'sun', 'sun', 'sun', 'sun'], race: 0, exploder: 0 };
    const all = bestRun(stateFromRows(rows), ['WW', 'RG', 'LO', '0']);
    const found = bestSeason(spec);
    assert.equal(found.best, all.bank);
    assert.equal(found.line.length, 4);
    assert.deepEqual(bestSeason(spec, { maxNodes: 2 }).gaveUp, true);
  }
  // with a race day and a thaw the bound still holds: compare with a search that has no bound
  const weather = ['', 'sun', 'sun', 'sun', 'thaw'];
  const spec = { id: 1, boards: [TEACHING[2].rows], retry: 0, storms, weather, race: 3, exploder: 0 };
  const found = bestSeason(spec);
  const S = Season.newSeason({ ...spec, storms: [...storms, ...new Array(8).fill('')], weather: [...weather, ...new Array(8).fill('sun')] });
  for (const day of found.line) { for (const i of day.shots) Season.fire(S, i); Season.pressNoon(S); Season.next(S); }
  assert.equal(S.bank, found.best, 'the line it returns banks what it says');
  assert.equal(S.log.slice(0, 4).some((d) => d.lodgeLost), false);
});

test('bots play generated seasons to the end, and a lost lodge ends one', () => {
  const spec = generateSeason(3);
  const planner = playSeason('planner2', spec);
  assert.equal(planner.log.length, 12);
  assert.equal(Season.summary(planner).lodgeStands, true);
  const idle = Season.summary(playSeason('idle', spec));
  assert.ok(idle.bank < planner.bank);
  const back = Season.deserialize(Season.serialize(planner), (id) => (id === 3 ? spec : null));
  assert.equal(back.bank, planner.bank);
  assert.equal(Season.deserialize(Season.serialize(planner)), null, 'a seed the page cannot rebuild is refused');
});
