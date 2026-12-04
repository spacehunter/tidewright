// The music's notes and the busy beds (avalanche/src/music.js): the same question always
// gets the same answer, a span cut in two gives the same notes, and each state is what it
// is meant to be (the dawn sparse, the held breath one note, silence nothing).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { notes, bedEvents, midi, STATES, KEY, MOTIF, ANSWER, MOTIF_MINOR } from '../avalanche/src/music.js';

const LYDIAN = [2, 4, 6, 8, 9, 11, 1]; // D E F# G# A B C#
const melody = (state, x, from, to, seed = 0) => notes(state, x, from, to, seed).filter((e) => e.inst === 'pluck' || e.inst === 'bell');
const tune = (list) => list.map(midi);
// does `list` hold these pitches in this order, one after another?
const plays = (list, pitches) => list.some((_, i) => pitches.every((p, j) => list[i + j] && list[i + j].note === p));

test('the key and the motif', () => {
  assert.equal(KEY, 'D lydian');
  assert.deepEqual(MOTIF, ['F#4', 'A4', 'E5', 'D5', 'B4']);
  assert.deepEqual(ANSWER, ['F#4', 'A4', 'E5', 'C#5', 'D5']);
  assert.deepEqual(tune(MOTIF), [66, 69, 76, 74, 71]);
  assert.deepEqual(STATES, ['title', 'dawn', 'held', 'silence', 'release', 'loss', 'night', 'kept', 'lost']);
  // the minor motif is the motif a third lower in the scale
  assert.deepEqual(tune(MOTIF_MINOR), [62, 66, 73, 71, 67]);
});

test('notes: nothing is left to chance, and a span cut anywhere gives the same notes', () => {
  for (const state of STATES) {
    for (const x of [0, 0.5, 1]) {
      const whole = notes(state, x, 0, 120, 3);
      assert.deepEqual(notes(state, x, 0, 120, 3), whole, `${state}: the same twice`);
      // as the page asks for it: 0.15 s at a time
      const cut = [];
      for (let t = 0; t < 120; t += 0.15) cut.push(...notes(state, x, t, Math.min(120, t + 0.15), 3));
      assert.equal(cut.length, whole.length, `${state} at ${x}: no note lost or doubled when asked for in pieces`);
      const key = (e) => `${e.t.toFixed(6)} ${e.inst} ${e.note}`;
      assert.deepEqual(cut.map(key).sort(), whole.map(key).sort(), `${state} at ${x}: the same notes in pieces`);
      for (const e of whole) {
        assert.ok(e.t >= 0 && e.t < 120 && e.vel > 0 && e.vel <= 1, `${state}: a note in its span, with a sane loudness`);
        assert.ok(e.note >= 45, `${state}: nothing below A2 (110 Hz), got ${e.note}`);
        assert.ok(e.note <= 98, `${state}: nothing piercing, got ${e.note}`);
        if (e.inst === 'pad' || e.inst === 'drone') assert.ok(e.dur > 0, `${state}: a long note has a length`);
      }
    }
  }
  assert.deepEqual(notes('nothing', 0, 0, 60), [], 'an unknown state plays nothing');
  assert.deepEqual(notes('title', 0, 5, 5), [], 'an empty span plays nothing');
});

test('notes: bright states keep to D lydian; the dark ones may take the G natural of B minor', () => {
  for (const state of ['title', 'dawn', 'held', 'release', 'night', 'kept']) {
    for (const e of notes(state, 1, 0, 200, 1)) assert.ok(LYDIAN.includes(e.note % 12), `${state}: ${e.note} is in D lydian`);
  }
  for (const state of ['loss', 'lost']) {
    for (const e of notes(state, 1, 0, 200, 1)) assert.ok([...LYDIAN, 7].includes(e.note % 12) && e.note % 12 !== 8, `${state}: ${e.note} is in B minor`);
  }
});

