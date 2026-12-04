// The sky: a dome that goes from first light to noon to dusk to night, the sun and
// the moon, stars, the far ranges behind the ridge, a few high clouds, and tonight's
// storm, which stands on the horizon it will come from and grows through the day.

import * as THREE from 'three';
import { rng, lerp, clamp01, sharedPuff, lambert } from './kit.js';

const BANK = 15; // billows in one bank of storm cloud
const BANKS = 3;
const WISPS = 7; // fair-weather clouds
const TOTAL = BANK * BANKS + WISPS;

// Where each storm stands before it arrives: a direction on the horizon (x east, z south),
// how wide the bank is along the horizon (radians), how tall, and how low it sits.
// The west wind's snow comes over the west wall, the ridge storm over the crest, the low
// storm up from the valley as fog, the snow on the Face straight up behind the summit.
const FRONTS = {
  WW: [{ at: Math.atan2(-0.8, -1), wide: 0.55, tall: 1, low: 0 }],
  EW: [{ at: Math.atan2(-0.8, 1), wide: 0.55, tall: 1, low: 0 }],
  RG: [{ at: -Math.PI / 2, wide: 0.95, tall: 0.75, low: 0 }],
  LO: [{ at: Math.atan2(0.55, -1), wide: 0.5, tall: 0.6, low: 1 }, { at: Math.atan2(0.55, 1), wide: 0.5, tall: 0.6, low: 1 }],
  CF: [{ at: -Math.PI / 2, wide: 0.3, tall: 1.7, low: 0 }],
  A: [{ at: Math.atan2(-0.8, -1), wide: 0.6, tall: 1.3, low: 0 }, { at: -Math.PI / 2, wide: 0.8, tall: 1.3, low: 0 }, { at: Math.atan2(-0.8, 1), wide: 0.6, tall: 1.3, low: 0 }],
};
// the banks a forecast puts on the horizon (at most three)
export function frontsOf(kind) {
  if (!kind) return [];
  const out = [];
  for (const part of kind.split('+')) for (const f of FRONTS[part] || []) if (out.length < BANKS) out.push(f);
  return out;
}

