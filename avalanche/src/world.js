// Everything that stands on the mountain: the terrain, the twenty snow slabs,
// the pistes, the forest, the lodge, the lift, the sky and the light.
// Nothing here knows the rules; main.js tells it what the board holds.

import * as THREE from 'three';
import { COLS, ROWS, STEEP, MOUNTAIN, RUN_KEYS, idx } from '../../src/rules.js';
import { surf, surfNormal, surfLift, noise2, smooth, vFromZ, uFromX, TERRAIN_V } from './terrain.js';

const V3 = () => new THREE.Vector3();
const lerp = (a, b, t) => a + (b - a) * t;
const _p = V3();
const _n = V3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = V3();
const UP = new THREE.Vector3(0, 1, 0);

// repeatable random numbers, so every load builds the same mountain
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Joins simple shapes into one flat-shaded mesh with a colour per part.
export function mergeParts(parts) {
  const pos = [];
  const col = [];
  const c = new THREE.Color();
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    const p = g.getAttribute('position');
    c.set(part.color);
    for (let k = 0; k < p.count; k++) {
      _p.fromBufferAttribute(p, k);
      if (part.matrix) _p.applyMatrix4(part.matrix);
      pos.push(_p.x, _p.y, _p.z);
      col.push(c.r, c.g, c.b);
    }
    if (g !== part.geo) g.dispose();
    part.geo.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}
const place = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
  new THREE.Vector3(sx, sy, sz),
);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

export const SNOW_LOOK = [
  { thick: 0.0, color: 0xf2f6fc, glow: 0x000000 }, // settled: the bare slope
  { thick: 0.3, color: 0xffbd45, glow: 0x6a3c00 }, // loaded: an amber slab
  { thick: 0.52, color: 0xe4472f, glow: 0x5c0a00 }, // primed: a thick red slab, cracked
];

const THAW_LOOK = { color: 0xffb03a, glow: 0x8a4400 }; // loaded snow in a thaw: still amber, but cracked and breathing like the red

const PISTE = {
  g: { color: 0x1f9d55, name: 'Green' },
  b: { color: 0x1f6fd6, name: 'Blue' },
  k: { color: 0x1b1f27, name: 'Black' },
};

// The light round the clock; setTimeOfDay blends between these. 0 is first light,
// 1 noon, 1.5 dusk, 2 the middle of the night and 3 first light again.
const SKY_KEYS = [
  { at: 0.0, el: 13, az: 34, sun: 0xff9a70, sunI: 1.9, sky: 0xa3a4ea, ground: 0xd9a9b0, hemiI: 2.3, top: 0x3d417c, horizon: 0xffb59c },
  { at: 0.4, el: 22, az: 30, sun: 0xffc392, sunI: 2.1, sky: 0xa9bbee, ground: 0xd6b9b0, hemiI: 2.0, top: 0x5676bf, horizon: 0xffd7b4 },
  { at: 0.7, el: 35, az: 24, sun: 0xffe6c6, sunI: 2.3, sky: 0xb4cdf5, ground: 0xd3d3da, hemiI: 1.6, top: 0x4d8ad8, horizon: 0xdcecff },
  { at: 1.0, el: 62, az: 8, sun: 0xffffff, sunI: 2.5, sky: 0xbcd9ff, ground: 0xe6eefc, hemiI: 1.15, top: 0x2c7be0, horizon: 0xcfe5ff },
  { at: 1.5, el: 15, az: -58, sun: 0xff9f7a, sunI: 1.5, sky: 0x8c95dc, ground: 0xa99bc4, hemiI: 1.55, top: 0x2f3a7c, horizon: 0xf0a08c },
  { at: 1.85, el: 30, az: -40, sun: 0x93a9ff, sunI: 0.62, sky: 0x50609f, ground: 0x363d68, hemiI: 1.25, top: 0x0c1232, horizon: 0x2a3566 },
  { at: 2.5, el: 34, az: -8, sun: 0x93a9ff, sunI: 0.62, sky: 0x50609f, ground: 0x363d68, hemiI: 1.25, top: 0x0c1232, horizon: 0x2a3566 },
  { at: 2.8, el: 14, az: 30, sun: 0xc79ad0, sunI: 1.0, sky: 0x7d83cc, ground: 0x8a7fa8, hemiI: 1.8, top: 0x232a63, horizon: 0xb98fa8 },
  { at: 3.0, el: 13, az: 34, sun: 0xff9a70, sunI: 1.9, sky: 0xa3a4ea, ground: 0xd9a9b0, hemiI: 2.3, top: 0x3d417c, horizon: 0xffb59c },
];
export const DAY = { dawn: 0, noon: 1, dusk: 1.5, night: 2.15, nextDawn: 3 };

