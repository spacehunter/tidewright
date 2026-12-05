// The preview of a slide before it is fired: a pale fan down the fall line,
// the slide's size in every cell, a bar where it stops and a warning ring on
// whatever it would break. Drawn straight from the rules' log for that slide.

import * as THREE from 'three';
import { COLS, ROWS, STEEP, N, MOUNTAIN } from '../../src/rules.js';
import { surfLift, surf, surfNormal } from './terrain.js';
import { SNOW_LOOK } from './world.js';

const SAFE = 0xdff3ff;
const WARN = 0xffa434;
const DANGER = 0xff3a2a;
const lerp = (a, b, t) => a + (b - a) * t;
const halfWidth = (m) => Math.min(0.46, 0.15 + 0.08 * m);

function chevronTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.42)';
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(255,255,255,1)';
  g.lineWidth = 9;
  g.lineJoin = 'miter';
  for (const y of [-32, 0, 32, 64]) {
    g.beginPath(); g.moveTo(-4, y); g.lineTo(32, y + 22); g.lineTo(68, y); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function badgeTexture(text, fill) {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  g.beginPath(); g.arc(48, 48, 40, 0, Math.PI * 2);
  g.fillStyle = fill; g.fill();
  g.lineWidth = 6; g.strokeStyle = '#ffffff'; g.stroke();
  g.fillStyle = '#ffffff';
  g.font = '800 62px "PK Sign", "Arial Narrow", system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 48, 53);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function ringTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2);
  g.lineWidth = 12; g.strokeStyle = '#ffffff'; g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// four corner brackets: the frame of the keyboard's cursor and of the coach's mark
function bracketTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const corners = (width, colour) => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const [x, y, dx, dy] of [[12, 12, 1, 1], [116, 12, -1, 1], [12, 116, 1, -1], [116, 116, -1, -1]]) {
      g.beginPath(); g.moveTo(x + dx * 30, y); g.lineTo(x, y); g.lineTo(x, y + dy * 30); g.stroke();
    }
  };
  corners(16, 'rgba(14,22,60,0.85)');
  corners(9, '#ffffff');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function arrowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.beginPath(); g.moveTo(8, 10); g.lineTo(56, 10); g.lineTo(32, 56); g.closePath();
  g.fillStyle = '#ffe36b'; g.fill();
  g.lineWidth = 6; g.lineJoin = 'round'; g.strokeStyle = '#1a2250'; g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPreview(scene, world) {
  const preview = { shown: false };
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const chevrons = chevronTexture();
  const fanMat = new THREE.MeshBasicMaterial({ map: chevrons, color: SAFE, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  const fan = new THREE.Mesh(new THREE.BufferGeometry(), fanMat);
  fan.renderOrder = 20;
  fan.frustumCulled = false;
  group.add(fan);

  let digitTex = {};
  const digit = (n, fill) => (digitTex[n + fill] ||= badgeTexture(String(n), fill));
  // draw the numbers again (the page's lettering has loaded)
  preview.relabel = () => { for (const t of Object.values(digitTex)) t.dispose(); digitTex = {}; };
  const badges = Array.from({ length: 14 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, depthWrite: false, transparent: true }));
    s.renderOrder = 22;
    s.scale.setScalar(0.74);
    group.add(s);
    return s;
  });

  const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true });
  const bars = Array.from({ length: 3 }, () => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 0.14), barMat);
    m.renderOrder = 21;
    group.add(m);
    return m;
  });

  const ringTex = ringTexture();
  const rings = Array.from({ length: 2 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, color: DANGER, depthTest: false, depthWrite: false, transparent: true }));
    s.renderOrder = 23;
    group.add(s);
    return s;
  });

  // the charge itself, on the cell that would be fired
  const charge = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 8), new THREE.MeshBasicMaterial({ color: 0xc7261a, depthTest: false }));
  stick.position.y = 0.25;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 8), new THREE.MeshBasicMaterial({ color: 0x2a2a2a, depthTest: false }));
  cap.position.y = 0.53;
  const chargeRing = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, color: 0xffffff, depthTest: false, depthWrite: false, transparent: true }));
  charge.add(stick, cap, chargeRing);
  charge.traverse((o) => { o.renderOrder = 24; });
  group.add(charge);

  // `log` is the rules' preview of the slide; `cell` the cell under the finger (or -1 for a noon view)
  preview.show = (log, cell, before) => {
    const { fall, feat } = MOUNTAIN;
    const danger = log.tower || log.lodge;
    const warn = !danger && log.buried.length > 0;
    const colour = danger ? DANGER : warn ? WARN : SAFE;
    fanMat.color.set(colour);
    const pos = [];
    const uv = [];
    const centre = (i) => ({ u: (i % COLS) + 0.5, v: Math.floor(i / COLS) + 0.5 });
    const liftOf = (i) => (i < STEEP * COLS ? SNOW_LOOK[before.snow[i]].thick + 0.12 : 0.12);
    const strip = (a, b, wa, wb, la, lb, d0) => {
      const n = 5;
      const len = Math.hypot((b.u - a.u) * 0.9, b.v - a.v);
      for (let k = 0; k < n; k++) {
        const t0 = k / n; const t1 = (k + 1) / n;
        const pts = [];
        for (const [t, sgn] of [[t0, -1], [t0, 1], [t1, -1], [t1, 1]]) {
          const w = lerp(wa, wb, t);
          pts.push(surfLift(lerp(a.u, b.u, t) + sgn * w, lerp(a.v, b.v, t), lerp(la, lb, t), new THREE.Vector3()));
        }
        for (const q of [0, 2, 1, 1, 2, 3]) pos.push(pts[q].x, pts[q].y, pts[q].z);
        const y0 = (d0 + len * t0) * 1.1; const y1 = (d0 + len * t1) * 1.1;
        uv.push(0, -y0, 0, -y1, 1, -y0, 1, -y0, 0, -y1, 1, -y1);
      }
      return len;
    };
    // distance down the slide, so the chevrons run on unbroken from cell to cell
    const dist = new Array(N).fill(0);
    let nb = 0;
    let nbar = 0;
    for (let i = 0; i < N; i++) {
      const m = log.flow[i];
      if (m <= 0) continue;
      const a = centre(i);
      const stops = log.stops.includes(i);
      const j = fall[i];
      if (!stops && j >= 0 && log.flow[j] > 0) {
        const b = centre(j);
        const len = strip(a, b, halfWidth(m), halfWidth(log.flow[j]), liftOf(i), liftOf(j), dist[i]);
        dist[j] = Math.max(dist[j], dist[i] + len);
      } else if (!stops && j < 0) {
        strip(a, { u: a.u, v: ROWS + 0.9 }, halfWidth(m), halfWidth(m) * 0.6, 0.12, 0.12, dist[i]);
      }
      if (nb < badges.length) {
        const s = badges[nb++];
        s.material.map = digit(m, danger ? '#c8281c' : warn ? '#c96a00' : '#1d2b45');
        s.material.needsUpdate = true;
        surfLift(a.u, a.v, liftOf(i) + 0.5, s.position);
        s.visible = true;
      }
      if (stops && nbar < bars.length && feat[i] !== 'L') {
        const bar = bars[nbar++];
        surfLift(a.u, a.v + 0.32, 0.2, bar.position);
        bar.visible = true;
      }
    }
    for (let k = nb; k < badges.length; k++) badges[k].visible = false;
    for (let k = nbar; k < bars.length; k++) bars[k].visible = false;
    fan.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    fan.geometry = geo;

    let nr = 0;
    if (log.tower) { const r = rings[nr++]; r.position.copy(world.lift.towerBase); r.position.y += 1.3; r.userData.size = 3.1; r.visible = true; }
    if (log.lodge) { const r = rings[nr++]; r.position.copy(world.lodge.pos); r.position.y += 0.6; r.userData.size = 2.6; r.visible = true; }
    for (let k = nr; k < rings.length; k++) rings[k].visible = false;

    charge.visible = cell >= 0;
    if (cell >= 0) {
      const c = centre(cell);
      surf(c.u, c.v, charge.position);
      charge.position.y += SNOW_LOOK[before.snow[cell]].thick * 0.8;
    }
    world.highlight(new Set(log.released));
    group.visible = true;
    preview.shown = true;
  };

  preview.clear = () => {
    if (!preview.shown) return;
    group.visible = false;
    preview.shown = false;
    world.highlight(null);
  };

  // a frame lying on a start cell
  const _n = new THREE.Vector3();
  const _a = new THREE.Vector3();
  const brackets = bracketTexture();
  const frame = (colour, order) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.1), new THREE.MeshBasicMaterial({ map: brackets, color: colour, transparent: true, depthTest: false, depthWrite: false }));
    m.renderOrder = order;
    m.visible = false;
    scene.add(m);
    return m;
  };
  const lay = (m, cell, state) => {
    m.visible = cell >= 0;
    if (cell < 0) return;
    const u = (cell % COLS) + 0.5;
    const v = Math.floor(cell / COLS) + 0.5;
    const lift = (cell < STEEP * COLS ? SNOW_LOOK[state.snow[cell]].thick : 0) + 0.1;
    surfLift(u, v, lift, m.position);
    surfNormal(u, v, _n);
    m.up.copy(surf(u, v - 0.5, _a).sub(surf(u, v + 0.5, new THREE.Vector3())).normalize()); // its top edge is uphill
    m.lookAt(_a.copy(m.position).add(_n));
  };
  // the keyboard's cursor
  const cursor = frame(0xffffff, 25);
  preview.setCursor = (cell, state) => lay(cursor, cell, state);
  // the coach's mark: a yellow frame and an arrow bobbing over the cell
  const mark = frame(0xffe36b, 24);
  const arrow = new THREE.Sprite(new THREE.SpriteMaterial({ map: arrowTexture(), depthTest: false, depthWrite: false, transparent: true }));
  arrow.renderOrder = 26;
  arrow.visible = false;
  arrow.scale.setScalar(0.8);
  scene.add(arrow);
  const arrowBase = new THREE.Vector3();
  preview.marked = -1;
  preview.setMark = (cell, state) => {
    preview.marked = cell;
    lay(mark, cell, state);
    arrow.visible = cell >= 0;
    if (cell >= 0) surfLift((cell % COLS) + 0.5, Math.floor(cell / COLS) + 0.5, SNOW_LOOK[state.snow[cell]].thick + 1.25, arrowBase);
  };

  preview.update = (t) => {
    if (mark.visible) {
      const bob = 0.5 + 0.5 * Math.sin(t * 5);
      arrow.position.copy(arrowBase);
      arrow.position.y += 0.22 * bob;
      mark.material.opacity = 0.65 + 0.35 * bob;
    }
    if (!preview.shown) return;
    chevrons.offset.y = (t * 0.9) % 1;
    const beat = 0.5 + 0.5 * Math.sin(t * 6);
    for (const r of rings) if (r.visible) { r.scale.setScalar(r.userData.size * (0.9 + 0.12 * beat)); r.material.opacity = 0.65 + 0.35 * beat; }
    chargeRing.scale.setScalar(0.9 + 0.5 * beat);
    chargeRing.material.opacity = 1 - 0.6 * beat;
    chargeRing.position.y = 0.3;
    fanMat.opacity = 0.72 + 0.12 * beat;
  };

  return preview;
}
