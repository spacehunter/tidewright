// The sky: a dome that goes from first light to noon to dusk to night, the sun and
// the moon, stars, the far ranges behind the ridge, a few high clouds, and tonight's
// storm, which stands on the horizon it will come from and grows through the day.

import * as THREE from 'three';
import { rng, lerp, clamp01, lambert, AIR, lean } from './kit.js';
import { surf } from './terrain.js';

const BANK = 22; // billows in one bank of storm cloud
const BANKS = 3;
const WISPS = 7; // fair-weather clouds
const TOTAL = BANK * BANKS + WISPS;

// Where each storm stands before it arrives. Seen from the dawn's camera the sky is the
// band above the crest, and it is narrow on a phone held upright, so a bank is placed in
// that band (sky.frame): `sx` where across it (-1 the west end, 1 the east), `sw` how much
// of its width, `tall` how much of its height. The west wind's snow comes over the west
// wall, the ridge storm along the whole crest, the snow on the Face straight up behind the
// summit; the low storm is a grey deck lying on the crest and fog creeping up the valley
// (`valley`: a direction on the horizon, x east and z south, as the dome is laid out).
const FRONTS = {
  WW: [{ sx: -0.56, sw: 0.5, tall: 1 }],
  EW: [{ sx: 0.56, sw: 0.5, tall: 1 }],
  RG: [{ sx: 0, sw: 0.96, tall: 0.66 }],
  LO: [{ sx: 0, sw: 1, tall: 0.42 }, { valley: Math.atan2(0.55, -1), wide: 0.5, tall: 0.6 }],
  CF: [{ sx: 0.12, sw: 0.32, tall: 1.45 }],
  A: [{ sx: -0.62, sw: 0.46, tall: 1.25 }, { sx: 0, sw: 0.6, tall: 1.4 }, { sx: 0.62, sw: 0.46, tall: 1.25 }],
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
      haze: AIR.fog,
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
      uniform vec3 haze;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(horizon, top, pow(h, 0.5));
        // the light gathers round the sun, and along the horizon under it
        float s = max(dot(d, sunDir), 0.0);
        float low = 1.0 - smoothstep(0.0, 0.32, h);
        col += sunCol * glow * (0.22 * pow(s, 5.0) + 0.3 * pow(s, 3.0) * low + 0.7 * pow(s, 90.0));
        col += sunCol * glow * 7.0 * smoothstep(0.99955, 0.99985, s);
        // a storm on its way takes the colour out of it
        float grey = dot(col, vec3(0.3, 0.5, 0.2));
        col = mix(col, vec3(grey) * vec3(0.86, 0.9, 1.0), gloom * 0.6);
        // below the horizon it is the valley's haze, the same the far ranges fade into
        col = mix(col, haze, smoothstep(0.02, -0.16, d.y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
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

  // ---- the country beyond the ridge: lines of peaks, each paler in the haze than the one before ----
  // Every view of the game looks down over the crest, so what stands behind it is seen from above
  // and a range of any fixed height would be hidden by the crest or lost off the top. So the lines
  // are laid from the view itself (`sky.frame`): each line's tops stand a step higher on the screen
  // than the line before, from the lowest notch of the crest to the top of the picture, and the
  // haze that lies in the valleys between them (shade.js) takes the foot of each away.
  const RANGES = [56, 72, 92, 116, 146, 184, 230]; // how far each line stands behind the board
  let layRanges = () => {};
  {
    const pos = [];
    const col = [];
    const nor = [];
    const index = [];
    const meta = []; // per corner: the line it belongs to, how high on that line's own relief, how far up from its foot
    const rock = new THREE.Color();
    const snow = new THREE.Color(0xf4f7fd);
    const c = new THREE.Color();
    const tones = [0x4a5070, 0x4f5678, 0x555c80, 0x5b6288, 0x626a90, 0x6a7298, 0x727aa0];
    const seeds = [2.6, 5.3, 9.1, 1.3, 4.1, 7.7, 3.3];
    const jag = (a, seed) => {
      // a ridgeline: sharp tops with round saddles between them, big shapes first and then teeth
      // (no two tops the same height, or a range would be a saw)
      const r = (x, k) => {
        const i = Math.floor(x / Math.PI);
        const f = x / Math.PI - i;
        const h = Math.sin((i + k * 57.3) * 12.9898 + seed * 4.17) * 43758.5453;
        return Math.pow(1 - Math.abs(f * 2 - 1), 1.25) * (0.3 + 0.7 * (h - Math.floor(h)));
      };
      return clamp01(0.62 * r(a * 17 + seed, 1) + 0.46 * r(a * 41 + seed * 2.1, 2) + 0.24 * r(a * 97 + seed * 0.7, 3) + 0.1 * r(a * 211 + seed * 1.3, 4));
    };
    const hz = [];
    const FADE = [0.12, 0.22, 0.33, 0.44, 0.55, 0.66, 0.76]; // how much of each line the clear air of noon has already taken
    const FOOT = [0.92, 0.26, 0.1, 0.03, 0]; // and how much more of it towards its foot, where the valley's haze lies
    RANGES.forEach((dist, layer) => {
      const seed = seeds[layer];
      const steps = 360;
      const a0 = Math.PI * 1.5 - 0.9; // the part of the north that a view over the crest can see
      const a1 = Math.PI * 1.5 + 0.9;
      rock.set(tones[layer]);
      const at = (k) => {
        const a = lerp(a0, a1, k / steps);
        return { x: Math.cos(a) * dist, z: Math.sin(a) * dist, j: jag(a, seed), a };
      };
      // from the foot: rock in the haze, rock, the snowline (which wanders, and stands lower under a high top), snow, the crest
      const colour = (v, r) => {
        const wander = 0.5 + 0.5 * Math.sin(v.a * 113 + seed * 4);
        // (a face that turns to and from the light along the range, in slow strokes so nothing stripes)
        const turn = 0.88 + 0.12 * Math.sin(v.a * 58 + seed * 1.7);
        if (r >= 3) return c.copy(snow).multiplyScalar((r === 4 ? 1 : 0.9) * turn);
        if (r === 2) return c.copy(rock).lerp(snow, 0.15 + 0.45 * wander * v.j).multiplyScalar(turn);
        return c.copy(rock).multiplyScalar((r === 1 ? 0.86 : 0.7) * turn);
      };
      const first = pos.length / 3;
      for (let k = 0; k <= steps; k++) {
        const v = at(k);
        for (let row = 0; row < 5; row++) {
          pos.push(v.x, 0, v.z);
          meta.push(layer, v.j, row);
          hz.push(Math.min(0.95, FADE[layer] + FOOT[row]));
          colour(v, row);
          col.push(c.r, c.g, c.b);
          // lit as one broad face that looks back at the cirque and up, so no rib of it flickers
          const l = Math.hypot(v.x, v.z) || 1;
          const up = 0.4 + 0.2 * row;
          const n = Math.hypot(1, up);
          nor.push(-v.x / l / n, up / n, -v.z / l / n);
        }
        if (k < steps) for (let row = 0; row < 4; row++) { const a = first + k * 5 + row; index.push(a, a + 5, a + 1, a + 5, a + 6, a + 1); }
      }
    });
    const geo = new THREE.BufferGeometry();
    const position = new THREE.Float32BufferAttribute(pos, 3);
    geo.setAttribute('position', position);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('haze', new THREE.Float32BufferAttribute(hz, 1));
    geo.setIndex(index);
    const ranges = new THREE.Mesh(geo, lambert({ vertexColors: true, side: THREE.DoubleSide }, 'range'));
    ranges.frustumCulled = false;
    ranges.renderOrder = 1; // after the mountain, which hides most of them: what is hidden is then not worked out
    if (!lean()) scene.add(ranges); // (seven lines of mountains, each as wide as the screen: too much for a machine that draws on its processor)
    // `tops[n]`, `saddles[n]`: the height of line n's highest top and of its lowest saddle; `steps[n]`: how far
    // down its face shows above the line in front of it, which is where its snow must end and its rock begin
    const DOWN = [0, 1.7, 0.85, 0.48, 0];
    let laid = '';
    layRanges = (tops, saddles, steps) => {
      // (the same view asks again at every result and every dawn: nothing is laid twice)
      const key = tops.map((y) => y.toFixed(2)).join() + saddles.map((y) => y.toFixed(2)).join();
      if (key === laid) return;
      laid = key;
      const arr = position.array;
      for (let k = 0; k < position.count; k++) {
        const n = meta[k * 3];
        const row = meta[k * 3 + 2];
        const y = lerp(saddles[n], tops[n], meta[k * 3 + 1]);
        arr[k * 3 + 1] = row === 0 ? Math.min(saddles[n], tops[n]) - 40 : y - DOWN[row] * steps[n];
      }
      position.needsUpdate = true;
    };
    layRanges([7.5, 6, 5, 5, 7, 13, 24], [1.5, -1, -3, -5, -6, -5, 0], [3, 3.5, 4, 5, 6, 8, 10]);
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
  // A cloud is drawn like the powder (slidefx.js): soft, its edge eaten into by a boiling
  // noise, lit from the sun's side, with a flat dark belly.
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: {
      noise: AIR.noise,
      time: AIR.time,
      lit: { value: new THREE.Color(0xffffff) },
      shade: { value: new THREE.Color(0x8fa3cf) },
      haze: { value: new THREE.Color(0xffffff) },
      sunView: { value: new THREE.Vector3(0, 1, 0) },
    },
    vertexShader: /* glsl */`
      attribute vec3 iPos;
      attribute vec4 iData; // size, cover, twist, how dark
      varying vec2 vUv;
      varying float vCover;
      varying float vDark;
      varying float vFar;
      varying vec2 vTurn;
      varying vec2 vSeed;
      void main() {
        vUv = uv;
        vCover = iData.y;
        vDark = iData.w;
        vSeed = fract( iPos.xy * 0.071 + iData.x * 0.37 );
        vec4 mv = viewMatrix * vec4( iPos, 1.0 );
        float c = cos( iData.z );
        float s = sin( iData.z );
        vTurn = vec2( c, s );
        vec2 p = vec2( position.x * 1.6, position.y ); // clouds lie wide
        mv.xy += vec2( c * p.x - s * p.y, s * p.x + c * p.y ) * iData.x * 1.2;
        vFar = clamp( - mv.z / 250.0, 0.0, 1.0 );
        gl_Position = projectionMatrix * mv;
        if ( vCover < 0.004 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D noise;
      uniform float time;
      uniform vec3 lit;
      uniform vec3 shade;
      uniform vec3 haze;
      uniform vec3 sunView;
      varying vec2 vUv;
      varying float vCover;
      varying float vDark;
      varying float vFar;
      varying vec2 vTurn;
      varying vec2 vSeed;
      float billows( vec2 p ) {
        #ifdef PK_LEAN
          return texture2D( noise, p + vec2( time * 0.004, 0.0 ) ).g; // (one look at the pattern on a machine that draws on its processor)
        #endif
        return texture2D( noise, p + vec2( time * 0.004, 0.0 ), 1.4 ).g * 0.6 + texture2D( noise, p * 2.1 + 0.41 - vec2( time * 0.007, 0.0 ), 1.0 ).g * 0.4;
      }
      void main() {
        vec2 q = ( vUv - 0.5 ) * 2.0;
        float r2 = dot( q, q );
        if ( r2 > 1.0 ) discard;
        vec2 p = vec2( vUv.x * 1.6, vUv.y ) * 0.34 + vSeed;
        float b = billows( p );
        // heaped at the top, cut flat underneath
        float flatBase = smoothstep( -0.75, -0.2, q.y );
        float dens = ( 1.0 - r2 ) * 1.3 * flatBase + ( b - 0.5 ) * 1.15 - 0.26;
        float cover = smoothstep( 0.0, 0.22, dens ) * vCover;
        if ( cover < 0.006 ) discard;
        vec2 sun2 = vec2( vTurn.x * sunView.x + vTurn.y * sunView.y, - vTurn.y * sunView.x + vTurn.x * sunView.y );
        #ifdef PK_LEAN
          float sunlit = clamp( 0.45 + 0.5 * dot( q, sun2 ) + 0.3 * sunView.z + ( b - 0.5 ) * 1.3 + q.y * 0.25, 0.0, 1.0 ) * ( 1.0 - 0.8 * vDark );
        #else
        float towards = billows( p + sun2 * 0.03 );
        float ball = dot( vec3( q, sqrt( max( 0.0, 1.0 - r2 ) ) ), vec3( sun2, sunView.z ) );
        float d = ball * 0.9 + ( b - towards ) * 3.4 + q.y * 0.45;
        float sunlit = smoothstep( -0.35, 0.7, d ) * ( 1.0 - 0.8 * vDark );
        #endif
        // its belly is in its own shade
        sunlit *= mix( 0.4, 1.0, smoothstep( -0.5, 0.45, q.y ) );
        vec3 col = mix( shade * ( 1.0 - 0.45 * vDark ), lit, sunlit );
        col *= mix( 0.74, 1.0, smoothstep( 0.2, 0.62, b ) );
        col = mix( col, haze, vFar * 0.45 );
        gl_FragColor = vec4( col, cover );
        #include <tonemapping_fragment>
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
  // the dawn's camera and the part of its picture that is sky (sky.frame)
  const probe = new THREE.PerspectiveCamera();
  let view = null;
  const _ray = new THREE.Vector3();
  // the point at depth z that the dawn's camera sees at (nx, ny) of its picture
  const seenAt = (nx, ny, z, out) => {
    _ray.set(nx, ny, 0.5).unproject(probe).sub(probe.position);
    return out.copy(probe.position).addScaledVector(_ray, (z - probe.position.z) / _ray.z);
  };
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  let shown = 0; // the storm as drawn: it follows `sky.storm` slowly, so nothing jumps
  let fair = 1; // how much of the fair-weather cloud is left
  const order = [];
  // (the billows of a frame are kept and written over: no litter for the page to sweep up)
  const pool = Array.from({ length: BANK * BANKS * 2 + WISPS }, () => ({ x: 0, y: 0, z: 0, size: 0, cover: 0, twist: 0, dark: 0, front: false, d: 0 }));
  let pooled = 0;
  const put = (x, y, z, size, cover, twist, dark, front) => {
    if (pooled >= pool.length) return;
    const o = pool[pooled++];
    o.x = x; o.y = y; o.z = z; o.size = size; o.cover = cover; o.twist = twist; o.dark = dark; o.front = front;
    order.push(o);
  };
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

  // The dawn's view of the mountain: `pose` its camera, `box` the part of its picture left
  // free by the page, in the picture's own measure (-1..1): x0..x1 across, `top` the
  // height under the title. The storm's banks are stood in the sky that view shows.
  sky.frame = (pose, aspect, box) => {
    probe.fov = pose.fov; probe.aspect = aspect; probe.near = 0.3; probe.far = 500;
    probe.position.copy(pose.pos);
    probe.lookAt(pose.look);
    probe.updateProjectionMatrix();
    probe.updateMatrixWorld();
    let crest = -1;
    let notch = 9;
    for (let u = 0; u <= 5; u += 0.5) {
      let high = -9; // (the skyline over this column: the highest that any ground behind the top row stands in the picture)
      for (let v = -0.4; v >= -2.2; v -= 0.2) high = Math.max(high, surf(u, v, _a).project(probe).y);
      crest = Math.max(crest, high);
      notch = Math.min(notch, high);
    }
    view = { x0: box.x0, x1: box.x1, top: Math.max(box.top, crest + 0.08), crest };
    // the country beyond: each line of tops a step higher in the picture, the last ones above its top edge
    {
      const band = Math.max(0.16, 1 - notch);
      const heightAt = (dist, ny) => {
        // how high a point straight behind the board, `dist` away, must stand to be seen at this height in the picture
        _a.set(0, ny, 0.5).unproject(probe).sub(probe.position);
        return probe.position.y + ((-dist - probe.position.z) / _a.z) * _a.y;
      };
      const tops = [];
      const saddles = [];
      const steps = [];
      RANGES.forEach((dist, n) => {
        const ny = notch + band * (0.2 + 0.19 * n);
        tops.push(heightAt(dist, ny));
        saddles.push(heightAt(dist, ny - band * 0.33));
        steps.push(heightAt(dist, ny) - heightAt(dist, ny - band * 0.19));
      });
      layRanges(tops, saddles, steps);
    }
  };
  // the storm's cloud as a camera sees it, in pixels of a w by h picture: { x0, y0, x1, y1 }, or null
  sky.frontBox = (camera, w, h) => {
    let box = null;
    for (const o of order) {
      if (!o.front || o.cover < 0.2) continue;
      _a.set(o.x, o.y, o.z).project(camera);
      if (_a.z > 1) continue;
      const x = (_a.x * 0.5 + 0.5) * w;
      const y = (0.5 - _a.y * 0.5) * h;
      const r = (o.size * 0.4 * h) / (2 * Math.tan((camera.fov * Math.PI) / 360) * Math.max(1, _b.set(o.x, o.y, o.z).distanceTo(camera.position)));
      if (!box) box = { x0: x - r, y0: y - r, x1: x + r, y1: y + r };
      else { box.x0 = Math.min(box.x0, x - r); box.y0 = Math.min(box.y0, y - r); box.x1 = Math.max(box.x1, x + r); box.y1 = Math.max(box.y1, y + r); }
    }
    return box;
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
    cloudMat.uniforms.lit.value.set(0xffffff).lerp(sunColor, 0.6).multiplyScalar(lerp(1.1, 0.36, dark));
    cloudMat.uniforms.shade.value.copy(top).lerp(horizon, 0.22).multiplyScalar(lerp(0.5, 0.4, dark));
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
    pooled = 0;
    const thin = sky.detail < 1;
    fronts.forEach((f, b) => {
      // It stands behind the rim of the cirque and comes over it: nearer, higher, darker.
      const near = Math.pow(s, 1.2);
      if (f.valley !== undefined || !view) {
        // fog that stays down in the valley and creeps up the runs
        const at = f.valley !== undefined ? f.valley : Math.atan2(-0.8, f.sx || 0.001);
        const low = f.valley !== undefined;
        const dist = low ? lerp(44, 17, near) : lerp(34, 18, near);
        const base = low ? lerp(-3, 0.5, near) : lerp(5.5, 11.5, near);
        const tall = (low ? 4 : 8.5) * f.tall * (0.5 + 0.75 * s);
        const span = (f.wide || 0.55) * (0.75 + 0.45 * s);
        for (let k = 0; k < BANK; k++) {
          if ((thin || low) && k % 2) continue;
          const p = banks[b][k];
          for (const side of low ? [-1, 1] : [1]) {
            const a = (side < 0 ? Math.PI - at : at) + p.along * span;
            const d = dist + p.depth * 12 - 4;
            put(
              Math.cos(a) * d,
              base + p.up * tall * (1 - 0.6 * p.along * p.along) + Math.sin(t * 0.21 + p.drift) * 0.25,
              Math.sin(a) * d * (low ? 1 : 0.8) + (low ? 6 : 0),
              (7 + 9 * s) * p.size * (low ? 0.9 : 1) * 1.3,
              clamp01(s * 3.2) * (low ? 0.7 : 0.96),
              p.twist + Math.sin(t * 0.05 + p.drift) * 0.12,
              clamp01(0.2 + 0.75 * s) * (0.5 + 0.5 * (1 - p.up)),
              !low,
            );
          }
        }
        return;
      }
      // in the sky the dawn's camera shows: across its free width, from the crest up
      const mid = lerp(view.x0, view.x1, 0.5 + 0.5 * f.sx * (1 - 0.5 * f.sw));
      const half = ((view.x1 - view.x0) / 2) * f.sw * (0.85 + 0.4 * s);
      // (once the storm is here it is a ceiling over the cirque: under it the country beyond still shows, going grey)
      const here = clamp01((s - 0.6) / 0.3);
      const y0 = view.crest - 0.04 + here * 0.5 * (view.top - view.crest);
      const y1 = lerp(view.crest, view.top, Math.min(2.2, f.tall * (0.5 + 0.85 * near)));
      // how wide the picture is, in the world, where the bank stands
      const wide = seenAt(1, y0, -34, _a).distanceTo(seenAt(-1, y0, -34, _b)) / 2;
      // (while it is on its way no billow is taller than the band of sky it stands in, so the country beyond shows past it)
      const band = seenAt(0, view.top, -34, _a).y - seenAt(0, view.crest, -34, _b).y;
      const unit = Math.min(11, Math.max(4.4, wide * 0.5), lerp(Math.max(2.2, band * 1.15), 11, clamp01((s - 0.55) / 0.3))) * (0.8 + 0.45 * s);
      for (let k = 0; k < BANK; k++) {
        // drawn in less detail, a bank is every other billow, each a little larger
        if (thin && k % 2) continue;
        const p = banks[b][k];
        const centre = 1 - 0.55 * p.along * p.along; // tallest in its middle
        const size = unit * p.size * (thin ? 1.3 : 1);
        const z = -30 - p.depth * 9 + 6 * near;
        // while it is only on its way it stays in the sky under the title: nothing on the page covers it
        const reach = (0.46 * size) / (Math.max(20, probe.position.z - z) * Math.tan((probe.fov * Math.PI) / 360));
        const ny = lerp(y0, y1, p.up * centre);
        const on = lerp(Math.min(ny, view.top - reach), ny, clamp01((s - 0.66) / 0.25));
        seenAt(mid + p.along * half, Math.max(on, lerp(on, y0 + reach * 1.3, here)), z, _a);
        put(_a.x + Math.sin(t * 0.13 + p.drift) * 0.3, _a.y + Math.sin(t * 0.21 + p.drift) * 0.2, _a.z, size, clamp01(s * 3.2) * 0.97, p.twist + Math.sin(t * 0.05 + p.drift) * 0.1, clamp01(0.45 + 0.55 * s) * (0.5 + 0.5 * (1 - p.up)), true);
      }
    });
    if (fair > 0.02) {
      for (const w of wisps) {
        const a = w.at + t * w.speed * 0.02;
        put(Math.cos(a) * w.dist, w.y, Math.sin(a) * w.dist, w.size, 0.62 * fair * (1 - 0.75 * (sky.dark || 0)), w.twist, 0.1, false);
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