export function createSky(scene) {
  const sky = { storm: 0, kind: '' };
  const random = rng(77);

  // ---- the dome ---------------------------------------------------------------------
  const domeMat = new THREE.ShaderMaterial({
    uniforms: {
      top: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      sunCol: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      glow: { value: 1 },
      gloom: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 sunCol;
      uniform vec3 sunDir;
      uniform float glow;
      uniform float gloom;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(horizon, top, pow(h, 0.5));
        // the light gathers round the sun, and along the horizon under it
        float s = max(dot(d, sunDir), 0.0);
        float low = 1.0 - smoothstep(0.0, 0.32, h);
        col += sunCol * glow * (0.22 * pow(s, 5.0) + 0.3 * pow(s, 3.0) * low + 0.7 * pow(s, 90.0));
        col += sunCol * glow * 3.0 * smoothstep(0.99965, 0.99985, s);
        // a storm on its way takes the colour out of it
        float grey = dot(col, vec3(0.3, 0.5, 0.2));
        col = mix(col, vec3(grey) * vec3(0.86, 0.9, 1.0), gloom * 0.6);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(232, 24, 14), domeMat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  scene.add(dome);

  // ---- stars, two sizes ---------------------------------------------------------------
  const starSets = [[260, 1.3], [46, 2.4]].map(([count, size]) => {
    const pts = [];
    for (let k = 0; k < count; k++) {
      const a = random() * Math.PI * 2;
      const h = 0.03 + Math.pow(random(), 1.5) * 0.92; // more of them low, where the camera looks
      const r = Math.sqrt(1 - h * h);
      pts.push(Math.cos(a) * r * 218, h * 218, Math.sin(a) * r * 218);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    points.renderOrder = -9;
    points.visible = false;
    scene.add(points);
    return points;
  });

  // ---- the far ranges: three lines of peaks, paler with distance ----------------------------
  {
    const pos = [];
    const col = [];
    const c = new THREE.Color();
    const snow = new THREE.Color(0xf4f7fd);
    const tones = [0x7f88ad, 0x99a3c6, 0xb4bedb];
    const jag = (a, seed) => {
      // a ridgeline: big shapes, then teeth
      const s1 = Math.sin(a * 3.1 + seed) * 0.5 + Math.sin(a * 7.3 + seed * 2.1) * 0.28 + Math.sin(a * 17.9 + seed * 0.7) * 0.14;
      return 0.55 + 0.45 * s1 + 0.1 * Math.sin(a * 41 + seed * 3);
    };
    [[95, 20, 1.3], [128, 30, 4.1], [165, 42, 7.7]].forEach(([dist, high, seed], layer) => {
      const steps = 72;
      const a0 = Math.PI * 1.02; // from the west round the north to the east
      const a1 = Math.PI * 1.98;
      const at = (k) => {
        const a = lerp(a0, a1, k / steps);
        const peak = Math.max(2, high * jag(a, seed));
        return { x: Math.cos(a) * dist, z: Math.sin(a) * dist, y: peak - 10 };
      };
      for (let k = 0; k < steps; k++) {
        const p = at(k);
        const q = at(k + 1);
        const base = -14;
        // rock below, snow on the upper third
        const mid = (v) => ({ x: v.x, z: v.z, y: lerp(base, v.y, 0.62) });
        const pm = mid(p);
        const qm = mid(q);
        const quad = (a, b, cc, d, colour) => {
          for (const v of [a, b, cc, b, d, cc]) { pos.push(v.x, v.y, v.z); col.push(colour.r, colour.g, colour.b); }
        };
        c.set(tones[layer]);
        quad({ x: p.x, y: base, z: p.z }, { x: q.x, y: base, z: q.z }, pm, qm, c.clone().multiplyScalar(k % 2 ? 0.94 : 1));
        quad(pm, qm, p, q, c.clone().lerp(snow, 0.72).multiplyScalar(k % 2 ? 0.95 : 1));
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const ranges = new THREE.Mesh(geo, lambert({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
    ranges.frustumCulled = false;
    scene.add(ranges);
  }

  // ---- clouds: lit billows, drawn back to front ---------------------------------------------
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const iPos = new THREE.InstancedBufferAttribute(new Float32Array(TOTAL * 3), 3);
  const iData = new THREE.InstancedBufferAttribute(new Float32Array(TOTAL * 4), 4);
  iPos.setUsage(THREE.DynamicDrawUsage);
  iData.setUsage(THREE.DynamicDrawUsage);
  quad.setAttribute('iPos', iPos);
  quad.setAttribute('iData', iData);
  quad.instanceCount = 0;
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: sharedPuff() },
      lit: { value: new THREE.Color(0xffffff) },
      shade: { value: new THREE.Color(0x8fa3cf) },
      haze: { value: new THREE.Color(0xffffff) },
      sunView: { value: new THREE.Vector3(0, 1, 0) },
    },
    vertexShader: `
      attribute vec3 iPos;
      attribute vec4 iData; // size, cover, twist, how dark
      varying vec2 vUv;
      varying float vCover;
      varying float vDark;
      varying float vFar;
      varying vec2 vTurn;
      void main() {
        vUv = uv;
        vCover = iData.y;
        vDark = iData.w;
        vec4 mv = viewMatrix * vec4(iPos, 1.0);
        float c = cos(iData.z);
        float s = sin(iData.z);
        vTurn = vec2(c, s);
        vec2 p = vec2(position.x * 1.7, position.y); // clouds lie wide
        mv.xy += vec2(c * p.x - s * p.y, s * p.x + c * p.y) * iData.x;
        vFar = clamp(-mv.z / 250.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
        if (vCover < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D map;
      uniform vec3 lit;
      uniform vec3 shade;
      uniform vec3 haze;
      uniform vec3 sunView;
      varying vec2 vUv;
      varying float vCover;
      varying float vDark;
      varying float vFar;
      varying vec2 vTurn;
      void main() {
        vec4 t = texture2D(map, vUv);
        float cover = t.a * vCover * smoothstep(0.5, 0.3, length(vUv - 0.5));
        if (cover < 0.008) discard;
        vec2 nt = (t.rg * 2.0 - 1.0) * 0.6 + (vUv - 0.5) * 0.9;
        vec3 n = vec3(vTurn.x * nt.x - vTurn.y * nt.y, vTurn.y * nt.x + vTurn.x * nt.y, 0.0);
        n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
        float sunlit = smoothstep(-0.5, 0.9, dot(n, sunView)) * (1.0 - 0.8 * vDark);
        // its belly is in its own shade
        sunlit *= mix(0.55, 1.0, smoothstep(0.25, 0.75, vUv.y));
        vec3 col = mix(shade * (1.0 - 0.35 * vDark), lit, sunlit);
        col = mix(col, haze, vFar * 0.45);
        gl_FragColor = vec4(col, cover);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const clouds = new THREE.Mesh(quad, cloudMat);
  clouds.frustumCulled = false;
  clouds.renderOrder = -5;
  scene.add(clouds);

  // every billow of a bank: where it sits in the bank (along the horizon, up, towards us)
  const banks = Array.from({ length: BANKS }, () => Array.from({ length: BANK }, (_, k) => ({
    along: (k / (BANK - 1)) * 2 - 1 + (random() - 0.5) * 0.2,
    up: Math.pow(random(), 1.4),
    depth: random(),
    size: 0.75 + random() * 0.6,
    twist: (random() - 0.5) * 0.5,
    drift: random() * 6.28,
  })));
  const wisps = Array.from({ length: WISPS }, (_, k) => ({
    at: lerp(Math.PI * 1.12, Math.PI * 1.88, (k + random() * 0.6) / WISPS),
    dist: 150 + random() * 45,
    y: 20 + random() * 26,
    size: 24 + random() * 20,
    twist: (random() - 0.5) * 0.3,
    speed: 0.004 + random() * 0.004,
  }));
  let fronts = [];
  let shown = 0; // the storm as drawn: it follows `sky.storm` slowly, so nothing jumps
  let fair = 1; // how much of the fair-weather cloud is left
  const order = [];
  const _eye = new THREE.Vector3();
  const _fwd = new THREE.Vector3();

  // Tonight's storm and how near it is: 0 nothing, about 0.3 at first light, 0.6 by the
  // afternoon, 1 when it is overhead and snowing.
  sky.detail = 1; // 1: every billow of a bank is drawn; less: every other one
  sky.setStorm = (kind, amount, now = false) => {
    if (kind !== sky.kind) { sky.kind = kind || ''; fronts = frontsOf(kind); if (!fronts.length) amount = 0; }
    sky.storm = fronts.length ? clamp01(amount) : 0;
    if (now) shown = sky.storm;
  };

  // the colours of the hour, from world.js
  sky.setLight = ({ top, horizon, sunDir, sunColor, dark, glow }) => {
    domeMat.uniforms.top.value.copy(top);
    domeMat.uniforms.horizon.value.copy(horizon);
    domeMat.uniforms.sunDir.value.copy(sunDir);
    domeMat.uniforms.sunCol.value.copy(sunColor);
    domeMat.uniforms.glow.value = glow;
    sky.dark = dark;
    sky.sunDir = sunDir;
    cloudMat.uniforms.lit.value.set(0xffffff).lerp(sunColor, 0.55).multiplyScalar(lerp(1, 0.34, dark));
    cloudMat.uniforms.shade.value.copy(top).lerp(horizon, 0.45).multiplyScalar(lerp(0.92, 0.5, dark));
    cloudMat.uniforms.haze.value.copy(horizon);
  };

  sky.update = (t, dt, camera) => {
    shown += (sky.storm - shown) * Math.min(1, dt * 0.7);
    const s = shown;
    domeMat.uniforms.gloom.value = clamp01(s * 1.15 - 0.15);
    // the stars go out behind the cloud
    const starlight = sky.dark * (1 - clamp01(s * 1.4 - 0.25));
    starSets.forEach((points, k) => { points.material.opacity = starlight * (k ? 1 : 0.8); points.visible = starlight > 0.02; });
    fair += ((s > 0.55 ? 0 : 1) - fair) * Math.min(1, dt * 0.4);

    order.length = 0;
    const thin = sky.detail < 1;
    fronts.forEach((f, b) => {
      // It stands behind the rim of the cirque and comes over it: nearer, higher, darker.
      // A low storm stays down in the valley and creeps up the runs as fog.
      const near = Math.pow(s, 1.2);
      const dist = f.low ? lerp(44, 17, near) : lerp(34, 18, near);
      const base = f.low ? lerp(-3, 0.5, near) : lerp(5.5, 11.5, near);
      const tall = (f.low ? 4 : 8.5) * f.tall * (0.5 + 0.75 * s);
      const span = f.wide * (0.75 + 0.45 * s);
      for (let k = 0; k < BANK; k++) {
        // drawn in less detail, a bank is every other billow, each a little larger
        if (thin && k % 2) continue;
        const p = banks[b][k];
        const a = f.at + p.along * span;
        const d = dist + p.depth * 12 - 4;
        const centre = 1 - 0.6 * p.along * p.along; // tallest in its middle
        const size = (7 + 9 * s) * p.size * (f.low ? 0.9 : 1) * (thin ? 1.3 : 1);
        order.push({
          x: Math.cos(a) * d,
          y: base + p.up * tall * centre + Math.sin(t * 0.21 + p.drift) * 0.25,
          z: Math.sin(a) * d * (f.low ? 1 : 0.8) + (f.low ? 6 : 0),
          size,
          cover: clamp01(s * 3.2) * 0.96,
          twist: p.twist + Math.sin(t * 0.05 + p.drift) * 0.12,
          dark: clamp01(0.2 + 0.75 * s) * (0.5 + 0.5 * (1 - p.up)),
        });
      }
    });
    if (fair > 0.02) {
      for (const w of wisps) {
        const a = w.at + t * w.speed * 0.02;
        order.push({ x: Math.cos(a) * w.dist, y: w.y, z: Math.sin(a) * w.dist, size: w.size, cover: 0.62 * fair * (1 - 0.75 * (sky.dark || 0)), twist: w.twist, dark: 0.1 });
      }
    }
    camera.getWorldPosition(_eye);
    camera.getWorldDirection(_fwd);
    for (const o of order) o.d = (o.x - _eye.x) * _fwd.x + (o.y - _eye.y) * _fwd.y + (o.z - _eye.z) * _fwd.z;
    order.sort((a, b) => b.d - a.d);
    let n = 0;
    for (const o of order) {
      iPos.setXYZ(n, o.x, o.y, o.z);
      iData.setXYZW(n, o.size, o.cover, o.twist, o.dark);
      n += 1;
    }
    quad.instanceCount = n;
    iPos.needsUpdate = true;
    iData.needsUpdate = true;
    if (sky.sunDir) cloudMat.uniforms.sunView.value.copy(sky.sunDir).transformDirection(camera.matrixWorldInverse);
  };
  // how much of the storm is drawn right now (for the tests)
  sky.shown = () => shown;

  return sky;
}