export function createWorld(scene) {
  const world = {};
  const random = rng(7);

  // ---- light and sky ----------------------------------------------------------
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -13; sc.right = 13; sc.top = 13; sc.bottom = -13; sc.near = 5; sc.far = 90;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  sun.shadow.intensity = 0.8;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  scene.add(hemi);
  scene.fog = new THREE.Fog(0xffffff, 55, 190);

  const skyGeo = new THREE.SphereGeometry(230, 20, 10);
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(skyGeo.getAttribute('position').count * 3), 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10;
  scene.add(sky);

  // stars, for the nights between the dawns
  const stars = (() => {
    const sr = rng(77);
    const pts = [];
    for (let k = 0; k < 220; k++) {
      const a = sr() * Math.PI * 2;
      const h = 0.12 + sr() * 0.85;
      const r = Math.sqrt(1 - h * h);
      pts.push(Math.cos(a) * r * 215, h * 215, Math.sin(a) * r * 215);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    points.renderOrder = -9;
    points.visible = false;
    scene.add(points);
    return points;
  })();

  const cA = new THREE.Color();
  const cB = new THREE.Color();
  const mix = (a, b, t, out) => out.set(a).lerp(cB.set(b), t);
  world.sunDir = V3();
  world.sunColor = new THREE.Color();
  world.tod = -1;
  world.setTimeOfDay = (tod) => {
    tod = Math.min(3, Math.max(0, tod));
    if (Math.abs(tod - world.tod) < 0.0005) return;
    world.tod = tod;
    let k = 0;
    while (k < SKY_KEYS.length - 2 && tod > SKY_KEYS[k + 1].at) k++;
    const a = SKY_KEYS[k];
    const b = SKY_KEYS[k + 1];
    const t = (tod - a.at) / (b.at - a.at);
    const el = (lerp(a.el, b.el, t) * Math.PI) / 180;
    const az = (lerp(a.az, b.az, t) * Math.PI) / 180;
    world.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    sun.target.position.set(0, 3.5, 0.5);
    sun.position.copy(sun.target.position).addScaledVector(world.sunDir, 45);
    mix(a.sun, b.sun, t, sun.color);
    world.sunColor.copy(sun.color);
    sun.intensity = lerp(a.sunI, b.sunI, t);
    mix(a.sky, b.sky, t, hemi.color);
    mix(a.ground, b.ground, t, hemi.groundColor);
    hemi.intensity = lerp(a.hemiI, b.hemiI, t);
    const top = mix(a.top, b.top, t, new THREE.Color());
    const horizon = mix(a.horizon, b.horizon, t, new THREE.Color());
    scene.fog.color.copy(horizon);
    const pos = skyGeo.getAttribute('position');
    const col = skyGeo.getAttribute('color');
    for (let i = 0; i < pos.count; i++) {
      const h = Math.max(0, pos.getY(i) / 230);
      cA.copy(horizon).lerp(top, Math.pow(h, 0.55));
      col.setXYZ(i, cA.r, cA.g, cA.b);
    }
    col.needsUpdate = true;
    world.horizon = horizon;
    // how dark it is: 0 by day, 1 in the middle of the night
    world.dark = smooth(1.5, 1.85, tod) * (1 - smooth(2.5, 3, tod));
    stars.material.opacity = world.dark * 0.9;
    stars.visible = world.dark > 0.02;
    if (world.onLight) world.onLight();
  };

  // ---- the terrain --------------------------------------------------------------
  {
    const us = [];
    for (let u = -13.5; u <= COLS + 13.5 + 1e-6; u += (u >= -0.5 - 1e-6 && u < COLS + 0.5 - 1e-6) ? 0.5 : 1) us.push(u);
    const vs = [];
    for (let v = TERRAIN_V.min; v <= TERRAIN_V.max + 1e-6; v += 0.5) vs.push(v);
    const pos = [];
    const col = [];
    const snowA = new THREE.Color(0xf3f7fd);
    const snowB = new THREE.Color(0xe3ebf8);
    const rockA = new THREE.Color(0x6f6878);
    const rockB = new THREE.Color(0x4f4a5c);
    const a = V3(); const b = V3(); const c = V3(); const d = V3(); const nrm = V3();
    const tri = (p, q, r, u, v) => {
      nrm.subVectors(q, p).cross(_p.subVectors(r, p)).normalize();
      const onBoard = u > -0.2 && u < COLS + 0.2 && v > -0.2 && v < ROWS + 1.5;
      const rocky = !onBoard && (nrm.y < 0.7 + (noise2(u * 1.7, v * 1.3) - 0.5) * 0.3 || (v < -0.25 && nrm.z < -0.1));
      const t = noise2(u * 3.1 + 5, v * 2.7);
      const colr = rocky ? cA.copy(rockA).lerp(rockB, t) : cA.copy(snowA).lerp(snowB, t * 0.8);
      for (const k of [p, q, r]) { pos.push(k.x, k.y, k.z); col.push(colr.r, colr.g, colr.b); }
    };
    for (let j = 0; j < vs.length - 1; j++) {
      for (let i = 0; i < us.length - 1; i++) {
        surf(us[i], vs[j], a); surf(us[i + 1], vs[j], b); surf(us[i], vs[j + 1], c); surf(us[i + 1], vs[j + 1], d);
        const um = (us[i] + us[i + 1]) / 2;
        const vm = (vs[j] + vs[j + 1]) / 2;
        if ((i + j) % 2) { tri(a, c, b, um, vm); tri(b, c, d, um, vm); } else { tri(a, c, d, um, vm); tri(a, d, b, um, vm); }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    scene.add(mesh);

    // far peaks behind the ridge
    const far = [];
    const fr = rng(21);
    for (let k = 0; k < 9; k++) {
      const h = 14 + fr() * 16;
      far.push({ geo: new THREE.ConeGeometry(12 + fr() * 10, h, 5 + Math.floor(fr() * 3), 1), matrix: place(-70 + k * 17 + fr() * 8, h / 2 - 6, -60 - fr() * 40, 0, fr() * 3, 0), color: k % 2 ? 0xb9c4de : 0xa7b3d2 });
    }
    const farMesh = new THREE.Mesh(mergeParts(far), new THREE.MeshLambertMaterial({ vertexColors: true }));
    scene.add(farMesh);
  }

  // ---- the snow slabs on the twenty start cells ----------------------------------
  const slabs = [];
  const SLAB_N = 3; // quads per side
  for (let i = 0; i < STEEP * COLS; i++) {
    const c = i % COLS;
    const r = Math.floor(i / COLS);
    const base = [];
    const normal = [];
    const factor = [];
    const grid = [];
    for (let b = 0; b <= SLAB_N; b++) {
      for (let a = 0; a <= SLAB_N; a++) {
        const edge = a === 0 || b === 0 || a === SLAB_N || b === SLAB_N;
        const u = c + 0.045 + (0.91 * a) / SLAB_N + (edge ? 0 : (random() - 0.5) * 0.12);
        const v = r + 0.045 + (0.91 * b) / SLAB_N + (edge ? 0 : (random() - 0.5) * 0.12);
        grid.push({ u, v, f: edge ? 0.62 : 0.85 + random() * 0.4 });
      }
    }
    const pushVert = (g, f) => {
      surf(g.u, g.v, _p); surfNormal(g.u, g.v, _n);
      base.push(_p.x, _p.y, _p.z); normal.push(_n.x, _n.y, _n.z); factor.push(f);
    };
    const at = (a, b) => grid[b * (SLAB_N + 1) + a];
    for (let b = 0; b < SLAB_N; b++) {
      for (let a = 0; a < SLAB_N; a++) {
        const p00 = at(a, b); const p10 = at(a + 1, b); const p01 = at(a, b + 1); const p11 = at(a + 1, b + 1);
        const quad = (a + b) % 2 ? [p00, p01, p10, p10, p01, p11] : [p00, p01, p11, p00, p11, p10];
        for (const g of quad) pushVert(g, g.f);
      }
    }
    // the skirt down to the slope
    const ring = [];
    for (let a = 0; a < SLAB_N; a++) ring.push([at(a, 0), at(a + 1, 0)]);
    for (let b = 0; b < SLAB_N; b++) ring.push([at(SLAB_N, b), at(SLAB_N, b + 1)]);
    for (let a = SLAB_N; a > 0; a--) ring.push([at(a, SLAB_N), at(a - 1, SLAB_N)]);
    for (let b = SLAB_N; b > 0; b--) ring.push([at(0, b), at(0, b - 1)]);
    for (const [p, q] of ring) {
      pushVert(p, p.f); pushVert(q, q.f); pushVert(p, -0.12);
      pushVert(q, q.f); pushVert(q, -0.12); pushVert(p, -0.12);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(base.length), 3));
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.visible = false;
    scene.add(mesh);

    // a crack across a primed slab
    const crackPts = [];
    const cr = rng(100 + i);
    const steps = 7;
    for (let k = 0; k <= steps; k++) crackPts.push({ u: c + 0.1 + (0.8 * k) / steps, v: r + 0.3 + (cr() - 0.5) * 0.16 + (k % 2 ? 0.05 : -0.05) });
    const crackGeo = new THREE.BufferGeometry();
    crackGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(steps * 18), 3));
    const crack = new THREE.Mesh(crackGeo, new THREE.MeshBasicMaterial({ color: 0x5a120a }));
    crack.visible = false;
    scene.add(crack);

    slabs.push({ i, c, r, base, normal, factor, mesh, mat, crack, crackPts, state: 0, thick: 0, gape: 0.03, lit: 0 });
  }
  function shapeSlab(s) {
    const pos = s.mesh.geometry.getAttribute('position');
    const arr = pos.array;
    for (let k = 0; k < s.factor.length; k++) {
      const f = s.factor[k];
      const h = f < 0 ? f : f * s.thick;
      arr[k * 3] = s.base[k * 3] + s.normal[k * 3] * h;
      arr[k * 3 + 1] = s.base[k * 3 + 1] + s.normal[k * 3 + 1] * h;
      arr[k * 3 + 2] = s.base[k * 3 + 2] + s.normal[k * 3 + 2] * h;
    }
    pos.needsUpdate = true;
    s.mesh.geometry.computeVertexNormals();
    s.mesh.geometry.computeBoundingSphere();
    // the crack: a thin dark strip lying on the slab
    const cp = s.crack.geometry.getAttribute('position');
    const a = V3(); const b = V3(); const c2 = V3(); const d = V3();
    let o = 0;
    for (let k = 0; k < s.crackPts.length - 1; k++) {
      const p = s.crackPts[k];
      const q = s.crackPts[k + 1];
      const lift = s.thick * 1.02 + 0.03;
      surfLift(p.u, p.v - s.gape, lift, a); surfLift(p.u, p.v + s.gape, lift, b);
      surfLift(q.u, q.v - s.gape, lift, c2); surfLift(q.u, q.v + s.gape, lift, d);
      for (const t of [a, b, c2, c2, b, d]) { cp.array[o++] = t.x; cp.array[o++] = t.y; cp.array[o++] = t.z; }
    }
    cp.needsUpdate = true;
    s.crack.geometry.computeBoundingSphere();
  }
  world.slabs = slabs;
  // In a thaw the loaded snow will let go at noon too: it cracks and breathes like the red.
  world.thaw = false;
  const lookOf = (state) => (world.thaw && state === 1 ? THAW_LOOK : SNOW_LOOK[state]);
  const goesAtNoon = (state) => state === 2 || (world.thaw && state === 1);
  world.setThaw = (on) => { world.thaw = Boolean(on); };
  world.setSnow = (snow) => {
    for (const s of slabs) {
      const state = snow[s.i];
      s.state = state;
      s.thick = SNOW_LOOK[state].thick;
      s.gape = 0.03;
      s.mesh.visible = state > 0;
      s.crack.visible = goesAtNoon(state);
      s.mat.color.set(lookOf(state).color);
      s.mat.emissive.set(lookOf(state).glow);
      s.lit = 0;
      if (state > 0) shapeSlab(s);
    }
  };
  // a slab part-way between two states: the storm loading a cell, k from 0 to 1
  world.blendSlab = (i, from, to, k) => {
    const s = slabs[i];
    const A = SNOW_LOOK[from];
    const B = SNOW_LOOK[to];
    s.state = k >= 0.6 ? to : from;
    s.thick = lerp(A.thick, B.thick, k);
    s.gape = 0.03;
    s.mesh.visible = s.thick > 0.004;
    s.crack.visible = to === 2 && k >= 0.85;
    // fresh snow on a bare slope takes its colour as it deepens
    s.mat.color.set(A.color).lerp(cB.set(B.color), from === 0 ? Math.min(1, k * 2.5) : k);
    s.mat.emissive.set(A.glow).lerp(cB.set(B.glow), k);
    s.lit = 0;
    if (s.mesh.visible) shapeSlab(s);
  };
  world.hideSlab = (i) => { slabs[i].mesh.visible = false; slabs[i].crack.visible = false; slabs[i].state = 0; };
  // the fracture opening across the primed band just before it lets go
  world.gapeCracks = (amount) => {
    for (const s of slabs) if (goesAtNoon(s.state) && s.crack.visible) { s.gape = 0.03 + amount * 0.09; shapeSlab(s); }
  };
  world.highlight = (set) => { for (const s of slabs) s.lit = set && set.has(s.i) ? 1 : 0; };

  // ---- the grid on the apron -------------------------------------------------------
  {
    const pts = [];
    const seg = (u0, v0, u1, v1) => {
      const n = 4;
      for (let k = 0; k < n; k++) {
        surfLift(lerp(u0, u1, k / n), lerp(v0, v1, k / n), 0.04, _p); pts.push(_p.x, _p.y, _p.z);
        surfLift(lerp(u0, u1, (k + 1) / n), lerp(v0, v1, (k + 1) / n), 0.04, _p); pts.push(_p.x, _p.y, _p.z);
      }
    };
    for (let r = STEEP; r <= ROWS; r++) for (let c = 0; c < COLS; c++) seg(c, r, c + 1, r);
    for (let c = 0; c <= COLS; c++) for (let r = STEEP; r < ROWS; r++) seg(c, r, c, r + 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x6f86b0, transparent: true, opacity: 0.8 }));
    scene.add(lines);
  }

  // ---- the pistes --------------------------------------------------------------------
  world.runs = {};
  {
    const stripe = document.createElement('canvas');
    stripe.width = 64; stripe.height = 8;
    const g = stripe.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 8);
    g.fillStyle = '#d5e2f4';
    for (let x = 0; x < 64; x += 8) g.fillRect(x, 0, 3, 8);
    const tex = new THREE.CanvasTexture(stripe);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const pisteMat = new THREE.MeshLambertMaterial({ map: tex });
    for (const key of RUN_KEYS) {
      const cells = MOUNTAIN.runs[key];
      const c = cells[0] % COLS;
      const v0 = Math.floor(cells[0] / COLS);
      const v1 = ROWS + 2.2;
      const pos = []; const uv = []; const edge = [];
      const n = 14;
      for (let k = 0; k < n; k++) {
        const va = lerp(v0, v1, k / n);
        const vb = lerp(v0, v1, (k + 1) / n);
        const quad = (ua, ub, lift, into, uvs) => {
          const a = surfLift(ua, va, lift, V3()); const b = surfLift(ub, va, lift, V3());
          const c2 = surfLift(ua, vb, lift, V3()); const d = surfLift(ub, vb, lift, V3());
          for (const t of [a, c2, b, b, c2, d]) into.push(t.x, t.y, t.z);
          if (uvs) uvs.push(0, va, 5, va, 0, vb, 5, va, 0, vb, 5, vb);
        };
        quad(c + 0.1, c + 0.9, 0.035, pos, uv);
        quad(c + 0.06, c + 0.12, 0.05, edge);
        quad(c + 0.88, c + 0.94, 0.05, edge);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, pisteMat);
      mesh.receiveShadow = true;
      scene.add(mesh);
      const eg = new THREE.BufferGeometry();
      eg.setAttribute('position', new THREE.Float32BufferAttribute(edge, 3));
      eg.computeVertexNormals();
      const edges = new THREE.Mesh(eg, new THREE.MeshLambertMaterial({ color: PISTE[key].color }));
      scene.add(edges);

      // the sign at the top of the run: green circle, blue square, black diamond
      const signPos = surf(c + 0.5, v0 - 0.02, V3());
      const sign = new THREE.Group();
      sign.position.copy(signPos);
      const pole = new THREE.Mesh(box(0.06, 0.9, 0.06), new THREE.MeshLambertMaterial({ color: 0x3a3f4a }));
      pole.position.y = 0.45;
      const plateGeo = key === 'g' ? new THREE.CylinderGeometry(0.3, 0.3, 0.06, 14) : box(0.5, 0.06, 0.5);
      const plate = new THREE.Mesh(plateGeo, new THREE.MeshLambertMaterial({ color: PISTE[key].color, emissive: PISTE[key].color, emissiveIntensity: 0.25 }));
      plate.position.y = 1.05;
      plate.rotation.x = Math.PI / 2;
      if (key === 'k') plate.rotation.y = Math.PI / 4;
      const rim = new THREE.Mesh(key === 'g' ? new THREE.CylinderGeometry(0.36, 0.36, 0.04, 14) : box(0.6, 0.04, 0.6), new THREE.MeshLambertMaterial({ color: 0xffffff }));
      rim.position.set(0, 1.05, -0.02);
      rim.rotation.copy(plate.rotation);
      const cross = new THREE.Group();
      for (const a of [1, -1]) {
        const bar = new THREE.Mesh(box(0.95, 0.13, 0.05), new THREE.MeshBasicMaterial({ color: 0xe02a1c }));
        bar.rotation.z = (a * Math.PI) / 4;
        cross.add(bar);
      }
      cross.position.set(0, 1.05, 0.08);
      cross.visible = false;
      sign.add(pole, rim, plate, cross);
      sign.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      scene.add(sign);
      world.runs[key] = { sign, cross, cells, colour: PISTE[key].color };
    }
  }
  world.setRunClosed = (key, closed) => { world.runs[key].cross.visible = closed; };

  // ---- race day: gates down the Black run, and a finish arch on the day ---------------------
  {
    const c = MOUNTAIN.runs.k[0] % COLS;
    const v0 = Math.floor(MOUNTAIN.runs.k[0] / COLS);
    const gates = [];
    const up = V3(0, 1, 0);
    for (let k = 0; k < 7; k++) {
      const v = v0 + 0.25 + k * 0.5;
      const u = c + (k % 2 ? 0.7 : 0.3);
      const at = surf(u, v, V3());
      const colour = k % 2 ? 0x2a6be0 : 0xe02a1c;
      gates.push({ geo: box(0.05, 0.62, 0.05), color: colour, matrix: place(at.x, at.y + 0.31, at.z) });
      gates.push({ geo: box(0.26, 0.2, 0.03), color: colour, matrix: place(at.x + 0.13, at.y + 0.5, at.z) });
    }
    const gateMesh = new THREE.Mesh(mergeParts(gates), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2a1410, emissiveIntensity: 0.6 }));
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
    const postMat = new THREE.MeshLambertMaterial({ color: 0xe9edf5 });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(box(0.07, 1.25, 0.07), postMat);
      post.position.set(side * 0.46, 0.62, 0);
      arch.add(post);
    }
    const banner = new THREE.Mesh(box(0.99, 0.26, 0.04), new THREE.MeshBasicMaterial({ map: chkTex }));
    banner.position.set(0, 1.12, 0);
    arch.add(banner);
    arch.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    arch.visible = false;
    scene.add(arch);
    up.set(0, 1, 0);
    // 0: no race in sight; 1: announced, the course is being set; 2: race day
    world.race = 0;
    world.setRace = (stage) => { world.race = stage; gateMesh.visible = stage > 0; arch.visible = stage > 1; };
  }

  // ---- the forest ----------------------------------------------------------------------
  const trees = [];
  {
    const tr = rng(33);
    for (let i = STEEP * COLS; i < ROWS * COLS; i++) {
      if (MOUNTAIN.feat[i] !== 'T') continue;
      const c = i % COLS;
      const r = Math.floor(i / COLS);
      for (let b = 0; b < 3; b++) {
        for (let a = 0; a < 3; a++) {
          if (tr() < 0.12) continue;
          const u = c + 0.2 + a * 0.3 + (tr() - 0.5) * 0.16;
          const v = r + 0.2 + b * 0.3 + (tr() - 0.5) * 0.16;
          trees.push({ cell: i, u, v, pos: surf(u, v, V3()), h: 0.95 + tr() * 0.55, turn: tr() * 6, shake: 0, phase: tr() * 6, fall: 0, fallDir: (tr() - 0.5) * 0.9 });
        }
      }
    }
    const lowGeo = new THREE.ConeGeometry(0.34, 0.8, 6, 1); lowGeo.translate(0, 0.55, 0);
    const topGeo = new THREE.ConeGeometry(0.25, 0.62, 6, 1); topGeo.translate(0, 1.0, 0);
    const trunkGeo = new THREE.CylinderGeometry(0.05, 0.07, 0.4, 5); trunkGeo.translate(0, 0.2, 0);
    const low = new THREE.InstancedMesh(lowGeo, new THREE.MeshLambertMaterial({ color: 0x2f6b4a }), trees.length);
    const top = new THREE.InstancedMesh(topGeo, new THREE.MeshLambertMaterial({ color: 0xd9ecea }), trees.length);
    const trunk = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x5b4336 }), trees.length);
    for (const m of [low, top, trunk]) { m.castShadow = true; m.receiveShadow = true; scene.add(m); }
    const e = new THREE.Euler();
    world.updateTrees = (t, dt) => {
      let dirty = world.treesDirty;
      for (const tree of trees) if (tree.shake > 0.001 || tree.falling) dirty = true;
      if (!dirty) return;
      world.treesDirty = false;
      trees.forEach((tree, k) => {
        if (tree.shake > 0) tree.shake = Math.max(0, tree.shake - dt * 0.9);
        if (tree.falling) { tree.fall = Math.min(1, tree.fall + dt * 2.2); if (tree.fall >= 1) tree.falling = false; }
        const wob = tree.shake * Math.sin(t * 17 + tree.phase) * 0.22;
        const down = tree.fall * tree.fall * 1.45;
        e.set(down + wob, tree.turn, tree.fallDir * tree.fall + wob * 0.6, 'ZXY');
        _q.setFromEuler(e);
        _s.set(tree.h, tree.h, tree.h);
        _m.compose(tree.pos, _q, _s);
        low.setMatrixAt(k, _m); top.setMatrixAt(k, _m); trunk.setMatrixAt(k, _m);
      });
      low.instanceMatrix.needsUpdate = top.instanceMatrix.needsUpdate = trunk.instanceMatrix.needsUpdate = true;
    };
    world.treesDirty = true;
    world.shakeTrees = (cell, amount) => { for (const t of trees) if (t.cell === cell) t.shake = Math.max(t.shake, amount); };
    world.flattenTrees = (cell) => { for (const t of trees) if (t.cell === cell) { t.falling = true; t.shake = 0.6; } };
    // are the trees of a forest cell lying flat? (for the tests)
    world.treesDown = (cell) => trees.filter((t) => t.cell === cell).every((t) => t.falling || t.fall >= 1);
    world.resetTrees = (forest) => { for (const t of trees) { t.shake = 0; t.falling = false; t.fall = forest[t.cell] ? 0 : 1; } world.treesDirty = true; };
  }

  // ---- the lodge -------------------------------------------------------------------------
  {
    const i = MOUNTAIN.feat.indexOf('L');
    const u = (i % COLS) + 0.5;
    const v = Math.floor(i / COLS) + 0.58;
    const at = surf(u, v, V3());
    const roof = (w, h, d) => {
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(0, h); shape.closePath();
      const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
      g.translate(0, 0, -d / 2);
      return g;
    };
    const parts = [
      { geo: box(1.5, 0.3, 1.0), matrix: place(0, 0.05, 0), color: 0x8d8f99 }, // stone base
      { geo: box(1.42, 0.62, 0.94), matrix: place(0, 0.5, 0), color: 0x8a5a3c }, // timber
      { geo: roof(1.75, 0.62, 1.2), matrix: place(0, 0.8, 0), color: 0x6b3f2a },
      { geo: roof(1.8, 0.62, 1.26), matrix: place(0, 0.9, 0), color: 0xf7faff }, // snow on the roof
      { geo: box(0.16, 0.5, 0.16), matrix: place(0.42, 1.25, -0.2), color: 0x7b7d86 },
      { geo: box(0.24, 0.44, 0.04), matrix: place(0, 0.38, 0.48), color: 0x4a2f22 }, // door
    ];
    const lodge = new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
    lodge.position.copy(at);
    lodge.castShadow = true; lodge.receiveShadow = true;
    scene.add(lodge);
    const win = [];
    for (const x of [-0.45, 0.45]) win.push({ geo: box(0.26, 0.22, 0.03), matrix: place(x, 0.56, 0.48), color: 0xffffff });
    win.push({ geo: box(0.2, 0.16, 0.03), matrix: place(0, 1.02, 0.61), color: 0xffffff });
    const windows = new THREE.Mesh(mergeParts(win), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    windows.position.copy(at);
    scene.add(windows);
    const lodgeState = { mesh: lodge, windows, pos: at, cell: i, wreck: 0, wrecked: false };
    const pose = () => {
      const w = lodgeState.wreck;
      const k = 1 - (1 - w) * (1 - w);
      for (const m of [lodge, windows]) {
        m.position.set(at.x + 0.12 * k, at.y - 0.42 * k, at.z + 0.34 * k);
        m.rotation.set(0.48 * k, 0.16 * k, 0.24 * k);
      }
    };
    lodgeState.hit = () => { lodgeState.wrecked = true; };
    lodgeState.set = (wrecked) => { lodgeState.wrecked = wrecked; lodgeState.wreck = wrecked ? 1 : 0; pose(); };
    lodgeState.update = (dt) => {
      const goal = lodgeState.wrecked ? 1 : 0;
      if (lodgeState.wreck === goal) return;
      lodgeState.wreck = goal ? Math.min(1, lodgeState.wreck + dt * 2.4) : 0;
      pose();
    };
    world.lodge = lodgeState;
  }

  // ---- the lift ----------------------------------------------------------------------------
  {
    const ti = MOUNTAIN.feat.indexOf('W');
    const tu = (ti % COLS) + 0.5;
    const tv = Math.floor(ti / COLS) + 0.5;
    const TOWER_H = 2.5;
    const steel = 0x4b5563;
    const dark = 0x2c323c;
    const yellow = 0xf5c518;
    const towerBase = surf(tu, tv, V3());
    // the line runs straight (in plan) from the valley station, over the tower, up the west wall
    const baseAt = surf(3.1, 7.75, V3());
    const lineDir = V3().subVectors(towerBase, baseAt).setY(0).normalize();
    const along = (x) => surf(uFromX(x), vFromZ(baseAt.z + ((x - baseAt.x) * lineDir.z) / lineDir.x), V3());
    const tower2At = along(-5.9);
    const topAt = along(-8.3);
    const side = V3().crossVectors(UP, lineDir).normalize();
    const lineYaw = Math.atan2(side.z, -side.x); // turns a crossarm along `side`
    const ARM = 0.34;

    const tower = new THREE.Group();
    tower.position.copy(towerBase);
    const pyl = new THREE.CylinderGeometry(0.09, 0.2, TOWER_H, 4, 1);
    const towerParts = [
      { geo: box(0.55, 0.24, 0.55), matrix: place(0, 0.06, 0), color: 0x9aa0aa },
      { geo: pyl, matrix: place(0, TOWER_H / 2, 0, 0, Math.PI / 4), color: steel },
      { geo: box(0.2, 0.22, 0.2), matrix: place(0, TOWER_H * 0.62, 0, 0, Math.PI / 4), color: yellow },
      { geo: box(ARM * 2 + 0.3, 0.1, 0.12), matrix: place(0, TOWER_H, 0, 0, lineYaw), color: steel },
      { geo: box(0.12, 0.08, 0.62), matrix: place(-side.x * ARM, TOWER_H - 0.05, -side.z * ARM, 0, lineYaw), color: dark },
      { geo: box(0.12, 0.08, 0.62), matrix: place(side.x * ARM, TOWER_H - 0.05, side.z * ARM, 0, lineYaw), color: dark },
    ];
    const towerMesh = new THREE.Mesh(mergeParts(towerParts), new THREE.MeshLambertMaterial({ vertexColors: true }));
    towerMesh.castShadow = true; towerMesh.receiveShadow = true;
    tower.add(towerMesh);
    scene.add(tower);

    const small = (at, h) => {
      const m = new THREE.Mesh(mergeParts([
        { geo: new THREE.CylinderGeometry(0.07, 0.15, h, 4, 1), matrix: place(0, h / 2, 0, 0, Math.PI / 4), color: steel },
        { geo: box(ARM * 2 + 0.3, 0.1, 0.12), matrix: place(0, h, 0, 0, lineYaw), color: steel },
      ]), new THREE.MeshLambertMaterial({ vertexColors: true }));
      m.position.copy(at); m.castShadow = true;
      scene.add(m);
    };
    small(tower2At, 2.1);
    const station = (at, big) => {
      const parts = [
        { geo: box(big ? 1.3 : 1.0, 0.7, big ? 1.0 : 0.8), matrix: place(0, 0.3, 0), color: 0x6e7683 },
        { geo: box(big ? 1.45 : 1.15, 0.12, big ? 1.15 : 0.95), matrix: place(0, 0.71, 0), color: 0xf7faff },
        { geo: box(0.5, 0.1, 0.06), matrix: place(0, 0.45, big ? 0.52 : 0.42), color: yellow },
      ];
      const m = new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
      m.position.copy(at); m.rotation.y = lineYaw; m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(ARM, ARM, 0.07, 10), new THREE.MeshLambertMaterial({ color: yellow, flatShading: true }));
      wheel.position.copy(at).add(_p.set(0, 1.0, 0));
      wheel.castShadow = true;
      scene.add(wheel);
      const spoke = new THREE.Mesh(box(ARM * 2, 0.09, 0.08), new THREE.MeshLambertMaterial({ color: dark }));
      wheel.add(spoke);
      return wheel;
    };
    const wheelA = station(baseAt, true);
    const wheelB = station(topAt, false);

    // the cable hangs between these points (base wheel, tower, small tower, top wheel)
    const nodes = [
      baseAt.clone().add(V3().set(0, 1.0, 0)),
      towerBase.clone().add(V3().set(0, TOWER_H, 0)),
      tower2At.clone().add(V3().set(0, 2.1, 0)),
      topAt.clone().add(V3().set(0, 1.0, 0)),
    ];
    const towerTopRest = nodes[1].clone();
    const SPAN_SEGS = 6;
    const spans = nodes.length - 1;
    const cableMesh = new THREE.InstancedMesh(box(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0x20242b }), spans * SPAN_SEGS * 2);
    cableMesh.castShadow = true;
    cableMesh.frustumCulled = false;
    scene.add(cableMesh);

    const N_CHAIRS = 9;
    const chairGeo = mergeParts([
      { geo: box(0.035, 0.62, 0.035), matrix: place(0, -0.31, 0), color: dark },
      { geo: box(0.44, 0.05, 0.2), matrix: place(0, -0.64, 0.02), color: yellow },
      { geo: box(0.44, 0.24, 0.04), matrix: place(0, -0.5, -0.09), color: dark },
      { geo: box(0.09, 0.06, 0.12), matrix: place(0, 0.01, 0), color: dark },
    ]);
    const chairMesh = new THREE.InstancedMesh(chairGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), N_CHAIRS);
    chairMesh.castShadow = true;
    chairMesh.frustumCulled = false;
    scene.add(chairMesh);

    const lift = {
      tower, towerBase, towerCell: ti, towerHeight: TOWER_H, towerTop: towerTopRest.clone(),
      phase: 0, speed: 1, down: false, falling: false, fallT: 0, goT: 0, sag: [0.1, 0.16, 0.08], onClank: null,
      chairs: Array.from({ length: N_CHAIRS }, (_, k) => ({ k, drop: 0, tilt: 0 })),
    };
    world.lift = lift;
    const spanLen = () => { let L = 0; const l = []; for (let k = 0; k < spans; k++) { l.push(nodes[k].distanceTo(nodes[k + 1])); L += l[k]; } return { l, L }; };
    const ground = (p) => surf(uFromX(p.x), vFromZ(p.z), _n).y;
    // a point on one of the two cables: `sideSign` +1 is the uphill cable
    const cablePoint = (span, s, sideSign, out) => {
      out.lerpVectors(nodes[span], nodes[span + 1], s);
      out.y -= 4 * lift.sag[span] * s * (1 - s);
      out.addScaledVector(side, ARM * sideSign);
      if (lift.falling) { const g = ground(out) + 0.05; if (out.y < g) out.y = g; }
      return out;
    };
    const a = V3(); const b = V3(); const mid = V3();
    function layCable() {
      let n = 0;
      for (const sideSign of [1, -1]) {
        for (let k = 0; k < spans; k++) {
          for (let j = 0; j < SPAN_SEGS; j++) {
            cablePoint(k, j / SPAN_SEGS, sideSign, a);
            cablePoint(k, (j + 1) / SPAN_SEGS, sideSign, b);
            mid.addVectors(a, b).multiplyScalar(0.5);
            _n.subVectors(b, a);
            const len = _n.length();
            _q.setFromUnitVectors(UP, _n.normalize());
            _s.set(0.035, len, 0.035);
            _m.compose(mid, _q, _s);
            cableMesh.setMatrixAt(n++, _m);
          }
        }
      }
      cableMesh.instanceMatrix.needsUpdate = true;
    }
    const e = new THREE.Euler();
    const LEAN = 0.24;
    const fallAxis = V3().set(0.8, 0, 0.6).normalize(); // it falls down the slope and away from the lodge
    lift.update = (t, dt) => {
      const { l, L } = spanLen();
      const loop = L * 2;
      const before = lift.phase;
      if (lift.down) lift.speed = Math.max(0, lift.speed - dt * 2.2);
      lift.phase += dt * 0.8 * lift.speed;
      wheelA.rotation.y = -lift.phase / ARM;
      wheelB.rotation.y = -lift.phase / ARM;
      if (lift.down && (lift.fallT < 1 || (lift.falling && lift.goT < 4))) {
        // struck: it leans and hangs on its cable, shuddering...
        lift.fallT += dt;
        const lean = LEAN * smooth(0, 0.35, lift.fallT) + 0.02 * Math.sin(lift.fallT * 23) * Math.exp(-lift.fallT * 3);
        let ang = lean;
        if (lift.falling) {
          // ...then it goes, hits the snow and rocks once
          lift.goT += dt;
          const f = lift.goT;
          if (f < 1.0) ang = LEAN + (1.42 - LEAN) * f * f * f;
          else ang = 1.42 - 0.07 * Math.exp(-(f - 1.0) * 5) * Math.abs(Math.sin((f - 1.0) * 9));
          const slack = smooth(0.1, 1.2, f);
          lift.sag[0] = 0.1 + slack * 1.6; lift.sag[1] = 0.16 + slack * 2.6; lift.sag[2] = 0.08 + slack * 0.5;
        }
        tower.quaternion.setFromAxisAngle(fallAxis, ang);
        lift.towerTop.set(0, TOWER_H, 0).applyQuaternion(tower.quaternion).add(towerBase);
        nodes[1].copy(lift.towerTop);
        lift.cableDirty = true;
      }
      if (lift.cableDirty) { layCable(); lift.cableDirty = false; }
      const towerS = l[0]; // distance along one cable from the base wheel to the tower
      for (const chair of lift.chairs) {
        const pos = (lift.phase + (chair.k * loop) / N_CHAIRS) % loop;
        const prev = (before + (chair.k * loop) / N_CHAIRS) % loop;
        const up = pos < L;
        let s = up ? pos : loop - pos; // distance from the base along the line
        // the sheaves clatter as a chair passes over the tower
        const sPrev = prev < L ? prev : loop - prev;
        if (!lift.down && lift.onClank && (sPrev - towerS) * (s - towerS) < 0 && Math.abs(s - sPrev) < 1) lift.onClank(up);
        let span = 0;
        while (span < spans - 1 && s > l[span]) { s -= l[span]; span++; }
        cablePoint(span, Math.min(1, s / l[span]), up ? 1 : -1, a);
        if (lift.falling) {
          chair.tilt = Math.min(1.2, chair.tilt + dt * (0.6 + (chair.k % 3) * 0.5));
          const g = ground(a) + 0.5;
          if (a.y < g) a.y = g;
        }
        const sway = Math.sin(t * 1.3 + chair.k * 2.1) * 0.05 * lift.speed + chair.tilt * (chair.k % 2 ? 1 : -1);
        e.set(0, lineYaw + (up ? Math.PI : 0), sway);
        _q.setFromEuler(e);
        _s.set(1, 1, 1);
        _m.compose(a, _q, _s);
        chairMesh.setMatrixAt(chair.k, _m);
      }
      chairMesh.instanceMatrix.needsUpdate = true;
    };
    lift.hit = () => { if (!lift.down) { lift.down = true; lift.fallT = 0; } }; // struck: it stops and leans
    lift.fall = () => { if (lift.down && !lift.falling) { lift.falling = true; lift.goT = 0; } }; // and then it goes over
    // down at once, with no fall to watch: a dawn that starts with the lift out
    lift.setDown = () => {
      lift.down = true; lift.falling = true; lift.fallT = 1; lift.goT = 4; lift.speed = 0;
      lift.sag = [1.7, 2.76, 0.58];
      tower.quaternion.setFromAxisAngle(fallAxis, 1.42);
      lift.towerTop.set(0, TOWER_H, 0).applyQuaternion(tower.quaternion).add(towerBase);
      nodes[1].copy(lift.towerTop);
      for (const c of lift.chairs) c.tilt = 1.2;
      lift.cableDirty = true;
    };
    lift.reset = () => {
      lift.down = false; lift.falling = false; lift.fallT = 0; lift.goT = 0; lift.speed = 1;
      lift.sag = [0.1, 0.16, 0.08];
      tower.quaternion.identity();
      nodes[1].copy(towerTopRest);
      lift.towerTop.copy(towerTopRest);
      for (const c of lift.chairs) c.tilt = 0;
      lift.cableDirty = true;
    };
    lift.cableDirty = true;
  }

  world.update = (t, dt) => {
    world.lift.update(t, dt);
    world.updateTrees(t, dt);
    // primed slabs breathe; cells in a preview glow
    for (const s of slabs) {
      if (!s.mesh.visible) continue;
      const pulse = goesAtNoon(s.state) ? 0.75 + 0.5 * (0.5 + 0.5 * Math.sin(t * 3.2 + s.c * 0.7)) : 1;
      s.mat.emissiveIntensity = pulse + s.lit * (0.9 + 0.5 * Math.sin(t * 7));
    }
    // the lodge windows glow at first light and at night and pale by noon; a wrecked lodge is dark
    world.lodge.update(dt);
    const day = world.tod <= 1 ? world.tod : 1 - Math.min(1, (world.tod - 1) * 2);
    world.lodge.windows.material.color.setRGB(1, 0.82, 0.48).multiplyScalar(lerp(1.5, 0.75, Math.max(0, day)) * (1 - world.lodge.wreck));
  };

  world.setTimeOfDay(0);
  return world;
}
