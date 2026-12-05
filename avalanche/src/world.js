// Everything that stands on the mountain: the terrain, the twenty snow slabs,
// the pistes, the protection forest, the lift, and the light round the clock.
// The sky is sky.js and the resort's buildings and people are resort.js.
// Nothing here knows the rules; main.js tells it what the board holds.

import * as THREE from 'three';
import { COLS, ROWS, STEEP, MOUNTAIN, RUN_KEYS } from '../../src/rules.js';
import { surf, surfNormal, surfLift, noise2, smooth, vFromZ, uFromX, wallRib, TERRAIN_V } from './terrain.js';
import { rng, mergeParts, place, box, strut, lerp, lambert, SUN } from './kit.js';
import { createSky } from './sky.js';
import { createResort } from './resort.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _p = V3();
const _n = V3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = V3();
const UP = new THREE.Vector3(0, 1, 0);

// The three states of the snow. Each has a colour, a thickness and a surface of its own, so
// they can be told apart without the colour: settled is the bare slope, loaded a smooth slab
// with wind ripples, primed a thick slab broken into plates with a crack across it.
export const SNOW_LOOK = [
  { thick: 0.0, color: 0xf2f6fc, glow: 0x000000 }, // settled: the bare slope
  { thick: 0.3, color: 0xffb93c, glow: 0x5a3200 }, // loaded: an amber slab
  { thick: 0.52, color: 0xe2412b, glow: 0x560a00 }, // primed: a thick red slab, cracked
];

const THAW_LOOK = { color: 0xffa62e, glow: 0x7a3c00 }; // loaded snow in a thaw: still amber, but wet, cracked and breathing like the red

const PISTE = {
  g: { color: 0x1f9d55, name: 'Green' },
  b: { color: 0x1f6fd6, name: 'Blue' },
  k: { color: 0x1b1f27, name: 'Black' },
};

// The light round the clock; setTimeOfDay blends between these. 0 is first light,
// 1 noon, 1.5 dusk, 2 the middle of the night and 3 first light again. `line` is the
// height the sunlight has come down to (kit.js): at first light it touches only the
// crest, by noon it fills the valley, at dusk it climbs away again. At night the
// "sun" is the moon.
const SKY_KEYS = [
  { at: 0.0, el: 11, az: 42, sun: 0xff9068, sunI: 2.7, sky: 0xa9c0f6, ground: 0xc0b8de, hemiI: 2.05, top: 0x47579f, horizon: 0xffc4a8, line: 6.6, tilt: 0.16, glow: 1 },
  { at: 0.3, el: 18, az: 36, sun: 0xffb088, sunI: 2.55, sky: 0xacc3f6, ground: 0xc9bfdc, hemiI: 1.9, top: 0x4c70c2, horizon: 0xffdac0, line: 3.2, tilt: 0.12, glow: 1 },
  { at: 0.6, el: 30, az: 27, sun: 0xffdcbc, sunI: 2.45, sky: 0xb1c9f6, ground: 0xd3cedc, hemiI: 1.5, top: 0x4884d8, horizon: 0xe1ecff, line: -1.5, tilt: 0.06, glow: 0.9 },
  { at: 1.0, el: 54, az: 14, sun: 0xfff6e6, sunI: 2.8, sky: 0x9fc6ff, ground: 0xdce8fb, hemiI: 0.98, top: 0x2472de, horizon: 0xc4dfff, line: -30, tilt: 0, glow: 0.8 },
  { at: 1.5, el: 12, az: -62, sun: 0xff8a5a, sunI: 2.3, sky: 0x8e98e2, ground: 0xa594c6, hemiI: 1.5, top: 0x313f8c, horizon: 0xff9f7e, line: 3.0, tilt: -0.2, glow: 1.1 },
  { at: 1.7, el: 5, az: -68, sun: 0xff6a50, sunI: 0.12, sky: 0x6470ba, ground: 0x4c5290, hemiI: 1.35, top: 0x161f52, horizon: 0x74558c, line: 14, tilt: -0.2, glow: 0.5 },
  { at: 1.72, el: 30, az: -40, sun: 0x93a9ff, sunI: 0.1, sky: 0x5f6cb4, ground: 0x464c88, hemiI: 1.33, top: 0x141c4c, horizon: 0x5f4f88, line: -30, tilt: 0, glow: 0.4 },
  { at: 1.9, el: 31, az: -36, sun: 0x93a9ff, sunI: 0.66, sky: 0x50609f, ground: 0x363d68, hemiI: 1.25, top: 0x0b1130, horizon: 0x283264, line: -30, tilt: 0, glow: 0.35 },
  { at: 2.5, el: 34, az: -8, sun: 0x93a9ff, sunI: 0.66, sky: 0x50609f, ground: 0x363d68, hemiI: 1.25, top: 0x0b1130, horizon: 0x283264, line: -30, tilt: 0, glow: 0.35 },
  { at: 2.72, el: 30, az: 0, sun: 0x93a9ff, sunI: 0.1, sky: 0x6f7cc6, ground: 0x6d6aa0, hemiI: 1.6, top: 0x1c2458, horizon: 0x8a6f9c, line: -30, tilt: 0, glow: 0.4 },
  { at: 2.74, el: 9, az: 44, sun: 0xff8a70, sunI: 0.1, sky: 0x7380ca, ground: 0x736fa4, hemiI: 1.62, top: 0x1e275c, horizon: 0x94749e, line: 15, tilt: 0.16, glow: 0.5 },
  { at: 3.0, el: 11, az: 42, sun: 0xff9068, sunI: 2.7, sky: 0xa9c0f6, ground: 0xc0b8de, hemiI: 2.05, top: 0x47579f, horizon: 0xffc4a8, line: 6.6, tilt: 0.16, glow: 1 },
];
export const DAY = { dawn: 0, noon: 1, dusk: 1.5, night: 2.15, nextDawn: 3 };

