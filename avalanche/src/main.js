// Powder Keg, one dawn (Dawn 3), as an avalanche you can see and hear.
// The rules module decides everything that happens; this file is the page:
// taps, the three charges, noon, the result, and the staging of the slide.

import * as THREE from 'three';
import {
  COLS, ROWS, STEEP, MOUNTAIN, RUNS, RUN_KEYS, FULL_DAY, RULES,
  cloneState, canFire, fireCharge, previewSlide, noonStarts, openResort,
} from '../../src/rules.js';
import { TEACHING, teachingState } from '../../src/content.js';
import { surf, surfLift, rayToBoard, smooth } from './terrain.js';
import { createWorld, rng, SNOW_LOOK } from './world.js';
import { planSlide } from './slideplan.js';
import { createSlideFx } from './slidefx.js';
import { createPreview } from './preview.js';
import { createAudio } from './audio.js';

const DAWN = TEACHING[2]; // Dawn 3, unchanged
const params = new URLSearchParams(location.search);
const CAPTURE = params.has('capture'); // a test drives the clock frame by frame; no live sound
const TOWER = MOUNTAIN.feat.indexOf('W');
const ABOVE_TOWER = TOWER - COLS;
const SLOW = 0.55; // how far time stretches for the last cells above the tower

const $ = (id) => document.getElementById(id);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---- renderer, scene ---------------------------------------------------------------
const canvas = $('view');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  $('failed').hidden = false;
  throw err;
}
const MAX_RATIO = 2;
let pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_RATIO);
renderer.setPixelRatio(pixelRatio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.3, 500);
const world = createWorld(scene);
const fx = createSlideFx(scene, world);
const preview = createPreview(scene, world);
world.onLight = () => fx.setLight(world.sunColor, world.horizon);
fx.setLight(world.sunColor, world.horizon);

let now = 0; // the game's clock, in seconds
const audio = createAudio(() => now, { silent: CAPTURE });
const rand = rng(5);

// ---- small timing tools: everything runs on the game clock ----------------------------
const waiting = [];
const wait = (seconds) => new Promise((done) => waiting.push({ at: now + seconds, done }));
const tweens = [];
const tween = (seconds, step, shape = ease) => new Promise((done) => { step(0); tweens.push({ t0: now, seconds, step, shape, done }); });
function runClock() {
  for (let k = tweens.length - 1; k >= 0; k--) {
    const tw = tweens[k];
    const f = clamp01((now - tw.t0) / tw.seconds);
    tw.step(tw.shape(f));
    if (f >= 1) { tweens.splice(k, 1); tw.done(); }
  }
  for (let k = waiting.length - 1; k >= 0; k--) if (now >= waiting[k].at) waiting.splice(k, 1)[0].done();
}

// ---- the game ---------------------------------------------------------------------------
const game = {
  state: teachingState(DAWN),
  phase: 'dawn', // dawn | busy | noon | result
  selected: -1,
  hover: -1,
  shots: [],
  buried: [],
  day: null,
  slides: [], // what was shown, for the tests: { kind, starts, log }
  dawnTime: 0,
  tod: 0,
};

const status = (html) => { $('status').innerHTML = html; };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// one sentence for what a slide does, straight from the rules' log
function describe(log) {
  if (log.lodge) return { text: 'it reaches the lodge', bad: true };
  if (log.tower) return { text: 'it hits the lift', bad: true };
  if (log.buried.length) return { text: `it buries the ${log.buried.map((k) => RUNS[k].name).join(' and ')} run`, bad: true };
  if (log.stops.includes(ABOVE_TOWER)) return { text: 'it stops one cell above the lift', bad: false };
  return { text: 'it stops short', bad: false };
}

function refreshHud() {
  const left = game.state.charges;
  const pips = $('charges').querySelectorAll('i');
  pips.forEach((p, k) => p.classList.toggle('used', k >= left));
  $('charges').setAttribute('aria-label', `${plural(left, 'charge')} left`);
  $('noon').classList.toggle('ready', game.phase === 'dawn' && left === 0);
  document.body.classList.toggle('busy', game.phase === 'busy');
  document.body.classList.toggle('cinema', game.phase === 'noon' || game.phase === 'result');
}

function idleStatus() {
  const left = game.state.charges;
  if (game.shots.length === 0) return status('Tap coloured snow to see its slide. Tap it again to fire a charge.');
  if (left === 0) return status('No charges left. <b>Press Noon.</b>');
  return status(`${plural(left, 'charge')} left. Tap the red to see what noon will do.`);
}

