// Side-on diorama for one level: sky, moon track, storm front, sea, seabed,
// arches, harbour and boats. All layers are flat shapes drawn back to front
// (painter's order via renderOrder) under an orthographic camera, so each
// layer can later be swapped for painted art without touching the rules.
import * as THREE from 'three';

export const CELL = 1.5; // world units per channel cell
export const LEVEL_H = 0.5; // world units per tide level

const PAL = {
  skyTop: new THREE.Color('#070b24'),
  skyMid: new THREE.Color('#1d1f4a'),
  skyLow: new THREE.Color('#5d3f66'),
  moon: new THREE.Color('#f4ecd0'),
  hillFar: new THREE.Color('#2a2648'),
  hillNear: new THREE.Color('#1a1a34'),
  bed: new THREE.Color('#2a2232'),
  bedTop: new THREE.Color('#a88a6a'),
  rock: new THREE.Color('#26243a'),
  rockEdge: new THREE.Color('#4a4565'),
  waterDeep: new THREE.Color('#0b2240'),
  waterTop: new THREE.Color('#2f6f8f'),
  foam: new THREE.Color('#bfe3ef'),
  hull: new THREE.Color('#8c5a3a'),
  sail: new THREE.Color('#e9dcc0'),
  lamp: new THREE.Color('#ffc768'),
  quay: new THREE.Color('#3f3a52'),
  wood: new THREE.Color('#5c4234'),
};

