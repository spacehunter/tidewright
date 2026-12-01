// Numbers behind the feel of the sea, measured without a browser.
//   node tools/feel.mjs
// Prints how fast the heap rises, how far it lags a moving Moon, how long the
// sea sloshes after release, how far the shore draws down, and how long the
// first hollow takes to fill. Tune src/sim.js against these, then go and play.
import { makeWorld } from '../src/world.js';
import { Sea } from '../src/sim.js';

const F = 1 / 60;
const fmt = (x, n = 3) => Number(x).toFixed(n);
const overrides = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')).map(([k, v]) => [k, Number(v)]));

function surfaceAt(sea, x, y) {
  const i = Math.min(sea.nx - 1, Math.max(0, Math.floor(x / sea.dx)));
  const j = Math.min(sea.ny - 1, Math.max(0, Math.floor(y / sea.dx)));
  const k = i + j * sea.nx;
  return sea.b[k] + sea.h[k];
}
function peak(sea) {
  let best = -1, bx = 0, by = 0;
  for (let j = 0, k = 0; j < sea.ny; j++) for (let i = 0; i < sea.nx; i++, k++) {
    if (sea.b[k] >= -0.3) continue;
    const s = sea.b[k] + sea.h[k];
    if (s > best) { best = s; bx = (i + 0.5) * sea.dx; by = (j + 0.5) * sea.dx; }
  }
  return { s: best, x: bx, y: by };
}

const world = makeWorld(16 / 9);
console.log(`world ${world.nx}x${world.ny}, sea area ${fmt(world.seaArea)}, hollows`, world.hollows.map((p) => `${p.name}@(${fmt(p.x, 2)},${fmt(p.y, 2)}) cap ${fmt(p.capacity, 4)}`).join('  '));

// 0. cost
{
  const sea = new Sea(world, overrides);
  const t0 = performance.now();
  let steps = 0;
  for (let f = 0; f < 600; f++) steps += sea.step(F, 0.5 + 0.3 * Math.sin(f / 30), 0.5, true);
  const ms = (performance.now() - t0) / 600;
  console.log(`cost: ${fmt(ms, 2)} ms per frame, ${fmt(steps / 600, 1)} substeps per frame (dt ${fmt(sea.dt * 1000, 2)} ms)`);
}

// 1. hold in open water
{
  const sea = new Sea(world, overrides);
  const mx = 0.5, my = 0.5;
  let t90 = null, max = 0, tmax = 0, settle = 0;
  const v0 = sea.stats.volume;
  for (let f = 0; f < 240; f++) {
    sea.step(F, mx, my, true);
    const s = surfaceAt(sea, mx, my);
    if (s > max) { max = s; tmax = f * F; }
    if (f === 239) settle = s;
  }
  for (let f = 0, sea2 = new Sea(world, overrides); f < 240 && t90 === null; f++) {
    sea2.step(F, mx, my, true);
    if (surfaceAt(sea2, mx, my) >= 0.9 * settle) t90 = (f + 1) * F;
  }
  console.log(`hold: heap settles at ${fmt(settle)}, 90% in ${fmt(t90, 2)} s, peaks ${fmt(max)} at ${fmt(tmax, 2)} s (overshoot ${fmt((max / settle - 1) * 100, 0)}%), far sea level ${fmt(sea.stats.seaLevel)}, volume drift ${fmt((sea.stats.volume / v0 - 1) * 100, 4)}%`);
  // release
  let e0 = sea.stats.energy, tQuiet = null, emax = 0;
  for (let f = 0; f < 900; f++) {
    sea.step(F, mx, my, false);
    emax = Math.max(emax, sea.stats.energy);
    if (tQuiet === null && f > 30 && sea.stats.energy < 0.05 * emax) tQuiet = f * F;
  }
  console.log(`release: sloshing dies to 5% in ${fmt(tQuiet ?? 99, 1)} s (peak energy ${fmt(emax, 4)}, held ${fmt(e0, 4)})`);
}

