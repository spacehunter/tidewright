// The page: draws the board, takes taps, animates slides. All rules live in rules.js.

import {
  N, COLS, STEEP, MOUNTAIN, RULES, RUNS, RUN_KEYS, FULL_DAY,
  rowOf, colOf, cellName, cellIndex, cloneState, canFire, fireCharge, previewSlide, previewNoon,
  openResort, night, stormMap,
} from './rules.js';
import { bestDay } from './solver.js';
import { TEACHING, RUN, teachingState, runStartState, stormText } from './content.js';

const $ = (id) => document.getElementById(id);
const speed = Math.min(20, Math.max(0.25, Number(new URLSearchParams(location.search).get('speed')) || 1));
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms / speed); });
const money = (k) => `$${k}k`;
const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

const CHARGE_PACE = { crack: 200, step: 170, hold: 150 };
const NOON_PACE = { crack: 900, step: 520, hold: 500 };

const game = {
  mode: 'teach', // 'teach' or 'run'
  index: 0, // which teaching dawn, or which dawn of the run
  state: null,
  storm: '',
  history: [], // boards before each charge of this dawn, for Take back
  buried: [], // runs this dawn's charges have entered
  shots: [], // cells fired on this dawn, in order
  selected: null, // cell whose preview is shown
  hover: null, // mouse only
  view: 'board', // 'board', 'noon' or 'tomorrow'
  phase: 'intro', // 'intro', 'dawn', 'busy', 'result' or 'summary'
  trace: null, // the last slide that really ran, kept on the board until the next tap
  anim: null, // a slide in motion: { pre, post, log, front }
  message: '',
  result: null,
  fresh: null, // cells last night's storm lifted
  bank: 0,
  runLog: [],
};

const dawnDef = () => (game.mode === 'teach' ? TEACHING[game.index] : null);
const dawnTitle = () => (game.mode === 'teach' ? TEACHING[game.index].title : `Dawn ${RUN.firstDawn + game.index}`);
const views = () => (game.mode === 'run' ? ['noon', 'tomorrow'] : game.index === 0 ? [] : game.index === 1 ? ['noon'] : ['noon', 'tomorrow']);

// ---- starting and moving between dawns ---------------------------------------

function openDawn(state, storm) {
  game.state = state;
  game.dawnStart = cloneState(state);
  game.storm = storm;
  game.history = [];
  game.buried = [];
  game.shots = [];
  game.selected = null;
  game.hover = null;
  game.view = 'board';
  game.trace = null;
  game.anim = null;
  game.message = '';
  game.result = null;
  game.lastTip = null;
  game.phase = 'dawn';
  // a second tap meant for the button that brought us here must not press Noon on the new dawn
  const opened = {};
  game.justOpened = opened;
  setTimeout(() => { if (game.justOpened === opened) { game.justOpened = null; render(); } }, 700 / speed);
  render();
}

function startTeaching(index) {
  game.mode = 'teach';
  game.index = index;
  game.fresh = null;
  openDawn(teachingState(TEACHING[index]), TEACHING[index].storm);
}

function startRun() {
  game.mode = 'run';
  game.index = 0;
  game.bank = 0;
  game.runLog = [];
  game.fresh = null;
  openDawn(runStartState(), RUN.storms[0]);
}

function nextRunDawn() {
  const s = cloneState(game.state);
  const before = s.snow.slice();
  night(s, stormMap(RUN.storms[game.index]));
  game.fresh = s.snow.map((v, i) => v > before[i]);
  game.index += 1;
  openDawn(s, RUN.storms[game.index]);
}

// ---- what the player does ------------------------------------------------------

function tapCell(i) {
  if (game.phase !== 'dawn') return;
  game.trace = null;
  game.message = '';
  if (game.view !== 'board') game.view = 'board';
  if (rowOf(i) >= STEEP) {
    game.selected = null;
  } else if (!canFire(game.state, i)) {
    game.selected = null;
    game.message = `${cellName(i)} is settled snow: nothing to set off.`;
  } else if (game.selected === i) {
    // the second tap on a previewed cell fires the charge
    if (game.state.charges > 0) { fire(); return; }
    game.message = 'No charges left. Take one back, or press Noon.';
  } else {
    game.selected = i;
  }
  render();
}