function mat(params) {
  return new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, ...params });
}
function shaderMat(params) {
  return new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, ...params });
}
function add(group, obj, order) {
  obj.renderOrder = order;
  obj.frustumCulled = false;
  group.add(obj);
  return obj;
}
function rect(x0, y0, x1, y1) {
  const s = new THREE.Shape();
  s.moveTo(x0, y0); s.lineTo(x1, y0); s.lineTo(x1, y1); s.lineTo(x0, y1); s.closePath();
  return s;
}
// Small deterministic noise so levels look the same every visit.
function rand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function labelTexture(text, color = '#d8e6f0') {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.font = 'bold 40px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 32, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const WATER_WAVE = `
  float wave(float x, float t) {
    return 0.045 * sin(x * 2.1 + t * 1.3) + 0.022 * sin(x * 4.9 - t * 2.3) + 0.012 * sin(x * 9.7 + t * 3.1);
  }
`;

export class Diorama {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
    this.group = null;
    this.time = 0;
    this.view = { x0: 0, x1: 1, y0: 0, y1: 1 };
  }

  // Build every layer for a level. Call again to switch levels.
  build(level) {
    if (this.group) {
      this.scene.remove(this.group);
      this.group.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
      });
    }
    const g = (this.group = new THREE.Group());
    this.scene.add(g);
    this.level = level;
    const H = LEVEL_H, C = CELL;
    const top = level.maxTide * H;
    const cells = level.harbour + 1;
    const archTop = Math.max(0, ...Object.values(level.arches || {})) * H + 1.0;

    // World box the camera must always show.
    const box = (this.box = {
      x0: -2.2 * C,
      x1: (cells + 2.2) * C,
      y0: -1.4,
      y1: 0,
    });
    this.track = {
      x0: box.x0 + 2.4,
      x1: box.x1 - 2.4,
      y0: Math.max(top, archTop) + 1.2,
    };
    this.track.y1 = this.track.y0 + 2.0;
    box.y1 = this.track.y1 + 1.2;
    this.top = top;

    // Sky: a gradient that brightens toward the horizon and glows near the moon.
    this.skyUniforms = {
      uTop: { value: PAL.skyTop }, uMid: { value: PAL.skyMid }, uLow: { value: PAL.skyLow },
      uHorizon: { value: top + 0.6 }, uSkyTop: { value: box.y1 + 4 },
      uMoon: { value: new THREE.Vector2() },
    };
    const sky = add(g, new THREE.Mesh(new THREE.PlaneGeometry(400, 400), shaderMat({
      uniforms: this.skyUniforms,
      vertexShader: `varying vec2 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform vec3 uTop, uMid, uLow; uniform float uHorizon, uSkyTop; uniform vec2 uMoon; varying vec2 vW;
        void main(){
          float h = clamp((vW.y - uHorizon) / (uSkyTop - uHorizon), 0.0, 1.0);
          vec3 c = mix(uLow, uMid, smoothstep(0.0, 0.35, h));
          c = mix(c, uTop, smoothstep(0.35, 1.0, h));
          float d = distance(vW, uMoon);
          c += vec3(0.55, 0.55, 0.62) * 0.22 * exp(-d * 0.55);
          gl_FragColor = vec4(c, 1.0);
        }`,
    })), 0);
    sky.position.set((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, 0);

    // Stars that twinkle.
    const r = rand(7 + level.harbour * 31);
    const starPos = [], starSeed = [];
    for (let i = 0; i < 220; i++) {
      starPos.push(box.x0 - 30 + r() * (box.x1 - box.x0 + 60), top + 1.2 + r() * 30, 0);
      starSeed.push(r());
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    sg.setAttribute('seed', new THREE.Float32BufferAttribute(starSeed, 1));
    this.starUniforms = { uTime: { value: 0 }, uPx: { value: 1 } };
    add(g, new THREE.Points(sg, shaderMat({
      uniforms: this.starUniforms,
      vertexShader: `attribute float seed; uniform float uTime, uPx; varying float vA;
        void main(){ vA = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (0.6 + seed * 2.0) + seed * 40.0));
          gl_PointSize = uPx * (1.0 + seed * 1.8); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.9,0.92,1.0), vA * smoothstep(0.5, 0.1, d)); }`,
    })), 1);

    // Moon track: a faint arc with one notch per tide level.
    const pts = [];
    for (let i = 0; i <= 64; i++) pts.push(this.trackPoint((i / 64) * level.maxTide));
    const trackLine = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p.x, p.y, 0)));
    add(g, new THREE.Line(trackLine, new THREE.LineDashedMaterial({
      color: '#a9b4d8', transparent: true, opacity: 0.35, dashSize: 0.18, gapSize: 0.14, depthTest: false, depthWrite: false,
    })), 2).computeLineDistances();
    this.notches = [];
    for (let k = 0; k <= level.maxTide; k++) {
      const p = this.trackPoint(k);
      const n = add(g, new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), mat({ color: '#c8d0f0', opacity: 0.5 })), 2);
      n.position.set(p.x, p.y, 0);
      this.notches.push(n);
    }

    // Moon with halo.
    this.moon = new THREE.Group();
    const halo = add(this.moon, new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), shaderMat({
      blending: THREE.AdditiveBlending,
      uniforms: { uGlow: { value: 1 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uGlow; varying vec2 vUv; void main(){ float d = length(vUv - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.2) * 0.55 * uGlow; gl_FragColor = vec4(vec3(0.85,0.88,1.0) * a, a); }`,
    })), 3);
    this.haloMat = halo.material;
    add(this.moon, new THREE.Mesh(new THREE.CircleGeometry(0.46, 48), shaderMat({
      uniforms: { uColor: { value: PAL.moon } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy / 0.46; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uColor; varying vec2 vP;
        float blob(vec2 p, vec2 c, float r){ return smoothstep(r, r * 0.4, distance(p, c)); }
        void main(){
          float m = blob(vP, vec2(-0.3, 0.25), 0.32) * 0.5 + blob(vP, vec2(0.28, -0.2), 0.24) * 0.6 + blob(vP, vec2(0.1, 0.45), 0.15) * 0.5;
          vec3 c = uColor * (1.0 - 0.14 * m) * (0.92 + 0.08 * vP.y);
          float edge = smoothstep(1.0, 0.94, length(vP));
          gl_FragColor = vec4(c, edge);
        }`,
    })), 4);
    g.add(this.moon);

    // Distant hills behind the water.
    const hill = (seed, base, amp, color, order) => {
      const rr = rand(seed);
      const s = new THREE.Shape();
      s.moveTo(box.x0 - 40, -2);
      const ph = rr() * 10;
      for (let x = box.x0 - 40; x <= box.x1 + 40; x += 0.5) {
        const y = base + amp * (0.5 + 0.5 * Math.sin(x * 0.23 + ph)) * (0.6 + 0.4 * Math.sin(x * 0.71 + ph * 2)) + 0.12 * Math.sin(x * 2.3 + ph);
        s.lineTo(x, y);
      }
      s.lineTo(box.x1 + 40, -2);
      add(g, new THREE.Mesh(new THREE.ShapeGeometry(s), mat({ color })), order);
    };
    hill(3, top + 0.2, 1.6, PAL.hillFar, 5);
    hill(9, top - 0.1, 0.9, PAL.hillNear, 6);

    // Seabed profile, cell by cell, with sloped edges between heights.
    const bedAt = (x) => level.bed[Math.max(0, Math.min(level.bed.length - 1, x))];
    const bedShape = new THREE.Shape();
    bedShape.moveTo(box.x0 - 40, box.y0 - 30);
    bedShape.lineTo(box.x0 - 40, -0.9);
    bedShape.lineTo(-1.2 * C, -0.9);
    const slope = 0.22 * C;
    for (let x = 0; x <= cells + 1; x++) {
      const y = bedAt(x) * H;
      const prev = x === 0 ? -0.9 : bedAt(x - 1) * H;
      const xl = x * C;
      bedShape.lineTo(xl - slope, prev);
      bedShape.lineTo(xl + slope, y);
    }
    bedShape.lineTo(box.x1 + 40, bedAt(cells) * H);
    bedShape.lineTo(box.x1 + 40, box.y0 - 30);
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(bedShape), mat({ color: '#c9a77c' })), 8);
    const bedBody = add(g, new THREE.Mesh(new THREE.ShapeGeometry(bedShape), shaderMat({
      uniforms: { uA: { value: PAL.bed }, uB: { value: PAL.bedTop } },
      vertexShader: `varying vec2 vW; void main(){ vW = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uA, uB; varying vec2 vW; void main(){ float t = smoothstep(-1.2, 2.2, vW.y); gl_FragColor = vec4(mix(uA, uB, t) * (0.9 + 0.1 * sin(vW.x * 7.0 + vW.y * 3.0)), 1.0); }`,
    })), 8);
    bedBody.position.y = -0.1;

    // Rock arches: a slab whose underside is exactly the clearance height,
    // with darker legs behind the channel to suggest depth.
    const runs = [];
    Object.keys(level.arches || {}).map(Number).sort((a, b) => a - b).forEach((x) => {
      const c = level.arches[x];
      const last = runs[runs.length - 1];
      if (last && last.x1 === x - 1 && last.c === c) last.x1 = x; else runs.push({ x0: x, x1: x, c });
    });
    this.archRuns = runs;
    runs.forEach((run, i) => {
      const rr = rand(101 + i);
      const xa = run.x0 * C + 0.05, xb = (run.x1 + 1) * C - 0.05, yb = run.c * H;
      const legs = new THREE.Shape();
      legs.moveTo(xa - 0.5, -1); legs.lineTo(xa + 0.25, -1); legs.lineTo(xa + 0.1, yb + 0.2); legs.lineTo(xa - 0.35, yb + 0.4); legs.closePath();
      add(g, new THREE.Mesh(new THREE.ShapeGeometry(legs), mat({ color: '#2c2944' })), 7);
      const legs2 = new THREE.Shape();
      legs2.moveTo(xb + 0.5, -1); legs2.lineTo(xb - 0.25, -1); legs2.lineTo(xb - 0.1, yb + 0.2); legs2.lineTo(xb + 0.35, yb + 0.4); legs2.closePath();
      add(g, new THREE.Mesh(new THREE.ShapeGeometry(legs2), mat({ color: '#2c2944' })), 7);
      const s = new THREE.Shape();
      s.moveTo(xa, yb);
      s.lineTo(xb, yb);
      s.lineTo(xb + 0.15, yb + 0.5);
      for (let x = xb; x >= xa; x -= 0.3) s.lineTo(x, yb + 0.95 + rr() * 0.35);
      s.lineTo(xa - 0.15, yb + 0.5);
      s.closePath();
      add(g, new THREE.Mesh(new THREE.ShapeGeometry(s), mat({ color: PAL.rock })), 15);
      const lip = add(g, new THREE.Mesh(new THREE.ShapeGeometry(rect(xa, yb, xb, yb + 0.07)), mat({ color: PAL.rockEdge })), 15);
      lip.position.z = 0;
    });

    // Harbour: stone quay, pier posts, lighthouse.
    const qx = (level.harbour + 1) * C + 0.3;
    const qTop = top + 0.7;
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(rect(qx, box.y0 - 30, box.x1 + 40, qTop)), mat({ color: PAL.quay })), 14);
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(rect(qx, qTop - 0.08, box.x1 + 40, qTop + 0.04)), mat({ color: '#6a6286' })), 14);
    const deckY = qTop - 0.15;
    const hx0 = level.harbour * C + 0.3;
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(rect(hx0, deckY, qx, deckY + 0.1)), mat({ color: PAL.wood })), 14);
    for (let x = hx0 + 0.05; x < qx; x += 0.7) {
      add(g, new THREE.Mesh(new THREE.ShapeGeometry(rect(x, bedAt(level.harbour) * H - 0.2, x + 0.1, deckY + 0.05)), mat({ color: PAL.wood })), 14);
    }
    const lx = qx + 1.2;
    const tower = new THREE.Shape();
    tower.moveTo(lx - 0.35, qTop); tower.lineTo(lx + 0.35, qTop); tower.lineTo(lx + 0.22, qTop + 2.0); tower.lineTo(lx - 0.22, qTop + 2.0); tower.closePath();
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(tower), mat({ color: '#c9c2d6' })), 14);
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(rect(lx - 0.3, qTop + 0.6, lx + 0.3, qTop + 0.85)), mat({ color: '#8a3d4a' })), 14);
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(rect(lx - 0.3, qTop + 1.3, lx + 0.3, qTop + 1.55)), mat({ color: '#8a3d4a' })), 14);
    const lamp = add(g, new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), mat({ color: PAL.lamp })), 14);
    lamp.position.set(lx, qTop + 2.2, 0);
    const lampGlow = add(g, new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), this.haloMat.clone()), 13);
    lampGlow.material.uniforms.uGlow.value = 0.9;
    lampGlow.position.copy(lamp.position);

    // Harbour mouth marker: a little flag where boats are safe.
    const flag = new THREE.Shape();
    flag.moveTo(0, 0); flag.lineTo(0.45, -0.14); flag.lineTo(0, -0.28); flag.closePath();
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(rect(hx0, deckY, hx0 + 0.06, deckY + 0.9)), mat({ color: PAL.wood })), 14);
    const fm = add(g, new THREE.Mesh(new THREE.ShapeGeometry(flag), mat({ color: '#e4b35a' })), 14);
    fm.position.set(hx0 + 0.06, deckY + 0.9, 0);

    // Tide gauge out at sea: one tick and number per level.
    const gx = -1.2 * C;
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(rect(gx - 0.05, -0.9, gx + 0.05, top + 0.35)), mat({ color: '#b9b0c8' })), 16);
    this.gaugeTicks = [];
    for (let k = 0; k <= level.maxTide; k++) {
      const tick = add(g, new THREE.Mesh(new THREE.ShapeGeometry(rect(gx - 0.18, k * H - 0.025, gx + 0.05, k * H + 0.025)), mat({ color: '#e7e0f0' })), 16);
      this.gaugeTicks.push(tick);
      const lbl = add(g, new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), mat({ map: labelTexture(String(k)) })), 16);
      lbl.position.set(gx - 0.42, k * H, 0);
    }

    // Boats.
    this.boats = level.boats.map((def) => this.makeBoat(def));
    this.boatVis = level.boats.map((def) => ({ x: (def.x + 0.5) * C, tilt: 0, sink: 0 }));

    // Water body: translucent, wavy surface, moonlight glitter under the moon.
    this.waterUniforms = {
      uTime: { value: 0 }, uLevel: { value: 0 }, uFloor: { value: box.y0 - 30 },
      uMoonX: { value: 0 }, uMoonGlow: { value: 1 },
      uDeep: { value: PAL.waterDeep }, uTop: { value: PAL.waterTop }, uFoam: { value: PAL.foam },
    };
    const wg = new THREE.PlaneGeometry(box.x1 - box.x0 + 80, 1, 400, 1);
    wg.translate((box.x0 + box.x1) / 2, 0, 0);
    add(g, new THREE.Mesh(wg, shaderMat({
      uniforms: this.waterUniforms,
      vertexShader: `${WATER_WAVE}
        uniform float uTime, uLevel, uFloor; varying vec2 vW;
        void main(){
          vec4 w = modelMatrix * vec4(position, 1.0);
          w.y = position.y > 0.0 ? uLevel + wave(w.x, uTime) : uFloor;
          vW = w.xy;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `${WATER_WAVE}
        uniform float uTime, uLevel, uMoonX, uMoonGlow; uniform vec3 uDeep, uTop, uFoam; varying vec2 vW;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          float surf = uLevel + wave(vW.x, uTime);
          float d = surf - vW.y;
          vec3 c = mix(uTop, uDeep, smoothstep(0.0, 2.6, d));
          float a = mix(0.38, 0.8, smoothstep(0.0, 3.0, d));
          // Moonlight path: broken glints under the moon, fading with depth.
          float column = exp(-pow((vW.x - uMoonX) / 1.1, 2.0));
          vec2 cell = floor(vec2(vW.x * 3.0 + d * 2.0, d * 30.0));
          float glint = step(0.8, hash(cell + floor(uTime * 2.5 + hash(cell) * 5.0)));
          float band = smoothstep(0.7, 0.05, d);
          c += vec3(0.85, 0.88, 0.95) * glint * column * band * 0.55 * uMoonGlow;
          c += vec3(0.4, 0.5, 0.6) * column * band * 0.12 * uMoonGlow;
          // Bright surface line.
          float line = smoothstep(0.06, 0.0, d);
          c = mix(c, uFoam, line * 0.85);
          a = max(a, line);
          gl_FragColor = vec4(c, a);
        }`,
    })), 12);

    // Storm front: a ragged dark wall that sweeps in from the open sea.
    this.stormUniforms = { uTime: { value: 0 }, uEdge: { value: box.x0 - 3 }, uFlash: { value: 0 } };
    const storm = add(g, new THREE.Mesh(new THREE.PlaneGeometry(400, 400), shaderMat({
      uniforms: this.stormUniforms,
      vertexShader: `varying vec2 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uTime, uEdge, uFlash; varying vec2 vW;
        float n(float x){ return sin(x) * 0.5 + sin(x * 2.3 + 1.7) * 0.3 + sin(x * 5.1 + 0.3) * 0.2; }
        void main(){
          float edge = uEdge + 0.7 * n(vW.y * 1.3 + uTime * 0.6) + 0.25 * n(vW.y * 4.0 - uTime * 1.4);
          float a = smoothstep(edge + 0.6, edge - 1.4, vW.x);
          float rain = step(0.93, fract(sin(floor(vW.x * 30.0 + vW.y * 9.0 + uTime * 40.0) * 12.9898) * 43758.5)) * 0.2;
          vec3 c = mix(vec3(0.05, 0.05, 0.1), vec3(0.75, 0.8, 1.0), uFlash);
          gl_FragColor = vec4(c + rain * 0.25, a * (0.78 + rain));
        }`,
    })), 20);
    storm.position.set((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, 0);
  }

  makeBoat(def) {
    const H = LEVEL_H;
    const g = new THREE.Group();
    const keel = -def.draft * H;
    const deck = 0.2;
    const hull = new THREE.Shape();
    hull.moveTo(-0.55, deck);
    hull.lineTo(0.6, deck + 0.05);
    hull.quadraticCurveTo(0.45, keel * 0.4, 0.15, keel);
    hull.lineTo(-0.25, keel);
    hull.quadraticCurveTo(-0.5, keel * 0.5, -0.55, deck);
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(hull, 8), mat({ color: PAL.hull })), 10);
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(rect(-0.55, deck - 0.06, 0.6, deck + 0.02)), mat({ color: '#b58a5c' })), 10);
    const mastTop = def.mast * H;
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(rect(-0.03, deck, 0.03, mastTop)), mat({ color: '#d9c7a6' })), 10);
    const sail = new THREE.Shape();
    sail.moveTo(0.06, mastTop - 0.08);
    sail.quadraticCurveTo(0.42, (mastTop + deck) / 2 + 0.1, 0.5, deck + 0.12);
    sail.lineTo(0.06, deck + 0.12);
    sail.closePath();
    add(g, new THREE.Mesh(new THREE.ShapeGeometry(sail, 8), mat({ color: PAL.sail })), 10);
    const lamp = add(g, new THREE.Mesh(new THREE.CircleGeometry(0.06, 12), mat({ color: PAL.lamp })), 11);
    lamp.position.set(-0.4, deck + 0.18, 0);
    const glow = add(g, new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), this.haloMat.clone()), 11);
    glow.material.uniforms.uGlow.value = 0.7;
    glow.position.copy(lamp.position);
    this.group.add(g);
    return g;
  }

  trackPoint(tide) {
    const t = Math.max(0, Math.min(1, tide / this.level.maxTide));
    const { x0, x1, y0, y1 } = this.track;
    return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * (1 - (1 - t) * (1 - t)) };
  }

  // Fit the world box into the canvas, adding sky/sea margin on the long side.
  resize(w, h) {
    const b = this.box;
    const aspect = w / h;
    // On tall windows, let the decorative margins at both ends crop away.
    const trim = aspect < 1 ? 0.7 : 0;
    const bw = b.x1 - b.x0 - 2 * trim, bh = b.y1 - b.y0;
    let vw = bw, vh = bh;
    if (aspect > bw / bh) vw = bh * aspect; else vh = bw / aspect;
    const cx = (b.x0 + b.x1) / 2;
    // Extra height goes mostly to the sky, some to the seabed.
    const extra = vh - bh;
    const y0 = b.y0 - extra * 0.35;
    this.view = { x0: cx - vw / 2, x1: cx + vw / 2, y0, y1: y0 + vh };
    Object.assign(this.camera, { left: this.view.x0, right: this.view.x1, bottom: this.view.y0, top: this.view.y1 });
    this.camera.updateProjectionMatrix();
    this.pxPerUnit = w / vw;
    this.starUniforms.uPx.value = Math.max(1.5, this.renderer.getPixelRatio() * 1.6);
  }

  // Pixels of horizontal drag that move the moon one full tide level.
  pxPerTide() {
    return ((this.track.x1 - this.track.x0) / this.level.maxTide) * this.pxPerUnit;
  }

  screenToWorld(px, py, w, h) {
    const v = this.view;
    return { x: v.x0 + (px / w) * (v.x1 - v.x0), y: v.y1 - (py / h) * (v.y1 - v.y0) };
  }

  // Nearest tide value on the moon track for a world point.
  tideAtWorldX(x) {
    return ((x - this.track.x0) / (this.track.x1 - this.track.x0)) * this.level.maxTide;
  }

  // vis: { moonTide, water, boats:[{x, moored, wrecked}], storm (0..1), flash, dragging }
  update(dt, vis) {
    this.time += dt;
    const level = this.level, H = LEVEL_H, C = CELL;
    const mp = this.trackPoint(vis.moonTide);
    this.moon.position.set(mp.x, mp.y, 0);
    const s = vis.dragging ? 1.12 : 1;
    this.moon.scale.setScalar(THREE.MathUtils.lerp(this.moon.scale.x, s, Math.min(1, dt * 10)));
    this.haloMat.uniforms.uGlow.value = 0.85 + 0.15 * Math.sin(this.time * 1.7) + (vis.dragging ? 0.3 : 0);
    this.skyUniforms.uMoon.value.set(mp.x, mp.y);
    this.notches.forEach((n, k) => {
      const near = Math.abs(k - vis.moonTide) < 0.5;
      n.material.opacity = near ? 0.95 : 0.4;
      n.scale.setScalar(near ? 1.5 : 1);
    });
    this.gaugeTicks.forEach((t, k) => { t.material.color.set(k === Math.round(vis.water) ? '#ffd78a' : '#e7e0f0'); });

    const water = vis.water * H;
    this.waterUniforms.uTime.value = this.time;
    this.waterUniforms.uLevel.value = water;
    this.waterUniforms.uMoonX.value = mp.x;
    this.waterUniforms.uMoonGlow.value = 0.6 + 0.4 * (vis.moonTide / level.maxTide);
    this.starUniforms.uTime.value = this.time;
    this.stormUniforms.uTime.value = this.time;
    const v = this.view;
    const edge = THREE.MathUtils.lerp(v.x0 - 2.2, v.x1 + 2.5, vis.storm);
    const su = this.stormUniforms.uEdge;
    su.value = THREE.MathUtils.lerp(su.value, edge, Math.min(1, dt * 2.5));
    this.stormUniforms.uFlash.value = vis.flash;


    level.boats.forEach((def, i) => {
      const b = vis.boats[i];
      const bv = this.boatVis[i];
      let tx = (b.x + 0.5) * C;
      if (b.moored) tx = (level.harbour + 0.5) * C + i * 0.25;
      const dx = tx - bv.x;
      const maxSpeed = 5.5 * dt;
      bv.x += Math.sign(dx) * Math.min(Math.abs(dx), maxSpeed);
      const cell = Math.max(0, Math.min(level.bed.length - 1, Math.floor(bv.x / C)));
      const restY = level.bed[cell] * H + def.draft * H;
      const surface = water + 0.03 * Math.sin(bv.x * 2.1 + this.time * 1.3);
      const floating = surface >= restY;
      let y = floating ? surface : restY;
      if (b.wrecked) bv.sink = Math.min(1, bv.sink + dt * 0.6);
      else bv.sink = Math.max(0, bv.sink - dt * 2);
      y -= bv.sink * 0.35;
      const moving = Math.abs(dx) > 0.01;
      const targetTilt = (floating ? 0.05 * Math.sin(this.time * 1.6 + i) : -0.06) + (moving ? -0.08 * Math.sign(dx) : 0) + bv.sink * 0.5;
      bv.tilt = THREE.MathUtils.lerp(bv.tilt, targetTilt, Math.min(1, dt * 4));
      const boat = this.boats[i];
      boat.position.set(bv.x, y, 0);
      boat.rotation.z = bv.tilt;
    });
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