// 2. carry at different speeds
for (const speed of [0.25, 0.5, 0.8, 1.2, 2.0]) {
  const sea = new Sea(world, overrides);
  let x = 0.2; const y = 0.5;
  for (let f = 0; f < 90; f++) sea.step(F, x, y, true);
  const frames = Math.floor(0.6 / speed / F);
  let lag = 0, ph = 0;
  for (let f = 0; f < frames; f++) {
    x += speed * F;
    sea.step(F, x, y, true);
    if (f === frames - 1) { const p = peak(sea); lag = x - p.x; ph = p.s; }
  }
  // let go in mid-stride: how much of the water carries on forward?
  let ahead = 0, behind = 0;
  for (let f = 0; f < 24; f++) sea.step(F, x, y, false);
  for (let j = 0, k = 0; j < sea.ny; j++) for (let i = 0; i < sea.nx; i++, k++) {
    if (sea.b[k] >= -0.3) continue;
    const e = sea.b[k] + sea.h[k]; if (e <= 0.01) continue;
    if ((i + 0.5) * sea.dx > x) ahead += e; else behind += e;
  }
  console.log(`carry at ${speed}/s: heap ${fmt(ph)} high, ${fmt(lag)} behind the Moon; 0.4 s after letting go ${fmt(100 * ahead / (ahead + behind), 0)}% of the raised water is ahead`);
}

// 3. each hollow: park the heap at different distances from the rim, along its channel
for (let n = 0; n < world.hollows.length; n++) {
  const p = world.hollows[n];
  for (const off of n === 0 ? [-p.r * 2, -p.r, -0.03, 0.03, 0.08, 0.14, 0.20] : [-p.r, p.channel - 0.04, p.channel + 0.03, p.channel + 0.1]) {
    const sea = new Sea(world, overrides);
    const mx = p.x + p.nxDir * (p.r + off), my = p.y + p.nyDir * (p.r + off);
    let tFirst = null, tFull = null;
    for (let f = 0; f < 720; f++) {
      sea.step(F, mx, my, true);
      if (tFirst === null && sea.poolFill[n] > 0.02) tFirst = f * F;
      if (tFull === null && sea.poolFill[n] >= 0.9) tFull = f * F;
    }
    const held = sea.poolFill[n];
    for (let f = 0; f < 300; f++) sea.step(F, 0.3, 0.3, false);
    console.log(`${p.name} hollow, Moon ${fmt(off, 2)} off the rim: water arrives ${tFirst === null ? 'never' : fmt(tFirst, 2) + ' s'}, 90% full ${tFull === null ? 'never' : fmt(tFull, 2) + ' s'}, fill while held ${fmt(held, 2)}, kept after leaving ${fmt(sea.poolFill[n], 2)}`);
  }
}

// 4. fling: a run-up toward each hollow, letting go before the rock
for (let n = 0; n < world.hollows.length; n++) {
  const p = world.hollows[n];
  for (const speed of [0.7, 1.0, 1.4]) {
    const sea = new Sea(world, overrides);
    const ex = p.x + p.nxDir * (p.r + p.channel + 0.12), ey = p.y + p.nyDir * (p.r + p.channel + 0.12);
    const run = Math.min(0.8, ex - 0.1);
    let x = ex - run * (p.nxDir < 0 ? 1 : -1) * Math.abs(p.nxDir), y = ey - run * -p.nyDir;
    const sx = ex + p.nxDir * run, sy = ey + p.nyDir * run;
    for (let f = 0; f < 60; f++) sea.step(F, sx, sy, true);
    const frames = Math.floor(run / speed / F);
    for (let f = 0; f < frames; f++) sea.step(F, sx + (ex - sx) * (f + 1) / frames, sy + (ey - sy) * (f + 1) / frames, true);
    let maxFill = 0;
    for (let f = 0; f < 360; f++) { sea.step(F, ex, ey, false); maxFill = Math.max(maxFill, sea.poolFill[n]); }
    void x; void y;
    console.log(`fling at the ${p.name} hollow, ${speed}/s over ${fmt(run, 2)}: fill ${fmt(sea.poolFill[n], 2)}`);
  }
}