// the surface of a slab, by state: what the eye reads besides the colour
function slabTextures() {
  const make = (draw) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 128, 128);
    draw(g);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };
  const r = rng(404);
  // loaded: wind ripples across the slope
  const loaded = make((g) => {
    g.lineCap = 'round';
    for (let y = 9; y < 128; y += 17) {
      for (const [shade, off, width] of [['rgba(120,60,0,0.3)', 0, 3.2], ['rgba(255,255,255,0.5)', -3.5, 2.2]]) {
        g.strokeStyle = shade;
        g.lineWidth = width;
        g.beginPath();
        for (let x = -4; x <= 132; x += 8) {
          const yy = y + off + Math.sin((x + y * 1.7) * 0.085) * 3.4;
          if (x < 0) g.moveTo(x, yy); else g.lineTo(x, yy);
        }
        g.stroke();
      }
    }
  });
  // primed: broken into plates
  const primed = make((g) => {
    const pts = [];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) pts.push([i * 32 + 16 + (r() - 0.5) * 20, j * 32 + 16 + (r() - 0.5) * 20]);
    const data = g.getImageData(0, 0, 128, 128);
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        let d1 = 1e9; let d2 = 1e9; let which = 0;
        pts.forEach(([px, py], k) => {
          // wrap, so the plates meet across the edges
          const dx = Math.min(Math.abs(x - px), 128 - Math.abs(x - px));
          const dy = Math.min(Math.abs(y - py), 128 - Math.abs(y - py));
          const d = dx * dx + dy * dy;
          if (d < d1) { d2 = d1; d1 = d; which = k; } else if (d < d2) d2 = d;
        });
        const edge = Math.sqrt(d2) - Math.sqrt(d1); // 0 on the line between two plates
        const line = Math.min(1, edge / 3.4);
        const tone = 0.86 + 0.14 * ((which * 37) % 7) / 6; // each plate a little its own
        const v = Math.round(255 * (0.36 + 0.64 * line) * tone);
        const k = (y * 128 + x) * 4;
        data.data[k] = v; data.data[k + 1] = Math.round(v * 0.94); data.data[k + 2] = Math.round(v * 0.92);
      }
    }
    g.putImageData(data, 0, 0);
  });
  // loaded snow in a thaw: wet, running
  const wet = make((g) => {
    g.lineCap = 'round';
    for (let k = 0; k < 26; k++) {
      const x = r() * 128;
      const y = r() * 100;
      const len = 18 + r() * 40;
      g.strokeStyle = `rgba(110,40,0,${0.2 + r() * 0.25})`;
      g.lineWidth = 2 + r() * 3;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 5, y + len); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath(); g.arc(x, y + len, 2.2, 0, 6.3); g.fill();
    }
  });
  return [null, loaded, primed, wet];
}