function showPreview(i, pinned) {
  const log = previewSlide(game.state, [i]);
  preview.show(log, pinned ? i : -1, game.state);
  const what = describe(log);
  const primed = game.state.snow[i] >= RULES.primed;
  const lead = primed ? `At noon ${plural(log.mass, 'cell')} let${log.mass === 1 ? 's' : ''} go` : `${plural(log.mass, 'cell')} would slide`;
  const body = `: <span class="${what.bad ? 'bad' : 'good'}">${what.text}</span>.`;
  const tail = !pinned || game.state.charges === 0 ? '' : primed ? ' Tap again to fire it now.' : ' Tap again to fire.';
  status(lead + body + tail);
}

function select(i) {
  game.selected = i;
  if (i < 0) { preview.clear(); idleStatus(); return; }
  showPreview(i, true);
}

function tapCell(i) {
  if (game.phase !== 'dawn') return;
  if (i < 0 || i >= STEEP * COLS) { select(-1); return; }
  if (!canFire(game.state, i)) {
    select(-1);
    status('Settled snow: nothing there to set off.');
    return;
  }
  if (game.selected === i) {
    if (game.state.charges > 0) { fire(i); return; }
    status('No charges left. <b>Press Noon.</b>');
    return;
  }
  audio.play('tick', game.state.snow[i] >= RULES.primed ? 0.8 : 1);
  select(i);
}

// ---- slides on screen ------------------------------------------------------------------------
const runs = [];
const _p = V3();
const _v = V3();
function burst(u, v, n, o = {}) {
  for (let k = 0; k < n; k++) {
    const uu = u + (rand() - 0.5) * (o.spread ?? 0.7);
    const vv = v + (rand() - 0.5) * (o.spread ?? 0.7);
    surf(uu, vv, _p);
    surf(uu, vv + 0.3, _v).sub(_p).normalize().multiplyScalar((o.speed ?? 1) * (0.5 + rand()));
    _v.x += (rand() - 0.5) * (o.side ?? 1.2);
    _v.y += o.up ?? 0.6;
    _p.y += 0.3 + rand() * 0.4;
    fx.puff(_p, _v, { life: (o.life ?? 1.8) * (0.7 + rand() * 0.6), size0: o.size0 ?? 0.6, size1: (o.size1 ?? 2.4) * (0.75 + rand() * 0.5), alpha: o.alpha ?? 0.55, soot: o.soot ?? 0, drag: o.drag ?? 1.4, rise: o.rise ?? 0.4 });
  }
}

function startSlide(plan, opts = {}) {
  const run = fx.begin(plan, (cell) => {
    world.hideSlab(cell);
    burst((cell % COLS) + 0.5, Math.floor(cell / COLS) + 0.5, 7, { speed: 1.4, size0: 0.8, size1: 2.8, alpha: 0.6, up: 0.9 });
  });
  run.time = 0;
  run.scale = 1;
  run.next = 0;
  run.opts = opts;
  run.finished = new Promise((done) => { run.resolve = done; });
  runs.push(run);
  return run;
}

let shake = 0;
let liftLevel = 0.55; // how loud the lift is in the mix right now
function setLift(level, rate = 1, slew = 0.25) { liftLevel = level; audio.play('lift', level, rate, slew); }

function slideEvent(run, e) {
  const u = (e.cell % COLS) + 0.5;
  const v = Math.floor(e.cell / COLS) + 0.5;
  if (e.type === 'release') {
    if (e.pickup || e.spread) { audio.play('crack', e.pickup ? 0.45 : 0.6); shake += 0.12; }
  } else if (e.type === 'enter') {
    burst(u, v - 0.3, 2 + e.size, { speed: 1.6, size1: 2.6 });
  } else if (e.type === 'trees') {
    world.shakeTrees(e.cell, 1);
    if (e.flatten) world.flattenTrees(e.cell);
    for (let k = 0; k < 4; k++) audio.play('clack', 0.3, 900 + rand() * 900);
    burst(u, v, 6, { speed: 0.5, up: 1.1, size1: 1.8, alpha: 0.6 });
  } else if (e.type === 'bury') {
    world.setRunClosed(e.run, true);
  } else if (e.type === 'tower') {
    world.lift.hit();
    shake += 1.5;
    audio.play('duck', 0.3, 2.6);
    audio.play('impact', 1);
    audio.play('metal', 1);
    setLift(0.9, 0.08, 0.45); // the motor runs down
    after(0.12, () => audio.play('groan', 1.3, 1));
    after(1.9, () => setLift(0, 0.05, 0.3));
    if (navigator.vibrate) navigator.vibrate([60, 40, 120]);
    burst(u, v, 10, { speed: 2.5, size1: 3.2, alpha: 0.65, up: 1.2 });
  } else if (e.type === 'lodge') {
    shake += 1.5;
    audio.play('impact', 1);
    burst(u, v, 12, { speed: 2, size1: 3.4, alpha: 0.7, up: 1.3 });
  } else if (e.type === 'stop') {
    // the dense snow stops; the powder rolls on a little and hangs
    burst(u, v + 0.3, 5 + e.size * 3, { speed: 1.6 + e.size * 0.5, size1: 3.0 + e.size * 0.4, alpha: 0.55, life: 2.6, drag: 1.1, up: 0.5 });
    audio.play('settle', 0.05 + 0.03 * Math.min(4, run.plan.log.mass), 2.4);
  }
}
const after = (seconds, fn) => { wait(seconds).then(fn); };

