// Draws slides: the instanced snow blocks that follow a plan from slideplan.js
// and the powder cloud above them. Blocks that have come to rest stay where
// they are: they are the debris pile.

import * as THREE from 'three';
import { COLS, STEEP } from '../../src/rules.js';
import { surf, surfNormal } from './terrain.js';
import { BLOCKS_PER_CELL } from './slideplan.js';
import { SNOW_LOOK } from './world.js';

const MAX_BLOCKS = STEEP * COLS * BLOCKS_PER_CELL;
export const MAX_PUFFS = 150; // free puffs
export const MAX_NOSE = 50; // puffs that ride the front of a slide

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

function puffTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  // a lumpy ball: a few soft discs
  const lobes = [[64, 64, 46, 0.9], [44, 52, 30, 0.6], [86, 50, 28, 0.6], [56, 84, 30, 0.55], [84, 80, 26, 0.5], [40, 76, 20, 0.4]];
  for (const [x, y, r, a] of lobes) {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${a})`);
    grad.addColorStop(0.55, `rgba(255,255,255,${a * 0.5})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export function createSlideFx(scene, world) {
  const fx = {};

  // ---- blocks -------------------------------------------------------------------
  const geo = new THREE.BoxGeometry(1, 0.72, 0.9);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX_BLOCKS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  for (let k = 0; k < MAX_BLOCKS; k++) mesh.setColorAt(k, _c.set(0xffffff));

  let used = 0; // instance slots handed out
  const active = []; // plans still moving
  fx.resting = []; // blocks at rest per cell, for stacking the next pile
  fx.restingBlocks = []; // every block lying on the mountain: { cell, u, v }
  fx.moving = 0; // blocks in motion this frame
  fx.movingMass = 0; // the same in cells of snow, weighted by speed
  fx.front = null; // { u, v, speed } of the leading moving block

  function placeBlock(b, v, u, speed, dist, slot, settle) {
    surf(u, v, _p);
    surfNormal(u, v, _n);
    const fast = Math.min(1, speed / 2.2);
    const hop = Math.abs(Math.sin(dist * (5 + b.seed * 4) + b.seed * 20)) * (0.12 + 0.55 * b.seed * fast) * fast;
    _p.addScaledVector(_n, b.rest.lift * settle + b.size * 0.42 * (1 - settle) + hop);
    // it rolls as far as it has travelled, so it stops turning when it stops
    _axis.set(1, (b.seed - 0.5) * 0.9, (b.seed * 7 % 1 - 0.5) * 0.9).normalize();
    _q.setFromAxisAngle(_axis, dist * (2.4 + b.seed * 2.5) + b.seed * 6.28);
    _q2.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _n);
    _q.premultiply(_q2);
    _s.setScalar(b.size);
    _m.compose(_p, _q, _s);
    mesh.setMatrixAt(slot, _m);
  }

  // Start drawing a plan. `onRelease(cell)` is called when a cell's slab breaks up.
  fx.begin = (plan, onRelease) => {
    const run = { plan, onRelease, slots: used, released: new Set(), done: false, puffDebt: 0 };
    for (const b of plan.blocks) {
      const slot = used++;
      b.slot = slot;
      b.atRest = false;
      mesh.setMatrixAt(slot, HIDDEN);
      const tint = SNOW_LOOK[b.state].color;
      mesh.setColorAt(slot, _c.set(0xffffff).lerp(_c2.set(tint), 0.05 + b.seed * 0.06));
    }
    mesh.count = used;
    mesh.instanceColor.needsUpdate = true;
    active.push(run);
    return run;
  };

  fx.update = (run, t, dt) => {
    const plan = run.plan;
    let moving = 0;
    let mass = 0;
    let front = null;
    for (const cell of plan.released) {
      if (!run.released.has(cell) && t >= plan.rel[cell]) { run.released.add(cell); if (run.onRelease) run.onRelease(cell); }
    }
    for (const b of plan.blocks) {
      if (b.atRest || t < plan.rel[b.origin]) continue;
      b.curve(t, _out);
      const v = _out.v;
      const speed = _out.speed;
      // where it is across the lane: between this knot's place and the next
      const u = b.us[_out.seg] + (b.us[_out.seg + 1] - b.us[_out.seg]) * (_out.f * _out.f * (3 - 2 * _out.f));
      const settle = t >= b.t1 ? 1 : Math.max(0, 1 - (b.rest.v - v) * 2.5);
      placeBlock(b, v, u, speed, v - b.v0, b.slot, settle);
      if (t >= b.t1) {
        b.atRest = true;
        if (!b.rest.off) { fx.resting[b.rest.cell] = (fx.resting[b.rest.cell] || 0) + 1; }
        fx.restingBlocks.push({ cell: b.rest.cell, u: b.rest.u, v: b.rest.v });
        continue;
      }
      if (speed > 0.15) {
        moving += 1;
        mass += Math.min(1, speed / 2);
        if (!front || v > front.v) front = { u, v, speed };
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    run.moving = moving;
    run.mass = mass / BLOCKS_PER_CELL;
    run.front = front;
    run.done = t > plan.end + 0.05;
    return run;
  };

  fx.finish = (run) => {
    // make sure every block is exactly at rest, then let the run go
    fx.update(run, run.plan.end + 10, 0);
    const k = active.indexOf(run);
    if (k >= 0) active.splice(k, 1);
  };

  fx.reset = () => {
    used = 0;
    mesh.count = 0;
    active.length = 0;
    fx.resting = [];
    fx.restingBlocks = [];
    for (let k = 0; k < MAX_PUFFS; k++) puffs[k].life = 0;
    for (const m of shadows) { m.visible = false; m.material.opacity = 0; }
    alive = 0;
    drawPuffs();
  };

  // ---- powder --------------------------------------------------------------------
  const puffs = Array.from({ length: MAX_PUFFS }, () => ({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), age: 0, life: 0, size0: 1, size1: 2, alpha: 0.5, rot: 0, spin: 0, tint: 0, drag: 1 }));
  let alive = 0;
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const iPos = new THREE.InstancedBufferAttribute(new Float32Array((MAX_PUFFS + MAX_NOSE) * 3), 3);
  const iData = new THREE.InstancedBufferAttribute(new Float32Array((MAX_PUFFS + MAX_NOSE) * 4), 4);
  iPos.setUsage(THREE.DynamicDrawUsage);
  iData.setUsage(THREE.DynamicDrawUsage);
  quad.setAttribute('iPos', iPos);
  quad.setAttribute('iData', iData);
  quad.instanceCount = 0;
  const puffMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: puffTexture() }, lit: { value: new THREE.Color(0xffffff) }, shade: { value: new THREE.Color(0xb9c8e6) } },
    vertexShader: `
      attribute vec3 iPos;
      attribute vec4 iData; // size, alpha, turn, soot
      varying vec2 vUv;
      varying float vAlpha;
      varying float vSoot;
      varying float vUp;
      void main() {
        vUv = uv;
        vAlpha = iData.y;
        vSoot = iData.w;
        vec4 mv = viewMatrix * vec4(iPos, 1.0);
        float c = cos(iData.z);
        float s = sin(iData.z);
        vec2 corner = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
        vUp = corner.y;
        mv.xy += corner * iData.x;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D map;
      uniform vec3 lit;
      uniform vec3 shade;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vSoot;
      varying float vUp;
      void main() {
        float a = texture2D(map, vUv).a * vAlpha;
        if (a < 0.004) discard;
        vec3 col = mix(shade, lit, smoothstep(-0.5, 0.32, vUp + (vUv.x - 0.5) * 0.35));
        col = mix(col, vec3(0.09, 0.08, 0.08), vSoot);
        gl_FragColor = vec4(col, a);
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
    puffMat.uniforms.lit.value.set(0xffffff).lerp(sunColor, 0.35);
    puffMat.uniforms.shade.value.set(0x7388b8).lerp(horizon, 0.2);
  };

  let cursor = 0;
  const nose = []; // this frame's riding puffs: { x, y, z, size, alpha, rot }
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
  };

  function drawPuffs() {
    let n = 0;
    for (const p of puffs) {
      if (p.life <= 0) continue;
      const f = p.age / p.life;
      iPos.setXYZ(n, p.pos.x, p.pos.y, p.pos.z);
      const fadeIn = Math.min(1, p.age / 0.18);
      const fadeOut = 1 - f * f;
      iData.setXYZW(n, p.size0 + (p.size1 - p.size0) * (1 - (1 - f) * (1 - f)), p.alpha * fadeIn * fadeOut, p.rot, p.tint);
      n += 1;
    }
    for (const p of nose) {
      if (n >= MAX_PUFFS + MAX_NOSE) break;
      iPos.setXYZ(n, p.x, p.y, p.z);
      iData.setXYZW(n, p.size, p.alpha, p.rot, 0);
      n += 1;
    }
    nose.length = 0;
    quad.instanceCount = n;
    alive = n;
    iPos.needsUpdate = true;
    iData.needsUpdate = true;
  }

  fx.updatePuffs = (dt) => {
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
    drawPuffs();
  };
  fx.puffsAlive = () => alive;

  // the powder a moving slide throws up: more of it, and bigger, the more snow is moving
  const _vel = new THREE.Vector3();
  fx.emitFromRun = (run, t, dt, rand) => {
    if (!run.moving) return;
    const plan = run.plan;
    const rate = Math.min(30, 5 + run.mass * 8); // puffs a second
    run.puffDebt += rate * dt;
    let guard = 0;
    while (run.puffDebt >= 1 && guard++ < 6) {
      run.puffDebt -= 1;
      // pick a moving block, leaning towards the front
      let pick = null;
      for (let tries = 0; tries < 6; tries++) {
        const b = plan.blocks[Math.floor(rand() * plan.blocks.length)];
        if (b.atRest || t < b.t0 || t > b.t1) continue;
        b.curve(t, _out);
        if (_out.speed < 0.4) continue;
        if (!pick || _out.v > pick.v) pick = { v: _out.v, speed: _out.speed, u: b.us[_out.seg] + (b.us[_out.seg + 1] - b.us[_out.seg]) * _out.f };
      }
      if (!pick) continue;
      surf(pick.u, pick.v, _p);
      surf(pick.u, pick.v + 0.3, _vel).sub(_p).normalize().multiplyScalar(pick.speed * 2.25 * 0.55);
      _p.y += 0.3 + rand() * 0.6;
      const big = 1 + Math.min(1.1, run.mass * 0.3);
      fx.puff(_p, _vel, { life: 1.7 + rand() * 1.2, size0: 0.9 * big, size1: Math.min(5.6, (2.4 + rand() * 1.4) * big), alpha: 0.62 + 0.2 * Math.min(1, run.mass / 3), drag: 0.9, rise: 0.5 + rand() * 0.6 });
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
  const shadows = Array.from({ length: 3 }, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, color: 0x24345f, transparent: true, opacity: 0, depthWrite: false }));
    m.renderOrder = 4;
    m.visible = false;
    scene.add(m);
    return m;
  });
  fx.fadeShadows = (dt) => { for (const m of shadows) if (m.visible && !m.userData.held) { m.material.opacity -= dt * 0.35; if (m.material.opacity <= 0) m.visible = false; } else m.userData.held = false; };
  fx.updateCloud = (run, t, rand) => {
    const plan = run.plan;
    run.noses = run.noses || plan.tongues.map(() => ({ gone: false, puffs: Array.from({ length: 24 }, (_, k) => ({ lat: rand() * 2 - 1, back: Math.pow(rand(), 1.4), h: 0.35 + rand() * 0.65, size: 0.8 + rand() * 0.5, phase: rand() * 6.28, turn: (rand() - 0.5) * 1.6, order: k })) }));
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
      const count = Math.min(st.puffs.length, Math.round(6 + 4.5 * mm));
      const lets = tongue.stops ? t >= plan.top[tongue.last] + plan.stopDur[tongue.last] * 0.22 : t >= tongue.tStop - 0.25;
      surf(u, v, _p);
      surf(u, v + 0.3, _dir).sub(_p).normalize();
      const shadow = shadows[ti % shadows.length];
      if (!lets) {
        surfNormal(u, v - 0.3, _n);
        shadow.position.copy(surf(u, v - 0.35, _p)).addScaledVector(_n, 0.09);
        shadow.lookAt(_p.copy(shadow.position).add(_n));
        shadow.scale.set(2.0 + 0.45 * mm, 2.4 + 0.7 * mm, 1);
        shadow.material.opacity = Math.min(0.42, 0.16 + 0.07 * mm) * grown;
        shadow.visible = true;
        shadow.userData.held = true;
      }
      for (let k = 0; k < count; k++) {
        const p = st.puffs[k];
        const back = p.back * (0.7 + 0.28 * mm);
        const uu = u + p.lat * (0.26 + 0.06 * mm);
        const vv = v + 0.3 - back + Math.sin(t * 2.6 + p.phase) * 0.08;
        surf(uu, vv, _p);
        const size = p.size * (1.25 + 0.42 * mm) * (0.4 + 0.6 * grown);
        _p.y += size * 0.3 + p.h * (0.3 + 0.36 * mm) * (1 - 0.5 * Math.abs(p.lat)) * grown;
        const alpha = (0.5 + 0.1 * Math.min(4, mm)) * grown;
        if (lets) {
          // let go: carry on down the fall line, slowing, spreading, thinning
          const speed = Math.max(1.6, st.speed || 2) * (0.75 + rand() * 0.6);
          fx.puff(_p, _vel.copy(_dir).multiplyScalar(speed).setY(_dir.y * speed + 0.3), { life: 2.2 + rand() * 1.4, size0: size, size1: size * (1.6 + rand() * 0.5), alpha, drag: 0.7, rise: 0.25 + rand() * 0.4 });
        } else {
          nose.push({ x: _p.x, y: _p.y, z: _p.z, size, alpha, rot: p.phase + t * p.turn });
        }
      }
      if (lets) st.gone = true;
      else if (_out.speed > 0.2) st.speed = Math.max((st.speed || 0) * 0.98, _out.speed * 2.2);
    });
  };

  return fx;
}
