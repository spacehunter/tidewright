// Small tools every part of the mountain uses: repeatable random numbers, joining
// simple shapes into one mesh, and the light's edge: at first light the sun reaches
// only the ridge, and the line of sunlight comes down the mountain as the day goes on.

import * as THREE from 'three';
import { lean as LEAN } from './shade.js';

const _p = new THREE.Vector3();

// repeatable random numbers, so every load builds the same mountain
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

// A machine that draws on its processor pays for every triangle, and at the size it draws
// nobody can count the sides of a pole. There a round part is rebuilt with fewer sides before
// it is joined: a pole of three, a limb of four with flat ends, a ball of four by two. Only a
// part still exactly as three.js made it is rebuilt: one whose corners a model has moved
// (a bent ski, a fir's skirt) is left as it is.
const fewer = (n) => (n >= 12 ? Math.ceil(n / 2) : n > 4 ? 4 : n);
function plain(geo) {
  if (!LEAN()) return geo;
  const p = geo.parameters;
  if (!p) return geo;
  let made = null;
  let same = null;
  if (geo.type === 'CylinderGeometry' || geo.type === 'ConeGeometry') {
    if (p.radialSegments <= 4 && p.heightSegments <= 1) return geo;
    const top = geo.type === 'ConeGeometry' ? 0 : p.radiusTop;
    const bottom = geo.type === 'ConeGeometry' ? p.radius : p.radiusBottom;
    const thin = Math.max(top, bottom) < 0.045; // a pole: three sides and no ends
    same = () => (geo.type === 'ConeGeometry' ? new THREE.ConeGeometry(p.radius, p.height, p.radialSegments, p.heightSegments, p.openEnded, p.thetaStart, p.thetaLength) : new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, p.radialSegments, p.heightSegments, p.openEnded, p.thetaStart, p.thetaLength));
    made = () => new THREE.CylinderGeometry(top, bottom, p.height, thin ? 3 : fewer(p.radialSegments), 1, p.openEnded || thin, p.thetaStart, p.thetaLength);
  } else if (geo.type === 'CapsuleGeometry') {
    same = () => new THREE.CapsuleGeometry(p.radius, p.height, p.capSegments, p.radialSegments, p.heightSegments);
    made = () => new THREE.CylinderGeometry(p.radius, p.radius, p.height + p.radius * 1.4, 4, 1, false);
  } else if (geo.type === 'SphereGeometry') {
    if (p.widthSegments <= 5 && p.heightSegments <= 3) return geo;
    same = () => new THREE.SphereGeometry(p.radius, p.widthSegments, p.heightSegments, p.phiStart, p.phiLength, p.thetaStart, p.thetaLength);
    made = () => new THREE.SphereGeometry(p.radius, Math.max(4, Math.ceil(p.widthSegments / 2)), Math.max(2, Math.ceil(p.heightSegments / 2)), p.phiStart, p.phiLength, p.thetaStart, p.thetaLength);
  } else if (geo.type === 'TorusGeometry') {
    same = () => new THREE.TorusGeometry(p.radius, p.tube, p.radialSegments, p.tubularSegments, p.arc);
    made = () => new THREE.TorusGeometry(p.radius, p.tube, 3, Math.max(5, Math.ceil(p.tubularSegments / 2)), p.arc);
  } else return geo;
  const fresh = same();
  const a = geo.getAttribute('position').array;
  const b = fresh.getAttribute('position').array;
  let untouched = a.length === b.length;
  for (let k = 0; untouched && k < a.length; k++) if (a[k] !== b[k]) untouched = false;
  fresh.dispose();
  if (!untouched) return geo;
  geo.dispose();
  return made();
}

// Joins simple shapes into one flat-shaded mesh with a colour per part.
export function mergeParts(parts) {
  const pos = [];
  const col = [];
  const c = new THREE.Color();
  for (const part of parts) {
    part.geo = plain(part.geo);
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    const p = g.getAttribute('position');
    c.set(part.color);
    for (let k = 0; k < p.count; k++) {
      _p.fromBufferAttribute(p, k);
      if (part.matrix) _p.applyMatrix4(part.matrix);
      pos.push(_p.x, _p.y, _p.z);
      col.push(c.r, c.g, c.b);
    }
    if (g !== part.geo) g.dispose();
    part.geo.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}
export const place = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
  new THREE.Vector3(sx, sy, sz),
);
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// a thin box from one point to another (a strut, a rail, a pole)
export function strut(a, b, thick, color) {
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return { geo: box(thick, len, thick), matrix: new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)), color };
}

// The light's edge and the lit materials live in shade.js with the rest of the look.
export { SUN, AIR, lambert, sunlit, lean } from './shade.js';

// Joins shapes into one mesh and keeps each shape's own normals, so round things stay
// round (a helmet, a shoulder, a log) and boxes keep their edges. A colour per part;
// pure white parts take an instance's colour (a jacket), the rest keep their own.
export function mergeSmooth(parts) {
  const pos = [];
  const nor = [];
  const col = [];
  const c = new THREE.Color();
  const n = new THREE.Vector3();
  const m3 = new THREE.Matrix3();
  for (const part of parts) {
    part.geo = plain(part.geo);
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    if (!g.getAttribute('normal') || part.flat) g.computeVertexNormals();
    const p = g.getAttribute('position');
    const q = g.getAttribute('normal');
    c.set(part.color);
    if (part.matrix) m3.getNormalMatrix(part.matrix);
    for (let k = 0; k < p.count; k++) {
      _p.fromBufferAttribute(p, k);
      n.fromBufferAttribute(q, k);
      if (part.matrix) { _p.applyMatrix4(part.matrix); n.applyMatrix3(m3).normalize(); }
      pos.push(_p.x, _p.y, _p.z);
      nor.push(n.x, n.y, n.z);
      // a part may shade from one colour at its foot to another at its top
      if (part.top !== undefined) {
        const t = clamp01((_p.y - part.y0) / Math.max(1e-6, part.y1 - part.y0));
        const d = new THREE.Color(part.top);
        col.push(lerp(c.r, d.r, t), lerp(c.g, d.g, t), lerp(c.b, d.b, t));
      } else col.push(c.r, c.g, c.b);
    }
    if (g !== part.geo) g.dispose();
    part.geo.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}
export const ball = (r, w = 10, h = 7) => new THREE.SphereGeometry(r, w, h);
export const tube = (r0, r1, h, sides = 8) => new THREE.CylinderGeometry(r0, r1, h, sides);
// a rounded limb from one point to another
export function limb(a, b, r0, r1, color, sides = 7) {
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return { geo: new THREE.CapsuleGeometry((r0 + r1) / 2, len, 3, sides), matrix: new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)), color };
}

// A billow: several round lobes. The texture holds the surface normal (r, g),
// the height (b) and the cover (a), so the shader can light it like a solid thing.
export function puffTexture() {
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
// one copy of it, shared by the powder and the clouds
let puffShared = null;
export const sharedPuff = () => (puffShared ||= puffTexture());