let rumbleSent = -1;
let rumbleTick = 0;
function updateSlides(dt) {
  let mass = 0;
  let moving = 0;
  for (let k = runs.length - 1; k >= 0; k--) {
    const run = runs[k];
    run.time += dt * run.scale;
    fx.update(run, run.time, dt * run.scale);
    const events = run.plan.events;
    while (run.next < events.length && events[run.next].t <= run.time) slideEvent(run, events[run.next++]);
    fx.emitFromRun(run, run.time, dt * run.scale, rand);
    fx.updateCloud(run, run.time, rand);
    // the roar holds while the front is still running, and dies when it stops
    run.peak = Math.max(run.peak || 0, run.mass);
    mass += Math.max(run.mass, run.frontSpeed > 0.3 ? run.peak * 0.85 : 0);
    moving += run.moving;
    if (run.marks) for (let m = run.marks.length - 1; m >= 0; m--) if (run.done || run.time >= run.marks[m].t) run.marks.splice(m, 1)[0].done();
    if (run.done) { fx.finish(run); runs.splice(k, 1); run.resolve(); }
  }
  // the rumble follows the snow in motion; blocks knock as they tumble
  rumbleTick += dt;
  if (rumbleTick > 0.03) {
    const level = Math.round(mass * 20) / 20;
    if (level !== rumbleSent) { audio.play('rumble', level, Math.min(1, level / 2)); rumbleSent = level; }
    if (moving > 0) {
      const knocks = Math.min(0.7, rumbleTick * (3 + moving * 0.22));
      if (rand() < knocks) audio.play('clack', 0.1 + 0.2 * rand() * Math.min(1, mass / 2 + 0.4), 320 + rand() * 900);
    }
    rumbleTick = 0;
  }
  shake += mass * dt * (0.5 + cameraNear * 1.6);
}