export function createWorld(scene) {
  const world = {};
  const random = rng(7);

  // ---- light and sky ----------------------------------------------------------
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 5; sc.far = 90;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  sun.shadow.intensity = 0.8;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  scene.add(hemi);
  scene.fog = new THREE.Fog(0xffffff, 55, 200);
  const sky = createSky(scene);
  world.sky = sky;
  world.sun = sun;

  const cB = new THREE.Color();
  const cA = new THREE.Color();
  const top = new THREE.Color();
  const horizon = new THREE.Color();
  const mix = (a, b, t, out) => out.set(a).lerp(cB.set(b), t);
  world.sunDir = V3();
  world.sunColor = new THREE.Color();
  world.horizon = horizon;
  world.tod = -1;
  world.gloom = 0; // a storm overhead, or the thaw's haze, takes some of the sun away
  world.setTimeOfDay = (tod) => {
    tod = Math.min(3, Math.max(0, tod));
    if (Math.abs(tod - world.tod) < 0.0005 && world.gloomShown === world.gloom) return;
    world.tod = tod;
    world.gloomShown = world.gloom;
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
    const g = world.gloom;
    sun.intensity = lerp(a.sunI, b.sunI, t) * (1 - 0.45 * g);
    mix(a.sky, b.sky, t, hemi.color);
    mix(a.ground, b.ground, t, hemi.groundColor);
    hemi.intensity = lerp(a.hemiI, b.hemiI, t) * (1 + 0.12 * g);
    mix(a.top, b.top, t, top);
    mix(a.horizon, b.horizon, t, horizon);
    if (g > 0) {
      // under cloud the sky is grey and the far ranges go
      const grey = (top.r + top.g + top.b) / 3;
      top.lerp(cA.setRGB(grey * 0.95, grey, grey * 1.1), g * 0.6);
      const hz = (horizon.r + horizon.g + horizon.b) / 3;
      horizon.lerp(cA.setRGB(hz * 0.95, hz, hz * 1.08), g * 0.6);
    }
    scene.fog.color.copy(horizon);
    scene.fog.near = lerp(55, 30, g);
    scene.fog.far = lerp(200, 120, g);
    SUN.line.value = lerp(a.line, b.line, t);
    SUN.tilt.value = lerp(a.tilt, b.tilt, t);
    // how dark it is: 0 by day, 1 in the middle of the night
    world.dark = smooth(1.5, 1.85, tod) * (1 - smooth(2.5, 3, tod));
    sky.setLight({ top, horizon, sunDir: world.sunDir, sunColor: world.sunColor, dark: world.dark, glow: lerp(a.glow, b.glow, t) * (1 - 0.7 * g) });
    if (world.onLight) world.onLight();
  };

  // ---- the terrain --------------------------------------------------------------
  {
    const us = [];
    for (let u = -14; u <= COLS + 14 + 1e-6; u += 0.5) us.push(u);
    const vs = [];
    for (let v = TERRAIN_V.min; v <= TERRAIN_V.max + 1e-6; v += 0.5) vs.push(v);
    const pos = [];
    const col = [];
    const snowA = new THREE.Color(0xf6f9fe);
    const snowB = new THREE.Color(0xe4ecf9);
    const snowBlue = new THREE.Color(0xd3e0f6); // in the gullies
    const rockA = new THREE.Color(0x9a8f9c);
    const rockB = new THREE.Color(0x6b647c);
    const rockWarm = new THREE.Color(0x9a8478);
    const a = V3(); const b = V3(); const c = V3(); const d = V3(); const nrm = V3();
    const tri = (p, q, r, u, v) => {
      nrm.subVectors(q, p).cross(_p.subVectors(r, p)).normalize();
      const onBoard = u > -0.2 && u < COLS + 0.2 && v > -0.2 && v < ROWS + 1.5;
      const x = (u - COLS / 2) * 2;
      const rib = onBoard ? 0 : wallRib(x, v);
      const n1 = noise2(u * 1.7, v * 1.3);
      // rock shows where it is too steep for snow to lie: on the ribs of the walls and under the crest
      // (snow lies in the gullies however steep they are)
      const steep = nrm.y < 0.55 + (n1 - 0.5) * 0.2 && rib > 0.42 + (n1 - 0.5) * 0.3;
      const rocky = !onBoard && (steep || nrm.y < 0.3 || (v < -0.3 && nrm.z < -0.1 && nrm.y < 0.8));
      const t = noise2(u * 3.1 + 5, v * 2.7);
      let colr;
      if (rocky) {
        // strata: the rock is banded with height
        const band = 0.5 + 0.5 * Math.sin(((p.y + q.y + r.y) / 3) * 1.9 + n1 * 4);
        colr = cA.copy(rockA).lerp(rockB, t * 0.75 + band * 0.25).lerp(rockWarm, 0.3 * band * (1 - t));
        // snow clings to the ledges
        if (nrm.y > 0.5 && t > 0.55) colr.lerp(snowB, 0.55);
      } else {
        colr = cA.copy(snowA).lerp(snowB, t * 0.8);
        if (!onBoard) colr.lerp(snowBlue, (1 - rib) * 0.35);
      }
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
    const mesh = new THREE.Mesh(geo, lambert({ vertexColors: true }));
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    scene.add(mesh);
  }

  // ---- the snow slabs on the twenty start cells ----------------------------------
  const slabs = [];
  const SLAB_N = 3; // quads per side
  const slabTex = slabTextures();
  for (let i = 0; i < STEEP * COLS; i++) {
    const c = i % COLS;
    const r = Math.floor(i / COLS);
    const base = [];
    const normal = [];
    const factor = [];
    const uv = [];
    const tint = [];
    const grid = [];
    for (let b = 0; b <= SLAB_N; b++) {
      for (let a = 0; a <= SLAB_N; a++) {
        const edge = a === 0 || b === 0 || a === SLAB_N || b === SLAB_N;
        const u = c + 0.045 + (0.91 * a) / SLAB_N + (edge ? 0 : (random() - 0.5) * 0.12);
        const v = r + 0.045 + (0.91 * b) / SLAB_N + (edge ? 0 : (random() - 0.5) * 0.12);
        grid.push({ u, v, f: edge ? 0.62 : 0.85 + random() * 0.4, edge });
      }
    }
    // `shade`: 1 the slab's own colour, more than 1 paler (its rounded edge, like the lip of a
    // drift), less than 1 the dark foot of its side
    const pushVert = (g, f, shade) => {
      surf(g.u, g.v, _p); surfNormal(g.u, g.v, _n);
      base.push(_p.x, _p.y, _p.z); normal.push(_n.x, _n.y, _n.z); factor.push(f);
      uv.push(g.u - c, g.v - r);
      if (shade > 1) tint.push(1.02, 1.12, 1.5); else tint.push(shade, shade, shade * 1.06);
    };
    const at = (a, b) => grid[b * (SLAB_N + 1) + a];
    for (let b = 0; b < SLAB_N; b++) {
      for (let a = 0; a < SLAB_N; a++) {
        const p00 = at(a, b); const p10 = at(a + 1, b); const p01 = at(a, b + 1); const p11 = at(a + 1, b + 1);
        const quad = (a + b) % 2 ? [p00, p01, p10, p10, p01, p11] : [p00, p01, p11, p00, p11, p10];
        for (const g of quad) pushVert(g, g.f, g.edge ? 1.2 : 1);
      }
    }
    // the skirt down to the slope
    const ring = [];
    for (let a = 0; a < SLAB_N; a++) ring.push([at(a, 0), at(a + 1, 0)]);
    for (let b = 0; b < SLAB_N; b++) ring.push([at(SLAB_N, b), at(SLAB_N, b + 1)]);
    for (let a = SLAB_N; a > 0; a--) ring.push([at(a, SLAB_N), at(a - 1, SLAB_N)]);
    for (let b = SLAB_N; b > 0; b--) ring.push([at(0, b), at(0, b - 1)]);
    for (const [p, q] of ring) {
      pushVert(p, p.f, 1.2); pushVert(q, q.f, 1.2); pushVert(p, -0.12, 0.72);
      pushVert(q, q.f, 1.2); pushVert(q, -0.12, 0.72); pushVert(p, -0.12, 0.72);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(base.length), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
    const mat = lambert({ color: 0xffffff, vertexColors: true, map: slabTex[1] });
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
    const crack = new THREE.Mesh(crackGeo, new THREE.MeshBasicMaterial({ color: 0x4a0f08 }));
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
  const surfaceOf = (state) => (world.thaw && state === 1 ? slabTex[3] : slabTex[state] || slabTex[1]);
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
      s.mat.map = surfaceOf(state);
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
    s.mat.map = surfaceOf(s.state || to);
    s.lit = 0;
    if (s.mesh.visible) shapeSlab(s);
  };
  world.hideSlab = (i) => { slabs[i].mesh.visible = false; slabs[i].crack.visible = false; slabs[i].state = 0; };
  // the fracture opening across the primed band just before it lets go
  world.gapeCracks = (amount) => {
    for (const s of slabs) if (goesAtNoon(s.state) && s.crack.visible) { s.gape = 0.03 + amount * 0.09; shapeSlab(s); }
  };
  world.highlight = (set) => { for (const s of slabs) s.lit = set && set.has(s.i) ? 1 : 0; };

  // ---- the grid on the apron: faint, like tracks in the snow -------------------------------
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
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x6f86b0, transparent: true, opacity: 0.55 }));
    scene.add(lines);
    // and between the start cells, so a bare slope still shows its twenty cells
    const pts2 = [];
    const seg2 = (u0, v0, u1, v1) => {
      const n = 4;
      for (let k = 0; k < n; k++) {
        surfLift(lerp(u0, u1, k / n), lerp(v0, v1, k / n), 0.03, _p); pts2.push(_p.x, _p.y, _p.z);
        surfLift(lerp(u0, u1, (k + 1) / n), lerp(v0, v1, (k + 1) / n), 0.03, _p); pts2.push(_p.x, _p.y, _p.z);
      }
    };
    for (let r = 0; r < STEEP; r++) for (let c = 0; c < COLS; c++) seg2(c, r, c + 1, r);
    for (let c = 0; c <= COLS; c++) for (let r = 0; r < STEEP; r++) seg2(c, r, c, r + 1);
    const geo2 = new THREE.BufferGeometry();
    geo2.setAttribute('position', new THREE.Float32BufferAttribute(pts2, 3));
    scene.add(new THREE.LineSegments(geo2, new THREE.LineBasicMaterial({ color: 0x8ea3c8, transparent: true, opacity: 0.32 })));
  }

  // ---- the pistes --------------------------------------------------------------------
  world.runs = {};
  {
    // groomed snow: corduroy down the fall line
    const cord = document.createElement('canvas');
    cord.width = 64; cord.height = 8;
    const g = cord.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 8);
    for (let x = 0; x < 64; x += 4) { g.fillStyle = '#cfdcf2'; g.fillRect(x, 0, 1.6, 8); g.fillStyle = '#eef3fb'; g.fillRect(x + 1.6, 0, 0.8, 8); }
    const tex = new THREE.CanvasTexture(cord);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const pisteMat = lambert({ map: tex });
    const poles = [];
    for (const key of RUN_KEYS) {
      const cells = MOUNTAIN.runs[key];
      const c = cells[0] % COLS;
      const v0 = Math.floor(cells[0] / COLS);
      const v1 = ROWS + 2.6;
      const pos = []; const uv = []; const edge = [];
      const n = 16;
      for (let k = 0; k < n; k++) {
        const va = lerp(v0, v1, k / n);
        const vb = lerp(v0, v1, (k + 1) / n);
        const quad = (ua, ub, lift, into, uvs) => {
          const a = surfLift(ua, va, lift, V3()); const b = surfLift(ub, va, lift, V3());
          const c2 = surfLift(ua, vb, lift, V3()); const d = surfLift(ub, vb, lift, V3());
          for (const t of [a, c2, b, b, c2, d]) into.push(t.x, t.y, t.z);
          if (uvs) uvs.push(0, va, 3, va, 0, vb, 3, va, 0, vb, 3, vb);
        };
        quad(c + 0.1, c + 0.9, 0.035, pos, uv);
        quad(c + 0.055, c + 0.115, 0.05, edge);
        quad(c + 0.885, c + 0.945, 0.05, edge);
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
      const edges = new THREE.Mesh(eg, lambert({ color: PISTE[key].color, emissive: PISTE[key].color, emissiveIntensity: 0.15 }));
      scene.add(edges);
      // marker poles down both sides, in the run's colour with an orange top
      for (let k = 0; k <= 8; k++) {
        const v = lerp(v0 + 0.12, v1 - 0.3, k / 8);
        for (const u of [c + 0.085, c + 0.915]) {
          const at = surf(u, v, V3());
          poles.push({ geo: box(0.035, 0.42, 0.035), color: PISTE[key].color, matrix: place(at.x, at.y + 0.21, at.z) });
          poles.push({ geo: box(0.05, 0.1, 0.05), color: 0xff7a1a, matrix: place(at.x, at.y + 0.44, at.z) });
        }
      }

      // the sign at the top of the run: green circle, blue square, black diamond
      const signPos = surf(c + 0.5, v0 - 0.02, V3());
      const sign = new THREE.Group();
      sign.position.copy(signPos);
      const pole = new THREE.Mesh(box(0.06, 0.9, 0.06), lambert({ color: 0x3a3f4a }));
      pole.position.y = 0.45;
      const plateGeo = key === 'g' ? new THREE.CylinderGeometry(0.3, 0.3, 0.06, 14) : box(0.5, 0.06, 0.5);
      const plate = new THREE.Mesh(plateGeo, lambert({ color: PISTE[key].color, emissive: PISTE[key].color, emissiveIntensity: 0.25 }));
      plate.position.y = 1.05;
      plate.rotation.x = Math.PI / 2;
      if (key === 'k') plate.rotation.y = Math.PI / 4;
      const rim = new THREE.Mesh(key === 'g' ? new THREE.CylinderGeometry(0.36, 0.36, 0.04, 14) : box(0.6, 0.04, 0.6), lambert({ color: 0xffffff }));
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
      world.runs[key] = { sign, cross, cells, colour: PISTE[key].color, c, v0, v1 };
    }
    const poleMesh = new THREE.Mesh(mergeParts(poles), lambert({ vertexColors: true }));
    scene.add(poleMesh);
  }
  world.setRunClosed = (key, closed) => { world.runs[key].cross.visible = closed; };

  // ---- the forest ----------------------------------------------------------------------
  // The Bannwald, the protection forest above the lodge: every tree can shake and fall.
  // Round the cirque and down in the valley stand trees that are only scenery.
  const treeGeo = (() => {
    const tier = (r, h, y, color) => ({ geo: new THREE.ConeGeometry(r, h, 6, 1), matrix: place(0, y + h / 2, 0), color });
    return mergeParts([
      { geo: new THREE.CylinderGeometry(0.045, 0.07, 0.36, 5), matrix: place(0, 0.18, 0), color: 0x5b4336 },
      tier(0.36, 0.58, 0.24, 0x1f4a36),
      tier(0.36 * 0.8, 0.26, 0.56, 0xe6f1f2), // snow lying on each tier of branches
      tier(0.28, 0.52, 0.56, 0x275a40),
      tier(0.28 * 0.8, 0.24, 0.84, 0xeef6f6),
      tier(0.19, 0.46, 0.86, 0x2f6b4a),
      tier(0.19 * 0.85, 0.3, 1.04, 0xf6fbfb),
    ]);
  })();
  const trees = [];
  {
    const tr = rng(33);
    for (let i = STEEP * COLS; i < ROWS * COLS; i++) {
      if (MOUNTAIN.feat[i] !== 'T') continue;
      const c = i % COLS;
      const r = Math.floor(i / COLS);
      for (let b = 0; b < 4; b++) {
        for (let a = 0; a < 4; a++) {
          if (tr() < 0.1) continue;
          const u = c + 0.16 + a * 0.225 + (tr() - 0.5) * 0.14 + (b % 2 ? 0.07 : -0.03);
          const v = r + 0.16 + b * 0.225 + (tr() - 0.5) * 0.14;
          trees.push({ cell: i, u, v, pos: surf(u, v, V3()), h: 0.8 + tr() * 0.6, turn: tr() * 6, shake: 0, phase: tr() * 6, fall: 0, fallDir: (tr() - 0.5) * 0.9, shade: 0.82 + tr() * 0.3 });
        }
      }
    }
    const mesh = new THREE.InstancedMesh(treeGeo, lambert({ vertexColors: true }), trees.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    trees.forEach((tree, k) => mesh.setColorAt(k, cA.setRGB(tree.shade, tree.shade, tree.shade)));
    // the stump each one leaves when it is broken off
    const stumps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.08, 0.16, 5), lambert({ color: 0x6b4c3a }), trees.length);
    trees.forEach((tree, k) => { _m.compose(_p.copy(tree.pos).setY(tree.pos.y + 0.06), _q.identity(), _s.setScalar(tree.h)); stumps.setMatrixAt(k, _m); });
    stumps.frustumCulled = false;
    scene.add(stumps);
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
        // a broken tree lies a little down the slope from its stump
        _p.copy(tree.pos);
        if (tree.fall > 0) { _p.z += 0.12 * tree.fall; _p.y += 0.05 * tree.fall; }
        _m.compose(_p, _q, _s);
        mesh.setMatrixAt(k, _m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    world.treesDirty = true;
    world.shakeTrees = (cell, amount) => { for (const t of trees) if (t.cell === cell) t.shake = Math.max(t.shake, amount); };
    world.flattenTrees = (cell) => { for (const t of trees) if (t.cell === cell) { t.falling = true; t.shake = 0.6; } };
    // are the trees of a forest cell lying flat? (for the tests)
    world.treesDown = (cell) => trees.filter((t) => t.cell === cell).every((t) => t.falling || t.fall >= 1);
    world.resetTrees = (forest) => { for (const t of trees) { t.shake = 0; t.falling = false; t.fall = forest[t.cell] ? 0 : 1; } world.treesDirty = true; };

    // scenery: woods on the gentler ground beside the board and down the valley
    const sr = rng(91);
    const spots = [];
    for (let tries = 0; tries < 2600 && spots.length < 250; tries++) {
      const u = -9 + sr() * (COLS + 18);
      const v = 3.4 + sr() * 9.2;
      const out = u < 0 ? -u : u > COLS ? u - COLS : 0;
      if (out < 0.35 && v < ROWS + 1.9) continue; // the board and the foot of the runs stay clear
      if (out === 0 && (u < 1.05 || u > 2.95) && v < ROWS + 2.75) continue; // the pistes run on below it
      if (out === 0 && u > 1.6 && u < 3.8 && v > ROWS + 0.2 && v < ROWS + 2.3) continue; // the valley station and the way to the lodge
      surfNormal(u, v, _n);
      if (_n.y < 0.83) continue; // too steep
      // in stands, not evenly
      if (noise2(u * 0.9 + 7, v * 0.9) < 0.42 + 0.25 * sr()) continue;
      // the lift line is cut through the trees
      const lineU = lerp(3.1, -1.6, (ROWS + 0.75 - v) / 4.2);
      if (Math.abs(u - lineU) < 0.5 && v < ROWS + 0.9) continue;
      spots.push({ pos: surf(u, v, V3()), h: 0.75 + sr() * 0.85, turn: sr() * 6, shade: 0.78 + sr() * 0.34 });
    }
    // (a lighter tree than the forest's: no trunk, no undersides; there are hundreds of them)
    const tierLite = (r, h, y, color) => ({ geo: new THREE.ConeGeometry(r, h, 5, 1, true), matrix: place(0, y + h / 2, 0), color });
    const liteGeo = mergeParts([
      tierLite(0.36, 0.62, 0.1, 0x1f4a36),
      tierLite(0.3, 0.3, 0.46, 0xe6f1f2),
      tierLite(0.25, 0.6, 0.6, 0x2a6044),
      tierLite(0.18, 0.36, 0.92, 0xf2f9f9),
    ]);
    const woods = new THREE.InstancedMesh(liteGeo, lambert({ vertexColors: true }), spots.length);
    spots.forEach((sp, k) => {
      _q.setFromAxisAngle(UP, sp.turn);
      _m.compose(sp.pos, _q, _s.setScalar(sp.h));
      woods.setMatrixAt(k, _m);
      woods.setColorAt(k, cA.setRGB(sp.shade, sp.shade, sp.shade));
    });
    woods.receiveShadow = true; // (they throw none: most stand outside the sun's shadow map, and it is the dearest thing to draw twice)
    woods.frustumCulled = false;
    scene.add(woods);
    world.woods = woods;
    // When the camera goes down into the valley to watch a slide, the trees that would stand
    // between it and what it is watching step out of the way (`amount` 1: gone, 0: back).
    const ducked = [];
    const seg = V3();
    const rel = V3();
    world.clearSight = (from, to) => {
      seg.subVectors(to, from);
      const len2 = seg.lengthSq();
      spots.forEach((sp, k) => {
        if (ducked.includes(k)) return;
        rel.subVectors(sp.pos, from);
        const t = Math.max(0, Math.min(1, rel.dot(seg) / len2));
        const dx = rel.x - seg.x * t;
        const dz = rel.z - seg.z * t;
        if (Math.hypot(dx, dz) < 3.6 || Math.hypot(rel.x, rel.z) < 9.5) ducked.push(k);
      });
    };
    world.duckWoods = (amount, done = false) => {
      for (const k of ducked) {
        const sp = spots[k];
        _q.setFromAxisAngle(UP, sp.turn);
        _m.compose(sp.pos, _q, _s.setScalar(Math.max(0.0001, sp.h * (1 - amount))));
        woods.setMatrixAt(k, _m);
      }
      if (ducked.length) woods.instanceMatrix.needsUpdate = true;
      if (done) ducked.length = 0; // they are all back
    };
  }

  // ---- the lift ----------------------------------------------------------------------------
  {
    const ti = MOUNTAIN.feat.indexOf('W');
    const tu = (ti % COLS) + 0.5;
    const tv = Math.floor(ti / COLS) + 0.5;
    const TOWER_H = 2.5;
    const steel = 0x56606e;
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

    // a lattice pylon: four legs leaning in, braced, with a crossarm and its sheaves
    const pylon = (h, foot, head) => {
      const parts = [{ geo: box(foot * 2 + 0.22, 0.22, foot * 2 + 0.22), matrix: place(0, 0.05, 0), color: 0xa7adb8 }];
      const corner = (k, y) => { const w = lerp(foot, head, y / h); return V3(k % 2 ? w : -w, y, k < 2 ? w : -w); };
      const levels = 4;
      for (let k = 0; k < 4; k++) {
        parts.push(strut(corner(k, 0.1), corner(k, h), 0.055, steel));
        const next = [1, 3, 0, 2][k]; // the corner round the tower from this one
        for (let l = 0; l < levels; l++) {
          const y0 = 0.1 + ((h - 0.1) * l) / levels;
          const y1 = 0.1 + ((h - 0.1) * (l + 1)) / levels;
          parts.push(strut(corner(k, y0), corner(next, y1), 0.032, steel));
          parts.push(strut(corner(k, y1), corner(next, y1), 0.032, dark));
        }
      }
      parts.push({ geo: box(0.2, 0.24, 0.2), matrix: place(0, h * 0.62, 0, 0, Math.PI / 4), color: yellow }); // its number plate
      parts.push({ geo: box(ARM * 2 + 0.34, 0.1, 0.14), matrix: place(0, h, 0, 0, lineYaw), color: steel });
      for (const sgn of [-1, 1]) {
        parts.push({ geo: box(0.12, 0.08, 0.66), matrix: place(sgn * side.x * ARM, h - 0.05, sgn * side.z * ARM, 0, lineYaw), color: dark });
        for (const along2 of [-0.24, 0, 0.24]) parts.push({ geo: new THREE.CylinderGeometry(0.07, 0.07, 0.05, 8), matrix: place(sgn * side.x * ARM + lineDir.x * along2, h - 0.02, sgn * side.z * ARM + lineDir.z * along2, Math.PI / 2, lineYaw, 0), color: yellow });
      }
      const m = new THREE.Mesh(mergeParts(parts), lambert({ vertexColors: true }));
      m.castShadow = true; m.receiveShadow = true;
      return m;
    };

    const tower = new THREE.Group();
    tower.position.copy(towerBase);
    tower.add(pylon(TOWER_H, 0.27, 0.09));
    scene.add(tower);
    const tower2 = pylon(2.1, 0.22, 0.08);
    tower2.position.copy(tower2At);
    scene.add(tower2);

    const station = (at, big) => {
      const w = big ? 1.4 : 1.05;
      const d = big ? 1.1 : 0.85;
      const parts = [
        { geo: box(w, 0.62, d), matrix: place(0, 0.3, 0), color: 0x77808e },
        { geo: box(w * 0.96, 0.2, d * 0.96), matrix: place(0, 0.7, 0), color: 0x8a5a3c }, // a timber band under the eaves
        { geo: box(w + 0.2, 0.1, d + 0.2), matrix: place(0, 0.84, 0), color: 0x5a3a2a },
        { geo: box(w + 0.24, 0.12, d + 0.24), matrix: place(0, 0.94, 0), color: 0xf7faff }, // snow on the roof
        { geo: box(0.5, 0.12, 0.06), matrix: place(0, 0.45, d / 2 + 0.02), color: yellow },
        { geo: box(0.3, 0.44, 0.05), matrix: place(-w * 0.28, 0.24, d / 2 + 0.01), color: 0x33384a }, // the door
        { geo: box(0.1, 0.5, 0.1), matrix: place(0, 1.2, 0), color: dark }, // the bullwheel's shaft
      ];
      const m = new THREE.Mesh(mergeParts(parts), lambert({ vertexColors: true }));
      m.position.copy(at); m.rotation.y = lineYaw; m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(ARM, ARM, 0.07, 12), lambert({ color: yellow, flatShading: true }));
      wheel.position.copy(at).add(_p.set(0, 1.42, 0));
      wheel.castShadow = true;
      scene.add(wheel);
      for (const turn of [0, Math.PI / 2]) {
        const spoke = new THREE.Mesh(box(ARM * 2, 0.09, 0.08), lambert({ color: dark }));
        spoke.rotation.y = turn;
        wheel.add(spoke);
      }
      return wheel;
    };
    const wheelA = station(baseAt, true);
    const wheelB = station(topAt, false);
    world.stations = { base: baseAt, top: topAt, yaw: lineYaw };

    // the cable hangs between these points (base wheel, tower, small tower, top wheel)
    const nodes = [
      baseAt.clone().add(V3(0, 1.42, 0)),
      towerBase.clone().add(V3(0, TOWER_H, 0)),
      tower2At.clone().add(V3(0, 2.1, 0)),
      topAt.clone().add(V3(0, 1.42, 0)),
    ];
    const towerTopRest = nodes[1].clone();
    const SPAN_SEGS = 6;
    const spans = nodes.length - 1;
    const cableMesh = new THREE.InstancedMesh(box(1, 1, 1), lambert({ color: 0x20242b }), spans * SPAN_SEGS * 2);
    cableMesh.castShadow = true;
    cableMesh.frustumCulled = false;
    scene.add(cableMesh);

    const N_CHAIRS = 9;
    const chairGeo = mergeParts([
      { geo: box(0.035, 0.62, 0.035), matrix: place(0, -0.31, 0), color: dark },
      { geo: box(0.46, 0.05, 0.2), matrix: place(0, -0.64, 0.02), color: yellow },
      { geo: box(0.46, 0.24, 0.04), matrix: place(0, -0.5, -0.09), color: dark },
      { geo: box(0.035, 0.035, 0.24), matrix: place(-0.22, -0.52, 0.02), color: dark },
      { geo: box(0.035, 0.035, 0.24), matrix: place(0.22, -0.52, 0.02), color: dark },
      { geo: box(0.09, 0.06, 0.12), matrix: place(0, 0.01, 0), color: dark },
    ]);
    const chairMesh = new THREE.InstancedMesh(chairGeo, lambert({ vertexColors: true }), N_CHAIRS);
    chairMesh.castShadow = true;
    chairMesh.frustumCulled = false;
    scene.add(chairMesh);

    const lift = {
      tower, towerBase, towerCell: ti, towerHeight: TOWER_H, towerTop: towerTopRest.clone(),
      phase: 0, speed: 1, down: false, falling: false, fallT: 0, goT: 0, sag: [0.1, 0.16, 0.08], onClank: null,
      chairs: Array.from({ length: N_CHAIRS }, (_, k) => ({ k, drop: 0, tilt: 0, pos: V3(), quat: new THREE.Quaternion(), up: true })),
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
    const fallAxis = V3(0.8, 0, 0.6).normalize(); // it falls down the slope and away from the lodge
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
        chair.pos.copy(a);
        chair.quat.copy(_q);
        chair.up = up;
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

  // ---- the lodge, the people, race day's dressing -------------------------------------------------
  const resort = createResort(scene, world);
  world.resort = resort;
  world.lodge = resort.lodge;
  world.race = 0;
  // 0: no race in sight; 1: announced, the course is being set; 2: race day
  world.setRace = (stage) => { world.race = stage; resort.setRace(stage); };

  world.update = (t, dt, camera) => {
    world.lift.update(t, dt);
    world.updateTrees(t, dt);
    // primed slabs breathe; cells in a preview glow
    for (const s of slabs) {
      if (!s.mesh.visible) continue;
      const pulse = goesAtNoon(s.state) ? 0.75 + 0.5 * (0.5 + 0.5 * Math.sin(t * 3.2 + s.c * 0.7)) : 1;
      s.mat.emissiveIntensity = pulse + s.lit * (0.9 + 0.5 * Math.sin(t * 7));
    }
    resort.update(t, dt);
    if (camera) sky.update(t, dt, camera);
  };

  world.setTimeOfDay(0);
  return world;
}
