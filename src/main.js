import { makeWorld } from './world.js';
import { Sea } from './sim.js';
import { ChartRenderer } from './render.js';
import { MoonInput } from './input.js';
import { SeaSound } from './audio.js';

const canvas = document.getElementById('sea');
const titleEl = document.getElementById('title');
const t0 = performance.now();

const FULL = 0.9;          // a hollow this full of water comes alive, and stays alive
const BAND = 0.1;          // height of one chart band

let world, sea;
const view = { time: 0, moonX: 0, moonY: 0, pull: 0, moonRadius: 0.036, hint: 1, band: BAND, life: [0, 0, 0] };
const alive = [false, false, false];
const sound = new SeaSound();
const renderer = new ChartRenderer(canvas);
const input = new MoonInput(canvas, () => sound.start());
input.onKey = (code) => {
  if (code === 'KeyM') sound.toggleMute();
  if (code === 'KeyR') restart();
};

function layout() {
  const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
  const fills = sea ? Array.from(sea.poolFill) : null;
  world = makeWorld(w / h);
  sea = new Sea(world);
  if (fills) sea.reset(fills.map((f, i) => (alive[i] ? Math.max(f, 1) : f)));
  renderer.setWorld(world);
  renderer.resize(w, h, window.devicePixelRatio || 1);
  if (!input.placed) { input.x = world.moonStart.x / world.width; input.y = world.moonStart.y / world.height; }
  sea.moon.x = input.x * world.width; sea.moon.y = input.y * world.height;
}

function restart() {
  alive.fill(false); view.life.fill(0);
  sea.reset();
  titleEl.classList.remove('show');
  sound.clearNotes();
}

let needLayout = false;
window.addEventListener('resize', () => { needLayout = true; });

let hintFade = 1, titleTimer = 0;
function advance(dt) {
  if (needLayout) { needLayout = false; layout(); }
  const mx = input.x * world.width, my = input.y * world.height;
  sea.step(dt, mx, my, input.pulling);
  view.time += dt;
  view.moonX = mx; view.moonY = my; view.pull = sea.moon.pull;
  if (input.everHeld) hintFade = Math.max(0, hintFade - dt * 1.5);
  view.hint = hintFade;

  for (let i = 0; i < world.hollows.length; i++) {
    if (!alive[i] && sea.poolFill[i] >= FULL) {
      alive[i] = true;
      sound.sing(i);
      if (i === 0 && !titleTimer) { titleEl.classList.add('show'); titleTimer = 9; }
    }
    if (alive[i]) view.life[i] = Math.min(1, view.life[i] + dt / 3.2);
  }
  if (titleTimer > 0) { titleTimer -= dt; if (titleTimer <= 0) { titleTimer = -1; titleEl.classList.remove('show'); } }
  sound.update(sea, dt);
}

// --- frame loop --------------------------------------------------------------
const perf = { frames: 0, slow: 0, lastTimes: [], firstFrameMs: null, simMs: 0, drawMs: 0 };
let last = 0, running = true, manual = false;
function frame(now) {
  if (!running) return;
  requestAnimationFrame(frame);
  if (manual) return;
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
  last = now;
  const a = performance.now();
  advance(dt);
  const b = performance.now();
  renderer.draw(sea, view);
  const c = performance.now();
  perf.simMs += (b - a - perf.simMs) * 0.05; perf.drawMs += (c - b - perf.drawMs) * 0.05;
  if (perf.firstFrameMs === null) perf.firstFrameMs = c - t0;
  perf.frames++;
  perf.lastTimes.push(dt * 1000); if (perf.lastTimes.length > 1200) perf.lastTimes.shift();
  // if the machine cannot keep up, give up some sharpness before giving up smoothness
  if (perf.frames > 30) {
    perf.slow = dt > 1 / 45 ? perf.slow + 1 : Math.max(0, perf.slow - 0.5);
    if (perf.slow > 24) { perf.slow = 0; renderer.easeOff(); }
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { sound.sleep(); last = 0; } else sound.wake();
});

layout();
requestAnimationFrame(frame);

// For tools/verify.mjs and for poking at it from the console.
window.tidewright = {
  get sea() { return sea; }, get world() { return world; }, view, perf, sound, input, alive, renderer,
  // step exactly one frame of `dt` seconds with the animation loop held (for frame-exact capture)
  stepFrame(dt = 1 / 60) { manual = true; advance(dt); renderer.draw(sea, view); },
  resume() { manual = false; last = 0; },
  restart,
};