// ---- the charge -----------------------------------------------------------------------------
const flashTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.3, 'rgba(255,220,150,0.8)'); grad.addColorStop(1, 'rgba(255,160,60,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true }));
flash.visible = false;
flash.renderOrder = 30;
scene.add(flash);
const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
ring.visible = false;
ring.renderOrder = 6;
scene.add(ring);

function detonate(i) {
  const u = (i % COLS) + 0.5;
  const v = Math.floor(i / COLS) + 0.5;
  const thick = SNOW_LOOK[game.state.snow[i]]?.thick ?? 0.3;
  surfLift(u, v, 0.4, flash.position);
  surfLift(u, v, 0.1, ring.position);
  ring.lookAt(surfLift(u, v, 3, _p));
  flash.visible = ring.visible = true;
  tween(0.45, (k) => {
    flash.scale.setScalar(lerp(1.2, 5.5, Math.min(1, k * 3)));
    flash.material.opacity = 1 - k;
    ring.scale.setScalar(lerp(0.3, 2.6, k));
    ring.material.opacity = 0.9 * (1 - k);
    $('flash').style.opacity = (0.3 * Math.max(0, 1 - k * 2.5)).toFixed(3);
  }, (t) => 1 - (1 - t) * (1 - t)).then(() => { flash.visible = ring.visible = false; });
  // black smoke up, snow out
  burst(u, v, 6, { spread: 0.25, speed: 0.3, side: 0.6, up: 2.6, size0: 0.5, size1: 1.9, alpha: 0.75, soot: 0.85, life: 1.7, drag: 1.6, rise: 0.9 });
  burst(u, v, 9, { spread: 0.5, speed: 1.4, side: 3.2, up: 1.6, size0: 0.5, size1: 2.2, alpha: 0.7, life: 1.3, drag: 2.2 });
  shake += 0.75 + thick;
  audio.play('thump', 1);
  if (navigator.vibrate) navigator.vibrate(45);
}

async function fire(i) {
  const before = cloneState(game.state);
  const log = fireCharge(game.state, i); // the rules change the state and say what happened
  if (!log) return;
  game.phase = 'busy';
  game.selected = -1;
  preview.clear();
  game.shots.push(i);
  for (const k of log.buried) if (!game.buried.includes(k)) game.buried.push(k);
  game.slides.push({ kind: 'charge', starts: [i], log });
  refreshHud();
  const what = describe(log);
  status(`Charge ${game.shots.length}: ${plural(log.mass, 'cell')}…`);
  detonate(i);
  const plan = planSlide(before, log, [i], fx.resting);
  const towerShot = log.tower;
  if (towerShot) await wait(0.12);
  const run = startSlide(plan);
  if (towerShot) await stageTowerSlide(plan, run, { noon: false });
  else await run.finished;
  status(`Charge ${game.shots.length}: ${plural(log.mass, 'cell')}, <span class="${what.bad ? 'bad' : 'good'}">${what.text}</span>.`);
  if (game.state.towerDown || game.state.lodgeHit) {
    // nothing left to save: the day is decided
    await wait(0.6);
    return noon(true);
  }
  game.phase = 'dawn';
  refreshHud();
  await wait(1.4);
  if (game.phase === 'dawn' && game.selected < 0 && game.hover < 0) idleStatus();
}

// ---- the camera ---------------------------------------------------------------------------------
const pose = { pos: V3(0, 20, 30), look: V3(), fov: 34 };
let overview = { pos: V3(), look: V3(), fov: 34 };
let cameraNear = 0; // 0 in the overview, 1 down by the tower: how hard a slide shakes the camera
let cameraDriver = null; // (dt) => void while a sequence owns the camera
let resultSettled = false; // the camera has moved clear of the result card
const probe = new THREE.PerspectiveCamera();

// The whole board, as large as it fits between what the page puts above and below it.
function fit(topInset, bottomInset) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const fov = h > w ? 33 : 30;
  const el = (30 * Math.PI) / 180;
  const dir = V3(0, Math.sin(el), Math.cos(el));
  const pts = [];
  for (const u of [0, COLS]) for (const v of [-0.35, 0, STEEP, ROWS, ROWS + 0.25]) pts.push(surfLift(u, v, v < STEEP ? 0.5 : 0, V3()));
  pts.push(world.lift.towerBase.clone().add(V3(0, world.lift.towerHeight + 0.2, 0)));
  const safe = { x0: -1 + 12 / w, x1: 1 - 12 / w, y0: -1 + (2 * bottomInset) / h, y1: 1 - (2 * topInset) / h };
  const target = surf(COLS / 2, 3.5, V3());
  probe.fov = fov;
  probe.aspect = w / h;
  probe.near = 0.3; probe.far = 500;
  probe.updateProjectionMatrix();
  const extent = (d) => {
    probe.position.copy(target).addScaledVector(dir, d);
    probe.lookAt(target);
    probe.updateMatrixWorld();
    const e = { x0: 9, x1: -9, y0: 9, y1: -9 };
    for (const p of pts) { _p.copy(p).project(probe); e.x0 = Math.min(e.x0, _p.x); e.x1 = Math.max(e.x1, _p.x); e.y0 = Math.min(e.y0, _p.y); e.y1 = Math.max(e.y1, _p.y); }
    return e;
  };
  let d = 40;
  for (let pass = 0; pass < 4; pass++) {
    let lo = 8; let hi = 160;
    for (let k = 0; k < 22; k++) {
      d = (lo + hi) / 2;
      const e = extent(d);
      if (e.x1 - e.x0 <= safe.x1 - safe.x0 && e.y1 - e.y0 <= safe.y1 - safe.y0) hi = d; else lo = d;
    }
    d = hi;
    const e = extent(d);
    // slide the target so the board sits in the middle of the free part of the screen
    const half = d * Math.tan((fov * Math.PI) / 360);
    const right = V3().setFromMatrixColumn(probe.matrixWorld, 0);
    const up = V3().setFromMatrixColumn(probe.matrixWorld, 1);
    target.addScaledVector(right, ((e.x0 + e.x1) / 2 - (safe.x0 + safe.x1) / 2) * half * probe.aspect);
    target.addScaledVector(up, ((e.y0 + e.y1) / 2 - (safe.y0 + safe.y1) / 2) * half);
  }
  return { pos: target.clone().addScaledVector(dir, d), look: target.clone(), fov };
}
let resultView = null; // the same, clear of the result card
function fitOverview() {
  const h = window.innerHeight;
  overview = fit(Math.max(0, $('top').getBoundingClientRect().bottom - 16), Math.max(0, h - $('bar').getBoundingClientRect().top - 18));
  const card = $('result').getBoundingClientRect();
  // in a wide window the card is off to the side and the mountain keeps its size
  const beside = window.innerWidth >= 700 && window.innerWidth >= h;
  resultView = fit($('mute').getBoundingClientRect().bottom + 6, beside ? 20 : card.height + 26);
}