async function fire() {
  const i = game.selected;
  if (game.phase !== 'dawn' || i === null || game.state.charges <= 0 || !canFire(game.state, i)) return;
  const pre = cloneState(game.state);
  const post = cloneState(game.state);
  const log = fireCharge(post, i);
  game.history.push({ state: pre, buried: game.buried.slice() });
  game.shots.push(i);
  game.selected = null;
  game.hover = null;
  game.phase = 'busy';
  game.message = `Charge ${game.shots.length} on ${cellName(i)}…`;
  await animate(pre, post, log, CHARGE_PACE);
  game.state = post;
  for (const k of log.buried) if (!game.buried.includes(k)) game.buried.push(k);
  game.trace = { log, title: `Charge ${game.shots.length} on ${cellName(i)}` };
  game.message = '';
  game.phase = 'dawn';
  render();
}

function takeBack() {
  if (game.phase !== 'dawn' || !game.history.length) return;
  const last = game.history.pop();
  const cell = game.shots.pop();
  game.state = last.state;
  game.buried = last.buried;
  game.selected = null;
  game.trace = null;
  game.view = 'board';
  game.message = `Took back the charge on ${cellName(cell)}.`;
  render();
}

function toggleView(view) {
  if (game.phase !== 'dawn') return;
  game.view = game.view === view ? 'board' : view;
  game.selected = null;
  game.trace = null;
  game.message = '';
  render();
}

async function pressNoon() {
  if (game.phase !== 'dawn' || game.justOpened) return;
  const pre = cloneState(game.state);
  const post = cloneState(game.state);
  game.selected = null;
  game.hover = null;
  game.view = 'board';
  game.trace = null;
  game.phase = 'busy';
  let day;
  if (post.lodgeHit) {
    // a charge already reached the lodge: the season ends here, as in the model
    day = { income: 0, open: [], closed: game.buried.slice(), noonLog: null };
  } else {
    day = openResort(post, 'sun', game.buried);
  }
  if (day.noonLog) {
    game.message = 'NOON. The red lets go…';
    await animate(pre, post, day.noonLog, NOON_PACE);
    game.trace = { log: day.noonLog, title: 'Noon' };
  } else {
    game.message = post.lodgeHit ? 'NOON.' : 'NOON. Nothing is primed: nothing lets go.';
    render();
    await wait(700);
  }
  game.state = post;
  game.result = judge(day, pre);
  if (game.mode === 'run') {
    game.bank += day.income;
    game.runLog.push({ title: dawnTitle(), shots: game.shots.slice(), income: day.income, open: day.open, lodgeLost: post.lodgeHit, towerOut: post.towerDown > 0 });
  }
  game.message = '';
  game.phase = 'result';
  render();
}

// the day's result in words, plus the teaching goals
function judge(day, beforeNoon) {
  const s = game.state;
  const r = { income: day.income, open: day.open, lodgeLost: s.lodgeHit, lines: [], goalMet: null };
  // trees standing at first light that are down now
  const atDawn = game.history.length ? game.history[0].state : beforeNoon;
  const forestLost = [];
  for (let i = STEEP * COLS; i < N; i++) if (atDawn.forest[i] && !s.forest[i]) forestLost.push(cellName(i));
  if (s.lodgeHit) {
    r.lines.push('<span class="warn">The lodge is hit. The season ends here.</span>');
    // was there anything to be done this morning? If not, say when it was lost
    const prev = game.runLog[game.runLog.length - 1];
    if (game.mode === 'run' && prev && bestDay(game.dawnStart) === null) {
      r.lines.push(`No plan could have saved it this morning. It was lost yesterday, on a ${money(prev.income)} day.`);
      r.lostEarlier = prev;
    }
  }
  else if (s.towerDown === RULES.towerDownDays) r.lines.push('<span class="warn">The lift tower is hit: no income today or tomorrow.</span>');
  else if (s.towerDown > 0) r.lines.push('<span class="warn">The lift is still out: no income today.</span>');
  if (forestLost.length) r.lines.push(`<span class="warn">Forest flattened at ${list(forestLost)}, for good.</span>`);
  if (!s.lodgeHit && day.noonLog && !day.noonLog.tower) {
    const margin = towerMargin(day.noonLog);
    if (margin) r.lines.push(margin);
  }
  if (game.mode === 'teach') {
    const def = dawnDef();
    if (def.id === 'dawn1') r.goalMet = day.income === FULL_DAY && !s.snow.some(Boolean);
    if (def.id === 'dawn2') r.goalMet = day.income === FULL_DAY;
    if (def.id === 'dawn3') {
      const t = cloneState(s);
      night(t, stormMap(game.storm));
      const best = bestDay(t);
      r.goalMet = day.income === FULL_DAY && best.income === FULL_DAY && best.shots.length === 0;
      const need = best.shots.length;
      r.lines.push(`Tomorrow: ${best.income === FULL_DAY && !need ? 'every run opens with no charge needed.' : `at best ${money(best.income)}${need ? `, with ${need} charge${need > 1 ? 's' : ''}` : ''}.`}`);
    }
    r.lines.push(r.goalMet ? '<span class="good">Goal met.</span>' : `<span class="warn">Goal missed.</span> ${def.hint}`);
  }
  return r;
}

