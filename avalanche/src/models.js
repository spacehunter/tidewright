// The shapes of everything that stands or moves on the mountain: people, chalets, the
// lift's towers, chairs and stations, the trees, the snowcat. Each is built here from
// rounded pieces and joined into one mesh (kit.js: mergeSmooth), so a skier has knees and
// a helmet, a chalet has beams and a room behind its windows, and a tree has boughs with
// snow lying on them. Nothing is loaded: it is all made when the page starts.

import * as THREE from 'three';
import { mergeSmooth, place, box, ball, rng, lerp, lean } from './kit.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V3(0, 1, 0);
const P = (p) => (Array.isArray(p) ? V3(p[0], p[1], p[2]) : p);
const B = (w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0) => ({ geo: box(w, h, d), matrix: place(x, y, z, rx, ry, rz), color });
const moved = (parts, matrix) => parts.map((p) => ({ ...p, matrix: p.matrix ? matrix.clone().multiply(p.matrix) : matrix.clone() }));

// a rounded limb from one point to another (the ends are round, so joints need no filling)
function cap(a, b, r, color, sides = 6, ends = 1, sx = 1, sz = 1) {
  a = P(a); b = P(b);
  const dir = V3().subVectors(b, a);
  const len = Math.max(1e-4, dir.length());
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
  return { geo: new THREE.CapsuleGeometry(r, len, ends, sides), matrix: new THREE.Matrix4().compose(V3().addVectors(a, b).multiplyScalar(0.5), q, V3(sx, 1, sz)), color };
}
// a straight round bar from one point to another, thinner at one end if asked
function rod(a, b, r, color, sides = 5, r1 = r) {
  a = P(a); b = P(b);
  const dir = V3().subVectors(b, a);
  const len = Math.max(1e-4, dir.length());
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
  return { geo: new THREE.CylinderGeometry(r1, r, len, sides), matrix: new THREE.Matrix4().compose(V3().addVectors(a, b).multiplyScalar(0.5), q, V3(1, 1, 1)), color };
}
// a square bar from one point to another
function beam(a, b, w, d, color) {
  a = P(a); b = P(b);
  const dir = V3().subVectors(b, a);
  const len = Math.max(1e-4, dir.length());
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
  return { geo: box(w, len, d), matrix: new THREE.Matrix4().compose(V3().addVectors(a, b).multiplyScalar(0.5), q, V3(1, 1, 1)), color };
}
const blob = (x, y, z, sx, sy, sz, color, w = 8, h = 5) => ({ geo: ball(1, w, h), matrix: place(x, y, z, 0, 0, 0, sx, sy, sz), color });
// a smooth sheet over a grid of points: lying snow, a mound, a drift
// (a machine that draws on its processor gets every other line of the grid, the rims kept)
const thin = (v) => (v.length < 9 ? v : v.length < 13 ? [v[0], v[1], v[(v.length - 1) / 2], v[v.length - 2], v[v.length - 1]] : [v[0], v[1], v[3], v[6], v[9], v[11], v[12]]);
function sheet(sv, tv, f, color) {
  if (lean()) { sv = thin(sv); tv = thin(tv); }
  const pos = [];
  const idx = [];
  for (const t of tv) for (const s of sv) { const p = f(s, t); pos.push(p[0], p[1], p[2]); }
  const n = sv.length;
  for (let j = 0; j < tv.length - 1; j++) {
    for (let i = 0; i < n - 1; i++) { const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g, color };
}
const EDGE = [-1, -0.97, -0.88, -0.68, -0.42, -0.16, 0, 0.16, 0.42, 0.68, 0.88, 0.97, 1];
const EDGE_S = [-1, -0.95, -0.75, -0.35, 0, 0.35, 0.75, 0.95, 1];
const rounded = (s, t) => Math.max(0, 1 - s ** 16) ** 0.25 * Math.max(0, 1 - t ** 16) ** 0.25;
const SNOW = 0xf6f9ff;
// snow lying thick on a flat top: a rounded pillow, `w` by `d`, its top `thick` above `y`
function snowPad(w, d, y, thick, x = 0, z = 0, color = SNOW, fine = false) {
  const sv = fine ? EDGE : EDGE_S;
  return sheet(sv, EDGE_S, (s, t) => [x + s * w / 2, y - 0.02 + (thick + 0.02) * rounded(s, t) * (0.86 + 0.14 * Math.sin(s * 4.1 + t * 2.3 + w * 9)), z + t * d / 2], color);
}
// a mound of snow: round, `r` across, `h` high
function mound(x, y, z, r, h, color = SNOW, rz = r) {
  return { geo: new THREE.SphereGeometry(1, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2), matrix: place(x, y, z, 0, 0, 0, r, h, rz), color };
}

// ---- people --------------------------------------------------------------------------------------
const SKIN = 0xf0c09a;
const TROUSERS = 0x2a3352;
const BOOT = 0x5d6274;
const GLOVE = 0x1c1e26;
const SKI = 0x1b1e28;
const TINT = 0xffffff; // takes the instance's colour (shade.js: 'figure')

// a ski: flat, its tip turned up and narrowed
function skiGeo(len = 0.8, w = 0.062) {
  const g = new THREE.BoxGeometry(w, 0.016, len, 1, 1, lean() ? 2 : 8);
  const p = g.getAttribute('position');
  for (let k = 0; k < p.count; k++) {
    let f = Math.min(1, Math.max(0, p.getZ(k) / len + 0.5));
    f = 1 - (1 - f) ** 1.7; // more of the bends near the tip
    const tip = Math.max(0, (f - 0.78) / 0.22);
    p.setZ(k, (f - 0.5) * len - tip * tip * 0.02);
    p.setY(k, p.getY(k) + tip * tip * 0.085);
    p.setX(k, p.getX(k) * (1 - 0.55 * tip ** 3) * (f < 0.03 ? 0.75 : 1));
  }
  g.computeVertexNormals();
  return g;
}
// a pair of skis under a pair of boots; `dir` is the way they point
function skis(parts, ankleX, y, z, dir = V3(0, 0, 1), color = SKI, len = 0.8, w = 0.062) {
  const zAxis = dir.clone().normalize();
  const xAxis = V3(1, 0, 0);
  const yAxis = V3().crossVectors(zAxis, xAxis).normalize();
  for (const sgn of [1, -1]) {
    const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis).setPosition(sgn * ankleX, y, z);
    parts.push({ geo: skiGeo(len, w), matrix: m, color });
    if (!lean()) parts.push({ geo: box(0.05, 0.02, 0.1), matrix: m.clone().multiply(place(0, 0.016, -0.03)), color: 0xc9ced8 }); // the binding
  }
}
// A person from the places of their joints (the right side; the left mirrors it unless
// `j.L` says otherwise). `c`: the colours; `o`: helmet or hat, goggles, poles, a pack.
// a three-sided bar with no ends: a limb on a machine that draws on its processor
function stick(a, b, r, color) {
  a = P(a); b = P(b);
  const dir = V3().subVectors(b, a);
  const len = Math.max(1e-4, dir.length());
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
  return { geo: new THREE.CylinderGeometry(r, r, len, 3, 1, true), matrix: new THREE.Matrix4().compose(V3().addVectors(a, b).multiplyScalar(0.5), q, V3(1, 1, 1)), color };
}
// The same person in about a quarter of the triangles, for a machine that draws on its
// processor: the joints stay where they are, so the pose and the outline are the same.
function leanPerson(j, col, o) {
  const parts = [];
  const at = (name, sgn) => { const p = (sgn < 0 && j.L && j.L[name]) || j[name]; return V3(p[0] * sgn, p[1], p[2]); };
  const foot = (j.footDir || V3(0, 0, 1)).clone().normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), foot);
  for (const sgn of [1, -1]) {
    const ankle = at('ankle', sgn);
    const knee = at('knee', sgn);
    const hand = at('hand', sgn);
    parts.push({ geo: box(0.1, 0.1, 0.19), matrix: new THREE.Matrix4().compose(ankle.clone().addScaledVector(foot, 0.028).add(V3(0, -0.02, 0)), q, V3(1, 1, 1)), color: col.boot });
    parts.push(stick(ankle, knee, 0.058, col.trousers), stick(knee, at('hip', sgn), 0.068, col.trousers));
    parts.push(stick(at('shoulder', sgn), at('elbow', sgn), 0.054, col.jacket), stick(at('elbow', sgn), hand, 0.05, col.jacket));
    if (o.poles) parts.push(stick(at('pole', sgn), hand.clone().add(V3(0, 0.03, 0)), 0.012, 0x30343f));
  }
  const pelvis = P(j.pelvis);
  const neck = P(j.neck);
  const head = P(j.head);
  const spine = V3().subVectors(neck, pelvis);
  const len = spine.length();
  spine.normalize();
  parts.push({ geo: new THREE.CylinderGeometry(0.1, 0.105, len + 0.08, 4), matrix: new THREE.Matrix4().compose(V3().lerpVectors(pelvis, neck, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, spine), V3(1.3, 1, 0.98)), color: col.jacket });
  if (col.hem) parts.push({ geo: new THREE.CylinderGeometry(0.11, 0.11, 0.07, 4, 1, true), matrix: new THREE.Matrix4().compose(pelvis.clone().addScaledVector(spine, 0.0), new THREE.Quaternion().setFromUnitVectors(UP, spine), V3(1.3, 1, 0.98)), color: col.hem });
  parts.push({ geo: ball(0.08, 4, 2), matrix: place(head.x, head.y, head.z), color: SKIN });
  const tilt = j.headTilt || 0;
  parts.push({ geo: new THREE.SphereGeometry(0.094, 4, 2, 0, Math.PI * 2, 0, Math.PI * 0.6), matrix: place(head.x, head.y + 0.008, head.z - 0.008, (o.hat ? -0.18 : -0.3) + tilt), color: o.hat || col.helmet });
  if (o.pack) {
    const back = V3().crossVectors(V3(1, 0, 0), spine).normalize();
    parts.push({ geo: box(0.17, 0.24, 0.12), matrix: new THREE.Matrix4().compose(V3().lerpVectors(pelvis, neck, 0.6).addScaledVector(back, -0.12), new THREE.Quaternion().setFromUnitVectors(UP, spine), V3(1, 1, 1)), color: o.pack });
  }
  return parts;
}
function person(j, c = {}, o = {}) {
  const parts = [];
  const col = { jacket: TINT, trousers: TROUSERS, boot: BOOT, glove: GLOVE, helmet: 0x2a2e3a, goggles: 0xff9a2a, ...c };
  if (lean()) return leanPerson(j, col, o);
  const at = (name, sgn) => { const p = (sgn < 0 && j.L && j.L[name]) || j[name]; return V3(p[0] * sgn, p[1], p[2]); };
  const foot = (j.footDir || V3(0, 0, 1)).clone().normalize();
  const n = o.fine ? 10 : o.coarse ? 6 : 8; // how round the limbs are (coarse: the ones only ever seen small)
  const e = o.fine ? 3 : o.coarse ? 1 : 2;
  for (const sgn of [1, -1]) {
    const ankle = at('ankle', sgn);
    const knee = at('knee', sgn);
    const hip = at('hip', sgn);
    const sh = at('shoulder', sgn);
    const el = at('elbow', sgn);
    const hand = at('hand', sgn);
    const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), foot);
    parts.push({ geo: ball(1, n + 1, o.fine ? 6 : 4), matrix: new THREE.Matrix4().compose(ankle.clone().addScaledVector(foot, 0.028).add(V3(0, -0.018, 0)), q, V3(0.054, 0.062, 0.096)), color: col.boot });
    parts.push(cap(ankle, knee, 0.046, col.trousers, n, e));
    parts.push(cap(knee, hip, 0.056, col.trousers, n, e));
    parts.push(cap(sh, el, 0.044, col.jacket, n, e));
    parts.push(cap(el, hand, 0.039, col.jacket, n, e));
    parts.push({ geo: ball(0.046, n, 4), matrix: place(hand.x, hand.y, hand.z), color: col.glove });
    if (o.poles) {
      const tip = at('pole', sgn);
      parts.push(rod(tip, hand.clone().add(V3(0, 0.03, 0)), 0.009, 0x30343f, 4, 0.012));
      const d = V3().subVectors(hand, tip).normalize();
      parts.push({ geo: new THREE.CylinderGeometry(0.035, 0.035, 0.008, 6), matrix: new THREE.Matrix4().compose(tip.clone().addScaledVector(d, 0.05), new THREE.Quaternion().setFromUnitVectors(UP, d), V3(1, 1, 1)), color: 0xff7a1a });
    }
  }
  const pelvis = P(j.pelvis);
  const neck = P(j.neck);
  const head = P(j.head);
  parts.push(blob(pelvis.x, pelvis.y, pelvis.z, 0.112, 0.085, 0.092, col.trousers, 7, 4));
  const spine = V3().subVectors(neck, pelvis).normalize();
  parts.push(cap(pelvis.clone().addScaledVector(spine, 0.075), neck.clone().addScaledVector(spine, -0.075), 0.098, col.jacket, o.fine ? 12 : 8, o.fine ? 4 : 2, 1.26, 0.94));
  if (col.hem) parts.push(cap(pelvis.clone().addScaledVector(spine, 0.03), pelvis.clone().addScaledVector(spine, 0.05), 0.103, col.hem, 8, 1, 1.24, 0.96));
  parts.push({ geo: ball(0.08, o.fine ? 14 : 9, o.fine ? 9 : 6), matrix: place(head.x, head.y, head.z), color: SKIN });
  const tilt = j.headTilt || 0;
  if (o.hat) {
    // a woolly hat with a bobble
    parts.push({ geo: new THREE.SphereGeometry(0.086, 9, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), matrix: place(head.x, head.y + 0.012, head.z - 0.006, -0.18 + tilt), color: o.hat });
    parts.push({ geo: new THREE.CylinderGeometry(0.089, 0.089, 0.03, 9, 1, true), matrix: place(head.x, head.y + 0.02, head.z - 0.004, -0.18 + tilt), color: o.band || 0xf2f2f2 });
    parts.push({ geo: ball(0.032, 6, 4), matrix: place(head.x, head.y + 0.105, head.z - 0.022), color: o.band || 0xf2f2f2 });
  } else {
    parts.push({ geo: new THREE.SphereGeometry(0.092, o.fine ? 14 : 9, o.fine ? 6 : 4, 0, Math.PI * 2, 0, Math.PI * 0.6), matrix: place(head.x, head.y + 0.006, head.z - 0.008, -0.3 + tilt), color: col.helmet });
    parts.push(blob(head.x, head.y + 0.012, head.z + 0.062, 0.066, 0.03, 0.032, col.goggles, 7, 3));
  }
  if (o.pack) {
    const back = V3().crossVectors(V3(1, 0, 0), spine).normalize(); // out of the back
    const mid = V3().lerpVectors(pelvis, neck, 0.6).addScaledVector(back, -0.12);
    parts.push({ geo: ball(1, 7, 5), matrix: new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(UP, spine), V3(0.095, 0.13, 0.07)), color: o.pack });
  }
  return parts;
}

