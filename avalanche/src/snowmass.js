// The snow that has left its slab: one smooth surface over the whole board.
// Every block of a slide (slideplan.js) pours its share of snow into a grid;
// where snow is, the surface rises off the slope, so a slide is one moving
// mass, it thins as it stretches, heaps up where it stops, and what lies still
// afterwards is the debris pile. At night the piles are groomed to what the
// rules hold: one or two layers per apron cell.

import * as THREE from 'three';
import { COLS, ROWS, STEEP, N } from '../../src/rules.js';
import { surf, surfNormal, noise2 } from './terrain.js';
import { lambert } from './kit.js';

const PER = 8; // grid steps across one cell
const V_END = ROWS + 1.75; // the valley below the board takes what runs off the bottom
const NU = COLS * PER + 1;
const NV = Math.round(V_END * PER) + 1;
const COUNT = NU * NV;
const SINK = 0.2; // bare ground: the surface hides this far under the slope
export const LAYER = 0.8; // snow per grid point in one layer of debris

// depth of snow (world units) for an amount in the grid
const depth = (d) => (d <= 0 ? 0 : 1.9 * (1 - Math.exp(-0.26 * Math.pow(d, 0.82))));

export function createSnowMass(scene) {
  const mass = {};
  const base = new Float32Array(COUNT * 3);
  const normal = new Float32Array(COUNT * 3);
  const rough = new Float32Array(COUNT); // fixed lumps, so piles are not smooth
  const tanU = new Float32Array(COUNT * 3); // across and down the slope at each point, over twice the grid's step:
  const tanV = new Float32Array(COUNT * 3); // a change of depth between neighbours tilts the surface by these
  const boardUV = new Float32Array(COUNT * 2);
  const _p = new THREE.Vector3();
  const _n = new THREE.Vector3();
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NU; i++) {
      const k = j * NU + i;
      const u = i / PER;
      const v = j / PER;
      surf(u, v, _p);
      surfNormal(u, v, _n);
      base[k * 3] = _p.x; base[k * 3 + 1] = _p.y; base[k * 3 + 2] = _p.z;
      normal[k * 3] = _n.x; normal[k * 3 + 1] = _n.y; normal[k * 3 + 2] = _n.z;
      rough[k] = 0.62 + 0.76 * noise2(u * 4.3 + 11, v * 4.3 + 5) * (0.6 + 0.8 * noise2(u * 9.1, v * 9.1 + 3));
      boardUV[k * 2] = u; boardUV[k * 2 + 1] = v;
      const e = 1 / PER;
      for (const [arr, du, dv] of [[tanU, e, 0], [tanV, 0, e]]) {
        surf(u + du, v + dv, _n).sub(surf(u - du, v - dv, _p));
        const len2 = _n.lengthSq();
        arr[k * 3] = _n.x / len2; arr[k * 3 + 1] = _n.y / len2; arr[k * 3 + 2] = _n.z / len2;
      }
    }
  }
  let rest = new Float32Array(COUNT); // snow lying still
  const move = new Float32Array(COUNT); // snow in motion, rebuilt every frame
  const height = new Float32Array(COUNT); // what is drawn: depth of snow at each point
  let peek = null; // another board shown for a moment (the Tomorrow view)
  let morph = null; // { from, to } while the night grooms the piles
  let moving = false;
  let dirty = true;

  const index = [];
  for (let j = 0; j < NV - 1; j++) {
    for (let i = 0; i < NU - 1; i++) {
      const a = j * NU + i; const b = a + 1; const c = a + NU; const d = c + 1;
      if ((i + j) % 2) index.push(a, c, b, b, c, d); else index.push(a, c, d, a, d, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', position);
  const normals = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3);
  normals.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('normal', normals);
  geo.setAttribute('board', new THREE.BufferAttribute(boardUV, 2));
  const flowing = new THREE.BufferAttribute(new Float32Array(COUNT), 1); // 1 where the snow is moving
  flowing.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('flow', flowing);
  geo.setIndex(index);
  const flowTime = { value: 0 };
  const mesh = new THREE.Mesh(geo, lambert({ color: 0xf2f6fd }, 'mass', { pkFlowTime: flowTime }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  mass.mesh = mesh;

  // one block's worth of snow at board position (u, v), spread over the points round it
  function pour(grid, u, v, amount) {
    const gi = Math.min(NU - 1.001, Math.max(0, u * PER));
    const gj = Math.min(NV - 1.001, Math.max(0, v * PER));
    const i0 = Math.floor(gi) - 1;
    const j0 = Math.floor(gj) - 1;
    for (let dj = 0; dj < 4; dj++) {
      const j = j0 + dj;
      if (j < 0 || j >= NV) continue;
      const wj = Math.max(0, 1 - Math.abs(j - gj) / 2);
      for (let di = 0; di < 4; di++) {
        const i = i0 + di;
        if (i < 0 || i >= NU) continue;
        grid[j * NU + i] += amount * wj * Math.max(0, 1 - Math.abs(i - gi) / 2) * 0.25;
      }
    }
  }

  // the piles the rules hold: `debris[i]` layers in apron cell i
  function canonical(debris) {
    const grid = new Float32Array(COUNT);
    const edge = (x) => Math.min(1, x / 0.3) * Math.min(1, (1 - x) / 0.3);
    for (let cell = STEEP * COLS; cell < N; cell++) {
      const layers = debris[cell];
      if (!layers) continue;
      const c = cell % COLS;
      const r = Math.floor(cell / COLS);
      for (let j = r * PER; j <= (r + 1) * PER; j++) {
        for (let i = c * PER; i <= (c + 1) * PER; i++) {
          const fu = i / PER - c;
          const fv = j / PER - r;
          const e = Math.max(0, edge(fu)) * Math.max(0, edge(fv));
          grid[j * NU + i] = layers * LAYER * Math.min(1, e * 1.6) * (0.55 + 0.9 * noise2(i * 0.9 + cell * 3.1, j * 0.9));
        }
      }
    }
    return grid;
  }

  mass.beginFrame = () => { if (moving) { move.fill(0); moving = false; dirty = true; } };
  // snow in motion this frame
  mass.flow = (u, v, amount = 1) => { pour(move, u, v, amount); moving = true; dirty = true; };
  // snow that has just come to rest: it stays
  mass.settle = (u, v, amount = 1) => { pour(rest, u, v, amount); dirty = true; };

  // the piles at a dawn, straight from the rules' state
  mass.setDebris = (debris) => { rest = canonical(debris); morph = null; peek = null; dirty = true; };
  // the night: from the piles as the day left them to the piles the rules hold in the morning
  mass.groomTo = (debris) => { morph = { from: rest.slice(), to: canonical(debris) }; };
  mass.groom = (k) => {
    if (!morph) return;
    for (let i = 0; i < COUNT; i++) rest[i] = morph.from[i] + (morph.to[i] - morph.from[i]) * k;
    if (k >= 1) morph = null;
    dirty = true;
  };
  // the snow lying still, to be put back as it was (main.js rehearses a slide before the first one is watched)
  mass.keep = () => rest.slice();
  mass.put = (grid) => { rest = grid; move.fill(0); moving = false; morph = null; dirty = true; };
  // show another board's piles without touching today's (null to end)
  mass.peek = (debris) => { peek = debris ? canonical(debris) : null; dirty = true; };

  // depth of snow at a board position, as drawn this frame
  mass.depthAt = (u, v) => {
    const gi = Math.min(NU - 1.001, Math.max(0, u * PER));
    const gj = Math.min(NV - 1.001, Math.max(0, v * PER));
    const i = Math.floor(gi);
    const j = Math.floor(gj);
    const fi = gi - i;
    const fj = gj - j;
    const k = j * NU + i;
    return (height[k] * (1 - fi) + height[k + 1] * fi) * (1 - fj) + (height[k + NU] * (1 - fi) + height[k + NU + 1] * fi) * fj;
  };

  // lay the surface for this frame; `t` makes moving snow churn
  mass.commit = (t) => {
    if (!dirty) return;
    dirty = moving; // moving snow needs laying again next frame
    const still = peek || rest;
    const arr = position.array;
    const fl = flowing.array;
    flowTime.value = t * 0.55;
    let first = COUNT; // the first and last grid points with snow on them
    let last = -1;
    for (let k = 0; k < COUNT; k++) {
      const m = moving ? move[k] : 0;
      const d = still[k] + m;
      let h = 0;
      let off = -SINK;
      if (d > 0.004) {
        // snow in motion boils: its lumps run down through it
        // (the lumps of moving snow run down the slope with it, they do not flicker in place)
        const lump = m > 0.01 ? 0.5 + 0.95 * noise2(boardUV[k * 2] * 3.7 + 11, boardUV[k * 2 + 1] * 3.1 - t * 4.2) * (0.7 + 0.5 * rough[k]) : rough[k];
        h = depth(d) * (0.55 + 0.45 * lump);
        off = h - SINK * Math.max(0, 1 - d / 0.12);
        if (first === COUNT) first = k;
        last = k;
      }
      height[k] = h;
      fl[k] = m > 0.01 ? Math.min(1, m * 1.5) : 0;
      arr[k * 3] = base[k * 3] + normal[k * 3] * off;
      arr[k * 3 + 1] = base[k * 3 + 1] + normal[k * 3 + 1] * off;
      arr[k * 3 + 2] = base[k * 3 + 2] + normal[k * 3 + 2] * off;
    }
    position.needsUpdate = true;
    flowing.needsUpdate = true;
    // the surface's normals: the slope's own, tilted by how the depth changes to each side
    const nr = normals.array;
    const k0 = Math.max(0, (Math.floor(first / NU) - 1) * NU);
    const k1 = last < 0 ? 0 : Math.min(COUNT, (Math.floor(last / NU) + 2) * NU);
    for (let k = k0; k < k1; k++) {
      const i = k % NU;
      const hu = height[i < NU - 1 ? k + 1 : k] - height[i > 0 ? k - 1 : k];
      const hv = height[k + NU < COUNT ? k + NU : k] - height[k >= NU ? k - NU : k];
      const x = normal[k * 3] - hu * tanU[k * 3] - hv * tanV[k * 3];
      const y = normal[k * 3 + 1] - hu * tanU[k * 3 + 1] - hv * tanV[k * 3 + 1];
      const z = normal[k * 3 + 2] - hu * tanU[k * 3 + 2] - hv * tanV[k * 3 + 2];
      const inv = 1 / Math.sqrt(x * x + y * y + z * z);
      nr[k * 3] = x * inv; nr[k * 3 + 1] = y * inv; nr[k * 3 + 2] = z * inv;
    }
    normals.needsUpdate = true;
    // only the rows that hold snow are drawn; a bare mountain draws none of this
    mesh.visible = last >= 0;
    if (last >= 0) {
      const row0 = Math.max(0, Math.floor(first / NU) - 1);
      const row1 = Math.min(NV - 1, Math.floor(last / NU) + 1);
      geo.setDrawRange(row0 * (NU - 1) * 6, (row1 - row0) * (NU - 1) * 6);
    }
  };

  // how much snow lies in each apron cell (for the tests)
  mass.lying = () => {
    const out = new Array(N).fill(0);
    for (let cell = STEEP * COLS; cell < N; cell++) {
      const c = cell % COLS;
      const r = Math.floor(cell / COLS);
      let sum = 0;
      for (let j = r * PER + 1; j < (r + 1) * PER; j++) for (let i = c * PER + 1; i < (c + 1) * PER; i++) sum += rest[j * NU + i];
      out[cell] = sum;
    }
    return out;
  };

  mass.commit(0);
  return mass;
}
