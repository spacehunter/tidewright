// Scoring: what a dawn could pay, the medal for a season, the dawn furthest from the
// solver's best, and the list of winters that can be played by seed.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cellIndex as cell } from '../src/rules.js';
import { bestSeason } from '../src/solver.js';
import { FIRST_SEASON } from '../src/content.js';
import { generateSeason } from '../src/generator.js';
import * as Season from '../src/season.js';
import { dayBest, twoDayBest, grade, furthestDawn, MEDALS } from '../src/score.js';
import { WINTERS, WINTER_COUNT, winter, seedFrom, seedOfTheDay } from '../src/winters.js';
import { playSeason, shotsFor } from './helpers/players.js';
import { phase1Season } from './helpers/phase1.js';

const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/winters.json', import.meta.url), 'utf8'));
const playLine = (spec, line) => {
  const S = Season.newSeason(spec);
  for (const shots of line) { for (const i of shots) assert.ok(Season.fire(S, i), `Dawn ${S.dawn}: the line's shot is legal`); Season.pressNoon(S); Season.next(S); }
  return S;
};

test('medals: gold from 90% of the best line, silver from 70%, bronze from 50%; none for a lost lodge', () => {
  assert.deepEqual(MEDALS, [['gold', 0.9], ['silver', 0.7], ['bronze', 0.5]]);
  const of = (bank, lodgeStands = true) => grade({ bank, best: 110, lodgeStands });
  assert.deepEqual([110, 99, 98, 77, 76, 55, 54, 0].map((b) => of(b).medal), ['gold', 'gold', 'silver', 'silver', 'bronze', 'bronze', 'none', 'none']);
  assert.equal(of(110).perfect, true);
  assert.equal(of(109).perfect, false);
  assert.equal(of(110, false).medal, 'none');
  assert.equal(of(110, false).perfect, false);
  assert.equal(of(55).share, 0.5);
});

test('the dawn\'s best is the most it can pay with the lodge still savable tomorrow', () => {
  // the deep dive's Dawn 8: $9k is there for the taking and loses the lodge the next day;
  // the most a careful line pays is $7k (and the planner banks $4k for a better tomorrow)
  const P1 = phase1Season(18);
  const S = Season.newSeason(P1);
  while (S.dawn < 8) { for (const i of shotsFor('planner2', S)) Season.fire(S, i); Season.pressNoon(S); Season.next(S); }
  const best = dayBest(S);
  assert.deepEqual([best.income, best.doomed], [7, false]);
  assert.deepEqual([twoDayBest(S).worth, twoDayBest(S).today], [13, 4], 'over two days the best is $4k today and $9k tomorrow');
  // the tempting plan, then the morning after: nothing keeps the lodge
  for (const c of ['A4', 'B4', 'D4']) Season.fire(S, cell(c));
  Season.pressNoon(S);
  assert.equal(S.day.income, 9);
  Season.next(S);
  assert.equal(dayBest(S), null);
  assert.equal(twoDayBest(S), null);
  // a fixed board that is not kept, and the last dawn: just the most the day pays
  assert.deepEqual([dayBest(Season.newSeason()).income, dayBest(Season.newSeason()).shots.length], [9, 0]);
});

test('the dawn furthest from the best: where the line played and the solver\'s two days part most', () => {
  // the planner leaves nothing on the table over two days
  assert.equal(furthestDawn(playSeason('planner2')), null);
  // looking at today only: Dawn 6 pays its $5k either way, but leaves a mountain worth nothing
  const today = furthestDawn(playSeason('planner'));
  assert.deepEqual([today.dawn, today.income, today.worth, today.best, today.bestToday], [6, 5, 5, 14, 5]);
  // firing nothing: Dawn 3, where the lift went
  const idle = furthestDawn(playSeason('idle'));
  assert.deepEqual([idle.dawn, idle.income, idle.best], [3, 0, 18]);
  // a dawn can be taken out of a finished season and played again, for nothing
  const S = playSeason('planner');
  const R = Season.replayDawn(S, 6);
  assert.equal(R.dawn, 6);
  assert.equal(R.practice, 6);
  assert.deepEqual(R.state.snow, Season.deserialize(Season.serialize(S)).log.length ? Season.replayDawn(S, 6).start.snow : []);
  assert.equal(Season.canRetry(R), true, 'a practice dawn can be played again and again');
  for (const i of shotsFor('planner2', R)) Season.fire(R, i);
  Season.pressNoon(R);
  assert.equal(Season.retry(R), true);
  Season.pressNoon(R);
  assert.deepEqual(Season.next(R), { over: true }, 'nothing follows it');
  assert.equal(S.bank, 68, 'and the season it came from is as it was');
  assert.equal(Season.replayDawn(S, 13), null);
});

