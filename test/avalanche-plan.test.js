// The avalanche demo draws each slide from a plan built out of the rules' log.
// These tests walk every way Dawn 3 can be played and check that the plan
// never shows anything the rules did not say: the same cells let go, the front
// visits exactly the cells the slide flowed through, and snow comes to rest
// only where the slide went, with each tongue ending in the rules' stop cell.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLS, ROWS, STEEP, MOUNTAIN, cloneState, canFire, fireCharge, noonStarts, slide, cellIndex, playDawn,
} from '../src/rules.js';
import { TEACHING, teachingState } from '../src/content.js';
import { BLOCKS_PER_CELL } from '../avalanche/src/slideplan.js';
import { checkPlan } from './helpers/plan-check.js';

const dawn3 = () => teachingState(TEACHING[2]);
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