function setPose(p) { pose.pos.copy(p.pos); pose.look.copy(p.look); pose.fov = p.fov; }
function mixPose(a, b, k, out = pose) {
  out.pos.lerpVectors(a.pos, b.pos, k);
  out.look.lerpVectors(a.look, b.look, k);
  out.fov = lerp(a.fov, b.fov, k);
  return out;
}
const clonePose = (p) => ({ pos: p.pos.clone(), look: p.look.clone(), fov: p.fov });

function applyCamera(dt) {
  if (cameraDriver) cameraDriver(dt);
  else if (game.phase === 'dawn' || game.phase === 'busy') setPose(overview);
  else if (game.phase === 'result' && resultSettled) setPose(resultView);
  shake = Math.min(2.2, shake) * Math.exp(-dt * 5.5);
  const s = shake * 0.16 * (0.35 + cameraNear * 0.65);
  camera.position.copy(pose.pos);
  camera.position.x += Math.sin(now * 53.1) * s;
  camera.position.y += Math.sin(now * 61.7 + 1.3) * s;
  camera.position.z += Math.sin(now * 47.3 + 2.1) * s * 0.6;
  if (camera.fov !== pose.fov) { camera.fov = pose.fov; camera.updateProjectionMatrix(); }
  camera.lookAt(pose.look);
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  fitOverview();
}

// ---- noon ----------------------------------------------------------------------------------------
const setWhite = (a) => { $('white').style.opacity = a.toFixed(3); };