const POSE = {
  // on skis, knees and hips bent, hands forward, poles trailing
  ski: { ankle: [0.082, 0.088, -0.02], knee: [0.092, 0.245, 0.092], hip: [0.066, 0.4, -0.055], pelvis: [0, 0.405, -0.055], neck: [0, 0.655, 0.085], head: [0, 0.745, 0.125], shoulder: [0.14, 0.6, 0.06], elbow: [0.205, 0.49, 0.125], hand: [0.21, 0.44, 0.26], pole: [0.27, 0.12, -0.3] },
  // standing easy on skis, poles planted
  stand: { ankle: [0.08, 0.088, 0], knee: [0.084, 0.25, 0.025], hip: [0.064, 0.425, 0], pelvis: [0, 0.43, 0], neck: [0, 0.7, 0.01], head: [0, 0.795, 0.022], shoulder: [0.14, 0.645, 0.01], elbow: [0.2, 0.52, 0.03], hand: [0.225, 0.44, 0.13], pole: [0.27, 0.0, 0.2] },
  // both arms in the air
  cheer: { ankle: [0.07, 0.075, 0], knee: [0.074, 0.24, 0.015], hip: [0.062, 0.415, 0], pelvis: [0, 0.42, 0], neck: [0, 0.69, 0], head: [0, 0.785, 0.012], shoulder: [0.14, 0.64, 0], elbow: [0.225, 0.75, 0.03], hand: [0.2, 0.9, 0.05] },
  // one arm up with a flag, the other shaking a cowbell
  wave: { ankle: [0.07, 0.075, 0], knee: [0.074, 0.24, 0.015], hip: [0.062, 0.415, 0], pelvis: [0, 0.42, 0], neck: [0, 0.69, 0], head: [0, 0.785, 0.012], shoulder: [0.14, 0.64, 0], elbow: [0.23, 0.74, 0.04], hand: [0.25, 0.9, 0.06], L: { elbow: [0.2, 0.52, 0.08], hand: [0.17, 0.5, 0.21] } },
  // sitting on a chair (the seat's top at 0), skis hanging
  sit: { ankle: [0.07, -0.2, 0.25], knee: [0.072, 0.085, 0.2], hip: [0.062, 0.07, -0.02], pelvis: [0, 0.075, -0.03], neck: [0, 0.335, -0.05], head: [0, 0.43, -0.03], shoulder: [0.135, 0.285, -0.05], elbow: [0.17, 0.17, 0.03], hand: [0.11, 0.15, 0.17], footDir: V3(0, 0.28, 0.96) },
};

// a skier: white takes the instance's jacket colour
export function skierGeo() {
  const parts = person(POSE.ski, {}, { poles: true });
  skis(parts, 0.084, 0.012, 0.09, V3(0, 0, 1), SKI, 0.98, 0.082);
  return mergeSmooth(parts);
}
// the patroller: a red jacket with a white cross, a pack, a radio, skis on and poles planted
export function patrollerGeo() {
  const red = 0xd8261c;
  const parts = person(POSE.stand, { jacket: red, trousers: 0x20232e, helmet: 0xf4f4f4, goggles: 0x30343f, hem: 0x20232e }, { poles: true, pack: 0xf0b429, fine: true });
  skis(parts, 0.08, 0.012, 0.05, V3(0, 0, 1), 0x2f7de0, 0.84);
  // the cross, on the chest and on the pack
  for (const [z, y] of [[0.103, 0.585], [-0.185, 0.6]]) {
    parts.push(B(0.085, 0.028, 0.012, 0, y, z, 0xffffff));
    parts.push(B(0.028, 0.085, 0.012, 0, y, z, 0xffffff));
  }
  parts.push(B(0.03, 0.06, 0.02, 0.085, 0.63, 0.1, 0x16181e)); // the radio on her shoulder strap
  parts.push(rod([0.085, 0.66, 0.1], [0.085, 0.74, 0.1], 0.004, 0x16181e, 3));
  parts.push(B(0.02, 0.012, 0.012, 0, 0.812, 0.085, red)); // a red cross on the helmet
  parts.push(B(0.008, 0.03, 0.012, 0, 0.812, 0.085, red));
  return mergeSmooth(parts);
}
// someone at the finish: `kind` 0 cheers with both arms, 1 waves a flag and shakes a bell
export function crowdGeo(kind) {
  const parts = person(kind ? POSE.wave : POSE.cheer, { trousers: kind ? 0x3a3f52 : 0x2a3352 }, { hat: kind ? 0xe23c3c : 0x2f7de0, band: 0xf7f7f7, coarse: true });
  if (kind) {
    parts.push(rod([0.25, 0.86, 0.06], [0.27, 1.22, 0.06], 0.008, 0x8a6a4a, 4));
    parts.push({ geo: new THREE.ConeGeometry(0.075, 0.2, 3, 1), matrix: place(0.37, 1.14, 0.06, 0, 0, -Math.PI / 2, 1, 1, 0.12), color: 0xf5c518 });
    parts.push({ geo: new THREE.ConeGeometry(0.04, 0.06, 6, 1, true), matrix: place(-0.17, 0.45, 0.22), color: 0xd9a441 });
  }
  return mergeSmooth(parts);
}
// two riders on a chair (the seat's top `seat` below the cable); the first takes the instance's colour
export function ridersGeo(seat, apart = 0.135) {
  const parts = [];
  [[-apart, TINT, 0x2a2e3a, 0xff9a2a], [apart, 0xf0b429, 0xe9edf5, 0x30343f]].forEach(([x, jacket, helmet, goggles]) => {
    const m = place(x, seat, 0);
    const p = person(POSE.sit, { jacket, helmet, goggles }, { coarse: true });
    skis(p, 0.07, -0.275, 0.33, POSE.sit.footDir, x < 0 ? SKI : 0xd8322a, 0.7);
    parts.push(...moved(p, m));
  });
  return mergeSmooth(parts);
}

