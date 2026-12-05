// The weather: tonight's forecast marked on the cells it will hit, and the
// storm itself, snow falling on those cells in the night.

import * as THREE from 'three';
import { COLS, STEEP } from '../../src/rules.js';
import { surf, surfLift } from './terrain.js';
import { SNOW_LOOK } from './world.js';

const FLAKES = 520;
const MARKS = STEEP * COLS * 2;

function flakeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.translate(32, 32);
  g.lineCap = 'round';
  const arms = (width, colour) => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    for (let k = 0; k < 6; k++) {
      g.rotate(Math.PI / 3);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -24); g.stroke();
      g.beginPath(); g.moveTo(-8, -20); g.lineTo(0, -13); g.lineTo(8, -20); g.stroke();
    }
  };
  arms(11, 'rgba(18,34,84,0.9)'); // a dark edge, so it reads on white snow
  arms(5.5, '#ffffff');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.5, 'rgba(255,255,255,0.7)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export function createStorm(scene, rand) {
  const storm = {};

  // ---- the forecast: a snowflake on every cell tonight's storm will hit (two where it hits twice)
  const markTex = flakeTexture();
  const marks = Array.from({ length: MARKS }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: markTex, depthTest: false, depthWrite: false, transparent: true }));
    s.renderOrder = 19;
    s.visible = false;
    scene.add(s);
    return s;
  });
  let marked = 0;
  let strong = false;
  // `steps[i]` is how many steps the storm lifts cell i; `snow` the board they sit on
  storm.showForecast = (steps, snow, emphasis = false) => {
    let n = 0;
    strong = emphasis;
    for (let i = 0; i < STEEP * COLS; i++) {
      for (let k = 0; k < (steps ? steps[i] : 0); k++) {
        const s = marks[n++];
        surfLift((i % COLS) + 0.2 + 0.24 * k, Math.floor(i / COLS) + 0.2, SNOW_LOOK[snow[i]].thick + 0.3, s.position);
        s.visible = true;
      }
    }
    marked = n;
    for (let k = n; k < MARKS; k++) marks[k].visible = false;
  };

  // ---- the storm: flakes falling on the cells it loads -----------------------------------
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(FLAKES * 3), 3);
  pos.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pos);
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ map: dotTexture(), color: 0xffffff, size: 0.2, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = 9;
  scene.add(points);
  const flakes = Array.from({ length: FLAKES }, () => ({ x: 0, y: 0, z: 0, h: 0, fall: 1, sway: 0 }));
  const _p = new THREE.Vector3();
  let cells = [];
  let wind = 0;
  let level = 0; // how hard it snows, 0..1
  let goal = 0;
  let heavy = 0.6; // how thick the snowfall is: 1 for the dump
  const place = (f, fresh) => {
    const cell = cells[Math.floor(rand() * cells.length)];
    surf((cell % COLS) + rand(), Math.floor(cell / COLS) + rand(), _p);
    f.x = _p.x; f.y = _p.y; f.z = _p.z;
    f.h = fresh ? rand() * 9 : 7 + rand() * 3;
    f.fall = 2.6 + rand() * 2.2;
    f.sway = rand() * 6.28;
  };
  // start snowing on these cells; `drift` slants the fall (positive: blown towards the east)
  storm.begin = (list, drift = 0, strength = 0.6) => {
    heavy = strength;
    cells = list.length ? list : Array.from({ length: STEEP * COLS }, (_, i) => i);
    wind = drift;
    for (const f of flakes) place(f, true);
    goal = 1;
    points.visible = true;
  };
  storm.end = () => { goal = 0; };
  storm.stop = () => { goal = 0; level = 0; points.visible = false; points.material.opacity = 0; nearPoints.visible = false; };
  storm.level = () => level;
  // a machine that is struggling draws a share of the flakes (the first of each set: they are all alike)
  storm.setDetail = (share) => {
    geo.setDrawRange(0, Math.max(40, Math.round(FLAKES * share)));
    nearGeo.setDrawRange(0, Math.max(20, Math.round(NEAR * share)));
  };

  // near the camera: big soft flakes across the whole picture, so the night's weather is felt
  const NEAR = 150;
  const nearGeo = new THREE.BufferGeometry();
  const nearPos = new THREE.BufferAttribute(new Float32Array(NEAR * 3), 3);
  nearPos.setUsage(THREE.DynamicDrawUsage);
  nearGeo.setAttribute('position', nearPos);
  const nearPoints = new THREE.Points(nearGeo, new THREE.PointsMaterial({ map: points.material.map, color: 0xffffff, size: 0.075, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false }));
  nearPoints.frustumCulled = false;
  nearPoints.visible = false;
  nearPoints.renderOrder = 10;
  scene.add(nearPoints);
  // each flake in the camera's own space: across, up, and how far in front
  const nearFlakes = Array.from({ length: NEAR }, () => ({ x: rand() * 2 - 1, y: rand() * 2 - 1, d: 2.5 + rand() * 6, fall: 0.25 + rand() * 0.3, sway: rand() * 6.28 }));
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _fwd = new THREE.Vector3();

  storm.update = (t, dt, dark = 0, camera = null) => {
    const beat = 0.5 + 0.5 * Math.sin(t * 3.4);
    for (let k = 0; k < marked; k++) {
      marks[k].scale.setScalar(strong ? 0.62 + 0.1 * beat : 0.5);
      marks[k].material.opacity = strong ? 1 : 0.92;
    }
    if (!points.visible) return;
    level += (goal - level) * Math.min(1, dt * 2.2);
    if (goal === 0 && level < 0.02) { storm.stop(); return; }
    const arr = pos.array;
    for (let k = 0; k < FLAKES; k++) {
      const f = flakes[k];
      f.h -= f.fall * dt;
      if (f.h < 0) place(f, false);
      const sway = Math.sin(t * 2.1 + f.sway) * 0.18;
      arr[k * 3] = f.x - wind * f.h * 0.55 + sway;
      arr[k * 3 + 1] = f.y + f.h;
      arr[k * 3 + 2] = f.z + sway * 0.5;
    }
    pos.needsUpdate = true;
    points.material.opacity = level * (0.55 + 0.4 * dark);
    nearPoints.visible = Boolean(camera) && level > 0.02;
    if (nearPoints.visible) {
      camera.matrixWorld.extractBasis(_right, _up, _fwd);
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      const arr2 = nearPos.array;
      for (let k = 0; k < NEAR; k++) {
        const f = nearFlakes[k];
        f.y -= f.fall * dt * (0.8 + heavy);
        f.x += wind * 0.35 * dt + Math.sin(t * 1.3 + f.sway) * 0.02 * dt;
        if (f.y < -1.1) { f.y = 1.1; f.x = rand() * 2 - 1; }
        if (f.x > 1.1) f.x -= 2.2; else if (f.x < -1.1) f.x += 2.2;
        const h = f.d * tan;
        _p.copy(camera.position).addScaledVector(_fwd, -f.d).addScaledVector(_right, f.x * h * camera.aspect).addScaledVector(_up, f.y * h);
        arr2[k * 3] = _p.x; arr2[k * 3 + 1] = _p.y; arr2[k * 3 + 2] = _p.z;
      }
      nearPos.needsUpdate = true;
      nearPoints.material.opacity = level * (0.3 + 0.5 * heavy);
    }
  };

  return storm;
}
