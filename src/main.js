// Tidewright: game shell. Wires input, undo, progress and UI to the rules
// engine (sim.js) and the diorama (scene.js).
import * as THREE from 'three';
import { LEVELS, CHAPTERS } from '../data/levels.js';
import { initialState, cloneState, step, shellsFor } from './sim.js';
import { Diorama } from './scene.js';
import { getProgress, recordWin, isUnlocked } from './progress.js';

const HYSTERESIS = 0.12; // tide levels past the halfway point before a step commits
const $ = (id) => document.getElementById(id);

const canvas = $('view');
// MSAA is cheap on a GPU but halves the frame rate on software renderers, so skip it there.
function softwareGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software/i.test(name);
  } catch {
    return false;
  }
}
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !softwareGL(), powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
// If frames run slow for a couple of seconds, render fewer pixels.
const perf = { frames: 0, time: 0 };
function guardFrameRate(dt) {
  perf.frames++;
  perf.time += dt;
  if (perf.time < 2) return;
  const fps = perf.frames / perf.time;
  perf.frames = perf.time = 0;
  // Two slow windows in a row, so a one-off hitch (loading, a resize) doesn't count.
  perf.slow = fps < 45 ? (perf.slow || 0) + 1 : 0;
  if (perf.slow >= 2 && pixelRatio > 0.75) {
    perf.slow = 0;
    pixelRatio = Math.max(0.75, pixelRatio * 0.8);
    renderer.setPixelRatio(pixelRatio);
    resize();
  }
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
const diorama = new Diorama(renderer);

const game = {
  screen: 'menu',
  index: 0,
  level: null,
  state: null,
  history: [],
  pending: null,
  drag: null,
  moonTide: 0,
  water: 0,
  flash: 0,
  resultTimer: 0,
};

function loadLevel(index) {
  game.index = index;
  game.level = LEVELS[index];
  game.state = initialState(game.level);
  game.history = [];
  game.pending = null;
  game.drag = null;
  game.moonTide = game.water = game.state.tide;
  game.resultTimer = 0;
  diorama.build(game.level);
  resize();
  refreshHud();
}

function startLevel(index) {
  loadLevel(index);
  showScreen('play');
}

function showScreen(name) {
  game.screen = name;
  $('menu').hidden = name !== 'menu';
  $('result').hidden = name !== 'result';
  $('hud').hidden = name === 'menu';
  if (name === 'menu') buildMenu();
}

// ---- Rules glue -------------------------------------------------------

function applyStep(d) {
  const { state, events } = step(game.level, game.state, d);
  if (state === game.state) return false;
  game.state = state;
  for (const e of events) {
    if (e.type === 'turn' && e.moves === game.level.budget) game.flash = 0.5;
    if (e.type === 'storm') game.flash = 1;
  }
  if (state.status !== 'play') finishAttempt();
  refreshHud();
  return true;
}

// Move the logical tide toward a continuous moon position, one step at a time.
function driveTo(target) {
  while (game.state.status === 'play' && target >= game.state.tide + 0.5 + HYSTERESIS) if (!applyStep(1)) break;
  while (game.state.status === 'play' && target <= game.state.tide - 0.5 - HYSTERESIS) if (!applyStep(-1)) break;
}

function beginAction() {
  game.pending = cloneState(game.state);
}

function endAction() {
  const p = game.pending;
  game.pending = null;
  if (!p) return;
  const s = game.state;
  if (p.tide !== s.tide || p.moves !== s.moves || p.status !== s.status) game.history.push(p);
  refreshHud();
}

function finishAttempt() {
  if (game.drag) endDrag();
  game.resultTimer = game.state.status === 'won' ? 1.3 : 1.0;
  if (game.state.status === 'won') {
    recordWin(game.level.id, shellsFor(game.level, game.state.moves), game.state.moves);
  }
}

function undo() {
  if (game.drag || !game.history.length) return;
  game.state = game.history.pop();
  game.resultTimer = 0;
  if (game.screen === 'result') showScreen('play');
  refreshHud();
}

function restart() {
  loadLevel(game.index);
  showScreen('play');
}

function nudge(d) {
  if (game.screen !== 'play' || game.state.status !== 'play' || game.drag) return;
  beginAction();
  applyStep(d);
  endAction();
}

// ---- Pointer: drag the moon (grab it, or drag anywhere on the sky/sea) ----

function endDrag() {
  if (!game.drag) return;
  try { canvas.releasePointerCapture(game.drag.id); } catch { /* already released */ }
  game.drag = null;
  canvas.classList.remove('dragging');
  endAction();
}

canvas.addEventListener('pointerdown', (e) => {
  if (game.screen !== 'play' || game.state.status !== 'play') return;
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add('dragging');
  beginAction();
  // Grabbing the moon itself puts it under the cursor; elsewhere the drag is relative.
  const w = diorama.screenToWorld(e.clientX, e.clientY, canvas.clientWidth, canvas.clientHeight);
  const mp = diorama.trackPoint(game.moonTide);
  const onMoon = Math.hypot(w.x - mp.x, w.y - mp.y) < 0.8;
  const t0 = onMoon ? game.moonTide : game.state.tide;
  game.drag = { id: e.pointerId, x0: e.clientX, t0 };
});

canvas.addEventListener('pointermove', (e) => {
  const d = game.drag;
  if (!d || d.id !== e.pointerId) return;
  const t = THREE.MathUtils.clamp(d.t0 + (e.clientX - d.x0) / diorama.pxPerTide(), 0, game.level.maxTide);
  game.moonTide = t;
  driveTo(t);
});

canvas.addEventListener('pointerup', (e) => { if (game.drag?.id === e.pointerId) endDrag(); });
canvas.addEventListener('pointercancel', (e) => { if (game.drag?.id === e.pointerId) endDrag(); });

// ---- Keyboard -----------------------------------------------------------

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (game.screen === 'menu') {
    if (k === 'enter' || k === ' ') { e.preventDefault(); startLevel(firstOpenLevel()); }
    else if (k === 'escape') showScreen(game.state.status === 'play' ? 'play' : 'result');
    return;
  }
  if (k === 'arrowright' || k === 'd' || k === 'arrowup' || k === 'w') { e.preventDefault(); nudge(1); }
  else if (k === 'arrowleft' || k === 'a' || k === 'arrowdown' || k === 's') { e.preventDefault(); nudge(-1); }
  else if (k === 'z') { e.preventDefault(); undo(); }
  else if (k === 'r') { e.preventDefault(); restart(); }
  else if (k === 'escape') showScreen('menu');
  else if ((k === 'enter' || k === ' ') && game.screen === 'result' && game.state.status === 'won') { e.preventDefault(); next(); }
});