// ---- chalets ---------------------------------------------------------------------------------------
// a wall of planks or coursed stone with openings left in it for windows, in its own frame:
// x along it, y up, its outer face at z = 0
function wallParts(len, y0, y1, rows, opens, colors, thick, halfAt = null) {
  const out = [];
  const hh = (y1 - y0) / rows;
  // the courses, cut again wherever an opening begins or ends
  const cuts = new Set();
  for (let r = 0; r <= rows; r++) cuts.add(Math.round((y0 + r * hh) * 1e4) / 1e4);
  for (const o of opens) for (const y of [o.y0, o.y1]) if (y > y0 && y < y1) cuts.add(Math.round(y * 1e4) / 1e4);
  const ys = [...cuts].sort((a, b) => a - b);
  for (let k = 0; k < ys.length - 1; k++) {
    const ya = ys[k];
    const yb = ys[k + 1];
    if (yb - ya < 0.004) continue;
    const yc = (ya + yb) / 2;
    const r = Math.min(rows - 1, Math.floor((yc - y0) / hh));
    const half = halfAt ? halfAt(yc) : len / 2;
    if (half <= 0.02) continue;
    let segs = [[-half, half]];
    for (const o of opens) {
      if (yc < o.y0 || yc > o.y1) continue;
      segs = segs.flatMap(([a, b]) => {
        if (o.x1 <= a || o.x0 >= b) return [[a, b]];
        const res = [];
        if (o.x0 - a > 0.01) res.push([a, o.x0]);
        if (b - o.x1 > 0.01) res.push([o.x1, b]);
        return res;
      });
    }
    const proud = r % 2 ? 0.006 : 0;
    for (const [a, b] of segs) out.push(B(b - a, yb - ya, thick, (a + b) / 2, yc, -thick / 2 + proud, colors[r % colors.length]));
  }
  return out;
}
// what goes round a window: frame, glazing bars, a sill with snow on it, shutters
function windowTrim(o, thick, c) {
  const w = o.x1 - o.x0;
  const h = o.y1 - o.y0;
  const x = (o.x0 + o.x1) / 2;
  const y = (o.y0 + o.y1) / 2;
  const f = 0.028;
  const parts = [
    B(w + f * 2, f, 0.03, x, o.y1 + f / 2, 0.006, c.frame), B(w + f * 2, f, 0.03, x, o.y0 - f / 2, 0.006, c.frame),
    B(f, h, 0.03, o.x0 - f / 2, y, 0.006, c.frame), B(f, h, 0.03, o.x1 + f / 2, y, 0.006, c.frame),
    B(0.016, h, 0.016, x, y, -thick * 0.5, c.frame), B(w, 0.016, 0.016, x, o.y0 + h * 0.58, -thick * 0.5, c.frame),
  ];
  if (o.sill !== false) {
    parts.push(B(w + 0.1, 0.022, 0.07, x, o.y0 - f - 0.008, 0.03, c.frame));
    parts.push(cap([x - w / 2 - 0.03, o.y0 - f + 0.012, 0.035], [x + w / 2 + 0.03, o.y0 - f + 0.012, 0.035], 0.022, SNOW, 5, 1));
  }
  if (o.shutters) {
    for (const s of [-1, 1]) {
      const sx = x + s * (w / 2 + f + w * 0.24);
      parts.push(B(w * 0.44, h + f, 0.018, sx, y, 0.01, c.shutter));
      parts.push(B(w * 0.44, 0.02, 0.022, sx, y + h * 0.28, 0.012, c.frame));
      parts.push(B(w * 0.44, 0.02, 0.022, sx, y - h * 0.28, 0.012, c.frame));
    }
  }
  return parts;
}
// the lit room seen through an opening: curtains just inside it, something on the far wall
function windowRoom(o, thick) {
  const w = o.x1 - o.x0;
  const h = o.y1 - o.y0;
  const parts = [];
  for (const s of [-1, 1]) parts.push(B(w * 0.2, h * 1.05, 0.012, (o.x0 + o.x1) / 2 + s * w * 0.42, (o.y0 + o.y1) / 2, -thick - 0.02, 0x8a2c18));
  return parts;
}
const ROOM_HI = 0xd9984e; // the far wall of a lit room, low down by the lamp
const ROOM_LO = 0x8a4a22; // and up under its ceiling
const LAMP = 0xfff3d2;