// "stopped one cell above the lift tower": the count the player made
function towerMargin(log) {
  const lane = log.stops.filter((i) => colOf(i) === 1);
  if (!lane.length) return '';
  const gap = 6 - rowOf(lane[0]);
  if (gap === 1) return 'Stopped one cell above the lift tower.';
  if (gap === 2) return 'Stopped two cells above the lift tower.';
  return '';
}

function next() {
  if (game.phase !== 'result') return;
  if (game.mode === 'teach') {
    if (game.index + 1 < TEACHING.length) startTeaching(game.index + 1);
    else startRun();
    return;
  }
  if (game.state.lodgeHit || game.index + 1 >= RUN.storms.length) {
    game.phase = 'summary';
    render();
    return;
  }
  nextRunDawn();
}

function retry() {
  if (game.phase !== 'result' || game.mode !== 'teach') return;
  startTeaching(game.index);
}

// ---- slides in motion ------------------------------------------------------------

async function animate(pre, post, log, pace) {
  const rows = [];
  for (let i = 0; i < N; i++) if (log.flow[i] > 0) rows.push(rowOf(i));
  const top = Math.min(...rows);
  const bottom = Math.max(...rows);
  game.anim = { pre, post, log, front: top - 1 };
  render();
  await wait(pace.crack);
  for (let r = top; r <= bottom; r++) {
    game.anim.front = r;
    render();
    await wait(pace.step);
  }
  await wait(pace.hold);
  game.anim = null;
}

// ---- words -------------------------------------------------------------------------

function describe(log) {
  const went = `${log.mass} cell${log.mass === 1 ? ' lets' : 's let'} go.`;
  // the worst thing first; once the lodge or the lift is hit the rest hardly matters
  if (log.lodge) return `${went} <span class="warn">HITS THE LODGE: the season would end.</span>`;
  const parts = [went];
  if (log.tower) parts.push('<span class="warn">HITS THE LIFT TOWER: no income today or tomorrow.</span>');
  if (log.forestLost.length) parts.push(`<span class="warn">Flattens the forest at ${list(log.forestLost.map(cellName))}.</span>`);
  if (log.tower) return parts.join(' ');
  if (log.buried.length) parts.push(`<span class="warn">Closes ${list(log.buried.map((k) => RUNS[k].name))} today.</span>`);
  const stops = log.stops.map((i) => {
    const name = cellName(i);
    if (name === 'B6') return 'B6, one cell above the lift tower';
    if (name === 'C6') return 'C6, one cell above the lodge';
    return name;
  });
  if (stops.length) parts.push(`Stops at ${stops.join('; ')}.`);
  return parts.join(' ');
}

function todayWouldPay(s, buried) {
  const t = cloneState(s);
  const day = openResort(t, 'sun', buried);
  return { t, day };
}

