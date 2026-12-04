// The resort as a place: the lodge with its lit windows and its smoke, the huts down
// the valley, the patrol hut on the crest with the patroller beside it, the snowcat by
// the valley station, the people (skiers on the runs that opened, riders on the chairs)
// and race day's gates, finish and crowd. world.js owns the mountain these stand on.

import * as THREE from 'three';
import { COLS, MOUNTAIN, RUN_KEYS } from '../../src/rules.js';
import { surf, surfNormal } from './terrain.js';
import { rng, mergeParts, place, box, lerp, clamp01, lambert } from './kit.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _p = V3();
const _a = V3();
const _b = V3();
const _n = V3();
const _f = V3();
const _g = V3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _s = V3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

const JACKETS = [0xe23c3c, 0x2f7de0, 0xf0b429, 0x2fbf71, 0xb05cd6, 0xff7a3d, 0x23c4c4, 0xf06292, 0xf4f4f4];
const SKIERS_PER_RUN = 7;
// how each run is skied: speed (cells a second), how wide and how often they turn
const STYLE = {
  g: { speed: 0.42, wide: 0.25, turns: 2.6 },
  b: { speed: 0.56, wide: 0.24, turns: 3.4 },
  k: { speed: 0.74, wide: 0.2, turns: 5.2 },
};

// a gabled roof: a prism lying along z
function roof(w, h, d) {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(0, h); shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  return g;
}

// a chalet: stone below, timber above, a wide roof under snow. Returns its parts and its windows.
function chalet(w, d, wallH, roofH, o = {}) {
  const stone = o.stone ?? 0x8d8f99;
  const timber = o.timber ?? 0x8a5a3c;
  const dark = 0x5d3a28;
  const parts = [
    { geo: box(w + 0.1, wallH * 0.42, d + 0.08), matrix: place(0, wallH * 0.16, 0), color: stone },
    { geo: box(w, wallH * 0.62, d), matrix: place(0, wallH * 0.68, 0), color: timber },
    { geo: roof(w + 0.42, roofH, d + 0.34), matrix: place(0, wallH * 0.98, 0), color: dark },
    { geo: roof(w + 0.48, roofH, d + 0.4), matrix: place(0, wallH * 0.98 + 0.09, 0), color: 0xf7faff }, // snow on the roof
    { geo: roof(w - 0.12, roofH * 0.8, d - 0.06), matrix: place(0, wallH * 0.97, 0), color: timber }, // the gable ends
  ];
  const win = [];
  const window_ = (x, y, z, ww, hh, sideways) => {
    win.push({ geo: sideways ? box(0.03, hh, ww) : box(ww, hh, 0.03), matrix: place(x, y, z), color: 0xffffff });
    // a frame, and shutters on the long walls
    if (!sideways) for (const sx of [-1, 1]) parts.push({ geo: box(ww * 0.34, hh * 1.1, 0.025), matrix: place(x + sx * ww * 0.72, y, z - 0.005), color: 0x2f5a44 });
  };
  return { parts, win, window: window_, w, d, wallH, roofH };
}

