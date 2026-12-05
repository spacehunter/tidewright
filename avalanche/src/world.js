// Everything that stands on the mountain: the terrain, the twenty snow slabs,
// the pistes, the protection forest, the lift, and the light round the clock.
// The sky is sky.js and the resort's buildings and people are resort.js.
// Nothing here knows the rules; main.js tells it what the board holds.

import * as THREE from 'three';
import { COLS, ROWS, STEEP, MOUNTAIN, RUN_KEYS } from '../../src/rules.js';
import { surf, surfNormal, surfLift, noise2, smooth, vFromZ, uFromX, wallRib, TERRAIN_V } from './terrain.js';
import { rng, mergeParts, place, box, strut, lerp, lambert, lean, SUN, AIR } from './kit.js';
import { createSky } from './sky.js';
import { createResort } from './resort.js';
import { treeGeo, stumpGeo, pylonGeo, footingParts, chairGeo, stationParts, bullwheelGeo, polePart, signGeo } from './models.js';
import { mergeSmooth } from './kit.js';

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
// height the sunlight has come down to (shade.js): at first light it touches only the
// crest, by noon it fills the valley, at dusk it climbs away again; `shade` is how much
// of the sun still reaches the snow below that line (the glow of the lit sky), so trees
// and towers throw long shadows there too. The sun goes round: low on the right at dawn,
// high and to the side at noon so it rakes across the slope, low on the left at dusk.
// At night the "sun" is the moon. `haze` is how thick the air is.
const SKY_KEYS = [
  { at: 0.0, el: 12, az: 38, sun: 0xff8f62, sunI: 4.4, sky: 0x9fb6f4, ground: 0xb9aedb, hemiI: 1.5, top: 0x3d4f9c, horizon: 0xffc0a2, line: 6.6, tilt: 0.16, shade: 0.1, glow: 1, haze: 1.25 },
  { at: 0.3, el: 18, az: 44, sun: 0xffab80, sunI: 4.3, sky: 0xa3bcf5, ground: 0xc3b8dc, hemiI: 1.45, top: 0x4468bd, horizon: 0xffd6ba, line: 3.2, tilt: 0.12, shade: 0.14, glow: 1, haze: 1.15 },
  { at: 0.6, el: 30, az: 56, sun: 0xffd9b6, sunI: 4.3, sky: 0xa3c0f6, ground: 0xcac6dc, hemiI: 1.3, top: 0x3f7cd4, horizon: 0xdde9ff, line: -1.5, tilt: 0.06, shade: 0.3, glow: 0.9, haze: 1.0 },
  { at: 1.0, el: 47, az: 74, sun: 0xfff1d8, sunI: 4.9, sky: 0x9cc2ff, ground: 0xcfdcf6, hemiI: 1.22, top: 0x1c66d8, horizon: 0xbcdcff, line: -30, tilt: 0, shade: 1, glow: 0.8, haze: 0.85 },
  { at: 1.5, el: 13, az: -62, sun: 0xff9460, sunI: 4.6, sky: 0x8aa0f2, ground: 0x7884c8, hemiI: 1.55, top: 0x26357f, horizon: 0xf7a08a, line: 2.6, tilt: -0.24, shade: 0.2, glow: 1.1, haze: 0.9 },
  { at: 1.7, el: 5, az: -68, sun: 0xff6a50, sunI: 0.15, sky: 0x6470ba, ground: 0x4c5290, hemiI: 1.2, top: 0x161f52, horizon: 0x74558c, line: 14, tilt: -0.2, shade: 0.1, glow: 0.5, haze: 1.3 },
  { at: 1.72, el: 30, az: -40, sun: 0x9db2ff, sunI: 0.15, sky: 0x5f6cb4, ground: 0x464c88, hemiI: 1.15, top: 0x141c4c, horizon: 0x5f4f88, line: -30, tilt: 0, shade: 1, glow: 0.4, haze: 1.2 },
  { at: 1.9, el: 31, az: -36, sun: 0xa9bbff, sunI: 2.1, sky: 0x4a5a9c, ground: 0x2f3660, hemiI: 0.82, top: 0x0a102e, horizon: 0x263062, line: -30, tilt: 0, shade: 1, glow: 0.35, haze: 1.1 },
  { at: 2.5, el: 34, az: -8, sun: 0xa9bbff, sunI: 2.1, sky: 0x4a5a9c, ground: 0x2f3660, hemiI: 0.82, top: 0x0a102e, horizon: 0x263062, line: -30, tilt: 0, shade: 1, glow: 0.35, haze: 1.1 },
  { at: 2.72, el: 30, az: 0, sun: 0x9db2ff, sunI: 0.15, sky: 0x6f7cc6, ground: 0x6d6aa0, hemiI: 1.35, top: 0x1c2458, horizon: 0x8a6f9c, line: -30, tilt: 0, shade: 1, glow: 0.4, haze: 1.2 },
  { at: 2.74, el: 10, az: 40, sun: 0xff8a70, sunI: 0.15, sky: 0x7380ca, ground: 0x736fa4, hemiI: 1.38, top: 0x1e275c, horizon: 0x94749e, line: 15, tilt: 0.16, shade: 0.1, glow: 0.5, haze: 1.25 },
  { at: 3.0, el: 12, az: 38, sun: 0xff8f62, sunI: 4.4, sky: 0x9fb6f4, ground: 0xb9aedb, hemiI: 1.5, top: 0x3d4f9c, horizon: 0xffc0a2, line: 6.6, tilt: 0.16, shade: 0.1, glow: 1, haze: 1.25 },
];
export const DAY = { dawn: 0, noon: 1, dusk: 1.5, night: 2.15, nextDawn: 3 };