// The camera goes down to the lift and watches the Bowl's slide come at it.
// Used at noon, and for a charge that takes the lift out.
async function stageTowerSlide(plan, run, { noon: isNoon }) {
  const tongue = plan.tongues.find((t) => t.cells.includes(ABOVE_TOWER - COLS)) || plan.tongues[0];
  const hit = plan.log.tower;
  const lastCell = tongue.last;
  const margin = hit ? 0 : Math.floor(TOWER / COLS) - Math.floor(lastCell / COLS); // 1: dies in the cell above the tower
  const tApron = plan.top[ABOVE_TOWER - COLS]; // the front reaches the apron
  const from = clonePose(pose);
  // down in the valley below the lift, looking up the Bowl through a long lens:
  // the tower stands in the lower part of the picture and the slide comes straight at it
  const portrait = window.innerHeight > window.innerWidth;
  const base = world.lift.towerBase;
  const low = {
    pos: V3(base.x - 1.3, base.y + 1.1, base.z + 10.5),
    look: surfLift(1.5, 4.5, 1.6, V3()),
    fov: portrait ? 47 : 33,
  };
  // after the powder clears: from high on the west side, looking across the fall
  // line, where the bare snow between the debris and the tower can be seen
  const sideLook = surfLift(1.5, hit ? 6.85 : 6.25, 0.4, V3());
  const side = {
    pos: V3(base.x - (portrait ? 10.5 : 9), base.y + (portrait ? 8.2 : 7), sideLook.z + 1.2),
    look: sideLook,
    fov: portrait ? 42 : 28,
  };
  const SWOOP = 1.3;
  let settled = 0;
  const stage = { reveal: false, t: 0 };
  cameraDriver = (dt) => {
    if (stage.reveal) {
      // the quiet after: a slow push in on the tower
      stage.t += dt;
      const k = Math.min(1, stage.t / 7);
      pose.pos.lerpVectors(side.pos, side.look, 0.12 * k);
      pose.look.copy(side.look);
      pose.fov = side.fov;
      return;
    }
    const k = ease(run.time / SWOOP);
    pose.pos.lerpVectors(from.pos, low.pos, k);
    pose.pos.y += Math.sin(k * Math.PI) * 1.0; // a shallow arc on the way down
    pose.look.lerpVectors(from.look, low.look, k);
    pose.fov = lerp(from.fov, low.fov, k);
    cameraNear = k;
    if (k >= 1) {
      settled += dt;
      pose.pos.z -= Math.min(1.4, settled * 0.22); // creep in while it all comes down
    }
  };

  // the lift goes under the roar as the slide grows
  after(Math.max(0, tApron - 0.9), () => setLift(0.3, 1, 0.4));

  // time stretches as the front crosses the last cells above the tower
  waitSlide(run, tApron + plan.cross[ABOVE_TOWER - COLS] * 0.3).then(() => tween(0.5, (k) => { run.scale = lerp(1, SLOW, k); }));

  if (hit) {
    const tHit = plan.events.find((e) => e.type === 'tower').t;
    await waitSlide(run, tHit + 0.22);
    tween(0.6, (k) => { run.scale = lerp(SLOW, 1, k); });
    // the cloud swallows it
    await tween(0.45, (k) => setWhite(0.97 * k));
    audio.play('settle', 0.12, 3.2);
    audio.play('wind', 0.5, 0.8);
    await wait(1.5);
    stage.reveal = true;
    // the powder thins on a tower that is still standing, just: then the cable parts and it goes
    after(0.35, () => audio.play('groan', 1.0, 0.8));
    after(1.25, () => { audio.play('snap', 0.9); shake += 0.6; world.lift.fall(); });
    after(2.25, () => {
      audio.play('thud', 1); shake += 1.2;
      const top = world.lift.towerTop;
      for (let k = 0; k < 8; k++) fx.puff(_p.set(top.x + (rand() - 0.5) * 2, top.y + 0.3, top.z + (rand() - 0.5) * 2), _v.set((rand() - 0.5) * 2.5, 1.2, (rand() - 0.5) * 2.5), { life: 1.8, size0: 0.7, size1: 2.8, alpha: 0.6, drag: 1.6 });
      for (let k = 0; k < 5; k++) after(0.15 + k * 0.11 + rand() * 0.05, () => audio.play('clack', 0.25, 1400 + rand() * 1200));
      if (navigator.vibrate) navigator.vibrate(120);
    });
    after(2.6, () => audio.play('wind', 1.5, 1.6)); // what is left: wind
    after(4.4, () => audio.play('groan', 0.6, 0.25));
    await tween(1.5, (k) => setWhite(0.97 * (1 - k)));
    await wait(3.6);
  } else {
    const tIn = plan.top[lastCell];
    await waitSlide(run, tIn + plan.stopDur[lastCell] * 0.42);
    // the snow has stopped up there, but the powder rolls on over the tower
    const peak = margin <= 1 ? 0.97 : 0.8;
    tween(0.8, (k) => { run.scale = lerp(SLOW, 1, k); });
    setLift(0, 1, 0.25);
    audio.play('wind', 0.15, 0.3);
    await tween(0.7, (k) => setWhite(peak * k));
    await waitSlide(run, tongue.tStop - 0.15); // the roar dies in the white
    await wait(margin <= 1 ? 1.25 : 0.8); // and for a moment there is nothing
    // the lift is heard before it is seen: the motor, and a chair clattering over the tower
    setLift(0.75, 1, 0.9);
    after(0.35, () => audio.play('clank', 1.1));
    await wait(0.55);
    stage.reveal = true;
    await tween(2.3, (k) => setWhite(peak * (1 - k)));
    await wait(2.0);
  }
  await run.finished;
  // back up to the whole mountain
  const back = clonePose(pose);
  cameraDriver = null;
  await tween(1.7, (k) => { mixPose(back, overview, k); cameraNear = 1 - k; });
  cameraNear = 0;
  cameraDriver = null;
  if (!isNoon) setLift(hit ? 0 : 0.55, hit ? 0.05 : 1, 0.6);
  audio.play('wind', 1, 1.5);
}
const waitSlide = (run, t) => new Promise((done) => { run.marks = run.marks || []; run.marks.push({ t, done }); });

async function noon(decided = false) {
  if (game.phase !== 'dawn' && !decided) return;
  game.phase = 'noon';
  game.selected = -1;
  preview.clear();
  refreshHud();
  fpsLog.recording = true;
  fpsLog.frames = [];
  const before = cloneState(game.state);
  const starts = noonStarts(before);
  const day = openResort(game.state, 'sun', game.buried); // the rules: the noon slide, then what opens
  game.day = day;
  if (day.noonLog) game.slides.push({ kind: 'noon', starts, log: day.noonLog });

  // the light comes round to noon and the mountain goes quiet
  const tod0 = game.tod;
  audio.play('wind', 0.3, 1.0);
  setLift(decided ? 0 : 0.4, decided ? 0.05 : 1, 0.8);
  const from = clonePose(pose);
  const watch = clonePose(overview);
  if (day.noonLog) {
    // lean in towards the red band
    const band = starts.reduce((acc, i) => acc.add(surf((i % COLS) + 0.5, Math.floor(i / COLS) + 0.5, V3())), V3()).multiplyScalar(1 / starts.length);
    watch.look.lerp(band, 0.55);
    watch.pos.lerp(band, 0.3);
  }
  cameraDriver = () => {};
  await tween(decided ? 1.6 : 2.8, (k) => {
    game.tod = lerp(tod0, 1, k);
    mixPose(from, watch, k);
  });
  if (!day.noonLog) {
    await wait(decided ? 0.4 : 1.2);
    const back = clonePose(pose);
    await tween(0.8, (k) => mixPose(back, overview, k));
    cameraDriver = null;
    return showResult();
  }
  audio.play('wind', 0.08, 0.25);
  setLift(0.22, 1, 0.3);
  await wait(0.85); // the silence before noon

  // the red band cracks across the ridge
  audio.play('crack', 1);
  shake += 0.5;
  tween(0.3, (k) => world.gapeCracks(k), (t) => t);
  await wait(0.5);

  const plan = planSlide(before, day.noonLog, starts, fx.resting);
  const run = startSlide(plan);
  const bowl = plan.top[ABOVE_TOWER - COLS] !== Infinity; // is anything coming down at the lift?
  if (bowl) await stageTowerSlide(plan, run, { noon: true });
  else { await run.finished; await wait(0.8); const back = clonePose(pose); await tween(1.2, (k) => mixPose(back, overview, k)); cameraDriver = null; }
  showResult();
}