function statusText() {
  const s = game.state;
  if (game.phase === 'busy') return game.message;
  if (game.view === 'noon') {
    const log = previewNoon(s);
    const { t, day } = todayWouldPay(s, game.buried);
    const pay = t.lodgeHit ? '' : ` Today would pay ${money(day.income)}.`;
    if (!log) return `<b>At noon:</b> nothing is primed, nothing lets go.${pay}`;
    return `<b>At noon:</b> ${describe(log)}${pay}`;
  }
  if (game.view === 'tomorrow') {
    const { t, day } = todayWouldPay(s, game.buried);
    if (t.lodgeHit) return '<b>Tomorrow:</b> <span class="warn">there is none. Noon reaches the lodge as the board stands.</span>';
    const red = tomorrowState().snow.filter((v) => v >= RULES.primed).length;
    return `<b>If you press Noon now:</b> today pays ${money(day.income)}, and this is tomorrow’s dawn. ${red ? `${red} cell${red > 1 ? 's' : ''} PRIMED.` : 'Nothing primed.'}`;
  }
  const shown = game.hover !== null ? game.hover : game.selected;
  if (shown !== null) {
    const log = previewSlide(s, [shown]);
    const how = shown !== game.selected ? '' : s.charges > 0 ? ` <b>Tap ${cellName(shown)} again to fire.</b>` : ' <b>No charges left.</b>';
    return `<b>Charge on ${cellName(shown)}:</b> ${describe(log)}${how}`;
  }
  const warn = s.lodgeHit ? ' <span class="warn">The lodge is hit. Take the charge back, or Noon ends the season.</span>' : '';
  if (game.trace) return `<b>${game.trace.title}:</b> ${describe(game.trace.log).replace('the season would end', 'season over')}${warn}`;
  if (game.message) return game.message + warn;
  if (warn) return warn;
  if (s.towerDown === 1) return '<span class="warn">The lift is out today: no income.</span> You still decide what the mountain does.';
  if (s.charges <= 0) return 'No charges left. Take one back, or press Noon.';
  return 'Tap a loaded or PRIMED cell to see its slide. Tap it again to fire.';
}

// Dawn 1 is walked through one tap at a time: what to tap next, and why.
function coach() {
  if (game.mode !== 'teach' || game.index > 1 || game.phase !== 'dawn') return null;
  const s = game.state;
  const sel = game.selected;
  if (game.index === 1) return coachDawn2(s, sel);
  const [D3, D4, E4] = ['D3', 'D4', 'E4'].map(cellIndex);
  const has = (i) => s.snow[i] > 0;
  if (game.buried.includes('b')) return { text: 'That slide ran onto the Blue run: Blue is closed today, $3k gone. <b>Take back</b> the charge and start lower.', button: 'btn-back' };
  if (has(D3) && has(D4)) {
    if (sel === D3) return { text: 'Read the numbers: this slide picks up D4, grows to 2 and runs onto the Blue run. Blue would close. Don’t fire it. <b>Tap D4.</b>', cell: D4 };
    if (sel === D4) return { text: 'One cell. It dies in D5, short of the run. <b>Tap D4 again to fire.</b>', cell: D4 };
    return { text: 'Snow is loaded above the Blue run. A charge brings it down as a slide. <b>Tap D3</b> to see what a charge there would do.', cell: D3 };
  }
  if (has(D3)) {
    if (sel === D3) return { text: 'Now it is one cell, and the debris stops it in D5. <b>Tap D3 again to fire.</b>', cell: D3 };
    return { text: 'That slide left a strip of debris in D5. Debris brakes the next slide. <b>Now tap D3.</b>', cell: D3 };
  }
  if (has(E4)) {
    if (sel === E4) return { text: '<b>Tap E4 again to fire.</b>', cell: E4 };
    return { text: 'Bottom first: the first rule of the mountain. One cell left. <b>Tap E4.</b>', cell: E4 };
  }
  return { text: 'The slope is clear and no run was touched. <b>Press NOON</b> to open the resort.', button: 'btn-noon' };
}