test('the motif runs through the title, the dawn, the release and both endings', () => {
  assert.deepEqual(melody('title', 0, 0, 7).filter((e) => e.note > 60).map((e) => e.note), tune(MOTIF), 'the title opens with the motif');
  assert.ok(melody('title', 0, 0, 1)[0].t < 0.5, 'and it starts at once');
  assert.ok(plays(melody('title', 0, 0, 30).filter((e) => e.inst === 'pluck' && e.note > 60), tune(ANSWER)), 'the title answers it');
  for (const seed of [0, 1, 2, 3]) {
    assert.deepEqual(melody('dawn', 0, 0, 4, seed).map((e) => e.note), tune(MOTIF).slice(0, 2), 'every dawn opens with the motif\'s first two notes');
  }
  assert.ok(plays(melody('release', 1, 0, 9.6).filter((e) => e.inst === 'pluck' && e.note > 60), [...tune(MOTIF), midi('C#5'), midi('D5')]), 'the release is the motif and a cadence home');
  const kept = melody('kept', 0, 0, 25).filter((e) => e.inst === 'pluck' && e.note > 60).map((e) => ({ note: e.note }));
  assert.ok(plays(kept, tune(MOTIF)) && plays(kept, tune(ANSWER)), 'the season kept: the motif and its answer');
  assert.equal(kept[kept.length - 1].note, midi('D5'), 'which ends on D');
  assert.deepEqual(melody('lost', 0, 0, 15).map((e) => e.note), tune(MOTIF_MINOR), 'the lodge lost: the motif alone, in the minor');
  assert.equal(notes('lost', 0, 0, 10).filter((e) => e.inst !== 'pluck').length, 0, 'with nothing under it');
  assert.ok(notes('lost', 0, 10, 60).every((e) => e.inst === 'drone'), 'and then only the drone');
});

test('the dawn is sparse at any intensity, and intensity only adds', () => {
  for (const seed of [0, 1, 2, 5, 9]) {
    const quiet = melody('dawn', 0, 0, 600, seed);
    const busy = melody('dawn', 1, 0, 600, seed);
    assert.ok(quiet.length >= 60 && quiet.length <= 130, `ten minutes of dawn at 0: ${quiet.length} notes`);
    assert.ok(busy.length > quiet.length && busy.length <= 220, `and at 1: ${busy.length} notes, more but never busy`);
    // what is played at 0 is still played at 1
    const at = new Set(busy.map((e) => `${e.t.toFixed(4)} ${e.note}`));
    assert.ok(quiet.every((e) => at.has(`${e.t.toFixed(4)} ${e.note}`)), 'intensity adds notes and takes none away');
    // figures (notes within 1.6 s of each other) are short, and seconds lie between them
    const figures = [[busy[0]]];
    for (const e of busy.slice(1)) { const last = figures[figures.length - 1]; if (e.t - last[last.length - 1].t < 1.6) last.push(e); else figures.push([e]); }
    assert.ok(figures.every((f) => f.length <= 3), 'never more than three notes together');
    const gaps = figures.slice(1).map((f, i) => f[0].t - figures[i][figures[i].length - 1].t);
    assert.ok(Math.min(...gaps) >= 1.6 && gaps.reduce((a, b) => a + b, 0) / gaps.length > 3, `the gaps are seconds long (mean ${(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1)} s)`);
    // no drone at 0, a drone at 1
    assert.equal(notes('dawn', 0, 0, 600, seed).filter((e) => e.inst === 'drone').length, 0);
    assert.ok(notes('dawn', 1, 0, 600, seed).filter((e) => e.inst === 'drone').length > 50);
  }
  // a long period: two stretches of the same dawn are not the same
  const shape = (from) => melody('dawn', 0.5, from, from + 80, 0).map((e) => `${(e.t - from).toFixed(2)} ${e.note}`).join(',');
  const seen = new Set([0, 80, 160, 240, 320, 400, 480, 560, 640, 720].map(shape));
  assert.equal(seen.size, 10, 'ten stretches of 80 s, all different');
  assert.notEqual(shape(0), melody('dawn', 0.5, 0, 80, 1).map((e) => `${e.t.toFixed(2)} ${e.note}`).join(','), 'and another dawn is another tune');
});