function showResult() {
  const day = game.day;
  const s = game.state;
  game.phase = 'result';
  fpsLog.recording = false;
  const noonLog = day.noonLog;
  let headline;
  let detail;
  const good = day.income > 0 && !s.towerDown && !s.lodgeHit;
  if (s.lodgeHit) {
    headline = 'The lodge is gone.';
    detail = 'A slide reached it. The season ends here.';
  } else if (s.towerDown) {
    headline = 'The lift is down.';
    detail = `${noonLog && noonLog.tower ? `The noon slide reached the tower with ${noonLog.flow[TOWER]} still in it.` : 'Your charge brought the slide down on the tower.'} No lift, no skiers: nothing today, nothing tomorrow.`;
  } else {
    const bowlStop = noonLog ? noonLog.stops.find((i) => i % COLS === TOWER % COLS) : undefined;
    const gap = bowlStop === undefined ? 0 : Math.floor(TOWER / COLS) - Math.floor(bowlStop / COLS);
    headline = day.income === FULL_DAY ? 'The lift is turning. Every run is open.' : 'The lift is turning.';
    detail = gap === 1 ? 'The noon slide died one cell above the tower.' : gap > 1 ? `The noon slide died ${gap} cells above the tower.` : 'Nothing came down at noon.';
    if (day.closed.length) detail += ` ${day.closed.map((k) => RUNS[k].name).join(' and ')} is buried and stays shut today.`;
  }
  $('headline').textContent = headline;
  $('detail').textContent = detail;
  $('runs').innerHTML = RUN_KEYS.map((k) => {
    const open = day.open.includes(k);
    const why = s.lodgeHit ? 'closed' : s.towerDown ? 'no lift' : 'buried';
    return `<li class="${k}${open ? '' : ' shut'}"><i></i>${RUNS[k].name}<b>${open ? `$${RUNS[k].income}k` : why}</b></li>`;
  }).join('');
  $('total').innerHTML = `<b>$${day.income}k</b> of $${FULL_DAY}k today`;
  $('result').className = `show ${good ? 'good' : 'bad'}`;
  refreshHud();
  // lift the mountain clear of the card, so the tower can still be seen
  fitOverview();
  resultSettled = false;
  const back = clonePose(pose);
  cameraDriver = () => {};
  tween(0.9, (k) => mixPose(back, resultView, k)).then(() => { cameraDriver = null; resultSettled = true; });
  if (good) {
    setLift(0.6, 1, 0.8);
    audio.play('wind', 0.8, 1.5);
    after(0.35, () => audio.play('till', day.income / FULL_DAY));
  } else {
    audio.play('wind', 1.1, 2);
  }
}

function retry() {
  if (game.phase !== 'result') return;
  $('result').className = '';
  resultSettled = false;
  setWhite(0);
  game.state = teachingState(DAWN);
  game.phase = 'dawn';
  game.selected = -1;
  game.hover = -1;
  game.shots = [];
  game.buried = [];
  game.day = null;
  game.slides = [];
  game.dawnTime = 0;
  game.tod = 0;
  runs.length = 0;
  fx.reset();
  world.setSnow(game.state.snow);
  world.lift.reset();
  world.resetTrees(game.state.forest);
  for (const k of RUN_KEYS) world.setRunClosed(k, false);
  world.setTimeOfDay(0);
  cameraDriver = null;
  cameraNear = 0;
  shake = 0;
  setPose(overview);
  setLift(0.55, 1, 0.4);
  audio.play('wind', 1, 0.5);
  audio.play('rumble', 0, 0);
  audio.play('tick', 1.2);
  refreshHud();
  idleStatus();
}