function next() {
  if (game.index + 1 < LEVELS.length) startLevel(game.index + 1);
  else showScreen('menu');
}

$('btn-undo').onclick = undo;
$('btn-restart').onclick = restart;
$('btn-levels').onclick = () => showScreen('menu');
$('result-undo').onclick = undo;
$('result-retry').onclick = restart;
$('result-next').onclick = next;
$('result-levels').onclick = () => showScreen('menu');

// ---- UI -----------------------------------------------------------------

function refreshHud() {
  const { level, state } = game;
  if (!level) return;
  $('level-name').textContent = `${level.id}  ${level.name}`;
  $('level-hint').textContent = level.hint;
  const pips = $('storm-pips');
  pips.innerHTML = '';
  for (let i = 0; i < level.budget; i++) {
    const p = document.createElement('span');
    p.className = 'pip' + (i < state.moves ? ' used' : i === level.budget - 1 ? ' last' : '');
    pips.appendChild(p);
  }
  const left = level.budget - state.moves;
  $('storm-left').textContent = left === 1 ? '1 tide' : `${left} tides`;
  const dir = state.dir > 0 ? 'Flood tide → boats drift in' : state.dir < 0 ? '← Ebb tide: boats drift out' : 'Slack water';
  $('tide-dir').textContent = `Tide ${state.tide}/${level.maxTide} · ${dir}`;
  $('btn-undo').disabled = game.history.length === 0;
}

function showResult() {
  const { level, state } = game;
  const won = state.status === 'won';
  $('result-title').textContent = won ? 'Safe in harbour' : state.reason === 'storm' ? 'The storm broke' : 'Mast snapped';
  $('result-text').textContent = won
    ? `Home in ${state.moves} ${state.moves === 1 ? 'tide' : 'tides'} (par ${level.par}).`
    : state.reason === 'storm'
      ? 'The tide turned once too often. Undo, or try a route with fewer turns.'
      : 'The water rose until the mast hit the arch. Undo and let the boat clear it first.';
  const shells = won ? shellsFor(level, state.moves) : 0;
  $('result-shells').innerHTML = won ? [1, 2, 3].map((i) => `<span class="${i <= shells ? '' : 'off'}">\u{1F41A}</span>`).join('') : '';
  $('result-next').hidden = !won;
  $('result-undo').hidden = won;
  showScreen('result');
  if (won) $('result-next').focus(); else $('result-undo').focus();
}