// A chalet: coursed stone below, planked timber above with real openings for its windows and
// a lit room behind them, a deep roof on purlins with snow lying thick on it and icicles
// along its eaves. Its ridge runs back from the front (+z). Returns the lit parts apart
// from the rest, so the windows can glow.
// The same chalet for a machine that draws on its processor: each storey one block, its
// windows lit panes in dark frames on the wall, the roof two slabs under their snow.
function leanChalet(o) {
  const { W, D, baseH, H, RH } = o;
  const over = o.over ?? 0.28;
  const gOver = o.gOver ?? 0.28;
  const gBack = o.gBack ?? gOver;
  const zRoof = (gOver - gBack) / 2;
  const c = { stone: [0x8d8f99, 0x7f818c, 0x979aa4], timber: [0x8f5d3d, 0x7f5135], gable: [0x7a4c31, 0x86573a], dark: 0x4a2f22, roof: 0x3d2a22, frame: 0x3b2418, shutter: 0x2f5a44, ...(o.colors || {}) };
  const parts = [];
  const glow = [];
  const walls = { front: place(0, 0, D / 2), back: place(0, 0, -D / 2, 0, Math.PI, 0), right: place(W / 2, 0, 0, 0, Math.PI / 2, 0), left: place(-W / 2, 0, 0, 0, -Math.PI / 2, 0) };
  const opens = { front: [], back: [], right: [], left: [], gable: [], ...(o.opens || {}) };
  parts.push(B(W + 0.1, baseH + 0.25, D + 0.1, 0, (baseH - 0.25) / 2, 0, c.stone[0]));
  parts.push(B(W, H - baseH, D, 0, (H + baseH) / 2, 0, c.timber[0]));
  parts.push(B(W + 0.09, 0.05, D + 0.09, 0, baseH, 0, c.dark));
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-W / 2, H, D / 2, W / 2, H, D / 2, 0, H + RH, D / 2, W / 2, H, -D / 2, -W / 2, H, -D / 2, 0, H + RH, -D / 2], 3));
    g.computeVertexNormals();
    parts.push({ geo: g, color: c.gable[0] });
  }
  for (const side of ['front', 'right', 'left', 'back', 'gable']) {
    const m = walls[side === 'gable' ? 'front' : side];
    const local = [];
    const lit = [];
    for (const op of opens[side] || []) {
      const w = op.x1 - op.x0;
      const h = op.y1 - op.y0;
      const x = (op.x0 + op.x1) / 2;
      const y = (op.y0 + op.y1) / 2;
      const z = op.y1 <= baseH ? 0.05 : 0; // the stone storey stands out further
      local.push(B(w + 0.056, h + 0.056, 0.02, x, y, z, c.frame));
      lit.push(B(w, h, 0.02, x, y, z + 0.008, ROOM_HI));
      if (op.shutters) for (const s of [-1, 1]) local.push(B(w * 0.44, h + 0.028, 0.018, x + s * (w / 2 + 0.028 + w * 0.24), y, 0.01, c.shutter));
    }
    parts.push(...moved(local, m));
    glow.push(...moved(lit, m));
  }
  const half = W / 2 + over;
  const a = Math.atan2(RH, W / 2);
  const tan = Math.tan(a);
  const slope = half / Math.cos(a) + 0.03;
  const roofD = D + gOver + gBack;
  const yRidge = H + RH;
  for (const s of [-1, 1]) parts.push(B(slope, 0.05, roofD, s * (half / 2), yRidge - tan * (half / 2) + 0.028 / Math.cos(a), zRoof, c.roof, 0, 0, -s * a));
  const st = o.snow ?? 0.15;
  const sHalf = half + 0.035;
  const sD = roofD / 2 + 0.04;
  const top = yRidge + 0.055 / Math.cos(a);
  parts.push(sheet(EDGE, EDGE_S, (s, t) => {
    const x = s * sHalf;
    return [x, top - tan * (Math.sqrt(x * x + 0.012) - 0.11) - 0.035 + (st + 0.035) * rounded(s, t), zRoof + t * sD];
  }, SNOW));
  let chimneyTop = null;
  if (o.chimney) {
    const [cx, cz] = o.chimney;
    const y0 = yRidge - tan * Math.abs(cx) - 0.1;
    const h = 0.62;
    parts.push(B(0.24, h, 0.24, cx, y0 + h / 2, cz, 0x7b7d86));
    parts.push(B(0.34, 0.09, 0.34, cx, y0 + h + 0.045, cz, SNOW));
    chimneyTop = V3(cx, y0 + h + 0.2, cz);
  }
  if (o.balcony) {
    const bd = o.balcony;
    const bw = W + 0.26;
    const y = baseH + 0.02;
    const z0 = D / 2;
    parts.push(B(bw, 0.045, bd, 0, y, z0 + bd / 2, c.dark));
    parts.push(B(bw, 0.2, 0.016, 0, y + 0.125, z0 + bd - 0.02, c.timber[0]));
    parts.push(B(bw, 0.05, 0.05, 0, y + 0.25, z0 + bd - 0.02, SNOW));
    for (const s of [-1, 1]) parts.push(B(0.016, 0.24, bd, s * (bw / 2 - 0.02), y + 0.12, z0 + bd / 2, c.timber[1]));
  }
  if (o.door) {
    const [dx, dw, dh] = o.door;
    const z = D / 2 + 0.052;
    parts.push(B(dw + 0.07, dh + 0.04, 0.03, dx, dh / 2, z - 0.004, c.frame));
    parts.push(B(dw, dh, 0.03, dx, dh / 2 - 0.01, z + 0.006, 0x7c5038));
    parts.push(B(dw + 0.22, 0.05, 0.2, dx, 0, z + 0.1, 0x9a9ca6));
    glow.push({ geo: ball(0.035, 4, 2), matrix: place(dx + dw / 2 + 0.11, dh + 0.02, z + 0.03), color: LAMP });
  }
  return { parts, glow, chimneyTop, c, yRidge, half, roofD };
}
export function chalet(o) {
  if (lean()) return leanChalet(o);
  const { W, D, baseH, H, RH } = o;
  const over = o.over ?? 0.28;
  const gOver = o.gOver ?? 0.28;
  const gBack = o.gBack ?? gOver; // the roof may stand out less at the back
  const zRoof = (gOver - gBack) / 2;
  const thick = 0.05;
  const inset = o.inset ?? 0.2;
  const r = rng(o.seed ?? 1);
  const c = { stone: [0x8d8f99, 0x7f818c, 0x979aa4], timber: [0x8f5d3d, 0x7f5135], gable: [0x7a4c31, 0x86573a], dark: 0x4a2f22, roof: 0x3d2a22, frame: 0x3b2418, shutter: 0x2f5a44, ...(o.colors || {}) };
  const parts = [];
  const glow = [];
  const walls = {
    front: place(0, 0, D / 2),
    back: place(0, 0, -D / 2, 0, Math.PI, 0),
    right: place(W / 2, 0, 0, 0, Math.PI / 2, 0),
    left: place(-W / 2, 0, 0, 0, -Math.PI / 2, 0),
  };
  const lens = { front: W, back: W, right: D, left: D };
  const opens = { front: [], back: [], right: [], left: [], gable: [], ...(o.opens || {}) };
  const stoneRows = Math.max(2, Math.round((baseH + 0.25) / 0.14));
  const timberRows = Math.max(3, Math.round((H - baseH) / 0.085));
  for (const side of ['front', 'right', 'left', 'back']) {
    const local = [];
    const all = opens[side] || [];
    // the stone storey goes down into the snow (the ground falls away to the front)
    local.push(...moved(wallParts(lens[side] + 0.1, -0.25, baseH, stoneRows, all, c.stone, thick + 0.05), place(0, 0, 0.05)));
    local.push(...wallParts(lens[side], baseH, H, timberRows, all, c.timber, thick));
    for (const op of all) { local.push(...windowTrim(op, thick, c)); glow.push(...moved(windowRoom(op, thick), walls[side])); }
    // a few stones stand proud of the rest
    if (side !== 'back') for (let k = 0; k < (o.stones ?? 5); k++) local.push(B(0.12 + r() * 0.14, 0.07 + r() * 0.05, 0.03, (r() - 0.5) * (lens[side] - 0.2), 0.02 + r() * (baseH - 0.1), 0.012, c.stone[Math.floor(r() * 3)]));
    parts.push(...moved(local, walls[side]));
  }
  // corner posts, and the beam the timber storey sits on
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(B(0.075, H - baseH, 0.075, sx * (W / 2 - 0.02), (H + baseH) / 2, sz * (D / 2 - 0.02), c.dark));
  parts.push(B(W + 0.09, 0.05, D + 0.09, 0, baseH, 0, c.dark));
  // the gables: upright boards under the roof
  const gableRows = Math.max(3, Math.round(RH / 0.09));
  for (const side of ['front', 'back']) {
    const g = wallParts(W, H, H + RH, gableRows, side === 'front' ? opens.gable : [], c.gable, thick, (y) => (W / 2) * (1 - (y - H) / RH) + 0.01);
    if (side === 'front') for (const op of opens.gable) { g.push(...windowTrim({ ...op, sill: false }, thick, c)); glow.push(...moved(windowRoom(op, thick), walls.front)); }
    parts.push(...moved(g, walls[side]));
  }
  // the room: lit from inside, a little way behind the walls
  const iw = W - inset * 2;
  const id = D - inset * 2;
  glow.push({ geo: box(iw, H + RH * 0.5 + 0.2, id), matrix: place(0, (H + RH * 0.5 - 0.2) / 2, 0), color: ROOM_HI, top: ROOM_LO, y0: baseH * 0.4, y1: H + RH * 0.4 });
  // what stands against its walls: a shelf, a picture, a lamp, someone at the window
  for (let k = 0; k < (o.things ?? 4); k++) {
    const x = (r() - 0.5) * (iw - 0.24);
    const y = baseH + 0.2 + r() * 0.3;
    glow.push(B(0.2 + r() * 0.12, 0.024, 0.03, x, y, id / 2 + 0.015, 0x3d1c0c)); // a shelf, and what stands on it
    glow.push(B(0.04, 0.06, 0.03, x - 0.05, y + 0.04, id / 2 + 0.015, 0x6a1f14), B(0.035, 0.085, 0.03, x + 0.03, y + 0.052, id / 2 + 0.015, 0x2f4a3a));
    for (const s of [-1, 1]) {
      const z = (r() - 0.5) * (id - 0.24);
      glow.push(B(0.014, 0.15, 0.13, s * (iw / 2 + 0.008), baseH + 0.3 + r() * 0.14, z, 0x3d1c0c), B(0.016, 0.11, 0.09, s * (iw / 2 + 0.01), baseH + 0.3 + r() * 0.14, z, 0xcfa56a)); // a picture
    }
  }
  glow.push(B(iw + 0.02, 0.05, id + 0.02, 0, H - 0.04, 0, 0x3d1c0c)); // the beam under the ceiling
  glow.push(B(iw + 0.02, 0.04, id + 0.02, 0, baseH + 0.02, 0, 0x4a2410)); // and the floor between the storeys
  for (const [x, y] of o.lamps || []) {
    glow.push({ geo: ball(0.045, 8, 5), matrix: place(x, y, id / 2 + 0.07), color: LAMP });
    glow.push(B(0.008, H - y, 0.008, x, (H + y) / 2, id / 2 + 0.07, 0x3d1c0c)); // on its cord
  }
  // the roof: two slabs on purlins, bargeboards on the gables
  const half = W / 2 + over;
  const a = Math.atan2(RH, W / 2);
  const tan = Math.tan(a);
  const slope = half / Math.cos(a) + 0.03;
  const roofD = D + gOver + gBack;
  const yRidge = H + RH;
  for (const s of [-1, 1]) {
    parts.push(B(slope, 0.05, roofD, s * (half / 2), yRidge - tan * (half / 2) + 0.028 / Math.cos(a), zRoof, c.roof, 0, 0, -s * a));
    for (const z of [-1, 1]) parts.push(B(slope + 0.02, 0.1, 0.035, s * (half / 2), yRidge - tan * (half / 2) - 0.012, zRoof + z * (roofD / 2 - 0.012), c.frame, 0, 0, -s * a));
    for (const f of [0.5, 1]) parts.push(B(0.07, 0.085, roofD - 0.05, s * f * W / 2, yRidge - tan * f * W / 2 - 0.05, zRoof, c.dark));
    // rafter ends under the eave
    const n = Math.max(3, Math.round(roofD / 0.26));
    for (let k = 0; k <= n; k++) parts.push(B(over * 0.9, 0.05, 0.045, s * (W / 2 + over * 0.48), H - tan * over * 0.48 - 0.035, zRoof + lerp(-roofD / 2 + 0.08, roofD / 2 - 0.08, k / n), c.dark, 0, 0, -s * a));
  }
  parts.push(B(0.08, 0.09, roofD - 0.02, 0, yRidge - 0.06, zRoof, c.dark));
  parts.push(B(0.05, 0.2, 0.05, 0, yRidge + 0.04, zRoof + roofD / 2 - 0.02, c.frame)); // the finial on the front gable
  // snow lying on it: thick, rounded over the eaves, sagging a little between the purlins
  const st = o.snow ?? 0.15;
  const sHalf = half + 0.035;
  const sD = roofD / 2 + 0.04;
  const top = yRidge + 0.055 / Math.cos(a);
  parts.push(sheet(EDGE, EDGE, (s, t) => {
    const x = s * sHalf;
    const z = zRoof + t * sD;
    const yr = top - tan * (Math.sqrt(x * x + 0.012) - 0.11);
    const round = rounded(s, t);
    const lump = 0.82 + 0.18 * Math.sin(x * 5.1 + z * 3.3 + W) * Math.sin(z * 4.3 - x * 2.1);
    return [x, yr - 0.035 + (st + 0.035) * round * lump, z];
  }, SNOW));
  // icicles along the eaves
  if (o.icicles !== false) {
    const n = Math.round(roofD / 0.1);
    for (const s of [-1, 1]) {
      for (let k = 0; k <= n; k++) {
        if (r() < 0.25) continue;
        const len = 0.05 + r() * r() * 0.16;
        parts.push({ geo: new THREE.ConeGeometry(0.012 + r() * 0.008, len, 4, 1), matrix: place(s * (half - 0.01), H - tan * over - 0.005 - len / 2, zRoof + lerp(-roofD / 2 + 0.03, roofD / 2 - 0.03, k / n) + (r() - 0.5) * 0.03, Math.PI, 0, 0), color: 0xd4e6ff });
      }
    }
  }
  let chimneyTop = null;
  if (o.chimney) {
    const [cx, cz] = o.chimney;
    const y0 = yRidge - tan * Math.abs(cx) - 0.1;
    const h = 0.62;
    parts.push(B(0.24, h, 0.24, cx, y0 + h / 2, cz, 0x7b7d86));
    for (let k = 0; k < 5; k++) parts.push(B(0.1, 0.06, 0.03, cx + (r() - 0.5) * 0.1, y0 + 0.2 + r() * 0.35, cz + 0.122, c.stone[k % 3]));
    parts.push(B(0.3, 0.045, 0.3, cx, y0 + h + 0.02, cz, 0x5c5e68));
    parts.push({ geo: new THREE.CylinderGeometry(0.05, 0.06, 0.12, 7), matrix: place(cx, y0 + h + 0.1, cz), color: 0x3a3c44 });
    parts.push(snowPad(0.32, 0.32, y0 + h + 0.04, 0.07, cx, cz));
    chimneyTop = V3(cx, y0 + h + 0.2, cz);
  }
  // the balcony across the front, under the eaves
  if (o.balcony) {
    const bd = o.balcony;
    const bw = W + 0.26;
    const y = baseH + 0.02;
    const z0 = D / 2;
    parts.push(B(bw, 0.045, bd, 0, y, z0 + bd / 2, c.dark));
    const n = Math.round(bw / 0.085);
    for (let k = 0; k <= n; k++) parts.push(B(0.05, 0.2, 0.016, lerp(-bw / 2 + 0.03, bw / 2 - 0.03, k / n), y + 0.125, z0 + bd - 0.02, k % 2 ? c.timber[0] : c.timber[1]));
    parts.push(B(bw, 0.035, 0.045, 0, y + 0.24, z0 + bd - 0.02, c.frame));
    parts.push(B(bw, 0.025, 0.03, 0, y + 0.05, z0 + bd - 0.02, c.frame));
    for (const s of [-1, 1]) {
      parts.push(B(0.035, 0.03, bd, s * (bw / 2 - 0.02), y + 0.24, z0 + bd / 2, c.frame));
      for (let k = 0; k < 3; k++) parts.push(B(0.016, 0.2, 0.05, s * (bw / 2 - 0.02), y + 0.125, z0 + 0.05 + k * (bd - 0.1) / 2.6, c.timber[k % 2]));
      parts.push(B(0.05, 0.3, 0.05, s * (bw / 2 - 0.03), y + 0.13, z0 + bd - 0.03, c.dark));
    }
    for (const x of [-bw * 0.4, -bw * 0.14, bw * 0.14, bw * 0.4]) parts.push(beam([x, y - 0.24, z0 + 0.01], [x, y - 0.02, z0 + bd - 0.06], 0.045, 0.045, c.dark));
    parts.push(cap([-bw / 2 + 0.04, y + 0.265, z0 + bd - 0.02], [bw / 2 - 0.04, y + 0.265, z0 + bd - 0.02], 0.03, SNOW, 5, 1, 1, 1));
  }
  if (o.door) {
    const [dx, dw, dh] = o.door;
    const z = D / 2 + 0.052;
    parts.push(B(dw + 0.07, dh + 0.04, 0.03, dx, dh / 2 + 0.0, z - 0.004, c.frame));
    for (let k = 0; k < 4; k++) parts.push(B(dw / 4 - 0.004, dh, 0.03, dx - dw / 2 + (k + 0.5) * dw / 4, dh / 2 - 0.01, z + 0.006, k % 2 ? 0x6e4530 : 0x7c5038));
    parts.push({ geo: ball(0.016, 5, 3), matrix: place(dx + dw * 0.32, dh * 0.5, z + 0.03), color: 0xd9a441 });
    parts.push(B(dw + 0.22, 0.05, 0.2, dx, -0.0, z + 0.1, 0x9a9ca6)); // the step
    glow.push({ geo: ball(0.035, 6, 4), matrix: place(dx + dw / 2 + 0.11, dh + 0.02, z + 0.03), color: LAMP }); // a lantern by the door
    parts.push(B(0.02, 0.02, 0.07, dx + dw / 2 + 0.11, dh + 0.065, z + 0.005, c.frame));
  }
  return { parts: parts.filter(Boolean), glow: glow.filter(Boolean), chimneyTop, c, yRidge, half, roofD };
}