// ---- input ----------------------------------------------------------------------------------------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function cellAt(x, y) {
  ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = rayToBoard(ray.ray.origin, ray.ray.direction);
  if (!hit || hit.u < 0 || hit.u >= COLS || hit.v < 0 || hit.v >= ROWS) return -1;
  return Math.floor(hit.v) * COLS + Math.floor(hit.u);
}
let press = null;
canvas.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary) return;
  press = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerup', (e) => {
  audio.unlock();
  if (!press || press.id !== e.pointerId) return;
  const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y);
  press = null;
  if (moved > 14) return;
  tapCell(cellAt(e.clientX, e.clientY));
});
canvas.addEventListener('pointercancel', () => { press = null; });
// a mouse previews what it points at; a tap pins the preview
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || game.phase !== 'dawn') return;
  const i = cellAt(e.clientX, e.clientY);
  const cell = i >= 0 && i < STEEP * COLS && canFire(game.state, i) ? i : -1;
  canvas.style.cursor = cell >= 0 ? 'pointer' : 'default';
  if (cell === game.hover) return;
  game.hover = cell;
  if (game.selected >= 0) return;
  if (cell >= 0) showPreview(cell, false); else { preview.clear(); idleStatus(); }
});
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType !== 'mouse') return;
  game.hover = -1;
  if (game.phase === 'dawn' && game.selected < 0) { preview.clear(); idleStatus(); }
});
$('noon').addEventListener('click', () => { audio.unlock(); noon(); });
$('retry').addEventListener('click', () => { audio.unlock(); retry(); });
$('mute').addEventListener('click', () => {
  audio.unlock();
  const on = !audio.muted;
  audio.setMuted(on);
  $('mute').setAttribute('aria-pressed', String(on));
  $('mute').setAttribute('aria-label', on ? 'Turn sound on' : 'Mute sound');
});
// nothing on the page should zoom, scroll, select or open a menu
for (const type of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart']) document.addEventListener(type, (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);

// ---- the frame --------------------------------------------------------------------------------------
const fpsLog = { recording: false, frames: [], gl: '' };
let slow = 0;
let cool = 0;
function frame(dt, realMs) {
  now += dt;
  runClock();
  if (game.phase === 'dawn' || game.phase === 'busy') {
    // the sun climbs a little with every charge, and slowly by itself
    game.dawnTime += dt;
    const target = Math.min(0.6, 0.02 + 0.16 * game.shots.length + 0.003 * game.dawnTime);
    game.tod += (target - game.tod) * Math.min(1, dt * 0.9);
  }
  world.setTimeOfDay(game.tod);
  updateSlides(dt);
  world.update(now, dt);
  preview.update(now);
  fx.updatePuffs(dt);
  applyCamera(dt);
  renderer.render(scene, camera);

  if (fpsLog.recording && realMs) fpsLog.frames.push(realMs);
  // if the phone cannot keep up, draw fewer pixels (there are no settings to ask)
  if (!CAPTURE && realMs) {
    slow = slow * 0.95 + realMs * 0.05;
    cool -= 1;
    if (slow > 24 && cool < 0 && pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio - 0.25);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      cool = 90;
    }
  }
}

// start
world.setSnow(game.state.snow);
world.resetTrees(game.state.forest);
world.lift.onClank = () => { if (liftLevel > 0.02) audio.play('clank', Math.min(1.3, liftLevel * 1.6)); };
resize();
setPose(overview);
refreshHud();
idleStatus();
audio.play('wind', 1, 0.4);
audio.play('lift', liftLevel, 1, 0.4);
{
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  fpsLog.gl = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
}

if (CAPTURE) {
  frame(0, 0);
} else {
  let last = performance.now();
  const loop = (time) => {
    const ms = time - last;
    last = time;
    frame(Math.min(0.05, Math.max(0, ms / 1000)), ms);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

// What the tests look at and drive.
window.__pk = {
  game, world, fx, audio, fpsLog, runs,
  capture: CAPTURE,
  step: (dt = 1 / 30) => frame(dt, 0),
  now: () => now,
  pixelRatio: () => pixelRatio,
  // where a cell is on the screen, in CSS pixels
  cellPoint: (i) => {
    const thick = i < STEEP * COLS ? SNOW_LOOK[game.state.snow[i]].thick : 0;
    surfLift((i % COLS) + 0.5, Math.floor(i / COLS) + 0.5, thick, _p).project(camera);
    return { x: ((_p.x + 1) / 2) * window.innerWidth, y: ((1 - _p.y) / 2) * window.innerHeight };
  },
  cellAt,
};
