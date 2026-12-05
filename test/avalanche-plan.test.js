// The avalanche demo draws each slide from a plan built out of the rules' log.
// These tests walk every way Dawn 3 can be played and check that the plan
// never shows anything the rules did not say: the same cells let go, the front
// visits exactly the cells the slide flowed through, and snow comes to rest
// only where the slide went, with each tongue ending in the rules' stop cell.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLS, ROWS, STEEP, N, MOUNTAIN, cloneState, canFire, fireCharge, noonStarts, slide, cellIndex, playDawn,
} from '../src/rules.js';
import { TEACHING, teachingState } from '../src/content.js';
import { planSlide, BLOCKS_PER_CELL } from '../avalanche/src/slideplan.js';

const dawn3 = () => teachingState(TEACHING[2]);
const sorted = (list) => list.slice().sort((a, b) => a - b);

function checkPlan(before, log, starts, label) {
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

test('every way to play Dawn 3: the drawn slide is the rules\' slide', () => {
  const fireable = [];
  const s0 = dawn3();
  for (let i = 0; i < STEEP * COLS; i++) if (canFire(s0, i)) fireable.push(i);
  let lines = 0;
  let slides = 0;
  const walk = (state, shots) => {
    // noon from here
    const noonState = cloneState(state);
    const starts = noonStarts(noonState);
    if (starts.length) {
      const before = cloneState(noonState);
      checkPlan(before, slide(noonState, starts), starts, `noon after [${shots}]`);
      slides += 1;
    }
    lines += 1;
    if (state.charges === 0) return;
    for (const i of fireable) {
      if (!canFire(state, i)) continue;
      const next = cloneState(state);
      const before = cloneState(state);
      const log = fireCharge(next, i);
      checkPlan(before, log, [i], `charge ${i} after [${shots}]`);
      slides += 1;
      walk(next, [...shots, i]);
    }
  };
  walk(s0, []);
  assert.ok(lines > 100 && slides > 200, `walked ${lines} lines and ${slides} slides`);
});

test('the good line: noon dies in B6, one cell above the lift tower', () => {
  const s = dawn3();
  const shots = ['B4', 'D4', 'E2'].map(cellIndex);
  const day = playDawn(s, shots);
  assert.equal(day.income, 9);
  assert.equal(day.noonLog.tower, false);
  const tower = MOUNTAIN.feat.indexOf('W');
  assert.ok(day.noonLog.stops.includes(tower - COLS), 'the Bowl tongue stops in the cell above the tower');
  // replay it to get the state noon starts from
  const before = dawn3();
  for (const i of shots) fireCharge(before, i);
  const plan = checkPlan(cloneState(before), day.noonLog, noonStarts(before), 'good noon');
  const bowl = plan.tongues.find((t) => t.last === tower - COLS);
  assert.ok(bowl, 'a tongue ends above the tower');
  assert.equal(plan.restCount[tower], 0, 'nothing rests in the tower cell');
  assert.equal(plan.top[tower], Infinity, 'the front never reaches the tower cell');
  assert.equal(plan.restCount[tower - COLS], BLOCKS_PER_CELL, 'one cell of snow dies above the tower');
});

test('a careless dawn: noon reaches the lift tower with 2', () => {
  const s = dawn3();
  const day = playDawn(s, []);
  assert.equal(day.income, 0);
  assert.equal(day.noonLog.tower, true);
  const tower = MOUNTAIN.feat.indexOf('W');
  assert.equal(day.noonLog.flow[tower], 2);
  const plan = checkPlan(dawn3(), day.noonLog, noonStarts(dawn3()), 'bad noon');
  assert.ok(plan.top[tower] !== Infinity, 'the front enters the tower cell');
  assert.ok(plan.restCount[tower] > 0 && plan.offCount > 0, 'snow piles on the tower and runs out below it');
  assert.ok(ROWS > 0);
});