// Dawn 2: the red, the Noon view and the count above the lift tower.
function coachDawn2(s, sel) {
  const [B1, C1, B2, B3] = ['B1', 'C1', 'B2', 'B3'].map(cellIndex);
  if (s.towerDown) return { text: 'That slide ran into the lift tower: two days with no income. <b>Take back</b> the charge.', button: 'btn-back' };
  if (s.snow[B3] > 0) {
    if (sel === B3) return { text: 'One cell. It dies in B5 and leaves debris there. <b>Tap B3 again to fire.</b>', cell: B3 };
    if (sel === B1 || sel === C1 || sel === B2) return { text: 'Touch the red, or the cell right under it, and all of it comes down now, into the lift. Not this one. <b>Tap B3.</b>', cell: B3 };
    if (game.view === 'noon') return { text: 'Left alone, the red picks up B2 and B3 and reaches the lift tower: two days with no income. Make it smaller. <b>Tap B3.</b>', cell: B3 };
    return { text: 'Red is PRIMED: at noon it comes down by itself, with any red beside it. <b>Tap Noon view</b> to see where it will go.', button: 'btn-noonview' };
  }
  if (game.view === 'noon') return { text: 'Now the Bowl brings 2, not 3, and they die on the debris in B5, two cells above the lift. <b>Press NOON</b> and watch.', button: 'btn-noon' };
  return { text: 'You never fired at the red. You took away what it would pick up. <b>Press NOON</b> and watch it stop short of the lift.', button: 'btn-noon' };
}

function tomorrowState() {
  const t = cloneState(game.state);
  openResort(t, 'sun', game.buried);
  night(t, stormMap(game.storm));
  return t;
}

// ---- drawing ------------------------------------------------------------------------

const board = $('board');
const cells = [];

function buildBoard() {
  for (let i = 0; i < N; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cell';
    b.dataset.cell = cellName(i);
    b.style.gridColumn = String(colOf(i) + 1);
    b.style.gridRow = String(rowOf(i) < STEEP ? rowOf(i) + 1 : rowOf(i) + 2);
    b.addEventListener('click', () => tapCell(i));
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') setHover(i); });
    b.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') setHover(null); });
    board.appendChild(b);
    cells.push(b);
  }
  const divider = document.createElement('div');
  divider.className = 'divider';
  board.appendChild(divider);
}

function setHover(i) {
  const next = i !== null && game.phase === 'dawn' && game.view === 'board' && canFire(game.state, i) ? i : null;
  if (next === game.hover) return;
  game.hover = next;
  render();
}

// what the board shows right now: a board state, maybe a slide on top
function scene() {
  if (game.anim) {
    const { pre, post, log, front } = game.anim;
    const mixed = cloneState(pre);
    for (let i = 0; i < N; i++) {
      if (rowOf(i) <= front) {
        mixed.snow[i] = post.snow[i];
        mixed.debris[i] = post.debris[i];
        mixed.forest[i] = post.forest[i];
      }
    }
    const reached = (feat) => log.flow.some((f, i) => f > 0 && MOUNTAIN.feat[i] === feat && rowOf(i) <= front);
    mixed.towerDown = reached('W') ? post.towerDown : pre.towerDown;
    mixed.lodgeHit = pre.lodgeHit || reached('L');
    const buried = game.buried.slice();
    for (const k of log.buried) if (MOUNTAIN.runs[k].some((i) => log.flow[i] > 0 && rowOf(i) <= front) && !buried.includes(k)) buried.push(k);
    return { state: mixed, slide: log, front, dashed: false, buried, forecast: true };
  }
  if (game.phase === 'dawn' && game.view === 'tomorrow') {
    const { t } = todayWouldPay(game.state, game.buried);
    if (!t.lodgeHit) return { state: tomorrowState(), slide: null, buried: [], forecast: false, tomorrow: true };
    return { state: game.state, slide: previewNoon(game.state), dashed: true, front: 99, buried: game.buried, forecast: false };
  }
  if (game.phase === 'dawn' && game.view === 'noon') {
    const log = previewNoon(game.state);
    return { state: game.state, slide: log, dashed: true, front: 99, buried: game.buried.concat(log ? log.buried : []), forecast: true };
  }
  const shown = game.phase === 'dawn' ? (game.hover !== null ? game.hover : game.selected) : null;
  if (shown !== null) {
    const log = previewSlide(game.state, [shown]);
    return { state: game.state, slide: log, dashed: true, front: 99, buried: game.buried.concat(log.buried), forecast: true };
  }
  const closedAtNoon = game.phase === 'result' && game.trace ? game.trace.log.buried : [];
  return { state: game.state, slide: game.trace ? game.trace.log : null, dashed: false, front: 99, buried: game.buried.concat(closedAtNoon), forecast: game.phase === 'dawn' };
}

