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
import { lambert, AIR, lean } from './kit.js';

const MAX_BLOCKS = STEEP * COLS * BLOCKS_PER_CELL;
export const MAX_PUFFS = 300; // free puffs
export const MAX_NOSE = 130; // puffs that ride the front of a slide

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

// a lump of snow carried on the slide: a rounded, knocked-about ball, shaded in its hollows
function clodGeometry() {
  // (on a phone a clod is a few pixels across: it is made of a quarter of the triangles there)
  const fine = !(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
  const geo = new THREE.IcosahedronGeometry(0.5, lean() ? 0 : fine ? 2 : 1); // (its normals are a ball's, so it is lit as a round thing)
  const p = geo.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const lump = (x, y, z) => Math.sin(x * 5.1 + 1.3) * Math.sin(y * 4.3 + 0.7) * Math.sin(z * 4.7 + 2.1) + 0.5 * Math.sin(x * 9.7 + y * 8.3 + z * 7.9);
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k); const y = p.getY(k); const z = p.getZ(k);
    const l = lump(x, y, z);
    const f = 1 + 0.22 * l;
    p.setXYZ(k, x * f, y * f * 0.78, z * f);
    const tone = 0.84 + 0.16 * Math.min(1, Math.max(0, 0.5 + l)) - 0.12 * Math.max(0, -y * 2);
    col[k * 3] = tone * 0.97; col[k * 3 + 1] = tone * 0.985; col[k * 3 + 2] = Math.min(1, tone * 1.03);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export function createSlideFx(scene, world, mass) {
  const fx = {};

  // ---- clods ---------------------------------------------------------------------
  const mesh = new THREE.InstancedMesh(clodGeometry(), lambert({ color: 0xffffff, vertexColors: true }), MAX_BLOCKS);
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
    run.front = front || run.front;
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
      // (a lump riding the slide is small beside the mass, and where it stops it is all but buried in it)
      const size = b.size * (b.atRest ? 0.5 : 0.68);
      _p.addScaledVector(_n, mass.depthAt(b.cu, b.cv) * (b.atRest ? 0.9 : 0.92) + size * (b.atRest ? (b.seed > 0.35 ? -0.85 : -0.4) : 0.1) + hop * 0.8);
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

  // where the front of a slide is (for the close look at it)
  fx.frontOf = (run) => (run.front ? surf(run.front.u, run.front.v, new THREE.Vector3()) : null);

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
  // A billow is a soft ball of powder: its edge is eaten into by a boiling noise (shade.js draws
  // the pattern), so it has no outline; it is lit from the sun's side, blue in its own shade and
  // in the heart of the cloud, and bright where the light comes through its thin edge.
  const puffMat = new THREE.ShaderMaterial({
    uniforms: {
      noise: AIR.noise,
      time: AIR.time,
      lit: { value: new THREE.Color(0xffffff) },
      shade: { value: new THREE.Color(0x8fa3cf) },
      sunView: { value: new THREE.Vector3(0, 1, 0) },
      fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 2 },
      // where the powder is drawn into a picture of its own (post.js): the depth of the scene behind it,
      // and (one pixel of that picture, the camera's near and far)
      sceneDepth: { value: null },
      layer: { value: new THREE.Vector4(1, 1, 0.3, 500) },
      layered: { value: 0 },
    },
    vertexShader: /* glsl */`
      attribute vec3 iPos;
      attribute vec4 iData; // size, cover, turn, soot
      attribute vec2 iMore; // wear (0 fresh, 1 worn away), depth in the cloud
      varying vec2 vUv;
      varying float vCover;
      varying float vSoot;
      varying float vWear;
      varying float vDeep;
      varying vec2 vTurn;
      varying vec2 vSeed;
      varying float vEdge;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vCover = iData.y;
        vSoot = iData.w;
        vWear = iMore.x;
        vDeep = iMore.y;
        vSeed = fract( iPos.xz * 0.173 + iData.x * 0.61 );
        vec4 mvPosition = viewMatrix * vec4( iPos, 1.0 );
        // a billow right at the lens would be one blank sheet: it thins as it reaches the camera,
        // and the ones behind it, which still have a shape, show through
        vCover *= smoothstep( 1.4, 5.0, - mvPosition.z );
        // a billow that is large on the screen has a wide, ragged edge: drawn as sharply as a far one
        // it would be a disc
        vEdge = clamp( iData.x * projectionMatrix[ 1 ][ 1 ] / max( 0.5, - mvPosition.z ) * 0.5, 0.16, 0.32 );
        float c = cos( iData.z );
        float s = sin( iData.z );
        vTurn = vec2( c, s );
        mvPosition.xy += vec2( c * position.x - s * position.y, s * position.x + c * position.y ) * iData.x * ${lean() ? '1.0' : '1.25'};
        gl_Position = projectionMatrix * mvPosition;
        if ( vCover < 0.003 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); // nothing to see: cost nothing
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D noise;
      uniform float time;
      uniform vec3 lit;
      uniform vec3 shade;
      uniform vec3 sunView;
      uniform sampler2D sceneDepth;
      uniform vec4 layer;
      uniform float layered;
      varying vec2 vUv;
      varying float vCover;
      varying float vSoot;
      varying float vWear;
      varying float vDeep;
      varying vec2 vTurn;
      varying vec2 vSeed;
      varying float vEdge;
      #include <common>
      #include <fog_pars_fragment>
      float billows( vec2 p ) {
        #ifdef PK_LEAN
          return texture2D( noise, p + vec2( 0.0, - time * 0.035 ) ).g;
        #else
        // (read a little soft, so the seams between billows are folds and not lines)
        return texture2D( noise, p + vec2( 0.0, - time * 0.035 ), 1.6 ).g * 0.62 + texture2D( noise, p * 2.3 + 0.37 - vec2( time * 0.05, 0.0 ), 1.2 ).g * 0.38;
        #endif
      }
      void main() {
        vec2 q = ( vUv - 0.5 ) * 2.0;
        float r2 = dot( q, q );
        if ( r2 > 1.0 ) discard;
        vec2 p = vUv * 0.36 + vSeed;
        float b = billows( p );
        #ifdef PK_LEAN
        {
          // the same billow in a few sums, for a machine that draws on its processor: one look at
          // the pattern, lit across by the sun and down into the cloud
          float thick = ( 1.0 - r2 ) * 1.3 + ( b - 0.5 ) * 1.25 - 0.28 - vWear * 1.2;
          float seen = clamp( thick * 6.25, 0.0, 1.0 ) * vCover * ( 1.0 - 0.5 * vWear );
          if ( seen < 0.004 ) discard;
          vec2 sunIn = vec2( vTurn.x * sunView.x + vTurn.y * sunView.y, - vTurn.y * sunView.x + vTurn.x * sunView.y );
          float light = clamp( 0.5 + 0.55 * dot( q, sunIn ) + 0.3 * sunView.z + ( b - 0.5 ) * 1.2, 0.0, 1.0 ) * ( 1.0 - 0.42 * vDeep );
          vec3 c = mix( mix( shade, lit, light ), shade * 1.04, vWear * 0.65 );
          gl_FragColor = vec4( mix( c, vec3( 0.05, 0.045, 0.045 ), vSoot ), seen );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        #endif
        // a ball of powder whose edge is eaten into by the billows, worn to wisps as it ages
        // (towards its rim the billows eat further in, so the rim is never an arc)
        float dens = ( 1.0 - r2 ) * 1.3 + ( b - 0.5 ) * ( 1.25 + 0.9 * r2 ) - 0.28 - vWear * 1.2;
        float cover = smoothstep( 0.0, vEdge, dens ) * vCover * ( 1.0 - smoothstep( 0.7, 1.0, r2 ) );
        if ( layered > 0.5 ) {
          // in its own picture nothing hides the powder but this: what stands in front of it, and
          // where it meets the snow it thins away instead of ending in a line
          float zs = texture2D( sceneDepth, gl_FragCoord.xy * layer.xy ).r;
          float nf = layer.z * layer.w;
          float gap = nf / ( layer.w - zs * ( layer.w - layer.z ) ) - nf / ( layer.w - gl_FragCoord.z * ( layer.w - layer.z ) );
          cover *= clamp( gap * 9.0, 0.0, 1.0 );
        }
        // powder that has hung a while is thin: what is left of it is haze in the sky's blue, not a sheet of white
        cover *= 1.0 - 0.5 * vWear;
        if ( cover < 0.004 ) discard;
        // where the sun is, and which way is up, seen in the billow's own turning frame
        vec2 sun2 = vec2( vTurn.x * sunView.x + vTurn.y * sunView.y, - vTurn.y * sunView.x + vTurn.x * sunView.y );
        vec2 up2 = vec2( vTurn.y, vTurn.x );
        // (seen from the sun's side every billow would be lit flat: there the light is taken to come from above)
        vec2 from2 = sun2 + up2 * max( 0.0, 0.75 - length( sun2 ) );
        float towards = billows( p + from2 * 0.03 );
        // lit as a ball, and each billow on it as a smaller ball; its top catches the sky
        float ball = dot( vec3( q, sqrt( max( 0.0, 1.0 - r2 ) ) ), vec3( sun2, sunView.z ) );
        float d = ball * 1.0 + ( b - towards ) * 3.2 + dot( q, up2 ) * 0.4;
        float sunlit = smoothstep( -0.3, 0.6, d );
        // low and deep in the cloud little light arrives
        sunlit *= 1.0 - 0.42 * vDeep;
        vec3 col = mix( shade, lit, sunlit );
        // the folds between billows hold shade, the thin edge lets the light through
        float fold = smoothstep( 0.22, 0.6, b );
        col = mix( mix( shade, col, 0.5 ) * 0.8, col, fold );
        col = mix( col, lit, ( 1.0 - smoothstep( 0.0, 0.2, dens ) ) * 0.2 * ( 1.0 - 0.7 * vDeep ) );
        col = mix( col, shade * 1.04, vWear * 0.65 );
        col = mix( col, vec3( 0.05, 0.045, 0.045 ), vSoot );
        gl_FragColor = vec4( col, cover );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const cloud = new THREE.Mesh(quad, puffMat);
  cloud.frustumCulled = false;
  cloud.renderOrder = 8;
  scene.add(cloud);
  fx.cloud = cloud;
  fx.cloudLight = puffMat.uniforms; // (the cut inside the powder is lit the same: post.js)

  // powder takes the colour of the light it hangs in
  fx.setLight = (sunColor, horizon, dark) => {
    puffMat.uniforms.lit.value.set(0xffffff).lerp(sunColor, 0.35).multiplyScalar(1.08 * (dark === undefined ? 1 : 1 - 0.62 * dark));
    puffMat.uniforms.shade.value.set(0xa2b2d8).lerp(horizon, 0.12).multiplyScalar(dark === undefined ? 1 : 1 - 0.6 * dark);
  };

  let cursor = 0;
  // this frame's riding puffs (kept and written over, so a slide makes no litter for the page to sweep up)
  const nose = Array.from({ length: MAX_NOSE }, () => ({ x: 0, y: 0, z: 0, size: 0, alpha: 0, rot: 0, soot: 0, wear: 0, deep: 0, d: 0 }));
  let noses = 0;
  const drawn = Array.from({ length: MAX_PUFFS }, () => ({ x: 0, y: 0, z: 0, size: 0, alpha: 0, rot: 0, soot: 0, wear: 0, deep: 0, d: 0 }));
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
  const LEAN = lean();
  function drawPuffs(camera) {
    order.length = 0;
    for (let k = 0; k < MAX_PUFFS; k++) {
      const p = puffs[k];
      if (p.life <= 0 || (LEAN && k % 3 === 2)) continue; // (a machine that draws on its processor pays for every pixel of powder: two billows in three there)
      const f = p.age / p.life;
      const fadeIn = Math.min(1, p.age / 0.14);
      const o = drawn[k];
      o.x = p.pos.x; o.y = p.pos.y; o.z = p.pos.z;
      o.size = p.size0 + (p.size1 - p.size0) * (1 - (1 - f) * (1 - f));
      o.alpha = p.alpha * fadeIn; o.rot = p.rot; o.soot = p.tint; o.wear = f * f; o.deep = p.deep;
      order.push(o);
    }
    for (let k = 0; k < noses; k++) order.push(nose[k]);
    noses = 0;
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
  const NOSE_PUFFS = 30;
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
      const count = Math.min(st.puffs.length, Math.round((7 + 5.5 * mm) * (0.5 + 0.5 * fx.detail)));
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
          if (noses < MAX_NOSE && !(LEAN && k % 3 === 2)) {
            const o = nose[noses++];
            o.x = _p.x; o.y = _p.y; o.z = _p.z; o.size = size * swell; o.alpha = alpha; o.rot = p.phase + t * p.turn; o.soot = 0; o.wear = 0; o.deep = deep;
          }
        }
      }
      if (lets) st.gone = true;
      else if (_out.speed > 0.2) st.speed = Math.max((st.speed || 0) * 0.98, _out.speed * 2.2);
    });
  };

  return fx;
}