// an opening for a window in a wall: its centre, width and height
const opening = (x, y, w, h, extra = {}) => ({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2, ...extra });

// The lodge: a big chalet with a balcony, a door under it, a terrace with a ski rack, a
// woodpile against the wall, a sign and a snowman.
export const LODGE = { W: 1.4, D: 1.0, baseH: 0.42, H: 1.0, RH: 0.62 };
export function lodgeParts() {
  const { W, D, baseH, H, RH } = LODGE;
  const up = (baseH + H) / 2 + 0.03;
  const c = chalet({
    ...LODGE, over: 0.24, gOver: 0.2, gBack: 0.1, seed: 12, snow: 0.15, stones: 7, things: 6,
    opens: {
      front: [opening(-0.43, up, 0.22, 0.27, { shutters: true }), opening(0.43, up, 0.22, 0.27, { shutters: true }), opening(0, up - 0.035, 0.2, 0.38, { sill: false }),
        opening(-0.45, 0.24, 0.2, 0.18), opening(0.45, 0.24, 0.2, 0.18)],
      right: [opening(-0.23, up, 0.2, 0.26, { shutters: true }), opening(0.23, up, 0.2, 0.26, { shutters: true }), opening(0, 0.24, 0.2, 0.17)],
      left: [opening(-0.23, up, 0.2, 0.26, { shutters: true }), opening(0.23, up, 0.2, 0.26, { shutters: true })],
      gable: [opening(0, H + RH * 0.34, 0.2, 0.18)],
    },
    lamps: [[-0.38, up + 0.07], [0.44, up + 0.05], [0.05, 0.3]],
    chimney: [W * 0.27, -D * 0.16], balcony: 0.24, door: [0, 0.26, 0.36],
  });
  const p = c.parts;
  const zf = D / 2;
  // the terrace: packed snow, a bench, the ski rack, a snowman
  p.push(snowPad(W + 0.6, 0.85, -0.12, 0.12, 0, zf + 0.45, 0xeef3fb, true));
  p.push(B(0.4, 0.03, 0.12, -0.45, 0.1, zf + 0.14, 0x6e4530), B(0.04, 0.14, 0.1, -0.62, 0.03, zf + 0.14, 0x4a2f22), B(0.04, 0.14, 0.1, -0.28, 0.03, zf + 0.14, 0x4a2f22));
  {
    const x0 = 0.3; const x1 = 0.76; const z = zf + 0.34;
    p.push(B(0.035, 0.44, 0.035, x0, 0.2, z, 0x4a2f22), B(0.035, 0.44, 0.035, x1, 0.2, z, 0x4a2f22), B(x1 - x0 + 0.08, 0.03, 0.035, (x0 + x1) / 2, 0.4, z, 0x4a2f22));
    const colours = [0xe23c3c, 0x2f7de0, 0xf0b429, 0x2fbf71, 0xf4f4f4, 0xb05cd6];
    colours.forEach((col, k) => {
      const x = lerp(x0 + 0.05, x1 - 0.05, k / (colours.length - 1));
      // skis stood up against the rail, tips up
      p.push({ geo: skiGeo(0.74, 0.05), matrix: place(x, 0.36, z + 0.05, -Math.PI / 2 + 0.16, 0, 0), color: col });
    });
    p.push(rod([x0 - 0.1, 0, z + 0.1], [x0 - 0.06, 0.5, z + 0.02], 0.008, 0x30343f, 4), rod([x0 - 0.15, 0, z + 0.12], [x0 - 0.07, 0.5, z + 0.02], 0.008, 0x30343f, 4));
  }
  // a snowman, with a carrot and a scarf
  {
    const x = -0.68; const z = zf + 0.52;
    p.push(blob(x, 0.1, z, 0.15, 0.14, 0.15, SNOW), blob(x, 0.3, z, 0.11, 0.105, 0.11, SNOW), blob(x, 0.455, z, 0.078, 0.076, 0.078, SNOW));
    p.push({ geo: new THREE.ConeGeometry(0.016, 0.08, 5), matrix: place(x + 0.02, 0.455, z + 0.1, Math.PI / 2, 0, 0), color: 0xff7a1a });
    p.push({ geo: new THREE.CylinderGeometry(0.082, 0.082, 0.03, 8), matrix: place(x, 0.385, z), color: 0xe23c3c });
    p.push({ geo: new THREE.CylinderGeometry(0.05, 0.05, 0.07, 7), matrix: place(x, 0.555, z), color: 0x20232e }, { geo: new THREE.CylinderGeometry(0.075, 0.075, 0.012, 8), matrix: place(x, 0.522, z), color: 0x20232e });
    p.push(rod([x + 0.09, 0.32, z], [x + 0.26, 0.42, z + 0.03], 0.008, 0x5b4336, 4), rod([x - 0.09, 0.32, z], [x - 0.25, 0.4, z + 0.05], 0.008, 0x5b4336, 4));
  }
  // the woodpile against the right wall, snow on top
  {
    const x = -W / 2 - 0.16;
    let n = 0;
    if (lean()) p.push(B(0.3, 0.3, 0.52, x, 0.11, -0.2, 0x9a6a48)); // (one block of it on a machine that draws on its processor)
    else for (let row = 0; row < 4; row++) {
      for (let k = 0; k < 6 - row; k++) {
        const z = -0.42 + (k + row * 0.5) * 0.095;
        p.push({ geo: new THREE.CylinderGeometry(0.045, 0.045, 0.3, 6), matrix: place(x, 0.0 + row * 0.08, z, 0, 0, Math.PI / 2), color: [0x9a6a48, 0x86583a, 0xa87a54][n++ % 3] });
      }
    }
    p.push(snowPad(0.34, 0.5, 0.26, 0.07, x, -0.2));
  }
  // the sign over the door: a board with a white peak and a sun on it
  {
    const y = baseH - 0.09; const z = zf + 0.27;
    p.push(B(0.46, 0.16, 0.03, 0, y, z, 0x24457a), B(0.5, 0.025, 0.04, 0, y + 0.09, z, 0x3b2418), B(0.5, 0.025, 0.04, 0, y - 0.09, z, 0x3b2418));
    p.push({ geo: new THREE.ConeGeometry(0.08, 0.11, 3, 1), matrix: place(-0.12, y - 0.01, z + 0.018, 0, Math.PI / 6, 0, 1, 1, 0.1), color: 0xffffff });
    p.push({ geo: new THREE.ConeGeometry(0.06, 0.08, 3, 1), matrix: place(-0.03, y - 0.025, z + 0.019, 0, Math.PI / 6, 0, 1, 1, 0.1), color: 0xdfe8f6 });
    p.push({ geo: new THREE.CylinderGeometry(0.035, 0.035, 0.01, 10), matrix: place(0.15, y + 0.02, z + 0.018, Math.PI / 2, 0, 0), color: 0xf5c518 });
  }
  return c;
}
// what is left of the lodge when a slide has been through it: the roof broken in two, beams
// and planks thrown down the slope, the chimney on its side, and the snow that came through
export function wreckParts() {
  const r = rng(88);
  const parts = [];
  const { W, D } = LODGE;
  parts.push(sheet(EDGE_S, EDGE_S, (s, t) => [s * 1.5 + 0.1, -0.1 + 0.62 * Math.max(0, 1 - s * s) ** 0.6 * Math.max(0, 1 - t * t) ** 0.6 * (0.8 + 0.2 * Math.sin(s * 5 + t * 3)), 0.5 + t * 1.3], 0xeef3fb));
  for (const [x, z, ry, rz, len] of [[-0.55, 0.3, 0.3, 0.5, 1.2], [0.6, 0.75, -0.5, -0.38, 1.0]]) {
    // half a roof, its snow still on it
    const m = place(x, 0.42, z, 0.25, ry, rz);
    parts.push({ geo: box(len, 0.06, D * 0.9), matrix: m, color: 0x3d2a22 });
    parts.push({ ...snowPad(len, D * 0.9, 0.03, 0.14), matrix: m });
    for (const k of [-0.4, 0, 0.4]) parts.push({ geo: box(len * 0.9, 0.07, 0.06), matrix: m.clone().multiply(place(0, -0.06, k * D * 0.8)), color: 0x4a2f22 });
  }
  for (let k = 0; k < 26; k++) {
    const len = 0.3 + r() * 0.8;
    const beamy = r() < 0.3;
    parts.push({ geo: box(len, beamy ? 0.07 : 0.03, beamy ? 0.07 : 0.1), color: [0x8f5d3d, 0x7f5135, 0x4a2f22, 0x8f5d3d][k % 4], matrix: place((r() - 0.5) * 2.5, 0.12 + r() * 0.42, 0.1 + r() * 1.7, (r() - 0.5) * 1.1, r() * 3.1, (r() - 0.5) * 1.1) });
  }
  parts.push({ geo: box(0.24, 0.6, 0.24), matrix: place(0.75, 0.3, 0.2, 0.2, 0.4, 1.25), color: 0x7b7d86 }); // the chimney
  for (let k = 0; k < 7; k++) parts.push({ geo: box(0.16 + r() * 0.1, 0.1, 0.14), matrix: place((r() - 0.5) * W, 0.08 + r() * 0.2, r() * 1.4, r(), r() * 3, r()), color: [0x8d8f99, 0x7f818c, 0x979aa4][k % 3] });
  for (let k = 0; k < 4; k++) parts.push(blob((r() - 0.5) * 2, 0.3 + r() * 0.2, 0.3 + r() * 1.2, 0.2 + r() * 0.15, 0.14, 0.2 + r() * 0.12, SNOW, 7, 4));
  return parts;
}
// a hut down the valley, or the patrol hut: a small chalet
export function hutParts(w, o = {}) {
  const d = w * 0.8;
  const H = o.H ?? 0.64;
  const baseH = o.baseH ?? 0.2;
  const up = (baseH + H) / 2 + 0.02;
  return chalet({
    W: w, D: d, baseH, H, RH: o.RH ?? 0.44, over: 0.2, gOver: 0.2, inset: 0.13, seed: o.seed ?? 3, snow: 0.13, stones: 2, things: 1,
    opens: { front: [opening(-w * 0.24, up, 0.17, 0.19, { shutters: w > 0.8 }), opening(w * 0.24, up, 0.17, 0.19, { shutters: w > 0.8 })], right: [opening(0, up, 0.17, 0.18)], left: [opening(0, up, 0.17, 0.18)], ...(o.opens || {}) },
    lamps: [[w * 0.2, up + 0.04]],
    chimney: o.chimney === false ? null : [w * 0.24, -d * 0.15],
    colors: o.colors,
    door: o.door,
  });
}
// a lamp on a post: the post, and the lantern that glows
export function lampParts(h = 0.95) {
  return {
    parts: [rod([0, -0.1, 0], [0, h, 0], 0.022, 0x2c323c, 5, 0.016), rod([0, h, 0], [0.14, h + 0.05, 0], 0.012, 0x2c323c, 4), B(0.1, 0.02, 0.1, 0.14, h + 0.045, 0, 0x2c323c), mound(0, -0.02, 0, 0.14, 0.07)],
    glow: [{ geo: new THREE.CylinderGeometry(0.035, 0.022, 0.08, 6), matrix: place(0.14, h - 0.005, 0), color: LAMP }],
  };
}