function drawCell(i, sc, forecast) {
  const s = sc.state;
  const r = rowOf(i);
  const f = MOUNTAIN.feat[i];
  const cls = ['cell'];
  let html = `<span class="name">${cellName(i)}</span>`;
  const b = cells[i];
  b.dataset.snow = r < STEEP ? String(s.snow[i]) : '';
  b.dataset.debris = r < STEEP ? '' : String(s.debris[i]);
  if (r < STEEP) {
    const snow = s.snow[i];
    cls.push(`snow${snow}`);
    if (snow) html += `<span class="label">${snow >= RULES.primed ? 'PRIMED' : 'loaded'}</span>`;
    const dc = colOf(MOUNTAIN.fall[i]) - colOf(i);
    html += dc === 0 ? '<span class="arrow">▾</span>' : `<span class="arrow side ${dc > 0 ? 'right' : 'left'}">${dc > 0 ? '↘' : '↙'}</span>`;
    if (forecast && forecast[i]) html += `<span class="flake">${'❄'.repeat(forecast[i])}</span>`;
    if (sc.tomorrow && game.stormSteps[i]) cls.push('fresh');
    else if (!sc.tomorrow && !game.anim && game.fresh && game.fresh[i] && !game.shots.length && game.phase === 'dawn') cls.push('fresh');
    const shot = game.shots.indexOf(i);
    if (shot >= 0 && !sc.tomorrow) html += `<span class="mark">${shot + 1}</span>`;
    if (game.selected === i && game.phase === 'dawn') {
      cls.push('selected');
      if (s.charges > 0) html += '<span class="go">tap to fire</span>';
    }
    if (sc.pulse === i) cls.push('pulse');
  } else {
    const closed = RUN_KEYS.includes(f) && sc.buried.includes(f);
    if (RUN_KEYS.includes(f)) {
      cls.push('dark', `run-${f}`);
      if (closed) cls.push('closed');
      html += `<span class="label">${RUNS[f].name.toUpperCase()}<span class="sub">${closed ? 'closed' : money(RUNS[f].income)}</span></span>`;
    } else if (f === 'T') {
      if (s.forest[i]) { cls.push('dark', 'forest'); html += '<span class="label">▲▲▲<span class="sub">forest</span></span>'; }
      else { cls.push('flat'); html += '<span class="label">▁▁▁<span class="sub">flattened</span></span>'; }
    } else if (f === 'W') {
      cls.push('dark', 'lift');
      if (s.towerDown === RULES.towerDownDays) { cls.push('struck'); html += '<span class="label">LIFT HIT</span>'; }
      else if (s.towerDown > 0) { cls.push('out'); html += '<span class="label">LIFT OUT</span>'; }
      else html += '<span class="label">LIFT<span class="sub">tower</span></span>';
    } else if (f === 'L') {
      cls.push('dark', 'lodge');
      if (s.lodgeHit) { cls.push('struck'); html += '<span class="label">LODGE HIT</span>'; }
      else html += '<span class="label">LODGE</span>';
    }
    if (s.debris[i]) html += `<span class="debris">${'<i></i>'.repeat(s.debris[i])}</span>`;
  }
  const log = sc.slide;
  if (log) {
    if (log.released.includes(i)) { cls.push('rel'); if (sc.dashed) cls.push('dashed'); }
    if (log.flow[i] > 0 && r <= sc.front) {
      const hit = f === 'W' || f === 'L';
      const stop = log.stops.includes(i) && !hit;
      cls.push('has-badge');
      if (game.anim && r === sc.front) cls.push('front');
      html += `<span class="badge${sc.dashed ? ' dashed' : ''}${hit ? ' hit' : ''}${stop ? ' stop' : ''}">${log.flow[i]}</span>`;
    }
  }
  b.className = cls.join(' ');
  b.innerHTML = html;
}

