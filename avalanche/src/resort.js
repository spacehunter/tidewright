// The resort as a place: the lodge with its lit windows and its smoke, the huts down
// the valley, the patrol hut on the crest with the patroller beside it, the snowcat by
// the valley station, the people (skiers on the runs that opened, riders on the chairs)
// and race day's gates, finish and crowd. world.js owns the mountain these stand on.

import * as THREE from 'three';
import { COLS, MOUNTAIN, RUN_KEYS } from '../../src/rules.js';
import { surf, surfNormal } from './terrain.js';
import { rng, mergeSmooth, place, box, lerp, clamp01, lambert, lean } from './kit.js';
import { LODGE, lodgeParts, wreckParts, hutParts, lampParts, snowcatParts, skierGeo, patrollerGeo, crowdGeo, ridersGeo, gateParts, archParts } from './models.js';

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

export function createResort(scene, world) {
  const resort = {};
  const random = rng(515);
  // every window that is lit from inside, and every lantern: the colours are the room's own
  // (models.js), this only turns them up and down with the hour
  const litMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const glowOf = (lit) => _c.setRGB(lit, lit * 0.94, lit * 0.84);

  // ---- the lodge -----------------------------------------------------------------------
  {
    const i = MOUNTAIN.feat.indexOf('L');
    // (it stands at the back of its cell and to the right, clear of the chairs that pass its corner)
    const u = (i % COLS) + 0.7;
    const v = Math.floor(i / COLS) + 0.34;
    const at = surf(u, v, V3());
    const YAW = -0.14; // turned a little, so its long side shows as well as its front
    const c = lodgeParts();
    const lodge = new THREE.Mesh(mergeSmooth(c.parts), lambert({ vertexColors: true }));
    lodge.position.copy(at);
    lodge.rotation.y = YAW;
    lodge.castShadow = true; lodge.receiveShadow = true;
    scene.add(lodge);
    const windows = new THREE.Mesh(mergeSmooth(c.glow), new THREE.MeshBasicMaterial({ vertexColors: true }));
    windows.position.copy(at);
    windows.rotation.y = YAW;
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
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.4), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    surfNormal(u, v + 0.4, _n);
    pool.position.copy(surf(u - 0.03, v + 0.52, _p)).addScaledVector(_n, 0.09);
    pool.lookAt(_p.copy(pool.position).add(_n));
    pool.renderOrder = 3;
    scene.add(pool);
    resort.glowTex = glowTex;
    // what is left when a slide has been through it
    const wreckage = new THREE.Mesh(mergeSmooth(wreckParts()), lambert({ vertexColors: true }));
    wreckage.position.copy(at);
    wreckage.rotation.y = YAW;
    wreckage.castShadow = true;
    wreckage.receiveShadow = true;
    wreckage.visible = false;
    scene.add(wreckage);

    const chimney = c.chimneyTop.clone().applyAxisAngle(UP, YAW).add(at);
    const lodgeState = { mesh: lodge, windows, pool, pos: at, cell: i, wreck: 0, wrecked: false, chimney, size: { w: LODGE.W + 0.48, d: LODGE.D + 0.3, h: LODGE.H + LODGE.RH + 0.35 } };
    const pose = () => {
      const w = lodgeState.wreck;
      const k = 1 - (1 - w) * (1 - w);
      for (const m of [lodge, windows]) {
        m.position.set(at.x + 0.12 * k, at.y - 0.78 * k, at.z + 0.4 * k);
        m.rotation.set(0.58 * k, YAW + 0.16 * k, 0.3 * k);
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
  const lamps = []; // small pools of light at night
  {
    const parts = [];
    const win = [];
    const add = (c, at, turn, scale = 1, sink = 0.04) => {
      const m = place(at.x, at.y - sink, at.z, 0, turn, 0, scale, scale, scale);
      for (const p of c.parts) parts.push({ ...p, matrix: p.matrix ? m.clone().multiply(p.matrix) : m.clone() });
      for (const p of c.glow) win.push({ ...p, matrix: p.matrix ? m.clone().multiply(p.matrix) : m.clone() });
    };
    // the valley
    [[-0.75, 8.35, 0.5, 1.0], [-1.9, 9.3, -0.3, 0.86], [5.85, 8.5, -0.5, 0.95], [6.9, 9.5, 0.2, 0.86], [0.35, 10.3, 0.1, 0.9], [4.6, 10.6, -0.2, 0.95]].forEach(([u, v, turn, w], k) => {
      const timber = random() < 0.5 ? [0x7c4f35, 0x6e452e] : [0x94623f, 0x86573a];
      add(hutParts(w, { seed: 20 + k, colors: { timber, shutter: [0x2f5a44, 0x8a2f26, 0x24457a][k % 3] }, door: k % 2 ? null : [0, 0.17, 0.24] }), surf(u, v, V3()), turn);
    });
    // the patrol hut, on a shoulder of the crest above the Bowl: red, on a knuckle of rock,
    // with its weather mast and a flag
    const hutAt = surf(1.02, -0.86, V3());
    {
      const c = hutParts(0.66, { H: 0.46, baseH: 0.12, RH: 0.3, chimney: false, seed: 9, colors: { timber: [0xa8432c, 0x963a26], gable: [0x963a26, 0xa8432c], shutter: 0xf4f4f4 }, opens: { right: [], left: [] } });
      c.parts.push({ geo: new THREE.IcosahedronGeometry(0.62, 1), matrix: place(0, -0.36, 0, 0, 0.4, 0, 1, 0.5, 0.9), color: 0x6f6878, flat: true });
      c.parts.push({ geo: new THREE.CylinderGeometry(0.014, 0.02, 1.3, 5), matrix: place(0.46, 0.55, -0.12), color: 0x2c323c });
      c.parts.push({ geo: box(0.3, 0.02, 0.02), matrix: place(0.46, 1.1, -0.12), color: 0x2c323c });
      for (const sx of [-1, 1]) c.parts.push({ geo: new THREE.SphereGeometry(0.03, 6, 3, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), matrix: place(0.46 + sx * 0.14, 1.11, -0.12), color: 0xe9edf5 }); // the wind cups
      c.parts.push({ geo: box(0.2, 0.12, 0.012), matrix: place(0.57, 0.9, -0.12), color: 0xff7a1a }); // the flag: avalanche work today
      // a white cross on the gable
      c.parts.push({ geo: box(0.13, 0.04, 0.012), matrix: place(0, 0.58, 0.272), color: 0xffffff }, { geo: box(0.04, 0.13, 0.012), matrix: place(0, 0.58, 0.272), color: 0xffffff });
      add(c, hutAt, 0.25, 1, 0);
    }
    resort.patrolHut = hutAt;
    // lamps on posts: by the valley station, at the patrol hut and at each hut's door
    const lampAt = [[2.88, 8.4, 2.6], [0.72, -0.8, 1.5], [-0.75, 8.6, 1.6], [5.85, 8.75, 1.6], [0.35, 10.55, 1.5], [4.6, 10.85, 1.5], [1.9, 7.25, 1.5]];
    lampAt.forEach(([u, v], k) => add(lampParts(k === 1 ? 0.6 : 0.95), surf(u, v, V3()), k * 1.7, 1, 0));
    const huts = new THREE.Mesh(mergeSmooth(parts), lambert({ vertexColors: true }));
    huts.receiveShadow = true;
    huts.castShadow = true;
    scene.add(huts);
    scene.add(new THREE.Mesh(mergeSmooth(win), litMat));

    // the patroller, by her hut: a red jacket with a white cross, a pack, skis on
    {
      const mara = new THREE.Mesh(patrollerGeo(), lambert({ vertexColors: true }));
      mara.position.copy(surf(1.5, -0.88, V3()));
      mara.rotation.y = 1.0; // her skis along the crest, looking down into the Bowl
      mara.castShadow = true;
      scene.add(mara);
      resort.patroller = mara;
    }

    // the snowcat, parked by the valley station
    {
      const sc = snowcatParts();
      const cat = new THREE.Mesh(mergeSmooth(sc.parts), lambert({ vertexColors: true }));
      cat.castShadow = true;
      cat.scale.setScalar(0.82);
      const lights = new THREE.Mesh(mergeSmooth(sc.glow), new THREE.MeshBasicMaterial({ vertexColors: true }));
      cat.add(lights);
      scene.add(cat);
      // its headlights: a pool of light thrown ahead of it at night
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 3.2), new THREE.MeshBasicMaterial({ map: resort.glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      beam.renderOrder = 3;
      scene.add(beam);
      // At night it grooms: out from the valley station, up the Green run and back, then the
      // Blue, then the Black (the rules clear the pistes overnight). By day it is parked.
      const route = [[2.15, 7.75], [2.2, 8.75], [0.5, 8.7], [0.5, 5.3], [0.5, 8.7], [3.5, 8.85], [3.5, 5.3], [3.5, 8.85], [4.5, 8.9], [4.5, 5.3], [4.5, 8.9], [2.15, 7.75]];
      const lens = route.slice(1).map((q, k) => Math.hypot(q[0] - route[k][0], q[1] - route[k][1]));
      const total = lens.reduce((a, b) => a + b, 0);
      resort.cat = { mesh: cat, lights, beam, route, lens, total, s: 0, out: false };
    }
    // the light each lamp throws on the snow
    for (const [u, v, size] of lampAt) {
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
  const smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, lean() ? 0 : 2), new THREE.MeshLambertMaterial({ color: 0xe9edf5, transparent: true, opacity: 0.36, depthWrite: false }), SMOKE);
  smoke.frustumCulled = false;
  smoke.renderOrder = 7;
  scene.add(smoke);

  // ---- people ---------------------------------------------------------------------------------
  // a skier, crouched over the skis, poles trailing; the jacket takes the instance's colour
  const skiers = [];
  for (const key of RUN_KEYS) for (let k = 0; k < SKIERS_PER_RUN; k++) skiers.push({ key, k, on: false, v: 0, phase: random() * 6.28, speed: 0.85 + random() * 0.35, wait: 0, colour: JACKETS[Math.floor(random() * JACKETS.length)], off: (random() - 0.5) * 0.16 });
  const skierMesh = new THREE.InstancedMesh(skierGeo(), lambert({ vertexColors: true }, 'figure'), skiers.length);
  skierMesh.castShadow = true;
  skierMesh.frustumCulled = false;
  skiers.forEach((s, k) => { skierMesh.setMatrixAt(k, HIDDEN); skierMesh.setColorAt(k, _c.set(s.colour)); });
  scene.add(skierMesh);

  // two riders on each chair, sitting, their skis hanging
  const riders = world.lift.chairs.map((chair) => ({ chair, on: false, wasUp: chair.up }));
  const riderMesh = new THREE.InstancedMesh(ridersGeo(world.lift.seat), lambert({ vertexColors: true }, 'figure'), riders.length);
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
      gates.push(...gateParts(at.x - 0.15, at.y, at.z, k % 2 ? 0x2a6be0 : 0xe02a1c));
    }
    const gateMesh = new THREE.Mesh(mergeSmooth(gates), lambert({ vertexColors: true, emissive: 0x2a1410, emissiveIntensity: 0.6 }));
    gateMesh.castShadow = true;
    gateMesh.visible = false;
    scene.add(gateMesh);
    // the finish: an inflated arch across the foot of the run, a chequered banner hung in it
    const chk = document.createElement('canvas');
    chk.width = 96; chk.height = 16;
    const g = chk.getContext('2d');
    for (let x = 0; x < 12; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#14161c' : '#ffffff'; g.fillRect(x * 8, y * 8, 8, 8); }
    const chkTex = new THREE.CanvasTexture(chk);
    chkTex.colorSpace = THREE.SRGBColorSpace;
    chkTex.magFilter = THREE.NearestFilter;
    const HALF = 0.82;
    const arch = new THREE.Group();
    const foot = surf(c + 0.5, v0 + 2.05, V3());
    arch.position.copy(foot);
    arch.add(new THREE.Mesh(mergeSmooth(archParts(HALF)), lambert({ vertexColors: true, emissive: 0x2a1410, emissiveIntensity: 0.5 })));
    const banner = new THREE.Mesh(box(1.2, 0.2, 0.03), lambert({ map: chkTex, emissive: 0x222222 }));
    banner.position.set(0, 0.62 + HALF - 0.32, 0);
    arch.add(banner);
    arch.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    arch.visible = false;
    scene.add(arch);
    // bunting from the finish to the lodge side and out to the edge of the woods
    const flags = [];
    const line = (fromU, fromV, toU, toV, n) => {
      const A = surf(fromU, fromV, V3()); A.y += 0.62 + HALF * 0.75;
      const B = surf(toU, toV, V3()); B.y += 1.0;
      flags.push({ geo: new THREE.CylinderGeometry(0.022, 0.03, 1.1, 5), color: 0xe9edf5, matrix: place(B.x, B.y - 0.5, B.z) });
      for (let k = 1; k < n; k++) {
        const f = k / n;
        const pt = V3().lerpVectors(A, B, f);
        pt.y -= Math.sin(f * Math.PI) * 0.3;
        const tri = new THREE.ConeGeometry(0.085, 0.17, 3, 1);
        flags.push({ geo: tri, color: [0xe02a1c, 0xf5c518, 0x2a6be0, 0xf2f2f2][k % 4], matrix: place(pt.x, pt.y - 0.09, pt.z, Math.PI, 0, 0, 1, 1, 0.25), flat: true });
      }
    };
    line(c + 0.5 - HALF / 2, v0 + 2.05, c - 0.9, v0 + 2.55, 10);
    line(c + 0.5 + HALF / 2, v0 + 2.05, c + 1.75, v0 + 2.45, 9);
    const bunting = new THREE.Mesh(mergeSmooth(flags), lambert({ vertexColors: true, emissive: 0x221a10, emissiveIntensity: 0.5 }));
    bunting.visible = false;
    scene.add(bunting);
    // the crowd below the finish, standing clear of the run: most on the open side, a row in
    // the gap between this run and the next
    const cr = rng(31);
    const crowdSpots = [];
    for (let tries = 0; tries < 400 && crowdSpots.length < 18; tries++) {
      const left = crowdSpots.length % 3 === 0;
      const u = left ? c + 0.01 - cr() * 0.09 : c + 1.02 + cr() * 0.62;
      const v = v0 + 2.1 + cr() * (left ? 1.0 : 0.75);
      const pos = surf(u, v, V3());
      if (crowdSpots.some((s) => s.pos.distanceTo(pos) < 0.34)) continue;
      crowdSpots.push({ pos, turn: (left ? 0.9 : -0.9) + (cr() - 0.5) * 0.5 + Math.PI, hop: cr() * 6.28, colour: JACKETS[Math.floor(cr() * JACKETS.length)], size: 0.92 + cr() * 0.16 });
    }
    const crowds = [0, 1].map((kind) => {
      const spots = crowdSpots.filter((_, k) => k % 2 === kind);
      const mesh = new THREE.InstancedMesh(crowdGeo(kind), lambert({ vertexColors: true }, 'figure'), spots.length);
      spots.forEach((s, k) => mesh.setColorAt(k, _c.set(s.colour)));
      mesh.castShadow = true;
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return { mesh, spots };
    });
    race.crowds = crowds;
    race.show = () => { gateMesh.visible = race.stage > 0; arch.visible = race.stage > 1; bunting.visible = race.stage > 1; for (const cw of crowds) cw.mesh.visible = race.stage > 1; };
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

  // the Blue run comes down past the lodge and the valley station: its skiers keep to the far
  // side of the piste there, in shorter turns
  const aside = (key, v) => (key === 'b' ? 0.2 * clamp01((v - 5.5) / 0.9) : 0);
  const keep = (key, v) => (key === 'b' ? 1 - 0.45 * clamp01((v - 5.5) / 0.9) : 1);
  const e = new THREE.Euler();
  const smokeT = Array.from({ length: SMOKE }, (_, k) => k / SMOKE);
  resort.update = (t, dt) => {
    const lodge = resort.lodge;
    lodge.update(dt);
    // the windows glow at first light and at night and pale by noon; a wrecked lodge is dark
    const tod = world.tod;
    const day = tod <= 1 ? tod : 1 - Math.min(1, (tod - 1) * 2);
    const lit = lerp(2.3, 0.6, clamp01(Math.max(0, day) * 1.25));
    lodge.windows.material.color.copy(glowOf(lit * (1 - lodge.wreck)));
    const dim = clamp01(1 - Math.max(0, day) * 1.6); // how much the lamps count against the daylight
    lodge.pool.material.opacity = (0.2 + 0.62 * world.dark) * dim * (1 - lodge.wreck);
    litMat.color.copy(glowOf(lit));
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
      cat.lights.material.color.setScalar(0.45 + 2.0 * world.dark * (cat.out && cat.s < cat.total ? 1 : 0.25));
      if (cat.beam.material.opacity > 0) {
        cat.beam.position.copy(_a).addScaledVector(_f, 2.1).addScaledVector(_n, 0.08);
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
          if (s.wait <= 0) {
            // (and nobody sets off on the heels of the one before)
            const v0 = world.runs[s.key].v0;
            if (skiers.some((o) => o.on && o.key === s.key && o.v < v0 + 0.62)) s.wait = 0.05;
            else { s.on = true; s.v = v0 + 0.08; }
          }
        }
        if (!s.on) return;
      }
      any = true;
      const run = world.runs[s.key];
      const racing = s.key === 'k' && race.stage === 2;
      const st = STYLE[s.key];
      // nobody skis through the one in front: closing on somebody, ease off and follow
      let ease = 1;
      for (const o of skiers) {
        if (o === s || !o.on || o.key !== s.key) continue;
        const gap = o.v - s.v;
        if (gap > 0 && gap < 0.62) ease = Math.min(ease, clamp01((gap - 0.4) / 0.22));
      }
      s.v += dt * st.speed * s.speed * (racing ? 1.35 : 1) * ease;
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
        : run.c + 0.5 + keep(s.key, v) * (s.off + st.wide * Math.sin(v * st.turns + s.phase)) + aside(s.key, v));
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
      const grow = Math.min(1, (s.v - run.v0) / 0.25, (end - s.v) / 0.3) * 1.1;
      _m.compose(_a, _q, _s.setScalar(Math.max(0.01, grow)));
      skierMesh.setMatrixAt(k, _m);
    });
    if (any || resort.skiersDirty) { skierMesh.instanceMatrix.needsUpdate = true; resort.skiersDirty = any; }
    skierMesh.visible = any; // (nobody out: nothing to draw, and nothing to throw a shadow)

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
    riderMesh.visible = riders.some((r) => r.on);

    // the crowd at the finish jumps about
    if (race.stage > 1) {
      for (const cw of race.crowds) {
        cw.spots.forEach((s, k) => {
          _p.copy(s.pos);
          _p.y += Math.max(0, Math.sin(t * 6 + s.hop)) * 0.09;
          e.set(0, s.turn, 0);
          _m.compose(_p, _q.setFromEuler(e), _s.setScalar(s.size));
          cw.mesh.setMatrixAt(k, _m);
        });
        cw.mesh.instanceMatrix.needsUpdate = true;
      }
    }
  };

  // a close look at the skiers on a run that is open (for the stills)
  resort.skierView = () => {
    // the stretch of a run with the most skiers on it (the Green run for choice: nothing
    // stands between it and the camera), and its middle
    let best = null;
    for (const s of skiers) {
      if (!s.on) continue;
      const run = world.runs[s.key];
      const near = skiers.filter((o) => o.on && o.key === s.key && Math.abs(o.v - s.v) < 0.95);
      const v = near.reduce((sum, o) => sum + o.v, 0) / near.length;
      const score = near.length - Math.abs(v - (run.v0 + 1.4)) * 0.6 + (s.key === 'g' ? 1.6 : s.key === 'k' ? 0.6 : 0);
      if (!best || score > best.score) best = { run, v, score };
    }
    const run = best ? best.run : world.runs.g;
    const v = Math.max(run.v0 + 0.9, Math.min(run.v0 + 2.1, best ? best.v + 0.2 : run.v0 + 1.4));
    const target = surf(run.c + 0.5, v, V3()).add(V3(0, 0.35, 0));
    return { eye: target.clone().add(V3(-2.6, 1.6, 4.1)), target, fov: 31 };
  };

  return resort;
}