// ---- the snowcat -------------------------------------------------------------------------------------
export function snowcatParts() {
  const red = 0xd23a2a;
  const steel = 0xc3c9d4;
  const parts = [];
  const glow = [];
  for (const s of [-1, 1]) {
    // a track: a long loop of rubber over its wheels
    parts.push({ geo: new THREE.CapsuleGeometry(0.14, 1.0, 3, 8), matrix: place(s * 0.37, 0.14, 0, Math.PI / 2, 0, 0, 0.75, 1, 1), color: 0x1d2026 });
    for (let k = 0; k < 5; k++) parts.push({ geo: new THREE.CylinderGeometry(0.075, 0.075, 0.03, 8), matrix: place(s * 0.48, 0.13, -0.48 + k * 0.24, 0, 0, Math.PI / 2), color: 0x8c93a1 });
    parts.push(B(0.24, 0.025, 1.18, s * 0.37, 0.295, 0, 0x2a2e36)); // the guard over it
    parts.push(beam([s * 0.3, 0.3, 0.55], [s * 0.42, 0.2, 0.94], 0.045, 0.045, 0x2c323c)); // the blade's arm
    glow.push({ geo: ball(0.04, 6, 4), matrix: place(s * 0.2, 0.42, 0.59), color: LAMP });
    glow.push({ geo: ball(0.028, 5, 3), matrix: place(s * 0.2, 0.86, 0.3), color: LAMP });
  }
  parts.push(B(0.52, 0.2, 1.12, 0, 0.36, 0, red));
  parts.push(B(0.56, 0.16, 0.5, 0, 0.5, -0.31, 0xb02f22)); // the engine deck
  parts.push(rod([-0.2, 0.55, -0.48], [-0.2, 0.84, -0.48], 0.022, 0x2c323c, 5)); // its exhaust
  // the cab: raked glass all round under a red roof
  {
    const g = new THREE.BoxGeometry(0.56, 0.36, 0.5);
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) if (p.getY(k) > 0) { p.setX(k, p.getX(k) * 0.84); p.setZ(k, p.getZ(k) * 0.72 - 0.03); }
    g.computeVertexNormals();
    parts.push({ geo: g, matrix: place(0, 0.63, 0.22), color: 0x23262e, flat: true });
    const w = new THREE.BoxGeometry(0.565, 0.24, 0.505);
    const q = w.getAttribute('position');
    for (let k = 0; k < q.count; k++) { const t = (q.getY(k) + 0.12) / 0.24; const f = 1 - 0.13 * (0.17 + 0.66 * t); q.setX(k, q.getX(k) * f); q.setZ(k, q.getZ(k) * (1 - 0.23 * (0.17 + 0.66 * t)) - 0.03 * (0.17 + 0.66 * t)); }
    w.computeVertexNormals();
    glow.push({ geo: w, matrix: place(0, 0.64, 0.22), color: 0x8fc4ee, flat: true });
    parts.push(B(0.5, 0.04, 0.4, 0, 0.83, 0.2, red));
    for (const [x, z] of [[-0.235, 0.39], [0.235, 0.39], [-0.235, 0.03], [0.235, 0.03]]) parts.push(beam([x * 1.12, 0.46, z + (z > 0.2 ? 0.07 : -0.04)], [x, 0.82, z], 0.03, 0.03, 0x23262e));
  }
  glow.push({ geo: new THREE.CylinderGeometry(0.035, 0.035, 0.06, 7), matrix: place(0, 0.88, 0.12), color: 0xff8a1a }); // the beacon
  // the blade: a curved plate with wings
  parts.push({ geo: new THREE.CylinderGeometry(0.26, 0.26, 1.12, 8, 1, true, Math.PI * 0.22, Math.PI * 0.5), matrix: place(0, 0.3, 0.76, 0, 0, Math.PI / 2), color: steel });
  parts.push({ geo: new THREE.CylinderGeometry(0.262, 0.262, 1.12, 8, 1, true, Math.PI * 0.22, Math.PI * 0.5), matrix: place(0, 0.3, 0.76, 0, 0, Math.PI / 2, 1, -1, 1), color: 0x9aa1ae });
  for (const s of [-1, 1]) parts.push(B(0.03, 0.26, 0.2, s * 0.57, 0.2, 0.98, steel, 0, s * -0.3, 0));
  // the tiller behind: a drum under a cover, and the comb that leaves the corduroy
  parts.push({ geo: new THREE.CylinderGeometry(0.1, 0.1, 1.04, 8), matrix: place(0, 0.12, -0.82, 0, 0, Math.PI / 2), color: 0x2c323c });
  parts.push({ geo: new THREE.CylinderGeometry(0.13, 0.13, 1.08, 8, 1, false, Math.PI * 0.5, Math.PI), matrix: place(0, 0.13, -0.82, 0, 0, Math.PI / 2, 1, 1, 1), color: 0xf0b429 });
  parts.push(B(1.08, 0.02, 0.24, 0, 0.06, -1.02, 0x2c323c, 0.2, 0, 0));
  for (const s of [-1, 1]) parts.push(beam([s * 0.2, 0.36, -0.52], [s * 0.3, 0.2, -0.8], 0.04, 0.04, 0x2c323c));
  return { parts, glow };
}