function render() {
  const app = $('app');
  const s = game.state;
  const def = dawnDef();
  app.dataset.phase = game.phase;
  app.dataset.mode = game.mode;
  app.dataset.dawn = dawnTitle();
  game.stormSteps = stormMap(game.storm);

  const summary = game.phase === 'summary';
  const intro = game.phase === 'intro';
  $('intro').hidden = !intro;
  $('boardwrap').hidden = summary || intro;
  $('note').hidden = summary || intro;
  $('bottom').hidden = summary || intro;
  $('dawnpanel').classList.toggle('off', game.phase !== 'dawn' && game.phase !== 'busy');
  $('resultpanel').classList.toggle('off', game.phase !== 'result');
  $('summary').hidden = !summary;

  // header
  $('title').textContent = summary || intro ? 'Powder Keg' : dawnTitle();
  $('subtitle').textContent = summary || intro ? 'plain prototype' : game.mode === 'teach' ? `teaching ${game.index + 1} of ${TEACHING.length} · retry allowed` : `run ${game.index + 1} of ${RUN.storms.length} · no retry`;
  $('bank').textContent = game.mode === 'run' && !intro ? `Bank ${money(game.bank)}` : '';
  if (intro) return;
  if (summary) { drawSummary(); return; }

  const hasForecast = Boolean(game.storm);
  const tip = coach();
  if (tip) game.lastTip = tip.text;
  // while a coached charge or noon is running, the coach's last line stays up
  const held = game.phase === 'busy' && game.lastTip ? game.lastTip : null;
  $('note').innerHTML = tip ? tip.text : held || (game.mode === 'teach' ? `${def.note} <b>${def.goal}</b>` : RUN.notes[game.index]);
  for (const id of ['btn-back', 'btn-noon', 'btn-noonview']) $(id).classList.toggle('pulse', Boolean(tip && tip.button === id));

  // board
  const sc = scene();
  sc.pulse = tip && tip.cell !== undefined ? tip.cell : null;
  const forecast = sc.forecast && hasForecast ? game.stormSteps : null;
  for (let i = 0; i < N; i++) drawCell(i, sc, forecast);
  // the line above the board says which board this is: today's (with tonight's forecast), noon, or tomorrow
  const viewing = game.phase === 'dawn' ? game.view : 'board';
  const view = viewing === 'board' ? '' : viewing === 'noon' ? 'noonview' : 'tomorrow';
  // the board jolts when a slide reaches the lift tower or the lodge
  const jolt = game.anim && game.anim.log.flow.some((f, i) => f > 0 && rowOf(i) === game.anim.front && 'WL'.includes(MOUNTAIN.feat[i]));
  board.className = jolt ? `${view} jolt` : view;
  const caption = $('caption');
  caption.className = view;
  caption.textContent = viewing === 'noon' ? 'NOON VIEW: noon as the board stands'
    : viewing === 'tomorrow' ? (sc.tomorrow ? 'TOMORROW’S DAWN if you press Noon now' : 'NO TOMORROW: noon reaches the lodge')
      : `❄ Tonight: ${hasForecast ? stormText(game.storm) : 'clear'}`;

  if (game.phase === 'result') { drawResult(); return; }

  // dawn controls
  const busy = game.phase === 'busy';
  $('status').innerHTML = statusText();
  $('charges').innerHTML = Array.from({ length: RULES.chargesPerDawn }, (_, k) => `<i class="${k < s.charges ? '' : 'spent'}"></i>`).join('');
  $('charges').dataset.left = String(s.charges);
  $('btn-back').disabled = busy || !game.history.length;
  const allowed = views();
  for (const [id, view] of [['btn-noonview', 'noon'], ['btn-tomorrow', 'tomorrow']]) {
    const btn = $(id);
    btn.hidden = !allowed.includes(view);
    btn.disabled = busy;
    btn.setAttribute('aria-pressed', String(game.view === view));
  }
  $('btn-noon').disabled = busy || Boolean(game.justOpened);
}