function firstOpenLevel() {
  const prog = getProgress();
  const i = LEVELS.findIndex((l) => !prog[l.id]);
  return i === -1 ? 0 : i;
}

const UPCOMING = [
  { name: 'Locks', note: 'gates that trap a water level' },
  { name: 'Currents', note: 'streams that push floating boats' },
  { name: 'Twin Moons', note: 'two tides combine' },
];

function buildMenu() {
  const prog = getProgress();
  const root = $('chapters');
  root.innerHTML = '';
  CHAPTERS.forEach((ch, ci) => {
    const sec = document.createElement('section');
    sec.className = 'chapter';
    sec.innerHTML = `<h3>${ci + 1}. ${ch.name}</h3><div class="grid"></div>`;
    const grid = sec.querySelector('.grid');
    ch.levels.forEach((li) => {
      const lv = LEVELS[li];
      const open = isUnlocked(LEVELS, li);
      const p = prog[lv.id];
      const b = document.createElement('button');
      b.className = 'cell' + (open ? '' : ' locked');
      b.disabled = !open;
      b.innerHTML = `<span class="num">${lv.id}</span><span>${lv.name}</span><span class="mini">${p ? '\u{1F41A}'.repeat(p.shells) : ''}</span>`;
      b.onclick = () => startLevel(li);
      grid.appendChild(b);
    });
    root.appendChild(sec);
  });
  UPCOMING.forEach((ch, i) => {
    const sec = document.createElement('section');
    sec.className = 'chapter';
    sec.innerHTML = `<h3>${CHAPTERS.length + i + 1}. ${ch.name}<small>coming soon: ${ch.note}</small></h3>`;
    sec.style.opacity = 0.5;
    root.appendChild(sec);
  });
}

// ---- Loop ---------------------------------------------------------------

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  if (game.level) diorama.resize(w, h);
}
window.addEventListener('resize', resize);

let last = performance.now();
function frame(now) {
  const raw = (now - last) / 1000;
  const dt = Math.min(0.05, raw);
  last = now;
  if (raw < 0.5) guardFrameRate(raw);
  if (!game.drag) game.moonTide += (game.state.tide - game.moonTide) * Math.min(1, dt * 8);
  game.water += (game.moonTide - game.water) * Math.min(1, dt * 6);
  game.flash = Math.max(0, game.flash - dt * 2.5);
  if (game.state.status === 'lost' && game.state.reason === 'storm' && Math.random() < dt * 1.2) game.flash = 0.8;
  if (game.resultTimer > 0) {
    game.resultTimer -= dt;
    if (game.resultTimer <= 0 && game.screen === 'play') showResult();
  }
  const s = game.state, lv = game.level;
  const storm = s.status === 'lost' && s.reason === 'storm' ? 1 : 0.015 + 0.5 * (s.moves / lv.budget);
  diorama.update(dt, {
    moonTide: game.moonTide,
    water: game.water,
    boats: s.boats,
    storm,
    flash: game.flash,
    dragging: Boolean(game.drag),
  });
  diorama.render();
  requestAnimationFrame(frame);
}

// Read-only hooks for automated playtests (no effect on play).
window.tidewright = {
  get state() { return cloneState(game.state); },
  get screen() { return game.screen; },
  get level() { return game.level.id; },
  moonScreen() {
    const p = diorama.trackPoint(game.moonTide);
    const v = diorama.view;
    return { x: ((p.x - v.x0) / (v.x1 - v.x0)) * canvas.clientWidth, y: ((v.y1 - p.y) / (v.y1 - v.y0)) * canvas.clientHeight };
  },
  pxPerTide: () => diorama.pxPerTide(),
};

// Straight into play: time to playable is judged, and the level select is one key away.
startLevel(firstOpenLevel());
requestAnimationFrame((t) => {
  last = t;
  frame(t);
  // Tell the OpenGame host the game is playable, when it provides the hook.
  window.og?.ready?.();
});