export function createResort(scene, world) {
  const resort = {};
  const random = rng(515);
  const litMat = new THREE.MeshBasicMaterial({ color: 0xffd27a }); // every window that is not the lodge's

  // ---- the lodge -----------------------------------------------------------------------
  {
    const i = MOUNTAIN.feat.indexOf('L');
    const u = (i % COLS) + 0.5;
    const v = Math.floor(i / COLS) + 0.6;
    const at = surf(u, v, V3());
    const W = 1.62; const D = 1.06; const H = 0.98; const RH = 0.62;
    const c = chalet(W, D, H, RH);
    // the long balcony under the eaves, the door, the chimney, a bench of snow on the terrace
    c.parts.push({ geo: box(W + 0.16, 0.05, 0.22), matrix: place(0, H * 0.42, D / 2 + 0.1), color: 0x5d3a28 });
    for (let k = 0; k <= 6; k++) c.parts.push({ geo: box(0.035, 0.17, 0.035), matrix: place(lerp(-W / 2 - 0.04, W / 2 + 0.04, k / 6), H * 0.42 + 0.1, D / 2 + 0.2), color: 0x5d3a28 });
    c.parts.push({ geo: box(W + 0.16, 0.035, 0.035), matrix: place(0, H * 0.42 + 0.19, D / 2 + 0.2), color: 0x6e4732 });
    c.parts.push({ geo: box(0.26, 0.34, 0.04), matrix: place(0, 0.17, D / 2 + 0.05), color: 0x3b2418 });
    c.parts.push({ geo: box(0.2, 0.56, 0.2), matrix: place(W * 0.27, H + RH * 0.72, -D * 0.18), color: 0x7b7d86 });
    c.parts.push({ geo: box(0.25, 0.07, 0.25), matrix: place(W * 0.27, H + RH * 0.72 + 0.3, -D * 0.18), color: 0xf7faff });
    c.parts.push({ geo: box(W + 0.5, 0.08, 0.5), matrix: place(0, 0.0, D / 2 + 0.34), color: 0xe9eef8 }); // the terrace
    for (const x of [-0.52, 0, 0.52]) c.window(x, H * 0.7, D / 2 + 0.012, 0.22, 0.2);
    for (const x of [-0.5, 0.5]) c.window(x, H * 0.2, D / 2 + 0.052, 0.2, 0.15);
    c.window(0, H + RH * 0.32, D / 2 - 0.02, 0.2, 0.16);
    for (const z of [-0.24, 0.24]) for (const sx of [-1, 1]) c.window(sx * (W / 2 + 0.012), H * 0.7, z, 0.2, 0.18, true);
    const lodge = new THREE.Mesh(mergeParts(c.parts), lambert({ vertexColors: true }));
    lodge.position.copy(at);
    lodge.castShadow = true; lodge.receiveShadow = true;
    scene.add(lodge);
    const windows = new THREE.Mesh(mergeParts(c.win), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    windows.position.copy(at);
    scene.add(windows);
    // the light the windows throw on the snow
    const glowTex = (() => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      const g = cv.getContext('2d');
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,196,110,0.9)'); grad.addColorStop(0.45, 'rgba(255,170,80,0.35)'); grad.addColorStop(1, 'rgba(255,150,60,0)');
      g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })();
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.2), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    surfNormal(u, v + 0.3, _n);
    pool.position.copy(surf(u, v + 0.42, _p)).addScaledVector(_n, 0.07);
    pool.lookAt(_p.copy(pool.position).add(_n));
    pool.renderOrder = 3;
    scene.add(pool);
    resort.glowTex = glowTex;
    // what is left when a slide has been through it
    const pr = rng(88);
    const planks = [];
    for (let k = 0; k < 22; k++) {
      const len = 0.3 + pr() * 0.7;
      planks.push({ geo: box(len, 0.05, 0.09), color: pr() < 0.3 ? 0xf7faff : pr() < 0.5 ? 0x5d3a28 : 0x8a5a3c, matrix: place((pr() - 0.5) * 2.3, 0.08 + pr() * 0.3, 0.2 + pr() * 1.5, (pr() - 0.5) * 0.9, pr() * 3.1, (pr() - 0.5) * 0.9) });
    }
    const wreckage = new THREE.Mesh(mergeParts(planks), lambert({ vertexColors: true }));
    wreckage.position.copy(at);
    wreckage.castShadow = true;
    wreckage.visible = false;
    scene.add(wreckage);

    const lodgeState = { mesh: lodge, windows, pool, pos: at, cell: i, wreck: 0, wrecked: false, chimney: V3(at.x + W * 0.27, at.y + H + RH * 0.72 + 0.4, at.z - D * 0.18) };
    const pose = () => {
      const w = lodgeState.wreck;
      const k = 1 - (1 - w) * (1 - w);
      for (const m of [lodge, windows]) {
        m.position.set(at.x + 0.12 * k, at.y - 0.46 * k, at.z + 0.34 * k);
        m.rotation.set(0.5 * k, 0.16 * k, 0.26 * k);
      }
      wreckage.visible = w > 0.35;
      wreckage.scale.setScalar(0.4 + 0.6 * clamp01((w - 0.35) / 0.5));
    };
    lodgeState.hit = () => { lodgeState.wrecked = true; };
    lodgeState.set = (wrecked) => { lodgeState.wrecked = wrecked; lodgeState.wreck = wrecked ? 1 : 0; pose(); };
    lodgeState.update = (dt) => {
      const goal = lodgeState.wrecked ? 1 : 0;
      if (lodgeState.wreck === goal) return;
      lodgeState.wreck = goal ? Math.min(1, lodgeState.wreck + dt * 2.4) : 0;
      pose();
    };
    resort.lodge = lodgeState;
  }

  // ---- huts down the valley, the patrol hut on the crest, the snowcat ------------------------------
  const lamps = []; // small pools of light at night: { mesh, base }
  {
    const parts = [];
    const win = [];
    const add = (c, at, turn, scale = 1) => {
      const m = place(at.x, at.y - 0.04, at.z, 0, turn, 0, scale, scale, scale);
      for (const p of c.parts) parts.push({ geo: p.geo, color: p.color, matrix: m.clone().multiply(p.matrix) });
      for (const p of c.win) win.push({ geo: p.geo, color: p.color, matrix: m.clone().multiply(p.matrix) });
    };
    // the valley
    for (const [u, v, turn, w] of [[-0.75, 8.35, 0.5, 0.95], [-1.9, 9.3, -0.3, 0.8], [5.85, 8.5, -0.5, 0.9], [6.9, 9.5, 0.2, 0.8], [0.35, 10.3, 0.1, 0.85], [4.6, 10.6, -0.2, 0.9]]) {
      const c = chalet(w, w * 0.78, 0.62, 0.42, { timber: random() < 0.5 ? 0x7c4f35 : 0x94623f });
      c.window(-w * 0.24, 0.42, w * 0.39 + 0.012, 0.15, 0.14);
      c.window(w * 0.24, 0.42, w * 0.39 + 0.012, 0.15, 0.14);
      add(c, surf(u, v, V3()), turn);
    }
    // the patrol hut, on a shoulder of the crest above the Bowl
    const hutAt = surf(1.02, -0.86, V3());
    {
      const c = chalet(0.62, 0.5, 0.42, 0.26, { timber: 0x9a4a2c, stone: 0x7b7d86 });
      c.parts.push({ geo: box(0.9, 0.5, 0.8), matrix: place(0, -0.27, 0), color: 0x6f6878 }); // a plinth of rock under it
      c.parts.push({ geo: box(0.035, 1.1, 0.035), matrix: place(0.42, 0.55, -0.1), color: 0x2c323c }); // the weather mast
      c.parts.push({ geo: box(0.3, 0.03, 0.03), matrix: place(0.42, 1.08, -0.1), color: 0x2c323c });
      c.parts.push({ geo: box(0.09, 0.09, 0.03), matrix: place(0.55, 1.08, -0.1), color: 0xf5c518 });
      c.window(0, 0.3, 0.262, 0.16, 0.13);
      add(c, hutAt, 0.25);
    }
    resort.patrolHut = hutAt;
    const huts = new THREE.Mesh(mergeParts(parts), lambert({ vertexColors: true }));
    huts.castShadow = true; huts.receiveShadow = true;
    scene.add(huts);
    scene.add(new THREE.Mesh(mergeParts(win), litMat));

    // the patroller: a red jacket, a pack, skis stood in the snow beside her
    {
      const p = [
        { geo: box(0.1, 0.17, 0.08), matrix: place(0, 0.085, 0), color: 0x2b3040 },
        { geo: box(0.13, 0.17, 0.09), matrix: place(0, 0.25, 0), color: 0xd8322a },
        { geo: box(0.04, 0.15, 0.05), matrix: place(-0.085, 0.25, 0.01, 0, 0, 0.2), color: 0xd8322a },
        { geo: box(0.04, 0.15, 0.05), matrix: place(0.085, 0.25, 0.01, 0, 0, -0.2), color: 0xd8322a },
        { geo: box(0.085, 0.085, 0.085), matrix: place(0, 0.385, 0), color: 0xf2c9a4 },
        { geo: box(0.095, 0.045, 0.095), matrix: place(0, 0.435, 0), color: 0xf7f7f7 },
        { geo: box(0.1, 0.13, 0.05), matrix: place(0, 0.26, -0.07), color: 0xf0b429 },
        { geo: box(0.025, 0.5, 0.012), matrix: place(0.2, 0.25, -0.02, 0.06, 0, 0.05), color: 0x2f7de0 },
        { geo: box(0.025, 0.5, 0.012), matrix: place(0.25, 0.25, -0.02, 0.06, 0, -0.03), color: 0x2f7de0 },
      ];
      const mara = new THREE.Mesh(mergeParts(p), lambert({ vertexColors: true }));
      mara.position.copy(surf(1.36, -0.8, V3()));
      mara.scale.setScalar(1.25);
      mara.rotation.y = -0.2;
      mara.castShadow = true;
      scene.add(mara);
      resort.patroller = mara;
    }

    // the snowcat, parked by the valley station
    {
      const red = 0xd23a2a;
      const p = [
        { geo: box(0.62, 0.12, 0.9), matrix: place(0, 0.1, 0), color: 0x23262e }, // tracks
        { geo: box(0.5, 0.16, 0.8), matrix: place(0, 0.22, 0), color: red },
        { geo: box(0.44, 0.24, 0.36), matrix: place(0, 0.42, 0.14), color: red },
        { geo: box(0.4, 0.14, 0.02), matrix: place(0, 0.45, 0.325), color: 0x9fd0ff },
        { geo: box(0.76, 0.16, 0.05), matrix: place(0, 0.14, 0.56, 0.25), color: 0xc9ced8 }, // the blade
        { geo: box(0.7, 0.05, 0.16), matrix: place(0, 0.08, -0.54), color: 0xc9ced8 }, // the tiller
        { geo: box(0.05, 0.06, 0.05), matrix: place(0, 0.57, 0.1), color: 0xffa726 },
      ];
      const cat = new THREE.Mesh(mergeParts(p), lambert({ vertexColors: true }));
      cat.castShadow = true;
      scene.add(cat);
      // its headlights: a pool of light thrown ahead of it at night
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.6), new THREE.MeshBasicMaterial({ map: resort.glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      beam.renderOrder = 3;
      scene.add(beam);
      // At night it grooms: out from the valley station, up the Green run and back, then the
      // Blue, then the Black (the rules clear the pistes overnight). By day it is parked.
      const route = [[3.82, 7.7], [2.2, 8.75], [0.5, 8.7], [0.5, 5.3], [0.5, 8.7], [3.5, 8.85], [3.5, 5.3], [3.5, 8.85], [4.5, 8.9], [4.5, 5.3], [4.5, 8.9], [3.82, 7.7]];
      const lens = route.slice(1).map((q, k) => Math.hypot(q[0] - route[k][0], q[1] - route[k][1]));
      const total = lens.reduce((a, b) => a + b, 0);
      resort.cat = { mesh: cat, beam, route, lens, total, s: 0, out: false };
    }
    // lamps: by the valley station, at the patrol hut and at each hut's door
    for (const [u, v, size] of [[3.1, 8.05, 2.6], [1.02, -0.7, 1.5], [-0.75, 8.55, 1.6], [5.85, 8.7, 1.6], [0.35, 10.5, 1.5], [4.6, 10.8, 1.5]]) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.8), new THREE.MeshBasicMaterial({ map: resort.glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      surfNormal(u, v, _n);
      mesh.position.copy(surf(u, v, _p)).addScaledVector(_n, 0.07);
      mesh.lookAt(_p.copy(mesh.position).add(_n));
      mesh.renderOrder = 3;
      scene.add(mesh);
      lamps.push(mesh);
    }
  }

  // ---- smoke from the lodge's chimney: a few soft lumps, rising and thinning ---------------------
  const SMOKE = 7;
  const smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshLambertMaterial({ color: 0xe9edf5, transparent: true, opacity: 0.42, depthWrite: false, flatShading: true }), SMOKE);
  smoke.frustumCulled = false;
  smoke.renderOrder = 7;
  scene.add(smoke);

  // ---- people ---------------------------------------------------------------------------------
  // a skier, crouched a little over the skis; white takes the instance's jacket colour
  const skierGeo = mergeParts([
    { geo: box(0.035, 0.014, 0.4), matrix: place(-0.045, 0.007, 0.02), color: 0x30343f },
    { geo: box(0.035, 0.014, 0.4), matrix: place(0.045, 0.007, 0.02), color: 0x30343f },
    { geo: box(0.11, 0.15, 0.08), matrix: place(0, 0.09, -0.01, -0.25), color: 0x3a3f52 },
    { geo: box(0.14, 0.17, 0.09), matrix: place(0, 0.24, 0.02, 0.3), color: 0xffffff },
    { geo: box(0.04, 0.13, 0.04), matrix: place(-0.09, 0.22, 0.06, 0.9), color: 0xffffff },
    { geo: box(0.04, 0.13, 0.04), matrix: place(0.09, 0.22, 0.06, 0.9), color: 0xffffff },
    { geo: box(0.09, 0.09, 0.09), matrix: place(0, 0.37, 0.06), color: 0xf2f2f2 },
  ]);
  const skiers = [];
  for (const key of RUN_KEYS) for (let k = 0; k < SKIERS_PER_RUN; k++) skiers.push({ key, k, on: false, v: 0, phase: random() * 6.28, speed: 0.85 + random() * 0.35, wait: 0, colour: JACKETS[Math.floor(random() * JACKETS.length)], off: (random() - 0.5) * 0.16 });
  const skierMesh = new THREE.InstancedMesh(skierGeo, lambert({ vertexColors: true }), skiers.length);
  skierMesh.castShadow = true;
  skierMesh.frustumCulled = false;
  skiers.forEach((s, k) => { skierMesh.setMatrixAt(k, HIDDEN); skierMesh.setColorAt(k, _c.set(s.colour)); });
  scene.add(skierMesh);

  // two riders on a chair, seen from below the cable
  const riderGeo = (() => {
    const parts = [];
    for (const [x, tone] of [[-0.11, 0xffffff], [0.11, 0xf2e2c4]]) {
      parts.push({ geo: box(0.1, 0.2, 0.09), matrix: place(x, -0.5, 0), color: tone });
      parts.push({ geo: box(0.085, 0.085, 0.085), matrix: place(x, -0.35, 0.01), color: 0xf2f2f2 });
      parts.push({ geo: box(0.09, 0.06, 0.2), matrix: place(x, -0.62, 0.1), color: 0x3a3f52 });
      parts.push({ geo: box(0.085, 0.16, 0.05), matrix: place(x, -0.7, 0.2), color: 0x3a3f52 });
      parts.push({ geo: box(0.07, 0.012, 0.36), matrix: place(x, -0.79, 0.24), color: 0x30343f });
    }
    return mergeParts(parts);
  })();
  const riders = world.lift.chairs.map((chair) => ({ chair, on: false, wasUp: chair.up }));
  const riderMesh = new THREE.InstancedMesh(riderGeo, lambert({ vertexColors: true }), riders.length);
  riderMesh.castShadow = true;
  riderMesh.frustumCulled = false;
  riders.forEach((r, k) => { riderMesh.setMatrixAt(k, HIDDEN); riderMesh.setColorAt(k, _c.set(JACKETS[(k * 3) % JACKETS.length])); });
  scene.add(riderMesh);

  // ---- race day: gates down the Black run, then the finish, the bunting and the crowd -----------------
  const race = { stage: 0 };
  {
    const c = MOUNTAIN.runs.k[0] % COLS;
    const v0 = Math.floor(MOUNTAIN.runs.k[0] / COLS);
    race.c = c; race.v0 = v0;
    const gates = [];
    for (let k = 0; k < 7; k++) {
      const v = v0 + 0.25 + k * 0.5;
      const u = c + (k % 2 ? 0.7 : 0.3);
      const at = surf(u, v, V3());
      const colour = k % 2 ? 0x2a6be0 : 0xe02a1c;
      gates.push({ geo: box(0.05, 0.62, 0.05), color: colour, matrix: place(at.x, at.y + 0.31, at.z) });
      gates.push({ geo: box(0.26, 0.2, 0.03), color: colour, matrix: place(at.x + 0.13, at.y + 0.5, at.z) });
    }
    const gateMesh = new THREE.Mesh(mergeParts(gates), lambert({ vertexColors: true, emissive: 0x2a1410, emissiveIntensity: 0.6 }));
    gateMesh.castShadow = true;
    gateMesh.visible = false;
    scene.add(gateMesh);
    // the finish: two posts and a chequered banner across the foot of the run
    const chk = document.createElement('canvas');
    chk.width = 64; chk.height = 16;
    const g = chk.getContext('2d');
    for (let x = 0; x < 8; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#14161c' : '#ffffff'; g.fillRect(x * 8, y * 8, 8, 8); }
    const chkTex = new THREE.CanvasTexture(chk);
    chkTex.colorSpace = THREE.SRGBColorSpace;
    const arch = new THREE.Group();
    const foot = surf(c + 0.5, v0 + 2.05, V3());
    arch.position.copy(foot);
    const postMat = lambert({ color: 0xe9edf5 });
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(box(0.07, 1.25, 0.07), postMat);
      post.position.set(sx * 0.46, 0.62, 0);
      arch.add(post);
    }
    const banner = new THREE.Mesh(box(0.99, 0.26, 0.04), new THREE.MeshBasicMaterial({ map: chkTex }));
    banner.position.set(0, 1.12, 0);
    arch.add(banner);
    arch.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    arch.visible = false;
    scene.add(arch);
    // bunting from the finish to the lodge side and out to the edge of the woods
    const flags = [];
    const line = (fromU, fromV, toU, toV, n) => {
      const A = surf(fromU, fromV, V3()); A.y += 1.25;
      const B = surf(toU, toV, V3()); B.y += 1.0;
      flags.push({ geo: box(0.05, 1.0, 0.05), color: 0xe9edf5, matrix: place(B.x, B.y - 0.5, B.z) });
      for (let k = 1; k < n; k++) {
        const f = k / n;
        const pt = V3().lerpVectors(A, B, f);
        pt.y -= Math.sin(f * Math.PI) * 0.32;
        const tri = new THREE.ConeGeometry(0.085, 0.17, 3, 1);
        flags.push({ geo: tri, color: [0xe02a1c, 0xf5c518, 0x2a6be0, 0xffffff][k % 4], matrix: place(pt.x, pt.y - 0.09, pt.z, Math.PI, 0, 0, 1, 1, 0.25) });
      }
    };
    line(c + 0.04, v0 + 2.05, c - 0.75, v0 + 2.5, 9);
    line(c + 0.96, v0 + 2.05, c + 1.55, v0 + 2.4, 8);
    const bunting = new THREE.Mesh(mergeParts(flags), lambert({ vertexColors: true, emissive: 0x221a10, emissiveIntensity: 0.5 }));
    bunting.visible = false;
    scene.add(bunting);
    // the crowd below the finish, standing clear of the run
    const standGeo = mergeParts([
      { geo: box(0.11, 0.17, 0.08), matrix: place(0, 0.085, 0), color: 0x3a3f52 },
      { geo: box(0.14, 0.17, 0.09), matrix: place(0, 0.255, 0), color: 0xffffff },
      { geo: box(0.09, 0.09, 0.09), matrix: place(0, 0.385, 0), color: 0xf2c9a4 },
      { geo: box(0.1, 0.04, 0.1), matrix: place(0, 0.44, 0), color: 0xffffff },
    ]);
    const cr = rng(31);
    const crowdSpots = [];
    for (let k = 0; k < 18; k++) {
      const left = k % 2 === 0;
      const u = left ? c - 0.08 - cr() * 0.5 : c + 1.08 + cr() * 0.45;
      const v = v0 + 2.12 + cr() * 0.55;
      crowdSpots.push({ pos: surf(u, v, V3()), turn: (left ? 0.9 : -0.9) + (cr() - 0.5) * 0.5 + Math.PI, hop: cr() * 6.28, colour: JACKETS[Math.floor(cr() * JACKETS.length)] });
    }
    const crowd = new THREE.InstancedMesh(standGeo, lambert({ vertexColors: true }), crowdSpots.length);
    crowdSpots.forEach((s, k) => crowd.setColorAt(k, _c.set(s.colour)));
    crowd.castShadow = true;
    crowd.visible = false;
    crowd.frustumCulled = false;
    scene.add(crowd);
    race.crowd = crowd;
    race.spots = crowdSpots;
    race.show = () => { gateMesh.visible = race.stage > 0; arch.visible = race.stage > 1; bunting.visible = race.stage > 1; crowd.visible = race.stage > 1; };
  }
  resort.setRace = (stage) => { race.stage = stage; race.show(); };

  // ---- who is out ---------------------------------------------------------------------------------
  // `open`: the runs that opened today (their keys); `riders`: the lift is carrying people
  let open = new Set();
  let ridersOn = false;
  resort.setOpen = (keys, liftRuns = keys.length > 0) => {
    open = new Set(keys);
    ridersOn = liftRuns && keys.length > 0;
    // the first ones are already on their way down when the runs open
    for (const s of skiers) if (open.has(s.key) && !s.on && s.wait <= 0) s.wait = s.k === 0 ? 0.2 : 0.6 + s.k * (1.1 + random() * 0.9);
  };
  // nobody at all, at once: a new dawn, before the resort has opened
  resort.clearPeople = () => {
    open = new Set();
    ridersOn = false;
    skiers.forEach((s, k) => { s.on = false; s.wait = 0; skierMesh.setMatrixAt(k, HIDDEN); });
    skierMesh.instanceMatrix.needsUpdate = true;
    riders.forEach((r, k) => { r.on = false; riderMesh.setMatrixAt(k, HIDDEN); });
    riderMesh.instanceMatrix.needsUpdate = true;
  };
  // how many are skiing each run right now (for the tests)
  resort.skiing = () => Object.fromEntries(RUN_KEYS.map((key) => [key, skiers.filter((s) => s.key === key && s.on).length]));
  resort.riding = () => riders.filter((r) => r.on).length;

  const e = new THREE.Euler();
  const smokeT = Array.from({ length: SMOKE }, (_, k) => k / SMOKE);
  resort.update = (t, dt) => {
    const lodge = resort.lodge;
    lodge.update(dt);
    // the windows glow at first light and at night and pale by noon; a wrecked lodge is dark
    const tod = world.tod;
    const day = tod <= 1 ? tod : 1 - Math.min(1, (tod - 1) * 2);
    const lit = lerp(1.5, 0.75, Math.max(0, day));
    lodge.windows.material.color.setRGB(1, 0.82, 0.48).multiplyScalar(lit * (1 - lodge.wreck));
    const dim = clamp01(1 - Math.max(0, day) * 1.6); // how much the lamps count against the daylight
    lodge.pool.material.opacity = (0.2 + 0.62 * world.dark) * dim * (1 - lodge.wreck);
    litMat.color.setRGB(1, 0.82, 0.48).multiplyScalar(lit);
    for (const lamp of lamps) lamp.material.opacity = (0.1 + 0.45 * world.dark) * dim;

    // the snowcat: out on the pistes while it is dark, parked by the valley station otherwise
    {
      const cat = resort.cat;
      const night = world.dark > 0.6 && !lodge.wrecked;
      if (night && !cat.out) { cat.out = true; cat.s = 0; }
      if (!night && cat.out && world.dark < 0.2) { cat.out = false; cat.s = 0; }
      if (cat.out) cat.s = Math.min(cat.total, cat.s + dt * 1.25);
      let k = 0;
      let left = cat.s;
      while (k < cat.lens.length - 1 && left > cat.lens[k]) { left -= cat.lens[k]; k++; }
      const f = cat.lens[k] ? Math.min(1, left / cat.lens[k]) : 0;
      const u = lerp(cat.route[k][0], cat.route[k + 1][0], f);
      const v = lerp(cat.route[k][1], cat.route[k + 1][1], f);
      surf(u, v, _a);
      surfNormal(u, v, _n);
      // it faces the way it is going; parked, it faces the valley
      const du = cat.out && cat.s < cat.total ? cat.route[k + 1][0] - cat.route[k][0] : 0.4;
      const dv = cat.out && cat.s < cat.total ? cat.route[k + 1][1] - cat.route[k][1] : 0.9;
      surf(u + du * 0.05, v + dv * 0.05, _b).sub(_a).normalize();
      _q.setFromUnitVectors(UP, _n);
      _f.copy(_b).projectOnPlane(_n).normalize();
      _g.set(0, 0, 1).applyQuaternion(_q);
      _q2.setFromAxisAngle(_n, Math.atan2(_p.crossVectors(_g, _f).dot(_n), _g.dot(_f)));
      _q.premultiply(_q2);
      cat.mesh.position.copy(_a);
      cat.mesh.quaternion.copy(_q);
      cat.beam.material.opacity = cat.out && cat.s < cat.total ? 0.5 * world.dark : 0;
      if (cat.beam.material.opacity > 0) {
        cat.beam.position.copy(_a).addScaledVector(_f, 1.5).addScaledVector(_n, 0.08);
        cat.beam.quaternion.copy(_q);
        cat.beam.rotateX(-Math.PI / 2);
      }
    }

    // smoke: each lump rises from the chimney, grows, drifts with the wind and is gone
    const smoking = !lodge.wrecked;
    for (let k = 0; k < SMOKE; k++) {
      smokeT[k] += dt * 0.16;
      if (smokeT[k] > 1) smokeT[k] -= 1;
      const f = smokeT[k];
      if (!smoking) { smoke.setMatrixAt(k, HIDDEN); continue; }
      _p.copy(lodge.chimney);
      _p.y += f * 2.3;
      _p.x += f * f * 1.1 + Math.sin(t * 0.9 + k) * 0.06;
      _p.z += f * 0.25;
      const size = (0.16 + 0.62 * f) * Math.min(1, f * 8) * (1 - f * f * f) * (0.8 + 0.4 * ((k * 5) % 3) / 2);
      _m.compose(_p, _q.setFromAxisAngle(UP, k * 1.7 + t * 0.3), _s.set(size * 1.25, size * 0.8, size * 1.1));
      smoke.setMatrixAt(k, _m);
    }
    smoke.instanceMatrix.needsUpdate = true;

    // skiers: down their run in linked turns, then off towards the valley station
    let any = false;
    skiers.forEach((s, k) => {
      if (!s.on) {
        if (s.wait > 0 && open.has(s.key)) {
          s.wait -= dt;
          if (s.wait <= 0) { s.on = true; s.v = world.runs[s.key].v0 + 0.08; }
        }
        if (!s.on) return;
      }
      any = true;
      const run = world.runs[s.key];
      const racing = s.key === 'k' && race.stage === 2;
      const st = STYLE[s.key];
      s.v += dt * st.speed * s.speed * (racing ? 1.35 : 1);
      const end = run.v1 - 0.35;
      if (s.v >= end) {
        s.on = false;
        skierMesh.setMatrixAt(k, HIDDEN);
        if (open.has(s.key)) s.wait = 0.4 + ((s.k * 1.7 + t) % 3.2); // and up the lift for another
        return;
      }
      // racers go from gate to gate; everyone else turns as they like
      const where = (v) => (racing
        ? run.c + 0.5 + 0.2 * Math.cos(Math.PI * ((v - race.v0 - 0.25) / 0.5)) * (v < race.v0 + 3.4 ? 1 : 0.4)
        : run.c + 0.5 + s.off + st.wide * Math.sin(v * st.turns + s.phase));
      const u = where(s.v);
      surf(u, s.v, _a);
      surf(where(s.v + 0.06), s.v + 0.06, _b);
      surfNormal(u, s.v, _n);
      _b.sub(_a).normalize();
      // stand on the slope, face where you are going, lean into the turn
      _q.setFromUnitVectors(UP, _n);
      _f.copy(_b).projectOnPlane(_n).normalize();
      _g.set(0, 0, 1).applyQuaternion(_q);
      const ang = Math.atan2(_p.crossVectors(_g, _f).dot(_n), _g.dot(_f));
      _q2.setFromAxisAngle(_n, ang);
      _q.premultiply(_q2);
      const lean = (where(s.v + 0.12) - 2 * u + where(s.v - 0.12)) * 14;
      _q2.setFromAxisAngle(_b, Math.max(-0.5, Math.min(0.5, lean)));
      _q.premultiply(_q2);
      const grow = Math.min(1, (s.v - run.v0) / 0.25, (end - s.v) / 0.3) * 1.3;
      _m.compose(_a, _q, _s.setScalar(Math.max(0.01, grow)));
      skierMesh.setMatrixAt(k, _m);
    });
    if (any || resort.skiersDirty) { skierMesh.instanceMatrix.needsUpdate = true; resort.skiersDirty = any; }

    // riders get on at the valley station while the resort is open, and off at the top
    let moved = false;
    riders.forEach((r, k) => {
      const chair = r.chair;
      if (chair.up && !r.wasUp) r.on = ridersOn && !world.lift.down && (k * 7) % 5 !== 0; // a few chairs go up empty
      if (!chair.up) r.on = false;
      if (world.lift.down) r.on = false;
      r.wasUp = chair.up;
      if (r.on) { _m.compose(chair.pos, chair.quat, _s.setScalar(1)); riderMesh.setMatrixAt(k, _m); moved = true; } else if (!r.hidden) { riderMesh.setMatrixAt(k, HIDDEN); moved = true; }
      r.hidden = !r.on;
    });
    if (moved) riderMesh.instanceMatrix.needsUpdate = true;

    // the crowd at the finish jumps about
    if (race.stage > 1) {
      race.spots.forEach((s, k) => {
        _p.copy(s.pos);
        _p.y += Math.max(0, Math.sin(t * 6 + s.hop)) * 0.07;
        e.set(0, s.turn, 0);
        _m.compose(_p, _q.setFromEuler(e), _s.setScalar(1.15));
        race.crowd.setMatrixAt(k, _m);
      });
      race.crowd.instanceMatrix.needsUpdate = true;
    }
  };

  return resort;
}
