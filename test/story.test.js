// The small story: the right line at the right dawn, short enough to be read in passing,
// the two endings, and every name kept in one place.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIRST_SEASON } from '../src/content.js';
import * as Season from '../src/season.js';
import { grade } from '../src/score.js';
import { winter } from '../src/winters.js';
import { dawnNote, eveningLines, ending, speaker } from '../src/story.js';
import { TITLE, CAST, PLACE } from '../src/names.js';
import { shotsFor } from './helpers/players.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LONGEST = 92; // characters: a line is read while the dawn comes up

// a whole season by a bot, with what the story says at every dawn and every evening
function play(bot, spec = FIRST_SEASON) {
  const S = Season.newSeason(spec);
  const days = [];
  while (S.phase !== 'over') {
    const note = dawnNote(S);
    for (const i of shotsFor(bot, S)) if (S.phase === 'dawn') Season.fire(S, i);
    if (S.phase === 'dawn') Season.pressNoon(S);
    days.push({ dawn: S.dawn, note, evening: eveningLines(S), income: S.day.income, lodge: S.state.lodgeHit, tower: S.state.towerDown, forest: S.state.forest.filter(Boolean).length });
    Season.next(S);
  }
  const sum = Season.summary(S);
  return { S, days, sum, end: ending(sum, grade(sum).medal) };
}

test('the notebook has a page for every dawn of the first season, and no line is long', () => {
  const { days } = play('planner2');
  assert.equal(days.length, Season.DAWNS);
  for (const d of days) {
    assert.ok(d.note, `Dawn ${d.dawn} has a page`);
    assert.equal(d.note.who, 'mentor');
    assert.ok(d.note.text.length <= LONGEST, `Dawn ${d.dawn}: "${d.note.text}" is ${d.note.text.length} characters`);
    for (const line of d.evening) assert.ok(line.text.length <= LONGEST, `the evening of Dawn ${d.dawn}: "${line.text}"`);
  }
  // the deep dive's own line opens the season, and the last page hands the notebook over
  assert.match(days[0].note.text, /Never the top first\. Ask me how I know\./);
  assert.ok(days[0].note.text.startsWith(CAST.patroller));
});

test('the notes get shorter once half the forest is gone', () => {
  const { days } = play('planner2');
  const lostAt = days.findIndex((d) => d.forest < 2); // the day a slide went through the upper trees
  assert.ok(lostAt > 0 && lostAt < days.length - 1, 'the planner gives up half the forest in mid-season');
  for (const d of days.slice(0, lostAt + 1)) assert.equal(d.note.short, false, `Dawn ${d.dawn} is in full`);
  const after = days[lostAt + 1];
  assert.equal(after.note.text, `Half of ${PLACE.forest}.`);
  for (const d of days.slice(lostAt + 1)) {
    assert.equal(d.note.short, true);
    assert.ok(d.note.text.length <= 24, `Dawn ${d.dawn}: "${d.note.text}" is a few words`);
  }
});