function drawResult() {
  const r = game.result;
  $('runs').innerHTML = RUN_KEYS.map((k) => {
    const open = r.open.includes(k);
    return `<span class="pill ${k}${open ? '' : ' shut'}">${RUNS[k].name} ${open ? `+${money(RUNS[k].income)}` : 'closed'}</span>`;
  }).join('');
  $('resulttext').innerHTML = `<span class="big">Today: ${money(r.income)}.</span> ${r.lines.join(' ')}`;
  const retryBtn = $('btn-retry');
  const nextBtn = $('btn-next');
  retryBtn.hidden = game.mode !== 'teach';
  if (game.mode === 'teach') {
    nextBtn.textContent = game.index + 1 < TEACHING.length ? `Next: ${TEACHING[game.index + 1].title}` : `Next: the run (Dawn ${RUN.firstDawn})`;
    // a missed goal makes Retry the main button
    retryBtn.classList.toggle('primary', !r.goalMet);
    nextBtn.classList.toggle('primary', Boolean(r.goalMet));
  } else {
    nextBtn.classList.add('primary');
    const last = game.state.lodgeHit || game.index + 1 >= RUN.storms.length;
    nextBtn.textContent = last ? 'See how the run went' : `Night falls. On to Dawn ${RUN.firstDawn + game.index + 1}`;
  }
}

function drawSummary() {
  const possible = FULL_DAY * RUN.storms.length;
  const lost = game.runLog.find((d) => d.lodgeLost);
  const doomed = game.result && game.result.lostEarlier;
  $('sumlodge').textContent = lost ? `The lodge was lost at ${lost.title}${doomed ? `: decided at ${doomed.title}, on a ${money(doomed.income)} day` : ''}.` : 'The lodge stands.';
  $('sumlodge').className = lost ? 'lost' : '';
  $('sumbank').textContent = `Banked ${money(game.bank)} of ${money(possible)} possible.`;
  let rows = '';
  for (let d = 0; d < RUN.storms.length; d++) {
    const day = game.runLog[d];
    const title = `Dawn ${RUN.firstDawn + d}`;
    if (!day) { rows += `<span>${title}</span><span>not played</span><span class="money">–</span>`; continue; }
    const what = day.lodgeLost ? '<span class="lost">lodge hit</span>' : day.towerOut ? '<span class="lost">lift out</span>' : day.open.length === RUN_KEYS.length ? 'every run open' : day.open.length ? `${list(day.open.map((k) => RUNS[k].name))} open` : 'no run open';
    rows += `<span>${title}</span><span>${what} · charges: ${day.shots.map(cellName).join(', ') || 'none'}</span><span class="money">${money(day.income)}</span>`;
  }
  $('sumdays').innerHTML = rows;
  $('sumbest').textContent = `${money(possible)} is every run open on all ${RUN.storms.length} days. On this mountain the most any plan can bank with the lodge standing is ${money(RUN.bestBank)}.`;
}

// ---- wiring ----------------------------------------------------------------------------

buildBoard();
$('btn-start').addEventListener('click', () => startTeaching(0));
$('btn-back').addEventListener('click', takeBack);
$('btn-noonview').addEventListener('click', () => toggleView('noon'));
$('btn-tomorrow').addEventListener('click', () => toggleView('tomorrow'));
$('btn-noon').addEventListener('click', pressNoon);
$('btn-next').addEventListener('click', next);
$('btn-retry').addEventListener('click', retry);
$('btn-again').addEventListener('click', startRun);
$('btn-restart').addEventListener('click', () => startTeaching(0));
// no pinch or double-tap zoom, no long-press menu: taps are the whole interface
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => e.preventDefault());
// ?start=2, ?start=3 or ?start=run opens on a later dawn (for testing; the game has no menu)
const startAt = new URLSearchParams(location.search).get('start');
if (startAt === 'run') startRun();
else if (startAt) startTeaching(Math.min(TEACHING.length, Math.max(1, Number(startAt) || 1)) - 1);
else {
  // first screen: what the game is, in four lines
  game.state = teachingState(TEACHING[0]);
  game.phase = 'intro';
  render();
}
