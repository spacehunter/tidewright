// The steps the picture can be turned down by, and the governor that decides when.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ladder, createGovernor } from '../avalanche/src/quality.js';

const run = (g, ms, seconds, opts) => { for (let t = 0; t < seconds * 1000; t += ms) g.feed(ms, opts); return g.level; };

test('the ladder only ever goes down, and starts with the pixels nobody can count', () => {
  for (const dpr of [0.8, 1, 1.5, 2, 3]) {
    const { steps, start } = ladder({ dpr });
    assert.equal(start, 0);
    assert.equal(steps[0].ratio, Math.min(dpr, 2));
    assert.deepEqual({ ...steps[0], ratio: 0 }, { ratio: 0, shadows: 1, shadowMap: 1024, powder: 1, clouds: 1, woods: 1, loud: false });
    for (let k = 1; k < steps.length; k++) {
      const a = steps[k - 1];
      const b = steps[k];
      assert.ok(b.ratio <= a.ratio && b.powder <= a.powder && b.clouds <= a.clouds && b.woods <= a.woods && b.shadowMap <= a.shadowMap, `step ${k} at ${dpr}x costs no more than the one before`);
      assert.ok(a.shadows === 0 ? b.shadows === 0 : b.shadows === 0 || b.shadows >= a.shadows, `step ${k}: shadows are not redrawn more often`);
      assert.notDeepEqual({ ...a, loud: 0 }, { ...b, loud: 0 }, `step ${k} changes something`);
      // a change of clouds, trees or the shadow map can be seen; it is marked
      const seen = b.clouds !== a.clouds || b.woods !== a.woods || b.shadowMap !== a.shadowMap || (b.shadows === 0) !== (a.shadows === 0);
      assert.equal(b.loud, seen, `step ${k} at ${dpr}x is marked ${seen ? 'loud' : 'quiet'}`);
    }
    // a sharp screen gives up its extra pixels before anything else changes
    const firstOther = steps.findIndex((s) => s.shadows !== 1 || s.powder !== 1 || s.clouds !== 1 || s.woods !== 1);
    assert.ok(steps.slice(0, firstOther).every((s) => s.ratio >= Math.min(1, dpr)));
    if (dpr > 1) assert.equal(steps[firstOther - 1].ratio, 1);
    assert.ok(steps[steps.length - 1].ratio >= 0.4 * Math.min(1, dpr), 'the picture never falls below about half the screen');
  }
});

test('a machine that draws on its processor starts low on the ladder', () => {
  const { steps, start } = ladder({ dpr: 1, software: true });
  assert.ok(start > 0);
  assert.equal(steps[start].shadows, 0);
  assert.ok(steps[start].ratio < 1);
});

test('sixty frames a second, or a hundred and twenty, changes nothing', () => {
  for (const ms of [16.7, 8.3, 6.9]) {
    const g = createGovernor(ladder({ dpr: 2 }));
    assert.equal(run(g, ms, 30), 0);
    assert.deepEqual(g.history, []);
  }
});

test('a single stall changes nothing: a tab coming back, the sound starting, a pause for memory', () => {
  const g = createGovernor(ladder({ dpr: 1 }));
  for (let k = 0; k < 40; k++) {
    run(g, 16.7, 2);
    g.feed([180, 320, 90, 2400][k % 4]);
  }
  assert.equal(g.level, 0);
});

test('running a little under steps down once, after the second such stretch, and stops when it is enough', () => {
  const { steps, start } = ladder({ dpr: 1 });
  const g = createGovernor({ steps, start });
  // 50 frames a second: a frame in six is late
  let level = 0;
  let t = 0;
  for (; t < 5000 && level === 0; t += 20) level = g.feed(20);
  assert.equal(level, 1);
  assert.ok(t >= 1400 && t <= 2200, `it took ${t} ms to decide`);
  assert.equal(run(g, 16.7, 10), 1, 'and it stays there once the frames come on time');
  assert.equal(g.history.length, 1);
  assert.equal(g.history[0].why, 'slow');
});

test('running far under steps down at once, and further', () => {
  const g = createGovernor(ladder({ dpr: 1 }));
  let t = 0;
  let level = 0;
  for (; t < 5000 && level === 0; t += 45) level = g.feed(45);
  assert.equal(level, 3);
  assert.ok(t < 1000, `decided in ${t} ms`);
});

test('a machine that never catches up goes to the bottom of the ladder and stays', () => {
  const { steps, start } = ladder({ dpr: 1 });
  const g = createGovernor({ steps, start });
  // each step buys a little, never enough
  let ms = 70;
  let level = 0;
  for (let t = 0; t < 60000; t += ms) {
    const next = g.feed(ms);
    if (next !== level) { level = next; ms = Math.max(30, ms - 2 - Math.random()); }
  }
  assert.equal(g.level, steps.length - 1);
  assert.equal(g.capped, false);
  for (let k = 1; k < g.history.length; k++) assert.ok(g.history[k].to > g.history[k - 1].to, 'it never steps back up');
});

test('while a slide is watched from the valley nothing that can be seen changes; it changes at the cut', () => {
  const { steps } = ladder({ dpr: 1 });
  const g = createGovernor({ steps });
  // far too slow, in the middle of the near miss
  for (let t = 0; t < 12000; t += 50) g.feed(50, { hold: true });
  const held = g.level;
  const firstLoud = steps.findIndex((s) => s.loud);
  assert.equal(held, firstLoud - 1, 'it stops in front of the first step that could be seen');
  for (const h of g.history) for (let k = h.from + 1; k <= h.to; k++) assert.equal(steps[k].loud, false, `step ${k} taken during the hold is a quiet one`);
  assert.ok(g.want > g.level, 'the rest is waiting');
  // the white of the cut: now it may
  g.feed(50, { hold: true, cut: true });
  assert.ok(g.level > held);
  assert.equal(g.level, g.want);
  // and after the slide the ladder is open again
  const before = g.level;
  for (let t = 0; t < 4000; t += 44) g.feed(44);
  assert.ok(g.level > before);
});

test('a browser held to thirty frames a second is left alone after four rounds that changed nothing', () => {
  const { steps } = ladder({ dpr: 2 });
  const g = createGovernor({ steps });
  run(g, 33.3, 30);
  assert.equal(g.capped, true);
  assert.equal(g.level, 0, 'the steps are taken back');
  assert.equal(g.history[g.history.length - 1].why, 'capped');
  assert.equal(g.history.length, 5);
  const moves = g.history.length;
  run(g, 33.3, 30);
  assert.equal(g.history.length, moves, 'and nothing more happens');
});

test('a machine that only reaches sixty after several steps is not mistaken for a capped one', () => {
  const { steps } = ladder({ dpr: 2 });
  const g = createGovernor({ steps });
  // the screen shows whole frames: 33.3 ms until the picture is cheap enough, then 16.7
  let level = 0;
  for (let t = 0; t < 30000;) { const ms = level >= 4 ? 16.7 : 33.3; level = g.feed(ms); t += ms; }
  assert.equal(g.capped, false);
  assert.ok(g.level >= 4 && g.level <= 5, `settled at step ${g.level}`);
});

test('after a rest the frames before it do not count', () => {
  const g = createGovernor(ladder({ dpr: 1 }));
  for (let k = 0; k < 20; k++) { for (let t = 0; t < 600; t += 60) g.feed(60); g.rest(800); for (let t = 0; t < 800; t += 60) g.feed(60); }
  assert.equal(g.level, 0);
});
