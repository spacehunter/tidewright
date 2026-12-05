// Fine snow in the air: what a charge throws out, the spray off the front of a
// slide, and the spindrift the wind pulls off the crest before a storm. Small soft
// points that fly, fall and fade; one draw call, a fixed number of them.

import * as THREE from 'three';

export const MAX_SPRAY = 420;

export function createSpray(scene) {
  const spray = {};
  const pos = new Float32Array(MAX_SPRAY * 3);
  const data = new Float32Array(MAX_SPRAY * 2); // size, how much of it is left (1 to 0)
  const parts = Array.from({ length: MAX_SPRAY }, () => ({ life: 0, age: 0, vx: 0, vy: 0, vz: 0, size: 1, gravity: 0, drag: 0 }));
  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3);
  const aData = new THREE.BufferAttribute(data, 2);
  aPos.setUsage(THREE.DynamicDrawUsage);
  aData.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos);
  geo.setAttribute('data', aData);
  const mat = new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color(0xffffff) }, scale: { value: 600 } },
    vertexShader: `
      attribute vec2 data;
      uniform float scale;
      varying float vLeft;
      void main() {
        vLeft = data.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = data.x * scale / max(0.5, -mv.z);
        gl_Position = projectionMatrix * mv;
        if (data.y <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 tint;
      varying float vLeft;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = (1.0 - smoothstep(0.35, 1.0, d)) * min(1.0, vLeft * 2.2) * 0.9;
        if (a < 0.01) discard;
        gl_FragColor = vec4(tint, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 9;
  points.visible = false;
  scene.add(points);

  let cursor = 0;
  let live = 0;
  // one grain: where, how fast, and how it flies
  spray.emit = (p, v, o = {}) => {
    const k = cursor;
    cursor = (cursor + 1) % MAX_SPRAY;
    const q = parts[k];
    q.life = o.life ?? 1;
    q.age = 0;
    q.vx = v.x; q.vy = v.y; q.vz = v.z;
    q.size = o.size ?? 0.12;
    q.gravity = o.gravity ?? 6;
    q.drag = o.drag ?? 0.8;
    pos[k * 3] = p.x; pos[k * 3 + 1] = p.y; pos[k * 3 + 2] = p.z;
    data[k * 2] = q.size;
    data[k * 2 + 1] = 1;
    points.visible = true;
  };
  spray.setLight = (colour, dark) => { mat.uniforms.tint.value.set(0xffffff).lerp(colour, 0.25).multiplyScalar(1 - 0.45 * dark); };
  spray.resize = (scale) => { mat.uniforms.scale.value = scale; };
  spray.clear = () => { for (const q of parts) q.life = 0; data.fill(0); aData.needsUpdate = true; points.visible = false; };
  spray.live = () => live;

  spray.update = (dt) => {
    if (!points.visible) return;
    live = 0;
    for (let k = 0; k < MAX_SPRAY; k++) {
      const q = parts[k];
      if (q.life <= 0) continue;
      q.age += dt;
      if (q.age >= q.life) { q.life = 0; data[k * 2 + 1] = 0; continue; }
      live += 1;
      const drag = Math.exp(-q.drag * dt);
      q.vx *= drag; q.vz *= drag;
      q.vy = q.vy * drag - q.gravity * dt;
      pos[k * 3] += q.vx * dt;
      pos[k * 3 + 1] += q.vy * dt;
      pos[k * 3 + 2] += q.vz * dt;
      data[k * 2 + 1] = 1 - q.age / q.life;
    }
    aPos.needsUpdate = true;
    aData.needsUpdate = true;
    if (!live) points.visible = false;
  };

  return spray;
}
