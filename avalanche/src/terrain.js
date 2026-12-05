// The shape of the mountain: board coordinates to world positions.
// Board coordinates are (u, v): u runs across the lanes (0..5, lane A at 0..1),
// v runs down the fall line (0..7, the ridge at 0, the valley at 7). A cell's
// centre is (column + 0.5, row + 0.5). Everything that sits or moves on the
// mountain asks `surf` where the snow is, so cells, slides and props agree.

import * as THREE from 'three';
import { COLS, ROWS, STEEP } from '../../src/rules.js';

export const CELL_W = 2.0; // world width of a lane
const ROW_STEEP = 2.25; // slope length of a start row
const ROW_APRON = 2.05; // slope length of an apron row

const V_MIN = -3.5;
const V_MAX = 16;
const DV = 0.05;

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// slope angle (degrees below horizontal) along the fall line
function slopeDeg(v) {
  if (v < -0.5) return lerp(52, -36, smooth(-0.5, -1.15, v)); // over the crest and down the far side
  if (v < 0) return lerp(41, 52, smooth(0, -0.5, v)); // the headwall above the top row
  if (v < 3.3) return 41;
  if (v < 5.0) return lerp(41, 13, smooth(3.3, 5.0, v)); // the slope runs out onto the apron
  if (v < 7.2) return lerp(13, 8, smooth(5.0, 7.2, v));
  return lerp(8, 2, smooth(7.2, 9.5, v));
}
const rowLength = (v) => lerp(ROW_STEEP, ROW_APRON, smooth(3.6, 4.6, v));

const profile = (() => {
  const n = Math.round((V_MAX - V_MIN) / DV) + 1;
  const y = new Float32Array(n);
  const z = new Float32Array(n);
  for (let k = 1; k < n; k++) {
    const v = V_MIN + (k - 0.5) * DV;
    const a = (slopeDeg(v) * Math.PI) / 180;
    const d = rowLength(v) * DV;
    y[k] = y[k - 1] - Math.sin(a) * d;
    z[k] = z[k - 1] + Math.cos(a) * d;
  }
  // put the foot of the board (v = 7) at height 0 and the middle of the board at z = 0
  const at = (arr, v) => {
    const f = (v - V_MIN) / DV;
    const i = Math.min(n - 2, Math.max(0, Math.floor(f)));
    return lerp(arr[i], arr[i + 1], f - i);
  };
  const y7 = at(y, ROWS);
  const zMid = at(z, 3.6);
  for (let k = 0; k < n; k++) { y[k] -= y7; z[k] -= zMid; }
  return { y, z, at };
})();

// cheap repeatable noise
function hash2(a, b) {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
export function noise2(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);
  return lerp(
    lerp(hash2(xi, yi), hash2(xi + 1, yi), sx),
    lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), sx),
    sy,
  );
}

export const worldX = (u) => (u - COLS / 2) * CELL_W;

// 1 on the crest of a rib of the cirque wall, 0 in the gully beside it
export function wallRib(x, v) {
  const bend = 2.2 * noise2(x * 0.16 + 3, v * 0.25);
  const s = Math.sin(x * 0.52 + v * 0.3 + bend);
  return s * s;
}

// height of the ground at board coordinates (u, v)
function height(u, v) {
  const vc = Math.min(V_MAX, Math.max(V_MIN, v));
  const x = worldX(u);
  let y = profile.at(profile.y, vc);
  // the cirque: a shallow bowl across the lanes, walls outside them
  y += 0.012 * x * x * smooth(8.5, 3, v);
  const out = Math.max(0, Math.abs(x) - COLS * CELL_W * 0.5);
  if (out > 0) {
    const wall = lerp(1.0, 0.22, smooth(1.5, 7.5, v));
    y += wall * (0.42 * out + 0.085 * out * out) * (1 - 0.6 * smooth(5, 14, out));
    // ribs of rock run down the walls, with gullies of snow between them
    y += (wallRib(x, v) - 0.42) * Math.min(1.5, out * 0.55) * (0.35 + wall) * 1.5;
    y += (noise2(x * 0.45 + 9, v * 0.8) - 0.4) * Math.min(1.6, out * 0.8) * 0.8;
  }
  // the ridge: jagged rock along the crest, a horn over lane E
  if (v < 0.2) {
    const crest = Math.exp(-((v + 0.85) * (v + 0.85)) / 0.5);
    const horn = Math.exp(-((x - 4.6) * (x - 4.6)) / 5) * 3.4 + Math.exp(-((x + 3.4) * (x + 3.4)) / 9) * 1.5 + Math.exp(-((x - 0.2) * (x - 0.2)) / 3) * 0.7;
    y += crest * (0.3 + horn + (noise2(x * 0.7, 3.1) - 0.3) * 2.0);
  }
  // small facets everywhere, a little stronger off the board
  const onBoard = out === 0 && v >= 0 && v <= ROWS;
  y += (noise2(u * 2.3 + 40, v * 2.3) - 0.5) * (onBoard ? 0.07 : 0.22);
  // the valley floor flattens below the board
  return y;
}

export function surf(u, v, target = new THREE.Vector3()) {
  const vc = Math.min(V_MAX, Math.max(V_MIN, v));
  return target.set(worldX(u), height(u, v), profile.at(profile.z, vc));
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
export function surfNormal(u, v, target = new THREE.Vector3()) {
  const e = 0.08;
  surf(u - e, v, _a);
  surf(u + e, v, _b);
  const du = _b.sub(_a);
  surf(u, v - e, _a);
  surf(u, v + e, _c);
  const dv = _c.sub(_a);
  return target.crossVectors(dv, du).normalize();
}

// a point lifted off the snow along the surface normal
export function surfLift(u, v, lift, target = new THREE.Vector3()) {
  surf(u, v, target);
  surfNormal(u, v, _b);
  return target.addScaledVector(_b, lift);
}

// the fall-line coordinate v of a world z (the profile only ever runs downhill)
export function vFromZ(z) {
  let lo = V_MIN;
  let hi = V_MAX;
  for (let k = 0; k < 18; k++) {
    const mid = (lo + hi) / 2;
    if (profile.at(profile.z, mid) < z) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
export const uFromX = (x) => x / CELL_W + COLS / 2;

// Where a ray meets the snow, in board coordinates; null if it misses.
export function rayToBoard(origin, dir) {
  let prev = 0;
  const p = new THREE.Vector3();
  const above = (t) => {
    p.copy(origin).addScaledVector(dir, t);
    return p.y - height(uFromX(p.x), vFromZ(p.z));
  };
  if (above(0) < 0) return null;
  for (let t = 0.5; t < 160; t += 0.5) {
    if (above(t) < 0) {
      let lo = prev;
      let hi = t;
      for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; if (above(mid) < 0) hi = mid; else lo = mid; }
      above(hi);
      return { u: uFromX(p.x), v: vFromZ(p.z), point: p.clone() };
    }
    prev = t;
  }
  return null;
}

export const cellCentre = (i) => ({ u: (i % COLS) + 0.5, v: Math.floor(i / COLS) + 0.5 });
export const TERRAIN_V = { min: V_MIN, max: V_MAX };
export { COLS, ROWS, STEEP };