export function createWorld(scene) {
  const world = {};
  const random = rng(7);

  // ---- light and sky ----------------------------------------------------------
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 2.2;
  const sc = sun.shadow.camera;
  sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 5; sc.far = 90;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.intensity = 0.86;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  scene.add(hemi);
  scene.fog = new THREE.Fog(0xffffff, 55, 200); // (switches the haze on in every material: shade.js draws it)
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
    // the air: its colour is the horizon's, a little bluer and darker so that far snow sinks into it,
    // and towards the sun it takes the sun's colour
    world.dark = smooth(1.5, 1.85, tod) * (1 - smooth(2.5, 3, tod));
    AIR.fog.value.copy(horizon).lerp(cA.copy(top), 0.5).lerp(cA.copy(hemi.color), 0.25).multiplyScalar(lerp(0.9, 0.7, world.dark));
    AIR.fogSun.value.copy(AIR.fog.value).lerp(cA.copy(sun.color), 0.55 * (1 - world.dark) * (1 - g)).multiplyScalar(1.15);
    AIR.sunDir.value.copy(world.sunDir);
    const hz = lerp(a.haze, b.haze, t);
    AIR.haze.value.set(0.0075 * hz * (1 + 1.5 * g + 0.8 * AIR.wet.value), 0.085, -1.0, 0.94);
    AIR.far.value = 0.00005 * hz * (1 + 2.5 * g);
    AIR.glint.value = (1 - world.dark * 0.75) * (1 - 0.8 * g);
    SUN.line.value = lerp(a.line, b.line, t);
    SUN.tilt.value = lerp(a.tilt, b.tilt, t);
    SUN.shade.value = lerp(a.shade, b.shade, t);
    sky.setLight({ top, horizon, sunDir: world.sunDir, sunColor: world.sunColor, dark: world.dark, glow: lerp(a.glow, b.glow, t) * (1 - 0.7 * g) });
    if (world.onLight) world.onLight();
  };

  // ---- the terrain --------------------------------------------------------------
  // One smooth sheet. What each point is (drifted snow, rock too steep to hold it, a groomed
  // piste, a line of the patroller's grid) is decided per pixel by the snow shader (shade.js)
  // from where the point is on the board and from three numbers worked out here per corner:
  // how rocky, how deep in a hollow, how far into a gully.
  {
    const STEP = lean() ? 0.5 : 0.25; // (a machine that draws on its processor pays for every triangle: a quarter as many there)
    const U0 = -14;
    const nu = Math.round((COLS + 28) / STEP) + 1;
    const nv = Math.round((TERRAIN_V.max - TERRAIN_V.min) / STEP) + 1;
    const pos = new Float32Array(nu * nv * 3);
    const board = new Float32Array(nu * nv * 2);
    const look = new Float32Array(nu * nv * 3);
    const h = new Float32Array(nu * nv);
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const k = j * nu + i;
        const u = U0 + i * STEP;
        const v = TERRAIN_V.min + j * STEP;
        surf(u, v, _p);
        pos[k * 3] = _p.x; pos[k * 3 + 1] = _p.y; pos[k * 3 + 2] = _p.z;
        board[k * 2] = u; board[k * 2 + 1] = v;
        h[k] = _p.y;
      }
    }
    const index = [];
    for (let j = 0; j < nv - 1; j++) {
      for (let i = 0; i < nu - 1; i++) {
        const a = j * nu + i; const b = a + 1; const c = a + nu; const d = c + 1;
        if ((i + j) % 2) index.push(a, c, b, b, c, d); else index.push(a, c, d, a, d, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const nrm = geo.getAttribute('normal');
    const at = (i, j) => h[Math.min(nv - 1, Math.max(0, j)) * nu + Math.min(nu - 1, Math.max(0, i))];
    const far = Math.round(1 / STEP);
    const mid = Math.round(0.75 / STEP);
    const NEAR = [[far, 0], [-far, 0], [0, far], [0, -far], [mid, mid], [-mid, mid], [mid, -mid], [-mid, -mid]]; // a ring one cell's width away
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const k = j * nu + i;
        const u = board[k * 2];
        const v = board[k * 2 + 1];
        const x = (u - COLS / 2) * 2;
        const ny = nrm.getY(k);
        const nz = nrm.getZ(k);
        const outU = u < 0 ? -u : u > COLS ? u - COLS : 0;
        const off = Math.max(smooth(0.05, 0.6, outU), smooth(-0.05, -0.5, v));
        const rib = wallRib(x, v);
        // rock shows where it is too steep for snow to lie: on the ribs of the walls and under the
        // crest (snow lies in the gullies however steep they are)
        let rock = Math.max(smooth(0.66, 0.46, ny) * smooth(0.3, 0.6, rib), smooth(0.45, 0.22, ny));
        if (v < -0.3 && nz < -0.1) rock = Math.max(rock, smooth(0.86, 0.7, ny));
        look[k * 3] = rock * off;
        // a hollow: lower than the ground round it
        let round = 0;
        for (const [di, dj] of NEAR) round += at(i + di, j + dj);
        const hollow = Math.max(0, Math.min(1, (round / 8 - h[k]) * 1.5));
        look[k * 3 + 1] = 1 - hollow;
        look[k * 3 + 2] = (1 - rib) * smooth(0.2, 1.2, outU);
      }
    }
    geo.setAttribute('board', new THREE.BufferAttribute(board, 2));
    geo.setAttribute('look', new THREE.BufferAttribute(look, 3));
    const mesh = new THREE.Mesh(geo, lambert({ color: 0xffffff }, 'terrain'));
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    scene.add(mesh);
    world.terrain = mesh;
  }

  // ---- the snow slabs on the twenty start cells ----------------------------------
  // Each is a pillow of wind-packed snow with a rounded lip, drawn by the snow shader in its
  // state's colour and surface: rippled when loaded, plates and cracks when primed, wet in a thaw.
  const slabs = [];
  const SLAB_N = 8; // quads per side
  for (let i = 0; i < STEEP * COLS; i++) {
    const c = i % COLS;
    const r = Math.floor(i / COLS);
    const base = [];
    const normal = [];
    const factor = [];
    const board = [];
    const index = [];
    const pushVert = (u, v, f) => {
      surf(u, v, _p); surfNormal(u, v, _n);
      base.push(_p.x, _p.y, _p.z); normal.push(_n.x, _n.y, _n.z); factor.push(f);
      board.push(u, v);
      return factor.length - 1;
    };
    const at = (a, b) => b * (SLAB_N + 1) + a;
    for (let b = 0; b <= SLAB_N; b++) {
      for (let a = 0; a <= SLAB_N; a++) {
        const fu = a / SLAB_N;
        const fv = b / SLAB_N;
        const u = c + 0.045 + 0.91 * fu;
        const v = r + 0.045 + 0.91 * fv;
        const d = Math.min(fu, 1 - fu, fv, 1 - fv);
        const t = Math.min(1, d / 0.22);
        // the lip rises round, then the top lies in soft pillows, deeper towards the foot of the cell
        const f = d === 0 ? 0.34 : (0.34 + 0.66 * Math.sqrt(1 - (1 - t) * (1 - t))) * (0.84 + 0.36 * noise2(u * 2.7 + i * 3.1, v * 2.7) + 0.1 * (fv - 0.5));
        pushVert(u, v, f);
      }
    }
    for (let b = 0; b < SLAB_N; b++) {
      for (let a = 0; a < SLAB_N; a++) {
        const p00 = at(a, b); const p10 = at(a + 1, b); const p01 = at(a, b + 1); const p11 = at(a + 1, b + 1);
        if ((a + b) % 2) index.push(p00, p01, p10, p10, p01, p11); else index.push(p00, p01, p11, p00, p11, p10);
      }
    }
    // the skirt down into the slope
    const ring = [];
    for (let a = 0; a < SLAB_N; a++) ring.push(at(a, 0));
    for (let b = 0; b < SLAB_N; b++) ring.push(at(SLAB_N, b));
    for (let a = SLAB_N; a > 0; a--) ring.push(at(a, SLAB_N));
    for (let b = SLAB_N; b > 0; b--) ring.push(at(0, b));
    const foot = ring.map((k) => pushVert(board[k * 2] + (board[k * 2] - c - 0.5) * 0.03, board[k * 2 + 1] + (board[k * 2 + 1] - r - 0.5) * 0.03, -0.12));
    for (let k = 0; k < ring.length; k++) {
      const n = (k + 1) % ring.length;
      index.push(ring[k], ring[n], foot[k], ring[n], foot[n], foot[k]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(base.length), 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(base.length), 3));
    geo.setAttribute('board', new THREE.Float32BufferAttribute(board, 2));
    geo.setIndex(index);
    const look = { value: new THREE.Vector4(0, 0, 0, 0) }; // how broken, how wet, the glow in its cracks
    const mat = lambert({ color: 0xffffff }, 'slab', { pkSlab: look });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.visible = false;
    scene.add(mesh);

    // the fracture line across a primed slab
    const crackPts = [];
    const cr = rng(100 + i);
    const steps = 9;
    for (let k = 0; k <= steps; k++) crackPts.push({ u: c + 0.09 + (0.82 * k) / steps, v: r + 0.3 + (cr() - 0.5) * 0.16 + (k % 2 ? 0.045 : -0.045) });
    const crackGeo = new THREE.BufferGeometry();
    crackGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(steps * 18), 3));
    const crack = new THREE.Mesh(crackGeo, new THREE.MeshBasicMaterial({ color: 0x35090a }));
    crack.visible = false;
    scene.add(crack);

    slabs.push({ i, c, r, base, normal, factor, mesh, mat, look, crack, crackPts, state: 0, thick: 0, gape: 0.03, lit: 0 });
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
    shapeCrack(s);
  }
  // the crack: a thin dark strip lying on the slab
  const _ca = V3(); const _cb = V3(); const _cc = V3(); const _cd = V3();
  function shapeCrack(s) {
    const a = _ca; const b = _cb; const c2 = _cc; const d = _cd;
    const cp = s.crack.geometry.getAttribute('position');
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
  world.setThaw = (on) => { world.thaw = Boolean(on); AIR.wet.value = world.thaw ? 1 : 0; world.gloomShown = -1; };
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
      s.look.value.set(state === 2 ? 1 : 0, world.thaw && state === 1 ? 1 : 0, goesAtNoon(state) ? 1 : 0, 0);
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
    s.look.value.set(to === 2 ? (from === 2 ? 1 : smooth(0.25, 0.95, k)) : 0, world.thaw && to === 1 ? k : 0, to === 2 ? k : 0, 0);
    s.lit = 0;
    if (s.mesh.visible) shapeSlab(s);
  };
  world.hideSlab = (i) => { slabs[i].mesh.visible = false; slabs[i].crack.visible = false; slabs[i].state = 0; };
  // the fracture opening across the primed band just before it lets go
  world.gapeCracks = (amount) => {
    for (const s of slabs) if (goesAtNoon(s.state) && s.crack.visible) { s.gape = 0.03 + amount * 0.09; shapeCrack(s); } // (only the crack moves: the slab under it keeps its shape)
  };
  world.highlight = (set) => { for (const s of slabs) s.lit = set && set.has(s.i) ? 1 : 0; };

  // ---- the pistes --------------------------------------------------------------------
  world.runs = {};
  {
    const poles = [];
    for (const key of RUN_KEYS) {
      const cells = MOUNTAIN.runs[key];
      const c = cells[0] % COLS;
      const v0 = Math.floor(cells[0] / COLS);
      const v1 = ROWS + 2.6;
      // (the groomed snow, its corduroy and the coloured line down each side are drawn into the
      // terrain by the snow shader: it is told where each run lies)
      {
        const k = RUN_KEYS.indexOf(key);
        AIR.runs.value[k].set(c, v0, v1, 0);
        AIR.runTint.value[k].set(PISTE[key].color).lerp(cA.set(0xffffff), key === 'k' ? 0.12 : 0.1);
      }
      // marker poles down both sides, in the run's colour with an orange top
      for (let k = 0; k <= 8; k++) {
        const v = lerp(v0 + 0.12, v1 - 0.3, k / 8);
        for (const u of [c + 0.085, c + 0.915]) {
          if (key === 'b' && u < c + 0.5 && v > ROWS - 1.1 && v < ROWS + 0.1) continue; // the lodge stands at this edge of the Blue run
          const at = surf(u, v, V3());
          poles.push(...polePart(at.x, at.y, at.z, PISTE[key].color));
        }
      }

      // the sign at the top of the run: green circle, blue square, black diamond
      const signPos = surf(c + 0.5, v0 - 0.02, V3());
      const sign = new THREE.Group();
      sign.position.copy(signPos);
      const board = new THREE.Mesh(signGeo(key, PISTE[key].color), lambert({ vertexColors: true, emissive: PISTE[key].color, emissiveIntensity: 0.12 }));
      const cross = new THREE.Group();
      for (const a of [1, -1]) {
        const bar = new THREE.Mesh(box(0.95, 0.13, 0.05), lambert({ color: 0xe02a1c, emissive: 0xe02a1c, emissiveIntensity: 0.55 }));
        bar.rotation.z = (a * Math.PI) / 4;
        cross.add(bar);
      }
      cross.position.set(0, 1.05, 0.08);
      cross.visible = false;
      sign.add(board, cross);
      sign.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      scene.add(sign);
      world.runs[key] = { sign, cross, cells, colour: PISTE[key].color, c, v0, v1 };
    }
    const poleMesh = new THREE.Mesh(mergeSmooth(poles), lambert({ vertexColors: true }));
    poleMesh.castShadow = true;
    scene.add(poleMesh);
  }
  world.setRunClosed = (key, closed) => { world.runs[key].cross.visible = closed; };
  // What skis carve into a groomed run through the day: pairs of thin lines in long turns,
  // drawn once; the shader shows as much of them as the day has had skiers (the snowcat
  // grooms them out at night).
  {
    const W = 512; const H = 1024;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.lineCap = 'round';
    const tr = rng(77);
    const X = (u) => (u / COLS) * W;
    const Y = (v) => ((v - 3.6) / 6.4) * H;
    for (const key of RUN_KEYS) {
      const run = world.runs[key];
      for (let k = 0; k < 11; k++) {
        const off = (tr() - 0.5) * 0.3;
        const amp = 0.1 + tr() * 0.17;
        const len = 0.8 + tr() * 0.9;
        const ph = tr() * 6.3;
        const gap = 0.012 + tr() * 0.006;
        g.strokeStyle = `rgba(255,255,255,${0.45 + tr() * 0.4})`;
        g.lineWidth = 1.5;
        for (const side of [-1, 1]) {
          g.beginPath();
          for (let v = run.v0 + 0.1; v <= run.v1; v += 0.03) {
            const fade = Math.min(1, (v - run.v0) * 2);
            const x = run.c + 0.5 + off + side * gap + Math.sin(v * (6.283 / len) + ph) * amp * fade;
            const xc = Math.min(run.c + 0.84, Math.max(run.c + 0.16, x));
            if (v === run.v0 + 0.1) g.moveTo(X(xc), Y(v)); else g.lineTo(X(xc), Y(v));
          }
          g.stroke();
        }
      }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.flipY = false;
    tex.anisotropy = 4;
    AIR.tracks.value = tex;
  }
  const carved = { g: 0, b: 0, k: 0 };
  const carving = { g: 0, b: 0, k: 0 };
  world.setTracks = (keys, at = null) => { for (const key of RUN_KEYS) { carving[key] = keys.includes(key) ? 1 : 0; if (at !== null) carved[key] = at * carving[key]; } };

  // ---- the forest ----------------------------------------------------------------------
  // The Bannwald, the protection forest above the lodge: every tree can shake and fall.
  // Round the cirque and down in the valley stand trees that are only scenery.
  const trees = [];
  {
    const tr = rng(33);
    const tk = rng(34);
    for (let i = STEEP * COLS; i < ROWS * COLS; i++) {
      if (MOUNTAIN.feat[i] !== 'T') continue;
      const c = i % COLS;
      const r = Math.floor(i / COLS);
      for (let b = 0; b < 4; b++) {
        for (let a = 0; a < 4; a++) {
          if (tr() < 0.22) continue;
          const u = c + 0.16 + a * 0.225 + (tr() - 0.5) * 0.14 + (b % 2 ? 0.07 : -0.03);
          const v = r + 0.16 + b * 0.225 + (tr() - 0.5) * 0.14;
          trees.push({ cell: i, u, v, pos: surf(u, v, V3()), h: 0.8 + tr() * 0.6, turn: tr() * 6, shake: 0, phase: tr() * 6, fall: 0, fallDir: (tr() - 0.5) * 0.9, shade: 0.82 + tr() * 0.3, kind: tk() < 0.3 ? 1 : 0, wide: 0.82 + tk() * 0.3 });
        }
      }
    }
    // two kinds stand mixed: full young spruces, and older ones with a bare foot to the trunk
    const stands = [0, 1].map((kind) => {
      const of = trees.filter((t) => t.kind === kind);
      const mesh = new THREE.InstancedMesh(treeGeo(kind), lambert({ vertexColors: true }), Math.max(1, of.length));
      mesh.count = of.length;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      of.forEach((tree, k) => { tree.mesh = mesh; tree.slot = k; mesh.setColorAt(k, cA.setRGB(tree.shade, tree.shade, tree.shade)); });
      return mesh;
    });
    // the stump each one leaves when it is broken off
    const stumps = new THREE.InstancedMesh(stumpGeo(), lambert({ vertexColors: true }), trees.length);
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
        _s.set(tree.h * tree.wide, tree.h, tree.h * tree.wide);
        // a broken tree lies a little down the slope from its stump
        _p.copy(tree.pos);
        if (tree.fall > 0) { _p.z += 0.12 * tree.fall; _p.y += 0.05 * tree.fall; }
        _m.compose(_p, _q, _s);
        tree.mesh.setMatrixAt(tree.slot, _m);
      });
      for (const mesh of stands) mesh.instanceMatrix.needsUpdate = true;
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
    // (a lighter tree than the forest's: three whorls of boughs; there are hundreds of them)
    const liteGeo = treeGeo(2);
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
    const towerBase = surf(tu, tv, V3());
    // the line runs straight (in plan) from the valley station, over the tower, up the west wall
    const baseAt = surf(3.1, 7.75, V3());
    const lineDir = V3().subVectors(towerBase, baseAt).setY(0).normalize();
    const along = (x) => surf(uFromX(x), vFromZ(baseAt.z + ((x - baseAt.x) * lineDir.z) / lineDir.x), V3());
    const tower2At = along(-5.9);
    const topAt = along(-8.3);
    const side = V3().crossVectors(UP, lineDir).normalize();
    const lineYaw = Math.atan2(side.z, -side.x); // turns a crossarm along `side`
    const ARM = 0.42; // each cable's distance from the middle of the line
    const SEAT = -0.76; // a chair's seat hangs this far under the cable
    const WHEEL_Y = 1.42;

    // a lattice pylon: four legs leaning in, braced, a ladder, a crossarm and its sheave trains (models.js)
    const pylon = (h, foot, head) => {
      const m = new THREE.Mesh(pylonGeo(h, foot, head, ARM), lambert({ vertexColors: true }));
      m.rotation.y = lineYaw;
      m.castShadow = true; m.receiveShadow = true;
      return m;
    };

    const tower = new THREE.Group();
    tower.position.copy(towerBase);
    tower.add(pylon(TOWER_H, 0.26, 0.085));
    scene.add(tower);
    const tower2 = pylon(2.1, 0.22, 0.075);
    tower2.position.copy(tower2At);
    scene.add(tower2);
    // their footings stay where they are when a tower goes over
    {
      const feet = [];
      for (const [at, foot] of [[towerBase, 0.26], [tower2At, 0.22]]) for (const part of footingParts(foot)) feet.push({ ...part, matrix: place(at.x, at.y, at.z, 0, lineYaw, 0) });
      const footings = new THREE.Mesh(mergeSmooth(feet), lambert({ vertexColors: true }));
      footings.receiveShadow = true;
      scene.add(footings);
    }

    // a station: an arched roof over the bullwheel, the drive, the attendant's cabin (models.js)
    const wheelGeo = bullwheelGeo(ARM);
    const wheelMat = lambert({ vertexColors: true });
    const station = (at, big) => {
      const m = new THREE.Mesh(mergeSmooth(stationParts(big, WHEEL_Y, ARM)), lambert({ vertexColors: true }));
      m.position.copy(at); m.rotation.y = lineYaw; m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.copy(at).add(_p.set(0, WHEEL_Y, 0));
      wheel.castShadow = true;
      scene.add(wheel);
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
    const cableMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1, true), lambert({ color: 0x20242b }), spans * SPAN_SEGS * 2);
    cableMesh.castShadow = true;
    cableMesh.frustumCulled = false;
    scene.add(cableMesh);

    const N_CHAIRS = 9;
    const chairMesh = new THREE.InstancedMesh(chairGeo(0.56, SEAT), lambert({ vertexColors: true }), N_CHAIRS);
    chairMesh.castShadow = true;
    chairMesh.frustumCulled = false;
    scene.add(chairMesh);

    const lift = {
      tower, towerBase, towerCell: ti, towerHeight: TOWER_H, towerTop: towerTopRest.clone(), seat: SEAT,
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
            _s.set(0.05, len * 1.02, 0.05);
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
  {
    // skiers on a run carve it; with nobody on it the tracks stay until the night's grooming
    const setOpen = resort.setOpen;
    resort.setOpen = (keys, ...rest) => { if (keys.length) world.setTracks(keys); else world.setTracks([], 0); return setOpen(keys, ...rest); };
  }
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
      s.look.value.z = goesAtNoon(s.state) ? pulse : s.look.value.z;
    }
    resort.update(t, dt);
    RUN_KEYS.forEach((key, k) => {
      if (carved[key] < carving[key]) carved[key] = Math.min(carving[key], carved[key] + dt * 0.16);
      AIR.runs.value[k].w = carved[key];
    });
    if (camera) sky.update(t, dt, camera);
  };

  // A close look at one thing, for the stills: where the camera stands, what it looks at.
  world.closeup = (name) => {
    if (name === 'skiers') return resort.skierView();
    if (name === 'patroller') {
      const at = resort.patroller.position;
      return { eye: at.clone().add(V3(1.2, 0.95, 3.1)), target: at.clone().add(V3(-0.42, 0.42, 0)), fov: 24 };
    }
    if (name === 'lift') {
      const at = world.lift.towerBase;
      return { eye: at.clone().add(V3(-3.2, 2.9, 7.2)), target: at.clone().add(V3(0.5, 1.45, 0)), fov: 30 };
    }
    if (name === 'lodge') {
      const at = resort.lodge.pos;
      return { eye: at.clone().add(V3(3.2, 2.3, 3.5)), target: at.clone().add(V3(0.12, 0.8, 0.1)), fov: 27 };
    }
    if (name === 'trees') {
      const mid = V3();
      for (const t of trees) mid.add(t.pos);
      mid.multiplyScalar(1 / Math.max(1, trees.length));
      return { eye: mid.clone().add(V3(3.6, 3.6, 5.0)), target: mid.clone().add(V3(0.1, 0.85, 0)), fov: 27 };
    }
    // (and, beyond what the stills ask for: the finish on race day, the snowcat, the valley station)
    if (name === 'finish') {
      const at = surf(world.runs.k.c + 0.5, world.runs.k.v0 + 2.2, V3());
      return { eye: at.clone().add(V3(1.2, 2.0, 5.6)), target: at.clone().add(V3(0.2, 0.6, 0)), fov: 28 };
    }
    if (name === 'snowcat') {
      const at = resort.cat.mesh.position;
      return { eye: at.clone().add(V3(2.6, 1.5, 3.2)), target: at.clone().add(V3(0, 0.4, 0)), fov: 26 };
    }
    if (name === 'station') {
      const at = world.stations.base;
      return { eye: at.clone().add(V3(3.4, 2.4, 4.6)), target: at.clone().add(V3(0, 1.0, 0)), fov: 30 };
    }
    return null;
  };

  world.setTimeOfDay(0);
  return world;
}