test('the first season is solved from end to end: its best line banks $110k of $112k', () => {
  assert.equal(FIRST_SEASON.best, 110);
  assert.equal(FIXTURE.first.best, FIRST_SEASON.best);
  const S = playLine(FIRST_SEASON, FIXTURE.first.line);
  assert.equal(S.bank, 110);
  assert.equal(Season.summary(S).lodgeStands, true);
  assert.deepEqual(grade(Season.summary(S)), { medal: 'gold', share: 1, perfect: true });
});

test('every winter in the list was solved: its best line keeps the lodge and banks the best on record', () => {
  assert.ok(WINTER_COUNT >= 50, `${WINTER_COUNT} winters`);
  assert.equal(FIXTURE.winters.length >= WINTER_COUNT, true);
  let bluebird = 0;
  for (let seed = 1; seed <= WINTER_COUNT; seed++) {
    const spec = winter(seed);
    const rec = FIXTURE.winters.find((w) => w.seed === seed);
    assert.deepEqual([rec.attempt, rec.best], WINTERS[seed - 1], `seed ${seed}: the table is the solver's record`);
    assert.deepEqual({ ...spec, best: 0 }, generateSeason(seed, rec.attempt), `seed ${seed}: drawn from the seed`);
    assert.equal(spec.best, rec.best);
    const S = playLine(spec, rec.line);
    assert.equal(S.log.length, 12, `seed ${seed}: the line plays all twelve dawns`);
    assert.equal(Season.summary(S).lodgeStands, true, `seed ${seed}: the lodge stands`);
    assert.equal(S.bank, rec.best, `seed ${seed}: the line banks the best`);
    const possible = Season.possibleOf(spec);
    assert.equal(possible, 112);
    assert.ok(rec.best <= possible && rec.best >= 0.85 * possible, `seed ${seed}: best $${rec.best}k`);
    assert.ok(rec.planner <= rec.best, `seed ${seed}: the planning bot does not beat the solver`);
    if (rec.best === possible) bluebird += 1;
  }
  assert.ok(bluebird > 0 && bluebird < WINTER_COUNT, `a full bluebird season exists on some seeds (${bluebird} of ${WINTER_COUNT})`);
  assert.equal(winter(0), null);
  assert.equal(winter(WINTER_COUNT + 1), null);
  assert.equal(winter(1.5), null);
});

test('the search proves the best of a winter again (three the search finishes quickly, and one short of a full season)', () => {
  for (const seed of [66, 20, 36]) {
    const found = bestSeason(winter(seed), { maxNodes: FIXTURE.nodes });
    assert.equal(found.best, winter(seed).best, `seed ${seed}`);
    assert.equal(found.best, 112, `seed ${seed}: a full bluebird season exists`);
  }
  // seed 26: no line banks more than $107k, and the search says so
  const found = bestSeason(winter(26), { maxNodes: FIXTURE.nodes });
  assert.equal(found.best, 107);
  assert.equal(winter(26).best, 107);
});

test('a typed seed: a number as it is, wrapped into the list; a word is hashed; one seed a day', () => {
  assert.equal(seedFrom('7'), 7);
  assert.equal(seedFrom(' 12 '), 12);
  assert.equal(seedFrom(String(WINTER_COUNT)), WINTER_COUNT);
  assert.equal(seedFrom(String(WINTER_COUNT + 1)), 1);
  assert.equal(seedFrom('0'), WINTER_COUNT);
  assert.equal(seedFrom(''), 0);
  assert.equal(seedFrom(null), 0);
  const word = seedFrom('Kegelalp');
  assert.ok(word >= 1 && word <= WINTER_COUNT);
  assert.equal(seedFrom('kegelalp '), word, 'the same word is the same winter');
  assert.notEqual(seedFrom('Bannwald'), 0);
  for (const text of ['999999999999', '-3', '1e9', '<b>']) { const n = seedFrom(text); assert.ok(Number.isInteger(n) && n >= 1 && n <= WINTER_COUNT, text); }
  const day = (y, m, d) => seedOfTheDay(new Date(y, m - 1, d));
  assert.equal(day(2026, 12, 18), day(2026, 12, 18));
  assert.equal(day(2026, 12, 19), (day(2026, 12, 18) % WINTER_COUNT) + 1, 'the next day, the next winter');
  for (const d of [day(2026, 1, 1), day(2027, 6, 30), day(2025, 3, 3)]) assert.ok(d >= 1 && d <= WINTER_COUNT);
});
