// Checks that a drawn plan (avalanche/src/slideplan.js) shows exactly the slide
// the rules decided: used by the Dawn 3 tests and by the season tests.

import assert from 'node:assert/strict';
import { COLS, STEEP, N } from '../../src/rules.js';
import { planSlide, BLOCKS_PER_CELL } from '../../avalanche/src/slideplan.js';

const sorted = (list) => list.slice().sort((a, b) => a - b);

export function checkPlan(before, log, starts, label) {
  const plan = planSlide(before, log, starts);
  // the same cells let go
  assert.deepEqual(sorted(plan.released), sorted(log.released), `${label}: released cells`);
  assert.equal(plan.blocks.length, log.mass * BLOCKS_PER_CELL, `${label}: block count`);
  for (let i = 0; i < N; i++) {
    const flows = log.flow[i] > 0;
    const row = Math.floor(i / COLS);
    if (row >= STEEP) {
      // the front reaches exactly the apron cells the rules' slide entered
      assert.equal(plan.top[i] !== Infinity, flows, `${label}: front in cell ${i}`);
      // snow rests in every apron cell the slide entered and in no other
      assert.equal(plan.restCount[i] > 0, flows, `${label}: debris in cell ${i}`);
    } else if (!flows) {
      assert.equal(plan.top[i], Infinity, `${label}: no front in cell ${i}`);
      assert.equal(plan.rel[i], Infinity, `${label}: cell ${i} holds`);
    }
  }
  // every block ends in an apron cell on its own path, or off the bottom
  let off = 0;
  for (const b of plan.blocks) {
    assert.ok(b.rest, `${label}: block has a resting place`);
    if (b.rest.off) { off += 1; continue; }
    assert.ok(b.path.includes(b.rest.cell), `${label}: rests on its path`);
    assert.ok(Math.floor(b.rest.v) === Math.floor(b.rest.cell / COLS), `${label}: rest point inside its cell`);
    assert.ok(Math.floor(b.rest.u) === b.rest.cell % COLS, `${label}: rest point inside its lane`);
    // it never moves backwards and ends exactly at its resting place
    const out = {};
    let prev = -Infinity;
    for (let t = b.t0; t <= b.t1 + 0.1; t += 0.05) { b.curve(t, out); assert.ok(out.v >= prev - 1e-9, `${label}: block runs downhill`); prev = out.v; }
    assert.ok(Math.abs(b.curve(b.t1 + 1, out).v - b.rest.v) < 1e-9, `${label}: block stops at its resting place`);
  }
  assert.equal(off > 0, log.offBottom > 0, `${label}: off the bottom`);
  // a block only crosses cells the slide flowed through
  for (const b of plan.blocks) for (const c of b.path) if (c >= 0) assert.ok(log.flow[c] > 0, `${label}: path stays in the slide`);
  // each tongue's front ends in the rules' stop cell, short of the cell below it
  for (const tongue of plan.tongues) {
    if (!tongue.stops) continue;
    assert.ok(log.stops.includes(tongue.last), `${label}: tongue ends in a stop cell`);
    const endV = tongue.vs[tongue.vs.length - 1];
    assert.ok(endV > Math.floor(tongue.last / COLS) && endV < Math.floor(tongue.last / COLS) + 1, `${label}: the toe stays inside the stop cell`);
  }
  assert.equal(plan.tongues.filter((t) => t.stops).length, log.stops.length, `${label}: one tongue per stop`);
  // what the sound and the effects are told matches the log
  assert.equal(plan.events.some((e) => e.type === 'tower'), log.tower, `${label}: tower event`);
  assert.equal(plan.events.some((e) => e.type === 'lodge'), log.lodge, `${label}: lodge event`);
  assert.deepEqual([...new Set(plan.events.filter((e) => e.type === 'bury').map((e) => e.run))].sort(), log.buried.slice().sort(), `${label}: buried runs`);
  return plan;
}