test('held is one high note and its fifth, silence is nothing, the others loop', () => {
  const held = notes('held', 0, 0, 600);
  assert.deepEqual(held.map((e) => [e.t, e.inst, e.note, !!e.hold]), [[0, 'tone', midi('A5'), true], [0, 'tone', midi('E6'), true]]);
  assert.ok(held[1].vel < held[0].vel / 3, 'the fifth is faint');
  assert.deepEqual(notes('silence', 1, 0, 600), []);
  for (const state of ['title', 'dawn', 'release', 'loss', 'night', 'kept', 'lost']) {
    assert.ok(notes(state, 0.5, 300, 360).length > 0, `${state} is still playing after five minutes`);
  }
  // the release is one phrase, then the afternoon is much thinner
  assert.ok(melody('release', 1, 0, 9.6).length > 3 * melody('release', 1, 9.6, 19.2).length);
  assert.ok(notes('release', 1, 0, 9.6).length > notes('release', 0.3, 0, 9.6).length, 'a full day is the fullest');
  // loss: two falling notes over a bare fifth
  const loss = notes('loss', 0, 0, 14);
  assert.deepEqual(loss.filter((e) => e.inst === 'drone').map((e) => e.note), [midi('B2'), midi('F#3')]);
  const fall = loss.filter((e) => e.inst === 'pluck');
  assert.ok(fall.length === 2 && fall[1].note < fall[0].note && fall[1].t > fall[0].t);
  // night: three long chords in turn
  const chords = [0, 14, 28, 42].map((t) => notes('night', 0, t, t + 1).filter((e) => e.inst === 'pad').map((e) => e.note).join(' '));
  assert.equal(new Set(chords).size, 3);
  assert.equal(chords[0], chords[3]);
});

test('the busy beds: the same events however the time is cut, more of them when busier, none at 0', () => {
  for (const kind of ['skiers', 'drip', 'crowd']) {
    const whole = bedEvents(kind, 1, 0, 120, 2);
    assert.deepEqual(bedEvents(kind, 1, 0, 120, 2), whole);
    const cut = [];
    for (let t = 0; t < 120; t += 0.15) cut.push(...bedEvents(kind, 1, t, Math.min(120, t + 0.15), 2));
    assert.deepEqual(cut.map((e) => e.t.toFixed(6)).sort(), whole.map((e) => e.t.toFixed(6)).sort(), `${kind}: the same in pieces`);
    assert.ok(whole.every((e) => e.t >= 0 && e.t < 120 && e.gain > 0 && e.gain <= 1 && e.freq > 300 && e.freq < 5000));
    assert.ok(whole.length > bedEvents(kind, 0.3, 0, 120, 2).length, `${kind}: busier at 1 than at 0.3`);
    assert.ok(bedEvents(kind, 0.3, 0, 120, 2).length > 0);
    assert.deepEqual(bedEvents(kind, 0, 0, 120, 2), []);
    assert.notDeepEqual(bedEvents(kind, 1, 0, 120, 3).map((e) => e.t), whole.map((e) => e.t), `${kind}: another seed, another pattern`);
  }
  assert.deepEqual(bedEvents('wind', 1, 0, 60), []);
  // skiers come down in runs of linked turns; someone is on the hill as it opens
  const turns = bedEvents('skiers', 0.3, 0, 120, 0);
  assert.ok(turns[0].t < 2.6);
  assert.ok(turns.every((e) => e.dur > 0.5 && e.dur < 1));
  // drips are sparse: about one a second at the most
  const drops = bedEvents('drip', 1, 0, 120, 0).length;
  assert.ok(drops > 80 && drops < 160, `${drops} drops in two minutes`);
  // the cowbells are the three notes of D major
  assert.deepEqual([...new Set(bedEvents('crowd', 1, 0, 120, 0).map((e) => Math.round(e.freq)))].sort(), [587, 740, 880]);
});