// ---- trees -------------------------------------------------------------------------------------------
// one whorl of boughs: an open cone whose rim reaches out and hangs down unevenly
function boughs(rad, h, y, color, n, seed, droop, soft = false) {
  const g = new THREE.ConeGeometry(rad, h, n, 1, true);
  const p = g.getAttribute('position');
  const r = rng(seed);
  const jit = Array.from({ length: n }, (_, k) => (k % 2 ? 1.05 : 0.74) + (r() - 0.5) * 0.2);
  const drop = Array.from({ length: n }, (_, k) => (k % 2 ? droop : -droop * 0.3) * (0.7 + r() * 0.6));
  for (let k = 0; k < p.count; k++) {
    if (p.getY(k) > 0) continue;
    const i = ((Math.round((Math.atan2(p.getX(k), p.getZ(k)) / (Math.PI * 2)) * n) % n) + n) % n;
    p.setX(k, p.getX(k) * jit[i]);
    p.setZ(k, p.getZ(k) * jit[i]);
    p.setY(k, p.getY(k) - drop[i] * h);
  }
  g.translate(0, y + h / 2, 0);
  if (soft) g.computeVertexNormals();
  return { geo: g, color, flat: !soft };
}
// A conifer. `kind` 0: a full spruce, boughs to the ground; 1: an older, taller one with a
// bare foot to its trunk and gaps between the whorls; 2: the light one for the far woods.
export function treeGeo(kind = 0) {
  const parts = [];
  const green = [0x173b2c, 0x1d4a36, 0x24573f, 0x2b6447, 0x33704f];
  if (kind === 2) {
    parts.push({ geo: new THREE.CylinderGeometry(0.04, 0.06, 0.3, 4, 1, true), matrix: place(0, 0.12, 0), color: 0x4f3a2e });
    [[0.4, 0.56, 0.12], [0.3, 0.5, 0.46], [0.2, 0.46, 0.8]].forEach(([rad, h, y], k) => {
      parts.push(boughs(rad, h, y, green[k + 1], 7, 40 + k, 0.16));
      parts.push(boughs(rad * 0.66, h * 0.66, y + h * 0.34 + 0.024, k === 2 ? 0xfbfdff : 0xeaf2f8, 7, 40 + k, 0.16, true));
    });
    return mergeSmooth(parts);
  }
  const old = kind === 1;
  parts.push({ geo: new THREE.CylinderGeometry(0.03, old ? 0.075 : 0.065, old ? 1.0 : 0.6, 6), matrix: place(0, old ? 0.5 : 0.3, 0), color: 0x4f3a2e });
  const tiers = old
    ? [[0.34, 0.36, 0.42], [0.3, 0.36, 0.66], [0.24, 0.36, 0.9], [0.17, 0.34, 1.12], [0.1, 0.3, 1.32]]
    : [[0.44, 0.44, 0.1], [0.38, 0.42, 0.34], [0.31, 0.4, 0.58], [0.23, 0.38, 0.82], [0.15, 0.34, 1.04]];
  tiers.forEach(([rad, h, y], k) => {
    parts.push(boughs(rad, h, y, green[k], 10, 10 + k + kind * 20, old ? 0.3 : 0.2));
    // the snow that lies on it follows the boughs
    parts.push(boughs(rad * 0.68, h * 0.68, y + h * 0.32 + 0.024, k > 2 ? 0xfbfdff : 0xe9f1f8, 10, 10 + k + kind * 20, old ? 0.3 : 0.2, true));
  });
  const topY = tiers[4][2] + tiers[4][1];
  parts.push({ geo: new THREE.ConeGeometry(0.03, 0.16, 5, 1), matrix: place(0, topY + 0.03, 0), color: green[4] });
  return mergeSmooth(parts);
}
// what a broken tree leaves: a splintered stump with a little snow round its foot
export function stumpGeo() {
  const parts = [{ geo: new THREE.CylinderGeometry(0.06, 0.085, 0.16, 6), matrix: place(0, 0, 0), color: 0x6b4c3a }];
  for (const [x, z, h] of [[0.03, 0.01, 0.12], [-0.025, 0.02, 0.08], [0, -0.03, 0.1]]) parts.push({ geo: new THREE.ConeGeometry(0.022, h, 4, 1), matrix: place(x, 0.08 + h / 2, z), color: 0xb08a62, flat: true });
  return mergeSmooth(parts);
}