test('every evening the owner speaks of the takings, the radio reads the forecast, and the liftman speaks for the lift', () => {
  for (const bot of ['planner2', 'greedy', 'idle']) {
    const { days, S } = play(bot);
    for (const d of days) {
      if (d.lodge) { assert.deepEqual(d.evening, [], 'nobody speaks the evening the lodge is lost'); continue; }
      const who = d.evening.map((l) => l.who);
      assert.equal(who[0], 'owner', `${bot} Dawn ${d.dawn}`);
      if (d.income > 0) assert.ok(d.evening[0].text.includes(`$${d.income}k`) || /full day|race/i.test(d.evening[0].text), `${bot} Dawn ${d.dawn}: "${d.evening[0].text}" names the takings`);
      // the radio speaks on every evening that has a night to forecast
      const carries = d.dawn >= S.spec.boards.length && d.dawn < Season.DAWNS;
      assert.equal(who.includes('radio'), carries, `${bot} Dawn ${d.dawn}: the radio`);
      // the liftman speaks the evening the tower goes down, and the evening before it runs again
      assert.equal(who.includes('liftman'), d.tower > 0 && (d.tower === 1 || d.evening.some((l) => /lying in the snow/.test(l.text))), `${bot} Dawn ${d.dawn}: the liftman`);
    }
  }
  // the dump and the thaw are on the radio the evening before
  const { days } = play('planner2');
  const spec = FIRST_SEASON;
  const dump = spec.storms.indexOf('A');
  assert.match(days[dump - 1].evening.find((l) => l.who === 'radio').text, /snow on every slope/);
  const thaw = spec.weather.indexOf('thaw');
  assert.match(days[thaw - 2].evening.find((l) => l.who === 'radio').text, /Tomorrow, the thaw\./);
  assert.match(days[spec.race - 2].evening.find((l) => l.who === 'radio').text, /Tomorrow is race day\./);
  assert.match(days[spec.race - 1].evening[0].text, /race/);
});

test('a winter by its seed has one line on its first morning, and a practice dawn has none', () => {
  const { days, S } = play('planner2', winter(2));
  assert.match(days[0].note.text, /Seed 2\./);
  for (const d of days.slice(1)) assert.equal(d.note, null);
  for (const d of days) if (!d.lodge) assert.equal(d.evening[0].who, 'owner');
  const R = Season.replayDawn(S, 5);
  assert.equal(dawnNote(R), null);
  Season.pressNoon(R);
  assert.deepEqual(eveningLines(R), []);
});

test('two endings: the last page signed, or the page the notebook stops on', () => {
  const kept = play('planner2');
  assert.equal(kept.end.kept, true);
  assert.equal(kept.end.sign, CAST.patroller);
  assert.match(kept.end.lines[0].text, /last page is blank/);
  assert.equal(kept.end.lines[1].who, 'owner');
  const lost = play('idle');
  assert.equal(lost.end.kept, false);
  assert.equal(lost.end.sign, '');
  assert.equal(lost.end.lines[0].text, `The notebook stops at Dawn ${lost.sum.lostAt}.`);
  // each medal has its own last word, and none of them is long
  const words = new Set();
  for (const medal of ['gold', 'silver', 'bronze', 'none']) {
    const end = ending(kept.sum, medal);
    words.add(end.lines[1].text);
    for (const line of end.lines) assert.ok(line.text.length <= LONGEST);
  }
  assert.equal(words.size, 4);
  for (const who of ['mentor', 'owner', 'liftman', 'radio']) assert.ok(speaker(who).name);
});

test('the title and every name are written in one place', () => {
  // src/names.js holds them; nothing else in what ships spells them out
  const names = [TITLE, PLACE.resort, 'Bannwald', ...Object.values(CAST).filter((n) => n !== CAST.radio)];
  const files = [
    ...readdirSync(join(root, 'src')).filter((f) => f.endsWith('.js') && f !== 'names.js' && f !== 'main.js').map((f) => join('src', f)), // (src/main.js is the flat prototype's page)
    ...readdirSync(join(root, 'avalanche/src')).map((f) => join('avalanche/src', f)),
    'avalanche/style.css',
  ];
  for (const file of files) {
    // comments may speak of them; code and strings may not
    const code = readFileSync(join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
    for (const name of names) assert.ok(!code.includes(name), `${file} spells out "${name}"`);
  }
  // the page's own <title> is what a browser shows before the game has loaded: it must agree
  const html = readFileSync(join(root, 'avalanche/index.html'), 'utf8');
  assert.ok(html.includes(`<title>${TITLE}</title>`));
  for (const name of names.filter((n) => n !== TITLE)) assert.ok(!html.includes(name), `avalanche/index.html spells out "${name}"`);
  assert.equal(html.split(TITLE).length - 1, 1, 'the title is in the page once, in its <title>');
});
