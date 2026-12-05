// Draws slides. Every block of a plan (slideplan.js) is a share of the slide's
// snow: it is poured into the snow mass (snowmass.js), which draws the slide as
// one moving surface, and it is drawn itself as a small clod riding on top.
// Above the snow hangs the powder cloud: lumpy billboards lit from the sun's
// side, drawn back to front so near billows cover far ones.

import * as THREE from 'three';
import { COLS, STEEP } from '../../src/rules.js';
import { surf, surfNormal } from './terrain.js';
import { BLOCKS_PER_CELL } from './slideplan.js';
import { SNOW_LOOK } from './world.js';

const MAX_BLOCKS = STEEP * COLS * BLOCKS_PER_CELL;
export const MAX_PUFFS = 220; // free puffs
export const MAX_NOSE = 64; // puffs that ride the front of a slide

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _axis = new THREE.Vector3();
const _c = new THREE.Color();
const _c2 = new THREE.Color();
const _out = {};
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

// A billow: several round lobes. The texture holds the surface normal (r, g),
// the height (b) and the cover (a), so the shader can light it like a solid thing.
function puffTexture() {
  const S = 128;
  const lobes = [[0.5, 0.5, 0.34], [0.31, 0.42, 0.22], [0.7, 0.4, 0.21], [0.4, 0.7, 0.22], [0.67, 0.66, 0.21], [0.27, 0.62, 0.15], [0.54, 0.26, 0.17], [0.8, 0.54, 0.13]];
  const H = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let h = 0;
      for (const [cx, cy, r] of lobes) {
        const d2 = ((x / S - cx) ** 2 + (y / S - cy) ** 2) / (r * r);
        if (d2 < 1) h = Math.max(h, Math.sqrt(1 - d2) * (0.45 + 0.55 * (r / 0.34)));
      }
      H[y * S + x] = h;
    }
  }
  const data = new Uint8Array(S * S * 4);
  const at = (x, y) => H[Math.min(S - 1, Math.max(0, y)) * S + Math.min(S - 1, Math.max(0, x))];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const h = H[y * S + x];
      const nx = (at(x - 2, y) - at(x + 2, y)) * 7;
      const ny = (at(x, y - 2) - at(x, y + 2)) * 7;
      const len = Math.hypot(nx, ny, 1);
      const k = (y * S + x) * 4;
      data[k] = Math.round((nx / len * 0.5 + 0.5) * 255);
      data[k + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
      data[k + 2] = Math.round(Math.min(1, h) * 255);
      data[k + 3] = Math.round(Math.min(1, h / 0.4) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// a clod of snow: a knocked-about ball, flat faces
function clodGeometry() {
  const geo = new THREE.IcosahedronGeometry(0.5, 0);
  const p = geo.getAttribute('position');
  const seen = new Map();
  for (let k = 0; k < p.count; k++) {
    const key = `${p.getX(k).toFixed(3)},${p.getY(k).toFixed(3)},${p.getZ(k).toFixed(3)}`;
    if (!seen.has(key)) { const h = Math.sin(seen.size * 12.9898) * 43758.5453; seen.set(key, 0.74 + 0.5 * (h - Math.floor(h))); }
    const f = seen.get(key);
    p.setXYZ(k, p.getX(k) * f, p.getY(k) * f * 0.8, p.getZ(k) * f);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createSlideFx(scene, world, mass) {
  const fx = {};

  // ---- clods ---------------------------------------------------------------------
  const mesh = new THREE.InstancedMesh(clodGeometry(), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), MAX_BLOCKS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  for (let k = 0; k < MAX_BLOCKS; k++) mesh.setColorAt(k, _c.set(0xffffff));

  // how much powder to draw, 1 for all of it: the page turns it down on a device that cannot keep up
  fx.detail = 1;
  let used = 0; // instance slots handed out
  const active = []; // plans still moving
  fx.restingBlocks = []; // every block lying on the mountain: { cell, u, v }
  fx.clods = mesh;

  // Start drawing a plan. `onRelease(cell)` is called when a cell's slab breaks up.
  fx.begin = (plan, onRelease) => {
    if (used + plan.blocks.length > MAX_BLOCKS) used = 0; // yesterday's clods are long snowed in
    const run = { plan, onRelease, slots: used, released: new Set(), done: false, puffDebt: 0, moving: 0, mass: 0 };
    for (const b of plan.blocks) {
      const slot = used++;
      b.slot = slot;
      b.atRest = false;
      b.live = false;
      mesh.setMatrixAt(slot, HIDDEN);
      const tint = SNOW_LOOK[b.state].color;
      mesh.setColorAt(slot, _c.set(0xffffff).lerp(_c2.set(tint), 0.04 + b.seed * 0.05));
    }
    mesh.count = Math.max(mesh.count, used);
    mesh.instanceColor.needsUpdate = true;
    active.push(run);
    return run;
  };

  // Where every block is at time t; its snow goes into the mass.
  fx.update = (run, t) => {
    const plan = run.plan;
    let moving = 0;
    let weight = 0;
    let front = null;
    for (const cell of plan.released) {
      if (!run.released.has(cell) && t >= plan.rel[cell]) { run.released.add(cell); if (run.onRelease) run.onRelease(cell); }
    }
    for (const b of plan.blocks) {
      if (b.atRest || t < plan.rel[b.origin]) continue;
      b.live = true;
      b.curve(t, _out);
      b.cv = _out.v;
      b.cs = _out.speed;
      // where it is across the lane: between this knot's place and the next
      b.cu = b.us[_out.seg] + (b.us[_out.seg + 1] - b.us[_out.seg]) * (_out.f * _out.f * (3 - 2 * _out.f));
      // a moving slide is a tongue: its middle leads and its edges hang back. At rest it lies where the plan put it.
      const off = (b.cu - Math.floor(b.cu) - 0.5) * 2;
      b.cv -= 0.42 * off * off * Math.min(1, b.cs / 1.2) * Math.min(1, (b.cv - b.v0) / 0.8);
      if (t >= b.t1) {
        b.atRest = true;
        b.cs = 0;
        mass.settle(b.cu, b.cv, 1);
        fx.restingBlocks.push({ cell: b.rest.cell, u: b.rest.u, v: b.rest.v });
        b.place = true;
        continue;
      }
      mass.flow(b.cu, b.cv, 1);
      if (b.cs > 0.15) {
        moving += 1;
        weight += Math.min(1, b.cs / 2);
        if (!front || b.cv > front.v) front = { u: b.cu, v: b.cv, speed: b.cs };
      }
    }
    run.moving = moving;
    run.mass = weight / BLOCKS_PER_CELL;
    run.front = front;
    run.done = t > plan.end + 0.05;
    return run;
  };

  // Put the clods on the snow, once the mass has been laid for this frame.
  fx.place = (run) => {
    for (const b of run.plan.blocks) {
      if (!b.live || (b.atRest && !b.place)) continue;
      b.place = false;
      surf(b.cu, b.cv, _p);
      surfNormal(b.cu, b.cv, _n);
      const fast = Math.min(1, b.cs / 2.2);
      const dist = b.cv - b.v0;
      // it rides on the moving snow and hops as it goes; at rest it lies half sunk in the pile
      const hop = Math.abs(Math.sin(dist * (5 + b.seed * 4) + b.seed * 20)) * (0.05 + 0.3 * b.seed * fast) * fast;
      const size = b.size * (b.atRest ? 0.8 : 1);
      _p.addScaledVector(_n, mass.depthAt(b.cu, b.cv) * (b.atRest ? 0.86 : 0.92) + size * (b.atRest ? 0.05 : 0.2) + hop);
      // it rolls as far as it has travelled, so it stops turning when it stops
      _axis.set(1, (b.seed - 0.5) * 0.9, ((b.seed * 7) % 1 - 0.5) * 0.9).normalize();
      _q.setFromAxisAngle(_axis, dist * (2.4 + b.seed * 2.5) + b.seed * 6.28);
      _q2.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _n);
      _q.premultiply(_q2);
      _s.setScalar(size);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(b.slot, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  fx.finish = (run) => {
    // make sure every block is exactly at rest, then let the run go
    fx.update(run, run.plan.end + 10);
    run.settled = true;
    const k = active.indexOf(run);
    if (k >= 0) active.splice(k, 1);
  };

  // Draw one clod and one billow that cannot be seen (or stop doing so): the page does this once
  // before play, so the first slide does not wait for its shaders.
  fx.warm = (on) => {
    mesh.count = on ? 1 : 0;
    mesh.setMatrixAt(0, HIDDEN);
    mesh.instanceMatrix.needsUpdate = true;
    iPos.setXYZ(0, 0, -1000, 0);
    iData.setXYZW(0, 1, 0, 0, 0);
    iPos.needsUpdate = true;
    iData.needsUpdate = true;
    quad.instanceCount = on ? 1 : 0;
  };

  // clear the clods (the night snows them in) and the powder
  fx.reset = () => {
    used = 0;
    mesh.count = 0;
    active.length = 0;
    fx.restingBlocks = [];
    for (let k = 0; k < MAX_PUFFS; k++) puffs[k].life = 0;
    for (const m of shadows) { m.visible = false; m.material.opacity = 0; }
    alive = 0;
    drawPuffs(null);
  };
  // ---- powder --------------------------------------------------------------------
  const puffs = Array.from({ length: MAX_PUFFS }, () => ({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), age: 0, life: 0, size0: 1, size1: 2, alpha: 0.5, rot: 0, spin: 0, tint: 0, drag: 1, rise: 0 }));
  let alive = 0;
  const TOTAL = MAX_PUFFS + MAX_NOSE;
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const iPos = new THREE.InstancedBufferAttribute(new Float32Array(TOTAL * 3), 3);
  const iData = new THREE.InstancedBufferAttribute(new Float32Array(TOTAL * 4), 4);
  const iMore = new THREE.InstancedBufferAttribute(new Float32Array(TOTAL * 2), 2);
  iPos.setUsage(THREE.DynamicDrawUsage);
  iData.setUsage(THREE.DynamicDrawUsage);
  iMore.setUsage(THREE.DynamicDrawUsage);
  quad.setAttribute('iPos', iPos);
  quad.setAttribute('iData', iData);
  quad.setAttribute('iMore', iMore);
  quad.instanceCount = 0;
  const puffMat = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: puffTexture() },
      lit: { value: new THREE.Color(0xffffff) },
      shade: { value: new THREE.Color(0x8fa3cf) },
      sunView: { value: new THREE.Vector3(0, 1, 0) },
    },
    vertexShader: `
      attribute vec3 iPos;
      attribute vec4 iData; // size, cover, turn, soot
      attribute vec2 iMore; // wear (0 fresh, 1 worn away), depth in the cloud
      varying vec2 vUv;
      varying float vCover;
      varying float vSoot;
      varying float vWear;
      varying float vDeep;
      varying vec2 vTurn;
      void main() {
        vUv = uv;
        vCover = iData.y;
        vSoot = iData.w;
        vWear = iMore.x;
        vDeep = iMore.y;
        vec4 mv = viewMatrix * vec4(iPos, 1.0);
        // a billow right at the lens would be one blank sheet: it thins as it reaches the camera,
        // and the ones behind it, which still have a shape, show through
        vCover *= smoothstep(1.4, 5.0, -mv.z);
        float c = cos(iData.z);
        float s = sin(iData.z);
        vTurn = vec2(c, s);
        mv.xy += vec2(c * position.x - s * position.y, s * position.x + c * position.y) * iData.x;
        gl_Position = projectionMatrix * mv;
        if (vCover < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // nothing to see: cost nothing
      }`,
    fragmentShader: `
      uniform sampler2D map;
      uniform vec3 lit;
      uniform vec3 shade;
      uniform vec3 sunView;
      varying vec2 vUv;
      varying float vCover;
      varying float vSoot;
      varying float vWear;
      varying float vDeep;
      varying vec2 vTurn;
      void main() {
        vec4 t = texture2D(map, vUv);
        // it wears away from its thin edges inwards, so an old billow breaks into wisps
        float cover = smoothstep(vWear * 0.8, vWear * 0.8 + 0.2, t.b) * t.a * vCover;
        if (cover < 0.006) discard;
        // the lobes are lit as rounded things, but softly: it is a cloud, not a heap of balls
        vec2 nt = (t.rg * 2.0 - 1.0) * 0.72;
        // the whole billow is a ball too: its own roundness under the lobes
        vec2 ball = (vUv - 0.5) * 1.1;
        nt = nt * 0.75 + ball * 0.6;
        vec3 n = vec3(vTurn.x * nt.x - vTurn.y * nt.y, vTurn.y * nt.x + vTurn.x * nt.y, 0.0);
        n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
        float d = dot(n, sunView);
        float sunlit = smoothstep(-0.55, 0.85, d);
        // low and deep in the cloud little light arrives
        sunlit *= 1.0 - 0.7 * vDeep;
        vec3 col = mix(shade, lit, sunlit);
        // the folds between lobes are darker
        col *= mix(0.88, 1.0, smoothstep(0.1, 0.7, t.b));
        cover *= smoothstep(0.5, 0.3, length(vUv - 0.5));
        col = mix(col, vec3(0.09, 0.08, 0.08), vSoot);
        gl_FragColor = vec4(col, cover);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const cloud = new THREE.Mesh(quad, puffMat);
  cloud.frustumCulled = false;
  cloud.renderOrder = 8;
  scene.add(cloud);
  fx.cloud = cloud;

  // powder takes the colour of the light it hangs in
  fx.setLight = (sunColor, horizon) => {
    puffMat.uniforms.lit.value.set(0xffffff).lerp(sunColor, 0.3);
    puffMat.uniforms.shade.value.set(0x6f84b8).lerp(horizon, 0.22);
  };

  let cursor = 0;
  const nose = []; // this frame's riding puffs
  fx.puff = (pos, vel, o = {}) => {
    // reuse the oldest slot when the pool is full
    let slot = -1;
    for (let k = 0; k < MAX_PUFFS; k++) { const idx = (cursor + k) % MAX_PUFFS; if (puffs[idx].life <= 0) { slot = idx; break; } }
    if (slot < 0) {
      let worst = -1;
      for (let k = 0; k < MAX_PUFFS; k++) { const f = puffs[k].age / puffs[k].life; if (f > worst) { worst = f; slot = k; } }
    }
    cursor = (slot + 1) % MAX_PUFFS;
    const p = puffs[slot];
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.age = 0;
    p.life = o.life ?? 2;
    p.size0 = o.size0 ?? 0.8;
    p.size1 = o.size1 ?? 2.6;
    p.alpha = o.alpha ?? 0.6;
    p.rot = Math.random() * 6.28;
    p.spin = (Math.random() - 0.5) * 0.5;
    p.tint = o.soot ?? 0;
    p.drag = o.drag ?? 1.2;
    p.rise = o.rise ?? 0.35;
    p.deep = o.deep ?? 0;
  };

  // back to front, so a near billow covers a far one
  const order = [];
  const _eye = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  function drawPuffs(camera) {
    order.length = 0;
    for (const p of puffs) {
      if (p.life <= 0) continue;
      const f = p.age / p.life;
      const fadeIn = Math.min(1, p.age / 0.14);
      order.push({ x: p.pos.x, y: p.pos.y, z: p.pos.z, size: p.size0 + (p.size1 - p.size0) * (1 - (1 - f) * (1 - f)), alpha: p.alpha * fadeIn, rot: p.rot, soot: p.tint, wear: f * f, deep: p.deep });
    }
    for (const p of nose) if (order.length < TOTAL) order.push(p);
    nose.length = 0;
    if (camera) {
      camera.getWorldPosition(_eye);
      camera.getWorldDirection(_fwd);
      for (const o of order) o.d = (o.x - _eye.x) * _fwd.x + (o.y - _eye.y) * _fwd.y + (o.z - _eye.z) * _fwd.z;
      order.sort((a, b) => b.d - a.d);
      puffMat.uniforms.sunView.value.copy(world.sunDir).transformDirection(camera.matrixWorldInverse);
    }
    let n = 0;
    for (const o of order) {
      iPos.setXYZ(n, o.x, o.y, o.z);
      iData.setXYZW(n, o.size, o.alpha, o.rot, o.soot);
      iMore.setXY(n, o.wear, o.deep);
      n += 1;
    }
    quad.instanceCount = n;
    alive = n;
    iPos.needsUpdate = true;
    iData.needsUpdate = true;
    iMore.needsUpdate = true;
  }

  fx.updatePuffs = (dt, camera) => {
    fx.fadeShadows(dt);
    for (const p of puffs) {
      if (p.life <= 0) continue;
      p.age += dt;
      if (p.age >= p.life) { p.life = 0; continue; }
      const k = Math.exp(-p.drag * dt);
      p.vel.multiplyScalar(k);
      p.pos.addScaledVector(p.vel, dt);
      p.pos.y += p.rise * dt;
      p.rot += p.spin * dt;
    }
    drawPuffs(camera);
  };
  fx.puffsAlive = () => alive;

  // the powder a moving slide throws up along its length: more, bigger and higher the more snow is moving
  const _vel = new THREE.Vector3();
  fx.emitFromRun = (run, t, dt, rand) => {
    if (!run.moving) return;
    const plan = run.plan;
    const rate = Math.min(18, 3 + run.mass * 6) * fx.detail; // puffs a second
    run.puffDebt += rate * dt;
    let guard = 0;
    while (run.puffDebt >= 1 && guard++ < 6) {
      run.puffDebt -= 1;
      // pick a moving block, leaning towards the front
      let pick = null;
      for (let tries = 0; tries < 2; tries++) {
        const b = plan.blocks[Math.floor(rand() * plan.blocks.length)];
        if (!b.live || b.atRest || b.cs < 0.4) continue;
        if (!pick || b.cv > pick.cv) pick = b;
      }
      if (!pick) continue;
      surf(pick.cu, pick.cv, _p);
      surf(pick.cu, pick.cv + 0.3, _vel).sub(_p).normalize().multiplyScalar(pick.cs * 2.25 * 0.5);
      // the trail of the slide: thin enough that the snow can be seen moving under it
      const big = 0.7 + Math.min(1.5, run.mass * 0.4);
      const high = rand();
      _p.y += 0.2 + high * (0.3 + 0.5 * big);
      fx.puff(_p, _vel, { life: 1.0 + rand() * 0.9 + 0.3 * big, size0: 0.55 * big, size1: Math.min(5, (1.3 + rand() * 1.5) * big), alpha: 0.5 + 0.2 * rand(), drag: 1.0, rise: 0.4 + rand() * 0.8, deep: 0.75 * (1 - high) });
    }
  };

  // The powder cloud that rides the front of each tongue: it grows with the
  // slide, and when the snow stops it lets go and rolls on by itself.
  const _dir = new THREE.Vector3();
  // a soft shadow on the snow under each cloud, so it reads as something heavy
  const shadowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.6, 'rgba(255,255,255,0.55)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const shadows = Array.from({ length: 5 }, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, color: 0x24345f, transparent: true, opacity: 0, depthWrite: false }));
    m.renderOrder = 4;
    m.visible = false;
    scene.add(m);
    return m;
  });
  fx.fadeShadows = (dt) => { for (const m of shadows) if (m.visible && !m.userData.held) { m.material.opacity -= dt * 0.35; if (m.material.opacity <= 0) m.visible = false; } else m.userData.held = false; };
  const NOSE_PUFFS = 18;
  fx.updateCloud = (run, t, rand) => {
    const plan = run.plan;
    // each billow of a nose: where it sits across (lat), how far back (back) and how high (h) in the cloud
    run.noses = run.noses || plan.tongues.map(() => ({ gone: false, puffs: Array.from({ length: NOSE_PUFFS }, (_, k) => ({ lat: rand() * 2 - 1, back: Math.pow(rand(), 1.3), h: Math.pow(rand(), 0.8), size: 0.75 + rand() * 0.55, phase: rand() * 6.28, turn: (rand() - 0.5) * 1.2, order: k })) }));
    run.frontSpeed = 0;
    plan.tongues.forEach((tongue, ti) => {
      const st = run.noses[ti];
      if (t < tongue.ts[0]) return;
      tongue.curve(t, _out);
      run.frontSpeed = Math.max(run.frontSpeed, _out.speed);
      if (st.gone) return;
      const seg = Math.min(_out.seg, tongue.us.length - 2);
      const cell = tongue.cells[Math.min(_out.seg, tongue.cells.length - 1)];
      const m = Math.max(1, plan.log.flow[cell]);
      const v = _out.v;
      const u = tongue.us[seg] + (tongue.us[seg + 1] - tongue.us[seg]) * _out.f;
      const grown = Math.min(1, (t - tongue.ts[0]) / 0.7);
      st.m = Math.max(st.m || 0, m) * 0.999 + m * 0.001; // it does not thin out the moment the slide shrinks
      const mm = Math.max(m, (st.m || m) * 0.8);
      const count = Math.min(st.puffs.length, Math.round((4 + 3.5 * mm) * (0.5 + 0.5 * fx.detail)));
      const lets = tongue.stops ? t >= plan.top[tongue.last] + plan.stopDur[tongue.last] * 0.22 : t >= tongue.tStop - 0.25;
      surf(u, v, _p);
      surf(u, v + 0.3, _dir).sub(_p).normalize();
      const shadow = shadows[ti % shadows.length];
      if (!lets) {
        surfNormal(u, v - 0.3, _n);
        shadow.position.copy(surf(u, v - 0.75, _p)).addScaledVector(_n, 0.09);
        shadow.lookAt(_p.copy(shadow.position).add(_n));
        shadow.scale.set(2.0 + 0.45 * mm, 2.4 + 0.7 * mm, 1);
        shadow.material.opacity = Math.min(0.3, 0.12 + 0.05 * mm) * grown;
        shadow.visible = true;
        shadow.userData.held = true;
      }
      for (let k = 0; k < count; k++) {
        const p = st.puffs[k];
        // the wall of the cloud: small bright billows low at the front, big ones boiling up behind
        const back = p.back * (0.6 + 0.3 * mm);
        const uu = u + p.lat * (0.26 + 0.06 * mm);
        // the cloud boils up behind the leading edge: the toe of the dense snow stays in view under it
        const vv = v - 0.22 - back + Math.sin(t * 2.6 + p.phase) * 0.07;
        surf(uu, vv, _p);
        const size = p.size * (0.56 + 0.37 * mm) * (0.65 + 0.8 * p.back + 0.4 * p.h) * (0.4 + 0.6 * grown);
        const swell = 1 + 0.08 * Math.sin(t * 3.1 + p.phase * 2);
        _p.y += size * 0.28 + p.h * (0.15 + 0.46 * mm) * (0.4 + 0.6 * p.back) * (1 - 0.4 * Math.abs(p.lat)) * grown;
        const alpha = (0.8 + 0.16 * Math.min(1, (mm - 1) / 2)) * grown;
        // dark at its foot and in its heart, bright along the top
        const deep = Math.min(1, 0.95 * (1 - p.h) * (0.45 + 0.55 * p.back));
        if (lets) {
          // let go: carry on down the fall line, slowing, spreading, thinning
          const speed = Math.max(1.6, st.speed || 2) * (0.75 + rand() * 0.6);
          fx.puff(_p, _vel.copy(_dir).multiplyScalar(speed).setY(_dir.y * speed + 0.3), { life: 1.3 + 0.35 * mm + rand() * 1.2, size0: size, size1: size * (1.6 + rand() * 0.6), alpha, drag: 0.7, rise: 0.25 + rand() * 0.45, deep });
        } else {
          nose.push({ x: _p.x, y: _p.y, z: _p.z, size: size * swell, alpha, rot: p.phase + t * p.turn, soot: 0, wear: 0, deep });
        }
      }
      if (lets) st.gone = true;
      else if (_out.speed > 0.2) st.speed = Math.max((st.speed || 0) * 0.98, _out.speed * 2.2);
    });
  };

  return fx;
}