// ---- the lift -----------------------------------------------------------------------------------------
const STEEL = 0x56606e;
const DARK = 0x2c323c;
const YELLOW = 0xf5c518;
// A lattice tower, in its own frame: the crossarm along x, the line along z. The cables lie
// at its head, `arm` to each side, on trains of sheaves.
export function pylonGeo(h, foot, head, arm) {
  const parts = [];
  const corner = (k, y) => { const w = lerp(foot, head, y / h); return V3(k % 2 ? w : -w, y, k < 2 ? w : -w); };
  const levels = 5;
  for (let k = 0; k < 4; k++) {
    parts.push(beam(corner(k, 0.1), corner(k, h), 0.055, 0.055, STEEL));
    const next = [1, 3, 0, 2][k];
    for (let l = 0; l < levels; l++) {
      const y0 = 0.1 + ((h - 0.1) * l) / levels;
      const y1 = 0.1 + ((h - 0.1) * (l + 1)) / levels;
      parts.push(beam(l % 2 ? corner(next, y0) : corner(k, y0), l % 2 ? corner(k, y1) : corner(next, y1), 0.03, 0.03, STEEL));
      parts.push(beam(corner(k, y1), corner(next, y1), 0.03, 0.03, DARK));
    }
  }
  // the ladder up the valley side, and the number plate
  {
    const zAt = (y) => lerp(foot, head, y / h) + 0.035;
    for (const x of [-0.05, 0.05]) parts.push(beam([x, 0.25, zAt(0.25)], [x, h + 0.2, zAt(h)], 0.014, 0.014, 0xd9dde6));
    for (let y = 0.35; y < h + 0.15; y += 0.16) parts.push(B(0.1, 0.012, 0.012, 0, y, zAt(Math.min(h, y)), 0xd9dde6));
    parts.push(B(0.2, 0.22, 0.02, 0, h * 0.55, zAt(h * 0.55) + 0.03, YELLOW));
    parts.push(B(0.12, 0.05, 0.022, 0, h * 0.55, zAt(h * 0.55) + 0.034, DARK));
  }
  // the head: a box-beam crossarm above the cables, hangers down to the sheave trains
  const yArm = h + 0.2;
  parts.push(B(head * 2 + 0.1, 0.24, head * 2 + 0.1, 0, h + 0.08, 0, STEEL));
  parts.push(B(arm * 2 + 0.36, 0.1, 0.13, 0, yArm, 0, STEEL));
  parts.push(cap([-arm - 0.14, yArm + 0.065, 0], [arm + 0.14, yArm + 0.065, 0], 0.045, SNOW, 6, 1, 1, 1.2));
  for (const s of [-1, 1]) {
    const x = s * arm;
    parts.push(B(0.05, 0.3, 0.06, x - s * 0.085, yArm - 0.16, 0, DARK)); // the hanger
    parts.push(B(0.035, 0.05, 0.86, x - s * 0.085, h - 0.085, 0, DARK)); // the rocker the sheaves ride on
    for (const z of [-0.33, -0.11, 0.11, 0.33]) {
      parts.push({ geo: new THREE.CylinderGeometry(0.075, 0.075, 0.04, 10), matrix: place(x - s * 0.03, h - 0.078, z, 0, 0, Math.PI / 2), color: DARK });
      parts.push({ geo: new THREE.CylinderGeometry(0.045, 0.045, 0.05, 8), matrix: place(x - s * 0.03, h - 0.078, z, 0, 0, Math.PI / 2), color: YELLOW });
    }
    // the catwalk's rail out along the arm
    parts.push(beam([x * 1.3, yArm + 0.05, -0.1], [x * 1.3, yArm + 0.3, -0.1], 0.016, 0.016, YELLOW));
    parts.push(beam([s * 0.05, yArm + 0.3, -0.1], [x * 1.3, yArm + 0.3, -0.1], 0.016, 0.016, YELLOW));
    // the lifting frame over the head
    parts.push(beam([s * (head + 0.05), yArm, 0.05], [0, yArm + 0.42, 0.05], 0.03, 0.03, STEEL));
  }
  parts.push(B(arm * 2 + 0.2, 0.014, 0.1, 0, yArm + 0.055, -0.1, DARK));
  return mergeSmooth(parts);
}
// what a tower stands on, and stays behind when it falls: a block of concrete, snow drifted round it
export function footingParts(foot) {
  return [
    B(foot * 2 + 0.26, 0.24, foot * 2 + 0.26, 0, 0.02, 0, 0xa7adb8),
    sheet(EDGE_S, EDGE_S, (s, t) => [s * (foot + 0.45), -0.03 + 0.2 * Math.max(0, 1 - s * s) * Math.max(0, 1 - t * t), t * (foot + 0.45)], SNOW),
  ];
}
// A chair, hanging from the cable at (0, 0, 0) and facing +z: grip, hanger and bail, a slatted
// seat and back `w` wide with its top `seat` below the cable, the bar down, a footrest.
export function chairGeo(w, seat) {
  const y = seat; // (negative: below the cable)
  const h = w / 2;
  const parts = [
    { geo: new THREE.CylinderGeometry(0.034, 0.034, 0.17, 6), matrix: place(0, 0.01, 0, Math.PI / 2, 0, 0), color: DARK },
    rod([0, 0, 0], [0, y + 0.56, -0.04], 0.02, DARK, 5),
    rod([-h, y + 0.56, -0.04], [h, y + 0.56, -0.04], 0.018, DARK, 5),
  ];
  for (const s of [-1, 1]) {
    parts.push(rod([s * h, y + 0.56, -0.04], [s * h, y + 0.22, -0.13], 0.016, DARK, 5));
    parts.push(rod([s * h, y + 0.22, -0.13], [s * h, y - 0.02, -0.1], 0.016, DARK, 5));
    parts.push(rod([s * h, y - 0.02, -0.1], [s * h, y - 0.02, 0.15], 0.016, DARK, 5));
    // the bar, down across the riders' laps
    parts.push(rod([s * h, y + 0.22, -0.13], [s * h, y + 0.15, 0.21], 0.012, STEEL, 4));
  }
  parts.push(rod([-h, y + 0.15, 0.21], [h, y + 0.15, 0.21], 0.012, STEEL, 4));
  parts.push(rod([0, y + 0.15, 0.21], [0, y - 0.27, 0.31], 0.012, STEEL, 4));
  parts.push(rod([-0.22, y - 0.27, 0.31], [0.22, y - 0.27, 0.31], 0.014, STEEL, 4));
  for (const z of [-0.06, 0.025, 0.11]) parts.push(B(w, 0.02, 0.07, 0, y - 0.012, z, YELLOW));
  for (const yy of [0.06, 0.135, 0.21]) parts.push(B(w, 0.055, 0.016, 0, y + yy, -0.118 - yy * 0.06, YELLOW));
  return mergeSmooth(parts);
}
// A station, in its own frame (the line along z). The top one has an arched roof on four
// columns over the bullwheel; the valley one is open, so that it does not stand in front of
// the lodge: the wheel on its mast under a round cover. Both have the drive under the wheel,
// the attendant's cabin beside it and a rail for the queue.
export function stationParts(big, wheelY, arm) {
  const parts = [];
  const cx = arm + 0.38; // the columns stand clear of the chairs
  const len = 1.25;
  const eave = wheelY + 0.3;
  if (big) {
    parts.push(snowPad(cx * 2 + 1.3, len + 0.5, -0.2, 0.2, -0.25, 0, 0xeef3fb, true));
    // the cover over the wheel, on the mast: red, snow on it
    parts.push({ geo: new THREE.CylinderGeometry(arm + 0.2, arm + 0.24, 0.07, 16), matrix: place(0, wheelY + 0.22, 0), color: 0xc8392b });
    parts.push({ geo: new THREE.CylinderGeometry(arm + 0.25, arm + 0.25, 0.03, 16), matrix: place(0, wheelY + 0.18, 0), color: YELLOW });
    parts.push(mound(0, wheelY + 0.25, 0, arm + 0.2, 0.13));
    parts.push(rod([0, wheelY - 0.1, 0], [0, wheelY + 0.2, 0], 0.05, DARK, 6));
    for (const s of [-1, 1]) parts.push(beam([s * 0.12, wheelY - 0.75, 0], [s * 0.34, wheelY - 0.3, 0], 0.04, 0.04, STEEL));
  } else {
    // the top station stands on a ledge built out from the wall
    parts.push(B(cx * 2 + 1.3, 1.9, len + 0.5, -0.2, -1.0, 0, 0x8d8f99));
    parts.push(B(cx * 2 + 1.4, 0.08, len + 0.6, -0.2, -0.04, 0, 0x7f818c));
    parts.push(snowPad(cx * 2 + 1.4, len + 0.6, 0, 0.1, -0.2, 0, SNOW, true));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(rod([sx * cx, -0.2, sz * (len / 2 - 0.12)], [sx * cx, eave, sz * (len / 2 - 0.12)], 0.045, STEEL, 6));
    for (const sx of [-1, 1]) parts.push(B(0.07, 0.08, len, sx * cx, eave, 0, DARK));
    // the roof: an arch along the line, in the lift's red, snow on it
    const R = cx + 0.14;
    const rise = 0.34;
    const span = [-1, -0.94, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 0.94, 1];
    const archY = (s) => eave + 0.04 + rise * Math.sqrt(Math.max(0, 1 - s * s));
    parts.push(sheet(span, [-1, 1], (s, t) => [s * R, archY(s), t * len / 2], 0xc8392b));
    parts.push(sheet(span, [1, -1], (s, t) => [s * R, archY(s) - 0.03, t * len / 2], 0x7a241c)); // its underside
    parts.push(sheet(span, [1, 0], (s, v) => [s * R, v ? archY(s) : eave + 0.01, len / 2], YELLOW)); // the fascia at each end
    parts.push(sheet(span, [0, 1], (s, v) => [s * R, v ? archY(s) : eave + 0.01, -len / 2], YELLOW));
    parts.push(sheet(EDGE, EDGE_S, (s, t) => [s * (R + 0.02), archY(s * 0.985) - 0.02 + 0.13 * rounded(s, t) * (0.85 + 0.15 * Math.sin(s * 4 + t * 3)), t * (len / 2 + 0.03)], SNOW));
    parts.push(rod([0, wheelY - 0.1, 0], [0, eave, 0], 0.05, DARK, 6));
  }
  // the drive: a column and a housing under the wheel
  parts.push(rod([0, -0.2, 0], [0, wheelY - 0.3, 0], 0.11, STEEL, 8, 0.09));
  parts.push(blob(0, wheelY - 0.2, 0, 0.26, 0.13, 0.36, YELLOW, 9, 5));
  // the cabin
  {
    const x = -cx - 0.4; const w = 0.56; const d = 0.62; const h = 0.74;
    parts.push(B(w, h * 0.45, d, x, h * 0.22 - 0.1, 0, 0x8f5d3d));
    parts.push(B(w - 0.02, h * 0.36, d - 0.02, x, h * 0.6 - 0.02, 0, 0x7fb4dc)); // glass all round
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(B(0.04, h * 0.4, 0.04, x + sx * (w / 2 - 0.02), h * 0.6, sz * (d / 2 - 0.02), 0x4a2f22));
    parts.push(B(w + 0.14, 0.05, d + 0.14, x, h * 0.82, 0, 0x4a2f22));
    parts.push(snowPad(w + 0.18, d + 0.18, h * 0.84, 0.11, x, 0));
    parts.push(B(0.18, 0.34, 0.03, x - 0.1, 0.13, d / 2 + 0.01, 0x33384a));
  }
  // the queue's rail
  for (const z of [-0.3, 0.3]) {
    parts.push(rod([cx + 0.45, 0.3, z], [cx + 0.02, 0.3, z], 0.014, YELLOW, 4));
    for (const x of [cx + 0.45, cx + 0.22]) parts.push(rod([x, -0.1, z], [x, 0.3, z], 0.016, STEEL, 4));
  }
  return parts;
}
// the bullwheel: a rim, a hub and six spokes, lying flat
export function bullwheelGeo(R) {
  const parts = [
    { geo: new THREE.TorusGeometry(R, 0.04, 5, 18), matrix: place(0, 0, 0, Math.PI / 2, 0, 0), color: YELLOW },
    { geo: new THREE.CylinderGeometry(0.1, 0.1, 0.12, 8), matrix: place(0, 0, 0), color: DARK },
  ];
  for (let k = 0; k < 3; k++) parts.push(B(R * 2, 0.045, 0.05, 0, 0, 0, DARK, 0, (k * Math.PI) / 3, 0));
  return mergeSmooth(parts);
}

// ---- on the pistes ----------------------------------------------------------------------------------
// a marker pole in the run's colour with an orange top
export const polePart = (x, y, z, color) => [
  { geo: new THREE.CylinderGeometry(0.02, 0.024, 0.5, 5), matrix: place(x, y + 0.24, z), color },
  { geo: new THREE.CylinderGeometry(0.03, 0.03, 0.1, 6), matrix: place(x, y + 0.53, z), color: 0xff7a1a },
  { geo: ball(0.03, 6, 3), matrix: place(x, y + 0.58, z), color: 0xff7a1a },
];
// the sign at the top of a run: a post, a white board and on it the run's mark
// (green circle, blue square, black diamond)
export function signGeo(key, color) {
  const parts = [rod([0, -0.1, 0], [0, 0.78, 0], 0.035, 0x3a3f4a, 6), mound(0, -0.02, 0, 0.2, 0.09)];
  const y = 1.05;
  if (key === 'g') {
    parts.push({ geo: new THREE.CylinderGeometry(0.37, 0.37, 0.04, 18), matrix: place(0, y, -0.02, Math.PI / 2, 0, 0), color: 0xffffff });
    parts.push({ geo: new THREE.CylinderGeometry(0.3, 0.3, 0.06, 18), matrix: place(0, y, 0, Math.PI / 2, 0, 0), color });
  } else {
    const turn = key === 'k' ? Math.PI / 4 : 0;
    parts.push(B(0.6, 0.6, 0.04, 0, y, -0.02, 0xffffff, 0, 0, turn));
    parts.push(B(0.5, 0.5, 0.06, 0, y, 0, color, 0, 0, turn));
  }
  parts.push(snowPad(key === 'g' ? 0.34 : key === 'k' ? 0.2 : 0.6, 0.07, key === 'g' ? y + 0.345 : key === 'k' ? y + 0.4 : y + 0.3, 0.05, 0, -0.01));
  return mergeSmooth(parts);
}
// a slalom gate: two sprung poles with a panel between
export function gateParts(x, y, z, color) {
  return [
    cap([x, y - 0.05, z], [x, y + 0.62, z], 0.022, color, 5, 1),
    cap([x + 0.3, y - 0.05, z], [x + 0.3, y + 0.62, z], 0.022, color, 5, 1),
    B(0.3, 0.2, 0.015, x + 0.15, y + 0.48, z, color),
    B(0.3, 0.035, 0.018, x + 0.15, y + 0.48, z, 0xffffff),
  ];
}
// the finish: an inflated arch across the foot of the run
export function archParts(halfW) {
  const red = 0xe02a1c;
  const parts = [];
  const legH = 0.62;
  for (const s of [-1, 1]) {
    parts.push(cap([s * halfW, -0.05, 0], [s * halfW, legH, 0], 0.085, red, 8, 2));
    parts.push(cap([s * halfW, 0.0, 0], [s * halfW, 0.16, 0], 0.092, 0xffffff, 8, 1));
    parts.push(mound(s * halfW, -0.03, 0, 0.2, 0.08));
  }
  parts.push({ geo: new THREE.TorusGeometry(halfW, 0.085, 7, 14, Math.PI), matrix: place(0, legH, 0), color: red });
  return parts;
}
